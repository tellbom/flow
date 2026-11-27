import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { parse, compileScript } from '@vue/compiler-sfc'
import { transformSync } from 'esbuild'
import * as Vue from 'vue'
import * as links from '../../src/workflow-shared/workflowDeepLink.js'
import * as history from '../../src/workflow-shared/approvalHistory.js'
import * as workflowUtils from '../../src/workflow-shared/workflowUtils.js'
import * as processFilters from '../../src/workflow-shared/processFilters.js'

// Mount the real page setup with Vue lifecycle/watchers. Only UI children and external APIs are doubled.
const require = createRequire(import.meta.url)
function mountPage(name, query, api) {
    const route = Vue.reactive({ query })
    const warnings = []
    const filename = new URL(`../../src/views/backend/todo/${name}.vue`, import.meta.url)
    const { descriptor } = parse(readFileSync(filename, 'utf8'))
    const compiled = compileScript(descriptor, { id: 'workflow-link-test' }).content
    const code = transformSync(compiled, { format: 'cjs', loader: 'js' }).code
    const module = { exports: {} }
    const dependencies = {
        vue: Vue,
        'vue-router': { useRoute: () => route },
        'element-plus': { ElMessage: { warning: text => warnings.push(text) }, ElMessageBox: {} },
        '/@/stores/adminInfo': { useAdminInfo: () => ({ userid: 'EMP_1' }) },
        '/@/api/workflow/processApi': api,
        '/@/workflow-shared/workflowDeepLink.js': links,
        '/@/workflow-shared/approvalHistory.js': history,
        '/@/workflow-shared/workflowUtils.js': workflowUtils,
        '/@/workflow-shared/processFilters.js': processFilters,
        '/@/components/todo/workflowConstants': { businessTypeMap: {}, priorityMap: {} },
        '@element-plus/icons-vue': {},
    }
    new Function('require', 'module', 'exports', code)(specifier => {
        if (specifier in dependencies) return dependencies[specifier]
        if (specifier.endsWith('.vue')) return { default: { render: () => null } }
        return require(specifier)
    }, module, module.exports)
    const component = module.exports.default
    component.render = () => null
    const renderer = Vue.createRenderer({
        createComment: text => ({ text }), createText: text => ({ text }),
        createElement: type => ({ type }), insert() {}, remove() {},
        setText() {}, setElementText() {}, parentNode: () => null,
        nextSibling: () => null, patchProp() {},
    })
    const app = renderer.createApp(component)
    const instance = app.mount({})
    return { state: instance.$.setupState, route, app, warnings }
}

async function flush() {
    for (let i = 0; i < 6; i++) { await Promise.resolve(); await Vue.nextTick() }
}

test('真实待办页初次挂载自动打开 taskId 指定的任务，并保留选人/表单契约', async () => {
    const row = { businessId: 'A', taskId: 'T1', pageUrl: 'https://forms.example/approve',
        assignmentCandidates: ['EMP_2'], restrictToRecommended: true }
    const page = mountPage('MyTodo', { businessId: 'A', taskId: 'T1', type: 'todo' }, {
        getPendingTasks: async () => ({ items: [row], total: 1 }),
        getFlowRender: async () => ({ businessId: 'A', completedRecords: [] }),
    })
    try {
        await flush()
        assert.equal(page.state.drawerVisible, true)
        assert.equal(page.state.currentTask.taskId, 'T1')
        assert.equal(page.state.currentTask.pageUrl, 'https://forms.example/approve')
        assert.equal(page.state.currentTask.restrictToRecommended, true)
        assert.deepEqual(page.state.currentTask.assignmentCandidates, ['EMP_2'])
        assert.equal(page.state.currentFlowData.businessId, 'A')
    } finally { page.app.unmount() }
})

test('真实申请页列表为空时仍打开指定业务的历史，URL 变化后切换到新申请', async () => {
    const progress = id => ({ businessId: id, createdBy: 'OTHER', status: 'completed', currentNodes: [],
        auditHistory: [{ taskId: `${id}-H1`, taskDefinitionKey: 'review', action: 'reject', operatorId: 'EMP_2', rejectTargetNodeKey: 'start', operatedAt: '2026-09-29T01:00:00Z' },
            { taskId: `${id}-H2`, taskDefinitionKey: 'review', action: 'approve', operatorId: 'EMP_3', operatedAt: '2026-09-29T02:00:00Z' }] })
    const page = mountPage('MyApplication', { businessId: 'A', type: 'application' }, {
        getProcessList: async () => ({ items: [], total: 0 }),
        getProcessProgress: async id => progress(id),
        getFlowRender: async id => ({ businessId: id }),
    })
    try {
        await flush()
        assert.equal(page.state.drawerVisible, true)
        assert.equal(page.state.appList.length, 0)
        assert.equal(page.state.currentAppInfo.businessId, 'A')
        assert.deepEqual(page.state.currentNodes.map(node => node.operator), ['EMP_2', 'EMP_3'])
        assert.deepEqual(page.state.currentNodes.map(node => node.nodeKey), ['A-H1', 'A-H2'])
        page.route.query = { businessId: 'B', type: 'application' }
        await flush()
        assert.equal(page.state.currentAppInfo.businessId, 'B')
        assert.equal(page.state.currentFlowData.businessId, 'B')
        assert.deepEqual(page.state.currentNodes.map(node => node.nodeKey), ['B-H1', 'B-H2'])
    } finally { page.app.unmount() }
})

test('真实待办页只提供 businessId 且匹配多个任务时显示提示，抽屉保持关闭', async () => {
    const page = mountPage('MyTodo', { bussineId: 'A', type: 'todo' }, {
        getPendingTasks: async () => ({ items: [{ businessId: 'A', taskId: 'T1' }, { businessId: 'A', taskId: 'T2' }], total: 2 }),
        getFlowRender: async () => { throw new Error('No task should be opened') },
    })
    try {
        await flush()
        assert.equal(page.state.drawerVisible, false)
        assert.match(page.warnings[0], /taskId/)
    } finally { page.app.unmount() }
})
