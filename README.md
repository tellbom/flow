# 业务流程运行管理平台

## 业务系统直达待办与审批记录

业务系统使用统一入口 `/flow/open`，登录成功后会跳转到当前用户获得授权的对应菜单并自动打开抽屉。

| URL 参数 | 说明 |
| --- | --- |
| `businessId` | 业务编号，兼容旧拼写 `bussineId`，两个参数同时存在时以 `businessId` 为准 |
| `type` | `todo` 打开待办审批表单；`application` 打开申请详情、流程图及审批历史 |
| `taskId` | 待办任务 ID；同一业务有多个当前用户待办时必须提供，避免打开错误任务 |

```text
https://流程中心域名/flow/open?businessId=BUSINESS_001&type=todo
https://流程中心域名/flow/open?businessId=BUSINESS_001&type=todo&taskId=TASK_001
https://流程中心域名/flow/open?businessId=BUSINESS_001&type=application
```

建议使用 `URL` 构造链接，正确编码业务编号：

```js
const url = new URL('/flow/open', processCenterOrigin)
url.searchParams.set('businessId', businessId)
url.searchParams.set('type', 'todo') // 查看审批记录时使用 application
if (taskId) url.searchParams.set('taskId', taskId)
window.location.assign(url.toString())
```

已有的待办菜单 URL 携带 `businessId` 或 `taskId` 时也会自动打开表单；已有的申请菜单 URL 携带 `businessId` 时自动打开详情。首次访问需登录时，仅在当前浏览器标签页保存上述定位参数，并在登录完成后恢复。链接不授予权限：待办按当前登录用户查询，菜单仍由 RBAC 授权，详情请求仍由后端接口校验；已处理、不存在或不属于当前用户的待办会给出提示。申请详情直接按 `businessId` 查询当前审批轮次，展示历史时保留每条记录的 `taskId` 与办理人，不依赖“我的申请”列表的当前页码。

## 待办审批 iframe 通信协议

待办审批页由主容器 `TaskApproveDrawer.vue` 渲染业务表单 iframe，并由主容器顶部的“同意”按钮提交流程中心 `completeTask`。业务表单如果需要在提交前异步保存或返回流程变量，可以通过 `window.parent.postMessage` 主动通知主容器。

协议采用“子页面主动推送”模式：

| child → parent 消息 | 含义 |
| --- | --- |
| `{ type: 'WF_EVENT', event: 'formLoading' }` | 业务表单正在异步处理，请主容器锁住“同意”按钮 |
| `{ type: 'WF_EVENT', event: 'formReady', payload: { variables? } }` | 业务表单已准备好，可以提交，可携带业务变量 |
| `{ type: 'WF_EVENT', event: 'formError', payload: { reason } }` | 业务表单校验失败或保存失败，主容器解锁按钮但提交时阻断 |

三方业务表单不实现该协议时，主容器收不到消息，“同意”按钮全程可点击，保持原有无感知行为。

### 状态机

```text
iframe load 完成
  └─ parent 注册监听器，等待 child 主动推送

child 推送 formLoading  → iframeLocked = true
child 推送 formReady    → iframeLocked = false，缓存 variables
child 推送 formError    → iframeLocked = false，记录 reason

用户点同意：
  ├─ iframeFormError 非空 → 提示错误并阻断
  ├─ iframeFormVars 非空  → 合并进 flowVars，且不覆盖用户已选网关变量
  └─ 继续原有 gateway / slot 校验 → completeTask
```

### 子页面示例

```js
window.parent.postMessage({ type: 'WF_EVENT', event: 'formLoading' }, '*')

try {
  await saveForm()
  window.parent.postMessage({
    type: 'WF_EVENT',
    event: 'formReady',
    payload: {
      variables: {
        approval_route: 'A',
      },
    },
  }, '*')
} catch (error) {
  window.parent.postMessage({
    type: 'WF_EVENT',
    event: 'formError',
    payload: {
      reason: error?.message || '业务表单保存失败',
    },
  }, '*')
}
```

主容器侧使用 `src/utils/iframeBridge.js` 监听消息，并校验 `event.source === iframe.contentWindow`，只接收当前业务 iframe 的事件。
