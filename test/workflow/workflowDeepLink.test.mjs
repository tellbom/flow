import test from 'node:test'
import assert from 'node:assert/strict'
import {
    readWorkflowLink, getWorkflowRouteQuery, findWorkflowMenuTarget,
    saveWorkflowLink, takeWorkflowLink, createWorkflowLinkOpener,
} from '../../src/workflow-shared/workflowDeepLink.js'

test('URL 参数兼容 bussineId，正确解码后的业务编号不再二次解码', () => {
    assert.deepEqual(readWorkflowLink({ bussineId: [' A%20/甲 ', 'unused'], type: 'todo', taskId: ' T1 ' }),
        { type: 'todo', businessId: 'A%20/甲', taskId: 'T1' })
    assert.deepEqual(readWorkflowLink({ businessId: 'A', bussineId: 'B', type: 'application' }),
        { type: 'application', businessId: 'A' })
    assert.deepEqual(readWorkflowLink({ taskId: 'T1' }, 'todo'), { type: 'todo', taskId: 'T1' })
    assert.equal(readWorkflowLink({ keyword: 'search' }, 'todo'), null)
    assert.equal(readWorkflowLink({ businessId: 'A' }), null)
    assert.equal(readWorkflowLink({ type: 'unrelated-page-filter' }), null)
    assert.throws(() => readWorkflowLink({ type: 'todo' }), /businessId/)
    assert.throws(() => readWorkflowLink({ businessId: 'A', type: 'unknown' }), /type/)
    assert.throws(() => readWorkflowLink({ businessId: 'A', type: 'toString' }), /type/)
    assert.throws(() => readWorkflowLink({ type: 'application', taskId: 'T1' }), /businessId/)
})

test('动态菜单按实际组件定位，不依赖菜单名称或部署路径', () => {
    const link = { type: 'application', businessId: 'A' }
    const routes = [{ path: '/flow/group', children: [{ path: '/flow/custom/history', component: '/src/views/backend/todo/MyApplication.vue' }] }]
    assert.deepEqual(findWorkflowMenuTarget(routes, link), { path: '/flow/custom/history', query: link })
    assert.equal(findWorkflowMenuTarget([], link), null)
    assert.deepEqual(getWorkflowRouteQuery({ params: { to: JSON.stringify({ path: '/flow/task', query: link }) } }), link)
})

test('登录恢复只保留业务定位参数，目标读取后一次性清除', () => {
    const values = new Map()
    const storage = { setItem: (key, value) => values.set(key, value), getItem: key => values.get(key), removeItem: key => values.delete(key) }
    saveWorkflowLink(storage, readWorkflowLink({ businessId: 'A', type: 'todo', taskId: 'T1', token: 'not-to-store', redirect: 'https://external' }))
    assert.equal([...values.values()][0].includes('not-to-store'), false)
    assert.equal([...values.values()][0].includes('external'), false)
    assert.deepEqual(takeWorkflowLink(storage), { type: 'todo', businessId: 'A', taskId: 'T1' })
    assert.equal(takeWorkflowLink(storage), null)
})

function harness(overrides = {}) {
    const calls = [], opened = [], errors = []
    const controller = createWorkflowLinkOpener({
        getEmployeeId: () => 'EMP_1',
        getPendingTasks: async params => { calls.push(params); return { items: [{ businessId: 'A', taskId: 'T1' }], total: 1 } },
        getProcessProgress: async id => ({ businessId: id, createdBy: 'ANOTHER_USER', auditHistory: [{ taskId: 'H1', operatorId: 'EMP_2' }] }),
        openTodo: async row => opened.push(row),
        openApplication: async progress => opened.push(progress),
        onError: error => errors.push(error),
        ...overrides,
    })
    return { controller, calls, opened, errors }
}

test('待办通过当前用户和业务编号独立查询，打开准确任务及完整表单上下文', async () => {
    const h = harness()
    await h.controller.open({ type: 'todo', businessId: 'A', taskId: 'T1' })
    assert.deepEqual(h.calls[0], { employeeId: 'EMP_1', businessId: 'A', taskId: 'T1', pageIndex: 1, pageSize: 2 })
    assert.deepEqual(h.opened, [{ businessId: 'A', taskId: 'T1' }])
    assert.equal(h.errors.length, 0)
})

test('多个待办时不粗暴取首项，taskId 可以精确定位', async () => {
    const h = harness({ getPendingTasks: async params => ({ items: params.taskId
        ? [{ businessId: 'A', taskId: params.taskId }]
        : [{ businessId: 'A', taskId: 'T1' }, { businessId: 'A', taskId: 'T2' }], total: params.taskId ? 1 : 2 }) })
    await h.controller.open({ type: 'todo', businessId: 'A' })
    assert.equal(h.opened.length, 0)
    assert.match(h.errors[0].message, /taskId/)
    await h.controller.open({ type: 'todo', businessId: 'A', taskId: 'T2' })
    assert.equal(h.opened[0].taskId, 'T2')
})

test('空结果和不匹配的任务不打开任何表单', async () => {
    for (const items of [[], [{ businessId: 'OTHER', taskId: 'T1' }], [{ businessId: 'A', taskId: 'T2' }]]) {
        const h = harness({ getPendingTasks: async () => ({ items, total: items.length }) })
        await h.controller.open({ type: 'todo', businessId: 'A', taskId: 'T1' })
        assert.equal(h.opened.length, 0)
        assert.match(h.errors[0].message, /未找到/)
    }
})

test('申请详情独立于当前列表分页和发起人筛选，保留各任务的审批记录', async () => {
    const h = harness()
    await h.controller.open({ businessId: 'A' }, 'application')
    assert.deepEqual(h.opened, [{ businessId: 'A', createdBy: 'ANOTHER_USER', auditHistory: [{ taskId: 'H1', operatorId: 'EMP_2' }] }])
    assert.equal(h.calls.length, 0)
})

test('快速切换链接时迟到的旧查询不打开旧任务', async () => {
    let finishOld
    const h = harness({ getPendingTasks: params => params.businessId === 'A'
        ? new Promise(resolve => { finishOld = resolve })
        : Promise.resolve({ items: [{ businessId: 'B', taskId: 'TB' }], total: 1 }) })
    const old = h.controller.open({ type: 'todo', businessId: 'A' })
    await h.controller.open({ type: 'todo', businessId: 'B' })
    finishOld({ items: [{ businessId: 'A', taskId: 'T1' }], total: 1 })
    await old
    assert.deepEqual(h.opened, [{ businessId: 'B', taskId: 'TB' }])
})

test('离开页面后取消待处理链接，不打开抽屉', async () => {
    let finish
    const h = harness({ getProcessProgress: () => new Promise(resolve => { finish = resolve }) })
    const pending = h.controller.open({ type: 'application', businessId: 'A' })
    h.controller.cancel()
    finish({ businessId: 'A' })
    await pending
    assert.equal(h.opened.length, 0)
})

test('API 拒绝访问时保留错误，不打开伪造的详情', async () => {
    const failure = new Error('HTTP 403')
    const h = harness({ getProcessProgress: async () => { throw failure } })
    await h.controller.open({ type: 'application', businessId: 'A' })
    assert.deepEqual(h.errors, [failure])
    assert.equal(h.opened.length, 0)
})
