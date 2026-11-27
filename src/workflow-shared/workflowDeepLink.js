const workflowComponents = {
    todo: 'todo/MyTodo.vue',
    application: 'todo/MyApplication.vue',
}

export const workflowLinkStorageKey = 'workflowDeepLink'

export class WorkflowLinkError extends Error {
    constructor(message) {
        super(message)
        this.name = 'WorkflowLinkError'
    }
}

const queryText = (value) => {
    const text = Array.isArray(value) ? value[0] : value
    return typeof text === 'string' ? text.trim() : ''
}

export function readWorkflowLink(query = {}, defaultType = '') {
    const businessId = queryText(query.businessId) || queryText(query.bussineId)
    const taskId = queryText(query.taskId)
    const processInstanceId = queryText(query.processInstanceId)
    const type = queryText(query.type) || defaultType
    // On generic routes, a business filter alone is not an entry request.
    if (!type) return null
    if (!defaultType && !businessId && !taskId && !Object.hasOwn(workflowComponents, type)) return null
    if (!businessId && !taskId && !queryText(query.type)) return null
    if (!Object.hasOwn(workflowComponents, type)) throw new WorkflowLinkError('链接 type 必须为 todo 或 application。')
    if (!businessId && (type === 'application' || !taskId)) throw new WorkflowLinkError('链接缺少 businessId。')
    return {
        type,
        ...(businessId ? { businessId } : {}),
        ...(type === 'todo' && taskId ? { taskId } : {}),
        ...(type === 'application' && processInstanceId ? { processInstanceId } : {}),
    }
}

export function getWorkflowRouteQuery(route) {
    if (typeof route.params?.to === 'string') {
        try {
            return JSON.parse(route.params.to).query || {}
        } catch {
            return route.query || {}
        }
    }
    return route.query || {}
}

export function findWorkflowMenuTarget(routes, link) {
    for (const route of routes) {
        const component = typeof route.component === 'string' ? route.component : ''
        if (component.endsWith('/' + workflowComponents[link.type]) || component === workflowComponents[link.type]) {
            return { path: route.path, query: { ...link } }
        }
        const target = route.children?.length && findWorkflowMenuTarget(route.children, link)
        if (target) return target
    }
    return null
}

// Only the workflow identifiers survive SSO; arbitrary redirect URLs and tokens are never stored here.
export function saveWorkflowLink(storage, link) {
    if (link) storage.setItem(workflowLinkStorageKey, JSON.stringify(link))
}

export function takeWorkflowLink(storage) {
    const saved = storage.getItem(workflowLinkStorageKey)
    storage.removeItem(workflowLinkStorageKey)
    if (!saved) return null
    try {
        return readWorkflowLink(JSON.parse(saved))
    } catch {
        return null
    }
}

export function createWorkflowLinkOpener({ getPendingTasks, getProcessProgress, getEmployeeId, openTodo, openApplication, onError }) {
    let version = 0
    return {
        cancel() {
            version++
        },
        async open(query, defaultType) {
            const requestVersion = ++version
            try {
                const link = readWorkflowLink(query, defaultType)
                if (!link) return
                if (link.type === 'todo') {
                    const employeeId = getEmployeeId()
                    if (!employeeId) throw new WorkflowLinkError('请先登录后查看待办。')
                    const result = await getPendingTasks({
                        employeeId,
                        businessId: link.businessId,
                        taskId: link.taskId,
                        pageIndex: 1,
                        pageSize: 2,
                    })
                    if (requestVersion !== version) return
                    const matches = (result.items || []).filter(
                        (task) => (!link.businessId || task.businessId === link.businessId) && (!link.taskId || task.taskId === link.taskId)
                    )
                    if (!matches.length) throw new WorkflowLinkError('未找到当前用户的对应待办，任务可能已处理或不属于您。')
                    // 已指定 taskId 时上面已精确到单条，total 不参与判断（旧后端 total 未按 taskId 过滤）
                    if (matches.length !== 1 || (!link.taskId && result.total > 1)) {
                        throw new WorkflowLinkError('该业务存在多个待办，请在链接中指定 taskId。')
                    }
                    await openTodo(matches[0])
                } else {
                    const progress = link.processInstanceId
                        ? await getProcessProgress(link.businessId, link.processInstanceId)
                        : await getProcessProgress(link.businessId)
                    if (requestVersion !== version) return
                    if (!progress || progress.businessId !== link.businessId) throw new WorkflowLinkError('未找到对应申请记录。')
                    if (link.processInstanceId && progress.processInstanceId !== link.processInstanceId)
                        throw new WorkflowLinkError('返回的审批轮次与所选申请不一致，请刷新后重试。')
                    await openApplication(progress)
                }
            } catch (error) {
                if (requestVersion === version) onError(error)
            }
        },
    }
}
