import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDashboardCache } from '../src/workflow-shared/dashboardData.js'
import { createWorkflowLinkOpener, readWorkflowLink } from '../src/workflow-shared/workflowDeepLink.js'

function environment() {
    const values = new Map()
    const storage = {
        get length() {
            return values.size
        },
        key: (i) => [...values.keys()][i],
        getItem: (key) => values.get(key),
        setItem: (key, value) => values.set(key, value),
        removeItem: (key) => values.delete(key),
    }
    let clock = 100_000
    return { options: { storage: () => storage, now: () => clock }, advance: (ms) => (clock += ms) }
}
const page = (id) => ({ items: [{ id }], total: 1 })

test('同一首页资源并发合并；20 秒内刷新页面复用，过期才重新查询', async () => {
    const env = environment(),
        cache = createDashboardCache(env.options)
    let count = 0
    const fetcher = async () => {
        count++
        return page('one')
    }
    await Promise.all(Array.from({ length: 20 }, () => cache.load('user/project', 'pending', fetcher)))
    assert.equal(count, 1)
    const recreated = createDashboardCache(env.options)
    assert.equal((await recreated.load('user/project', 'pending', fetcher)).reused, true)
    assert.equal(count, 1)
    env.advance(20_000)
    await recreated.load('user/project', 'pending', fetcher)
    assert.equal(count, 2)
})

test('用户、项目及资源相互隔离；手动刷新有短冷却窗口', async () => {
    const env = environment(),
        cache = createDashboardCache(env.options)
    let count = 0
    const fetcher = async () => page(++count)
    for (const [identity, resource] of [
        ['a/p1', 'pending'],
        ['b/p1', 'pending'],
        ['a/p2', 'pending'],
        ['a/p1', 'applications'],
    ])
        await cache.load(identity, resource, fetcher)
    assert.equal(count, 4)
    await cache.load('a/p1', 'pending', fetcher, true)
    assert.equal(count, 4)
    env.advance(3_000)
    await cache.load('a/p1', 'pending', fetcher, true)
    assert.equal(count, 5)
})

test('失败不缓存；存储不可用仍可查询；没有登录身份不发请求', async () => {
    const cache = createDashboardCache({
        storage: () => {
            throw Error('disabled')
        },
    })
    let count = 0
    const fetcher = async () => {
        if (++count === 1) throw Error('offline')
        return page('recovered')
    }
    await assert.rejects(cache.load('', 'pending', fetcher))
    assert.equal(count, 0)
    await assert.rejects(cache.load('a', 'pending', fetcher))
    assert.equal((await cache.load('a', 'pending', fetcher)).data.items[0].id, 'recovered')
    assert.equal(count, 2)
})

test('进入办理后作废摘要；此前未完成的旧请求不能重新填回缓存', async () => {
    const env = environment(),
        cache = createDashboardCache(env.options)
    let resolveOld
    const old = cache.load(
        'a',
        'pending',
        () =>
            new Promise((resolve) => {
                resolveOld = resolve
            })
    )
    await Promise.resolve()
    cache.invalidate('a')
    await cache.load('a', 'pending', async () => page('fresh'))
    resolveOld(page('stale'))
    await old
    assert.equal(
        (
            await cache.load('a', 'pending', () => {
                throw Error('unexpected')
            })
        ).data.items[0].id,
        'fresh'
    )
})

test('申请详情保留所选实例，不能静默打开同业务最新轮次', async () => {
    const query = { type: 'application', businessId: 'business', processInstanceId: 'old-round' }
    assert.deepEqual(readWorkflowLink(query), query)
    let opened = false,
        failure = ''
    const opener = createWorkflowLinkOpener({
        getProcessProgress: async (businessId, instanceId) => {
            assert.equal(instanceId, 'old-round')
            return { businessId, processInstanceId: instanceId }
        },
        openApplication: () => {
            opened = true
        },
        onError: (error) => {
            failure = error.message
        },
    })
    await opener.open(query)
    assert.equal(opened, true)
    assert.equal(failure, '')
    const mismatch = createWorkflowLinkOpener({
        getProcessProgress: async () => ({ businessId: 'business', processInstanceId: 'new-round' }),
        openApplication: () => assert.fail('must not open another round'),
        onError: (error) => {
            failure = error.message
        },
    })
    await mismatch.open(query)
    assert.match(failure, /轮次/)
})
