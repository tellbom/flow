/**
 * iframeBridge.js — 通用父子页通信与 Token 透传桥接（Parent 侧）
 *
 * 1. Child → Parent 表单事件：
 *   { type: 'WF_EVENT', event: 'formLoading' }
 *   { type: 'WF_EVENT', event: 'formReady', payload: { variables?: Record<string, any> } }
 *   { type: 'WF_EVENT', event: 'formError', payload: { reason?: string } }
 *
 * 2. Child <-> Parent 身份透传（内网全量放开，不限制域名和路径）：
 *   Child → Parent:
 *     { type: 'WF_TOKEN_REQUEST', requestId?, forceRefresh? }
 *     { type: 'POLICY_EMBED_TOKEN_REQUEST', requestId }   // 向下兼容旧协议
 *   Parent → Child:
 *     { type: 'WF_TOKEN_RESPONSE', requestId, accessToken, token, userId, userName }
 *     { type: 'WF_TOKEN_PUSH', accessToken, token, userId, userName }
 *     { type: 'POLICY_EMBED_TOKEN_RESPONSE', requestId, accessToken }
 */

/**
 * 订阅来自指定 iframe 的 WF_EVENT 事件。
 *
 * @param {HTMLIFrameElement} iframeEl
 * @param {string} eventName
 * @param {(payload: any) => void} handler
 * @returns {() => void}
 */
export function onIframeEvent(iframeEl, eventName, handler) {
  function listener(event) {
    if (iframeEl && event.source !== iframeEl.contentWindow) return

    const data = event.data
    if (data?.type === 'WF_EVENT' && data.event === eventName) {
      handler(data.payload ?? {})
    }
  }

  window.addEventListener('message', listener)
  return () => window.removeEventListener('message', listener)
}

/**
 * @typedef {Object} EmbedTokenPayload
 * @property {string} [accessToken]
 * @property {string} [token]
 * @property {string} [userId]
 * @property {string} [userName]
 */

/**
 * @param {unknown} raw
 * @returns {{ accessToken: string, userId: string, userName: string }}
 */
function normalizeTokenPayload(raw) {
  if (typeof raw === 'string') {
    return { accessToken: raw, userId: '', userName: '' }
  }
  if (raw && typeof raw === 'object') {
    const obj = /** @type {Record<string, unknown>} */ (raw)
    const accessToken = typeof obj.accessToken === 'string'
      ? obj.accessToken
      : typeof obj.token === 'string'
        ? obj.token
        : ''
    return {
      accessToken,
      userId: typeof obj.userId === 'string' ? obj.userId : '',
      userName: typeof obj.userName === 'string' ? obj.userName : '',
    }
  }
  return { accessToken: '', userId: '', userName: '' }
}

function isOwnedFrame(frame, source) {
  return Boolean(frame && frame.isConnected && frame.contentWindow === source)
}

function resolveTargetOrigin(origin) {
  return origin && origin !== 'null' ? origin : '*'
}

/**
 * 监听来自当前容器所挂载 iframe 的 Token 请求（内网模式全量放开，不限域名与路径）。
 * 同时响应通用 WF_TOKEN_REQUEST 与兼容旧版 POLICY_EMBED_TOKEN_REQUEST。
 *
 * @param {() => Array<HTMLIFrameElement | null | undefined>} getFrames
 * @param {(options: { forceRefresh: boolean, requestType: string, origin: string }) => Promise<string | EmbedTokenPayload> | string | EmbedTokenPayload} getTokenPayload
 * @returns {() => void}
 */
export function onEmbedTokenRequest(getFrames, getTokenPayload) {
  function findFrame(source) {
    const frames = (typeof getFrames === 'function' ? getFrames() : []) || []
    return frames.find((item) => isOwnedFrame(item, source))
  }

  async function listener(event) {
    if (!event?.source) return
    const data = event.data
    if (!data || typeof data !== 'object') return

    const isGenericRequest = data.type === 'WF_TOKEN_REQUEST'
    const isLegacyPolicyRequest = data.type === 'POLICY_EMBED_TOKEN_REQUEST'
    if (!isGenericRequest && !isLegacyPolicyRequest) return

    if (!findFrame(event.source)) return

    let payload = { accessToken: '', userId: '', userName: '' }
    try {
      const result = await getTokenPayload({
        forceRefresh: Boolean(data.forceRefresh),
        requestType: data.type,
        origin: event.origin || '',
      })
      payload = normalizeTokenPayload(result)
    } catch {
      // 由子页面展示会话提示，登录操作留在流程中心顶层完成。
    }

    if (!findFrame(event.source)) return

    const targetOrigin = resolveTargetOrigin(event.origin)
    if (isLegacyPolicyRequest) {
      event.source.postMessage(
        {
          type: 'POLICY_EMBED_TOKEN_RESPONSE',
          requestId: data.requestId,
          accessToken: payload.accessToken || undefined,
        },
        targetOrigin
      )
      return
    }

    event.source.postMessage(
      {
        type: 'WF_TOKEN_RESPONSE',
        requestId: data.requestId,
        accessToken: payload.accessToken || '',
        token: payload.accessToken || '',
        userId: payload.userId || '',
        userName: payload.userName || '',
      },
      targetOrigin
    )
  }

  window.addEventListener('message', listener)
  return () => window.removeEventListener('message', listener)
}

export const onPolicyFrameTokenRequest = onEmbedTokenRequest

/**
 * 主动向已挂载的 iframe 推送当前登录态 Token（@load 后调用）。
 *
 * @param {HTMLIFrameElement | null | undefined} frame
 * @param {string | EmbedTokenPayload | ((options: { forceRefresh: boolean, requestType: string }) => Promise<string | EmbedTokenPayload> | string | EmbedTokenPayload)} tokenPayload
 * @returns {Promise<boolean>}
 */
export async function pushEmbedToken(frame, tokenPayload) {
  if (!frame?.isConnected || !frame.contentWindow) return false
  let raw = tokenPayload
  if (typeof tokenPayload === 'function') {
    try {
      raw = await tokenPayload({ forceRefresh: false, requestType: 'WF_TOKEN_PUSH' })
    } catch {
      return false
    }
  }
  const payload = normalizeTokenPayload(raw)
  if (!payload.accessToken) return false
  frame.contentWindow.postMessage(
    {
      type: 'WF_TOKEN_PUSH',
      accessToken: payload.accessToken,
      token: payload.accessToken,
      userId: payload.userId || '',
      userName: payload.userName || '',
    },
    '*'
  )
  return true
}
