import { createProcessRequest } from './processAxios'
export interface WorkflowAssignment {
    nodeId: string
    label: string
    mode: 'single' | 'multiple'
    restrictToRecommended: boolean
    candidates: string[]
    defaultUsers: string[]
}

export interface WorkbenchNextStep {
    resolved: boolean
    manualConfigurationRequired?: boolean
    message: string
    variables: Array<{
        name: string
        type: string
        missing: boolean
        readOnly?: boolean
        value?: unknown
        options?: Array<{ value: unknown; label: string; targetNames: string[] }>
    }>
    nextNodes: Array<{ id: string; name: string; nodeType?: string }>
    assignments: WorkflowAssignment[]
    requiresPresetAssignees: boolean
    flowIds: string[]
}

export function previewWorkbenchNextStep(
    processInstanceId: string,
    businessId: string,
    taskId: string,
    businessVariables: Record<string, unknown>,
    employeeId?: string
) {
    return createProcessRequest<WorkbenchNextStep>(
        {
            url: `/api/flowable/workbench/instances/${encodeURIComponent(processInstanceId)}/next-step`,
            method: 'POST',
            data: {
                businessId,
                taskId,
                businessVariables,
                ...(employeeId ? { employeeId } : {}),
            },
        },
        { showErrorMessage: false }
    )
}

export interface WorkbenchIssue {
    severity: 'error' | 'warning'
    code: string
    elementId: string
    field: string
    message: string
}
export interface WorkbenchArtifact {
    valid: boolean
    processDefinitionKey: string
    processDefinitionName: string
    bpmnXml: string
    nodeConfigJson: string
    issues: WorkbenchIssue[]
}
export interface WorkbenchDefinition {
    id: string
    key: string
    name: string
    version: number
    deploymentId: string
    resourceName: string
}

export interface WorkbenchReadiness {
    definition: WorkbenchDefinition | null
    canStart: boolean
    checks: Array<{ code: string; label: string; passed: boolean; detail: string; action: string }>
}

export function getWorkbenchReadiness(key: string) {
    return createProcessRequest<WorkbenchReadiness>(
        { url: `/api/flowable/workbench/definitions/${encodeURIComponent(key)}/readiness`, method: 'GET' },
        { showErrorMessage: false }
    )
}

export function getWorkbenchDefinitions(keyword: string, pageIndex: number, pageSize = 20) {
    return createProcessRequest<{ items: WorkbenchDefinition[]; total: number }>({
        url: '/api/flowable/workbench/definitions',
        method: 'GET',
        params: { keyword, pageIndex, pageSize },
    })
}
export async function getWorkbenchArtifact(key: string, version?: number) {
    const artifact = await createProcessRequest<{
        definition: WorkbenchDefinition
        bpmnXml: string
        nodeConfigJson: string
        assignmentNodes: WorkflowAssignment[]
    }>({
        url: `/api/flowable/workbench/definitions/${encodeURIComponent(key)}/artifact`,
        method: 'GET',
        params: { version },
    })
    requireNodeConfig(artifact, '流程定义回读')
    if (!artifact.definition?.id || typeof artifact.bpmnXml !== 'string' || !artifact.bpmnXml.trim())
        throw new Error('流程定义回读接口缺少定义信息或 BPMN。')
    return artifact
}
export async function compileWorkbenchArtifact(bpmnXml: string, nodeConfigJson: string) {
    const result = await createProcessRequest<WorkbenchArtifact>({
        url: '/api/flowable/workbench/compile',
        method: 'POST',
        data: { bpmnXml, nodeConfigJson },
    })
    requireNodeConfig(result, '校验流程')
    if (typeof result.valid !== 'boolean' || !Array.isArray(result.issues)) throw new Error('校验流程接口缺少校验结果。')
    if (result.valid && (!result.processDefinitionKey || typeof result.bpmnXml !== 'string' || !result.bpmnXml.trim()))
        throw new Error('校验流程接口缺少流程标识或 BPMN。')
    return result
}

function requireNodeConfig(result: unknown, operation: string) {
    if (result && typeof result === 'object') {
        if ('nodeConfigJson' in result && typeof result.nodeConfigJson === 'string' && result.nodeConfigJson.trim()) return
        if ('slotConfigJson' in result) {
            throw new Error(`${operation}失败。当前流程中心仍返回旧接口字段 slotConfigJson，请连接支持 nodeConfigJson 的新版流程中心。`)
        }
    }
    throw new Error(`${operation}接口缺少有效的节点策略 JSON（nodeConfigJson）。`)
}
