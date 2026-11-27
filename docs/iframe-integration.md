# 业务系统嵌入表单接入规范（iframe Token 透传与状态协同）

## 一、背景与适用范围

当流程中心（如 `http://192.168.124.2:1640`）通过 `<iframe>` 跨站嵌入第三方业务表单（如 CaseFlow、Policy 等部署在 `http://192.168.124.5:1660` / `:1650` 的应用）时：

- 现代浏览器的 **Storage Partitioning（存储分区）** 会隔离跨站 iframe 的 `localStorage`，且 Keycloak 默认拦截在 iframe 内嵌登录页面。
- **工程原则**：所有业务 API 与流程中心共用同一 Keycloak Realm 与授权模式；用户仅需在流程中心顶层完成登录，业务子页面在 iframe 内**不跳转 Keycloak、不依赖读取 `localStorage`**，通过 `postMessage` 获取流程中心当前有效 Token 并保存在内存中使用。

**覆盖的流程中心挂载容器（内网全量放开，不校验白名单域名和路径）**：
- `src/components/todo/TaskApproveDrawer.vue`（待办办理抽屉）
- `src/components/todo/ApplicationViewDrawer.vue`（我的申请 / 历史节点详情只读抽屉）
- `src/layouts/common/router-view/iframe.vue`（菜单级外链容器）

---

## 二、消息协议说明（`src/utils/iframeBridge.js`）

### 2.1 身份 Token 透传

| 方向 | 消息 `type` | 载荷字段 | 触发时机 |
|---|---|---|---|
| Parent → Child | `WF_TOKEN_PUSH` | `{ accessToken, token, userId, userName }` | iframe `load` 完成时父页主动推送 |
| Child → Parent | `WF_TOKEN_REQUEST` | `{ requestId, forceRefresh?: boolean }` | 子页挂载初始化或业务接口 401 重试时主动拉取 |
| Parent → Child | `WF_TOKEN_RESPONSE` | `{ requestId, accessToken, token, userId, userName }` | 响应对应的 `WF_TOKEN_REQUEST`；`forceRefresh: true` 时先强制刷新 Keycloak 会话再返回 |

> **兼容说明**：`onPolicyFrameTokenRequest` 已作为 `onEmbedTokenRequest` 的兼容别名保留，继续响应旧版 `POLICY_EMBED_TOKEN_REQUEST` ↔ `POLICY_EMBED_TOKEN_RESPONSE`，且不再需要配置 `VITE_POLICY_EMBED_ORIGIN`。

### 2.2 表单校验与分支变量回传（可选）

| 方向 | 消息 `type` | 载荷字段 | 作用 |
|---|---|---|---|
| Child → Parent | `WF_EVENT` (`event: 'formLoading'`) | `{}` | 通知抽屉先锁定提交按钮 |
| Child → Parent | `WF_EVENT` (`event: 'formReady'`) | `{ variables?: Record<string, any> }` | 通知表单就绪，并将表单内的网关条件变量回传给流程中心推演下一步路径 |
| Child → Parent | `WF_EVENT` (`event: 'formError'`) | `{ reason?: string }` | 拦截提交并在抽屉提示业务校验失败原因 |

> 未发送任何 `WF_EVENT` 的三方表单，流程中心的提交按钮默认始终可用。

---

## 三、业务子页面可直接复用的接入代码（CaseFlow / 业务前端）

在业务前端新建 `embedAuthBridge.js`（或直接放入请求/鉴权初始化模块）：

```js
let memoryToken = ''

export function getEmbedToken() {
  return memoryToken
}

export function isEmbeddedInProcessCenter() {
  return window.parent && window.parent !== window
}

export function initEmbedTokenListener() {
  window.addEventListener('message', (e) => {
    if (e.source !== window.parent) return
    const d = e.data
    if (d?.type === 'WF_TOKEN_PUSH' && (d.accessToken || d.token)) {
      memoryToken = d.accessToken || d.token
    }
  })
}

export function requestParentToken({ forceRefresh = false, timeoutMs = 4000 } = {}) {
  if (!isEmbeddedInProcessCenter()) return Promise.resolve('')
  if (memoryToken && !forceRefresh) return Promise.resolve(memoryToken)

  return new Promise((resolve, reject) => {
    const requestId = `wf_${Date.now()}_${Math.random().toString(16).slice(2)}`
    const timer = setTimeout(() => {
      window.removeEventListener('message', onMsg)
      reject(new Error('向流程中心获取身份令牌超时'))
    }, timeoutMs)

    function onMsg(e) {
      if (e.source !== window.parent) return
      const d = e.data
      if (d?.type === 'WF_TOKEN_RESPONSE' && d.requestId === requestId) {
        clearTimeout(timer)
        window.removeEventListener('message', onMsg)
        memoryToken = d.accessToken || d.token || ''
        resolve(memoryToken)
      }
    }

    window.addEventListener('message', onMsg)
    window.parent.postMessage({ type: 'WF_TOKEN_REQUEST', requestId, forceRefresh }, '*')
  })
}
```

### 3.1 业务前端接入步骤

1. **应用启动入口**：
   - 若 `!isEmbeddedInProcessCenter()`（用户在独立标签页直接打开业务系统）：走原本 Keycloak 登录逻辑，不受任何影响。
   - 若 `isEmbeddedInProcessCenter()`：跳过 Keycloak 登录跳转，调用 `initEmbedTokenListener()` 后 `await requestParentToken()` 拿到 `memoryToken`，再渲染页面并加载业务数据。
2. **Axios 请求拦截器**：
   ```js
   api.interceptors.request.use((config) => {
     const token = isEmbeddedInProcessCenter() ? getEmbedToken() : localStorage.getItem('token')
     if (token) config.headers.Authorization = `Bearer ${token}`
     return config
   })
   ```
3. **Axios 401 响应拦截（长表单场景 Token 到期自动续期）**：
   ```js
   api.interceptors.response.use(
     (res) => res,
     async (err) => {
       const original = err.config
       if (err.response?.status === 401 && isEmbeddedInProcessCenter() && !original._retried) {
         original._retried = true
         const fresh = await requestParentToken({ forceRefresh: true })
         if (fresh) {
           original.headers.Authorization = `Bearer ${fresh}`
           return api(original)
         }
       }
       return Promise.reject(err)
     }
   )
   ```
4. **通知表单事件（如需回传分支变量给流程中心）**：
   ```js
   if (isEmbeddedInProcessCenter()) {
     window.parent.postMessage({ type: 'WF_EVENT', event: 'formReady', payload: { variables: { ac: true } } }, '*')
   }
   ```

---

## 四、业务后端要求

- 开启正常 CORS 放行（允许流程中心/业务子页面来源携带 `Authorization` 请求头调用业务 API）；
- JWT 验签配置与流程中心指向同一 Keycloak Realm（`http://<keycloak>/realms/master`），接受来自 `flow-web` 等同一 Realm 客户端签发的用户 Token。
