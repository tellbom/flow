import { test } from 'node:test'
import assert from 'node:assert/strict'

const listeners = new Set()
globalThis.window = {
    addEventListener(type, fn) {
        if (type === 'message') listeners.add(fn)
    },
    removeEventListener(type, fn) {
        if (type === 'message') listeners.delete(fn)
    },
}

const { onEmbedTokenRequest, onPolicyFrameTokenRequest, pushEmbedToken } = await import('../src/utils/iframeBridge.js')

async function dispatchWindowMessage(event) {
    for (const fn of [...listeners]) {
        await fn(event)
    }
}

function makeFakeFrame(connected = true) {
    const sent = []
    const contentWindow = {
        postMessage(payload, targetOrigin) {
            sent.push({ payload, targetOrigin })
        },
    }
    return {
        frame: { isConnected: connected, contentWindow },
        source: contentWindow,
        sent,
    }
}

test('内网全量放开：任意源/路径的 iframe 发送 WF_TOKEN_REQUEST 均收到带用户信息与 Token 的回复', async () => {
    const { frame, source, sent } = makeFakeFrame()
    const calls = []
    const stop = onEmbedTokenRequest(
        () => [frame],
        async (opts) => {
            calls.push(opts)
            return { accessToken: 'jwt-caseflow-123', userId: '196045', userName: '付子强' }
        }
    )

    try {
        await dispatchWindowMessage({
            origin: 'http://192.168.124.5:1660',
            source,
            data: { type: 'WF_TOKEN_REQUEST', requestId: 'req-1', forceRefresh: true },
        })

        assert.equal(calls.length, 1)
        assert.deepEqual(calls[0], {
            forceRefresh: true,
            requestType: 'WF_TOKEN_REQUEST',
            origin: 'http://192.168.124.5:1660',
        })
        assert.equal(sent.length, 1)
        assert.equal(sent[0].targetOrigin, 'http://192.168.124.5:1660')
        assert.deepEqual(sent[0].payload, {
            type: 'WF_TOKEN_RESPONSE',
            requestId: 'req-1',
            accessToken: 'jwt-caseflow-123',
            token: 'jwt-caseflow-123',
            userId: '196045',
            userName: '付子强',
        })
    } finally {
        stop()
    }
})

test('无需 VITE_POLICY_EMBED_ORIGIN，旧版 POLICY_EMBED_TOKEN_REQUEST 同样兼容响应', async () => {
    const { frame, source, sent } = makeFakeFrame()
    const stop = onPolicyFrameTokenRequest(
        () => [frame],
        async () => 'legacy-jwt-456'
    )

    try {
        await dispatchWindowMessage({
            origin: 'http://192.168.124.5:1650',
            source,
            data: { type: 'POLICY_EMBED_TOKEN_REQUEST', requestId: 42 },
        })

        assert.equal(sent.length, 1)
        assert.equal(sent[0].targetOrigin, 'http://192.168.124.5:1650')
        assert.deepEqual(sent[0].payload, {
            type: 'POLICY_EMBED_TOKEN_RESPONSE',
            requestId: 42,
            accessToken: 'legacy-jwt-456',
        })
    } finally {
        stop()
    }
})

test('非当前挂载 iframe 的消息会被忽略，未连接或 origin 为 null 时正确处理', async () => {
    const mounted = makeFakeFrame(true)
    const unmounted = makeFakeFrame(false)
    const stranger = makeFakeFrame(true)
    const stop = onEmbedTokenRequest(
        () => [mounted.frame, unmounted.frame],
        async () => ({ accessToken: 'tok-789', userId: '296106', userName: '张倩' })
    )

    try {
        await dispatchWindowMessage({
            origin: 'http://evil.invalid:9999',
            source: stranger.source,
            data: { type: 'WF_TOKEN_REQUEST', requestId: 1 },
        })
        await dispatchWindowMessage({
            origin: 'http://192.168.124.5:1660',
            source: unmounted.source,
            data: { type: 'WF_TOKEN_REQUEST', requestId: 2 },
        })
        assert.equal(stranger.sent.length, 0)
        assert.equal(unmounted.sent.length, 0)

        await dispatchWindowMessage({
            origin: 'null',
            source: mounted.source,
            data: { type: 'WF_TOKEN_REQUEST' },
        })
        assert.equal(mounted.sent.length, 1)
        assert.equal(mounted.sent[0].targetOrigin, '*')
        assert.equal(mounted.sent[0].payload.accessToken, 'tok-789')
    } finally {
        stop()
    }
})

test('pushEmbedToken 在加载完成时向已连接 iframe 主动推送 WF_TOKEN_PUSH', async () => {
    const { frame, sent } = makeFakeFrame(true)
    const ok = await pushEmbedToken(frame, async () => ({
        accessToken: 'push-jwt',
        userId: '100379',
        userName: '测试用户100379',
    }))

    assert.equal(ok, true)
    assert.equal(sent.length, 1)
    assert.equal(sent[0].targetOrigin, '*')
    assert.deepEqual(sent[0].payload, {
        type: 'WF_TOKEN_PUSH',
        accessToken: 'push-jwt',
        token: 'push-jwt',
        userId: '100379',
        userName: '测试用户100379',
    })

    const unmounted = makeFakeFrame(false)
    assert.equal(await pushEmbedToken(unmounted.frame, 'ignored'), false)
    assert.equal(await pushEmbedToken(frame, { accessToken: '' }), false)
})
