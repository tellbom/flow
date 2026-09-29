import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { transformSync } from 'esbuild'
import { createMemoryHistory, createRouter } from 'vue-router'
import { readWorkflowLink, findWorkflowMenuTarget, getWorkflowRouteQuery } from '../../src/workflow-shared/workflowDeepLink.js'

function createEntryRouter() {
    const source = readFileSync(new URL('../../src/router/static/adminBase.ts', import.meta.url), 'utf8')
    const module = { exports: {} }
    new Function('module', 'exports', transformSync(source, { loader: 'ts', format: 'cjs' }).code)(module, module.exports)
    const route = module.exports.default
    // Keep the production redirects; only replace lazy UI components for this non-browser router.
    route.component = { render: () => null }
    route.children.find(child => child.name === 'adminMainLoading').component = { render: () => null }
    return createRouter({ history: createMemoryHistory(), routes: [route] })
}

test('实际 /flow 和 /flow/open 入口重定向保留业务定位，权限初始化后打开授权菜单', async () => {
    for (const entry of ['/flow', '/flow/open']) {
        const router = createEntryRouter()
        await router.push(`${entry}?bussineId=A%2F%E7%94%B2&type=todo&taskId=T1`)
        assert.equal(router.currentRoute.value.name, 'adminMainLoading')
        const link = readWorkflowLink(getWorkflowRouteQuery(router.currentRoute.value))
        assert.deepEqual(link, { type: 'todo', businessId: 'A/甲', taskId: 'T1' })
        const menu = { path: '/flow/custom-todo', component: 'todo/MyTodo.vue' }
        assert.equal(findWorkflowMenuTarget([], link), null)
        router.addRoute('admin', { path: 'custom-todo', component: { render: () => null } })
        await router.replace(findWorkflowMenuTarget([menu], link))
        assert.equal(router.currentRoute.value.path, menu.path)
        assert.deepEqual({ ...router.currentRoute.value.query }, link)
    }
})

test('已有动态菜单刷新时 loading/:to 保留原业务链接及申请类型', async () => {
    const router = createEntryRouter()
    const query = { businessId: 'B', type: 'application' }
    await router.push({ name: 'adminMainLoading', params: { to: JSON.stringify({ path: '/flow/my-history', query }) } })
    assert.deepEqual(readWorkflowLink(getWorkflowRouteQuery(router.currentRoute.value)), { type: 'application', businessId: 'B' })
})
