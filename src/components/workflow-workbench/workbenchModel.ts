
export const configurationNamespace = 'urn:process-center:configuration:2'
export const bpmnNamespace = 'http://www.omg.org/spec/BPMN/20100524/MODEL'
export const flowableNamespace = 'http://flowable.org/bpmn'
export const workbenchMockCallbackUrl = 'http://127.0.0.1:5012/api/test/workbench-callback'
export const frameworkCallbackFields = [
    { name: 'requestMethod', kind: 'string', value: 'POST' },
    { name: 'requestUrl', kind: 'expression', value: '${frameworkCallbackUrl}' },
    { name: 'requestHeaders', kind: 'string', value: 'Content-Type: application/json' },
    {
        name: 'requestBody',
        kind: 'expression',
        value: '{"processInstanceId":"${execution.processInstanceId}","businessId":"${businessId}","processDefinitionKey":"${processDefinitionKey}"}',
    },
]

export function frameworkCallbackProperties(moddle: any, existingValues: any[] = []) {
    const fields = frameworkCallbackFields.map(({ name, kind, value }) => {
        const field = moddle.create('flowable:Field', { name })
        const body = moddle.create(kind === 'string' ? 'flowable:String' : 'flowable:Expression', { value })
        field.set(kind, body)
        body.$parent = field
        return field
    })
    const extensionElements = moddle.create('bpmn:ExtensionElements', {
        values: [
            ...existingValues.filter(
                (value) => value.$type !== 'flowable:Field' || !frameworkCallbackFields.some((field) => field.name === value.name)
            ),
            ...fields,
        ],
    })
    fields.forEach((field) => (field.$parent = extensionElements))
    return {
        'flowable:type': 'http',
        'flowable:class': undefined,
        'flowable:delegateExpression': undefined,
        'flowable:expression': undefined,
        'flowable:skipExpression': undefined,
        extensionElements,
    }
}

// 内网 HTTP 页面不提供 crypto.randomUUID，getRandomValues 仍可用。
export function newRequestId(): string {
    const bytes = crypto.getRandomValues(new Uint8Array(16))
    bytes[6] = (bytes[6] & 15) | 64
    bytes[8] = (bytes[8] & 63) | 128
    const value = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
    return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`
}

export interface WorkbenchNode {
    taskDefinitionKey: string
    pageCode?: string
    canReassign?: boolean
    restrictToRecommended?: boolean
    rejectTo?: string[]
    inputHints?: Array<{ name: string; description?: string; stage: 'start' | 'complete' }>
    callbackUrl?: string | null
}

export function defaultNode(taskDefinitionKey: string): WorkbenchNode {
    return { taskDefinitionKey }
}

export function directEntryTaskId(
    starts: string[],
    flows: { source: string; target: string; hasCondition: boolean }[],
    userTaskIds: string[]
): string | undefined {
    if (starts.length !== 1) return
    const outgoing = flows.filter((flow) => flow.source === starts[0])
    if (outgoing.length !== 1 || outgoing[0].hasCondition) return
    const { target } = outgoing[0]
    return userTaskIds.includes(target) ? target : undefined
}

export function entryTaskId(xml: string): string | undefined {
    const doc = new DOMParser().parseFromString(xml, 'application/xml')
    const process = doc.getElementsByTagNameNS(bpmnNamespace, 'process')[0]
    return process ? processEntryTaskId(process) : undefined
}

export function processEntryTaskId(process: Element): string | undefined {
    const children = Array.from(process.children).filter((item) => item.namespaceURI === bpmnNamespace)
    return directEntryTaskId(
        children.filter((item) => item.localName === 'startEvent').map((item) => item.id),
        children.filter((item) => item.localName === 'sequenceFlow').map((item) => ({
            source: item.getAttribute('sourceRef') || '',
            target: item.getAttribute('targetRef') || '',
            hasCondition: Array.from(item.children).some((child) => child.namespaceURI === bpmnNamespace && child.localName === 'conditionExpression'),
        })),
        children.filter((item) => item.localName === 'userTask').map((item) => item.id)
    )
}

export function serializePolicies(nodes: WorkbenchNode[], _xml?: string): string {
    const active = nodes
        .map(
            (node) =>
                Object.fromEntries(
                    Object.entries(node).filter(
                        ([, value]) => value !== false && value !== '' && value !== undefined && (!Array.isArray(value) || value.length)
                    )
                ) as unknown as WorkbenchNode
        )
        .filter((node) => Object.keys(node).length > 1)
    return JSON.stringify(active, null, 2)
}

// 与引擎运行时配置分开：只声明 XML 映射，保留导入文件里的命名空间和扩展。
export const flowableModdle = {
    name: 'Flowable',
    uri: flowableNamespace,
    prefix: 'flowable',
    xml: { tagAlias: 'lowerCase' },
    types: [
        {
            name: 'AsyncFlowNode',
            extends: ['bpmn:FlowNode'],
            properties: ['async', 'asyncBefore', 'asyncAfter'].map((name) => ({ name, type: 'Boolean', isAttr: true, default: false })),
        },
        {
            name: 'Assignable',
            extends: ['bpmn:UserTask'],
            properties: ['assignee', 'candidateUsers', 'candidateGroups', 'owner', 'formKey', 'dueDate', 'priority', 'category'].map((name) => ({
                name,
                type: 'String',
                isAttr: true,
            })),
        },
        {
            name: 'MultiInstance',
            extends: ['bpmn:MultiInstanceLoopCharacteristics'],
            properties: ['collection', 'elementVariable'].map((name) => ({ name, type: 'String', isAttr: true })),
        },
        {
            name: 'Service',
            extends: ['bpmn:ServiceTask', 'bpmn:SendTask', 'bpmn:BusinessRuleTask'],
            properties: ['type', 'class', 'delegateExpression', 'expression', 'resultVariableName', 'skipExpression'].map((name) => ({
                name,
                type: 'String',
                isAttr: true,
            })),
        },
        {
            name: 'Field',
            superClass: ['Element'],
            properties: [
                { name: 'name', type: 'String', isAttr: true },
                { name: 'stringValue', type: 'String', isAttr: true },
                { name: 'expression', type: 'Expression' },
                { name: 'string', type: 'flowable:String' },
            ],
        },
        { name: 'String', superClass: ['Element'], properties: [{ name: 'value', type: 'String', isBody: true }] },
        { name: 'Expression', superClass: ['Element'], properties: [{ name: 'value', type: 'String', isBody: true }] },
        { name: 'FailedJobRetryTimeCycle', superClass: ['Element'], properties: [{ name: 'value', type: 'String', isBody: true }] },
        ...['ExecutionListener', 'TaskListener'].map((name) => ({
            name,
            superClass: ['Element'],
            properties: [
                ...['event', 'class', 'delegateExpression', 'expression'].map((name) => ({ name, type: 'String', isAttr: true })),
                { name: 'fields', type: 'Field', isMany: true },
            ],
        })),
    ],
}

export const configurationModdle = {
    name: 'ProcessCenter',
    uri: configurationNamespace,
    prefix: 'pc',
    xml: { tagAlias: 'lowerCase' },
    types: [{ name: 'NodeConfigurations', superClass: ['Element'], properties: [{ name: 'value', type: 'String', isBody: true }] }],
}

export function parseConfiguration(value: unknown): WorkbenchNode[] {
    if (typeof value !== 'string' || !value.trim()) throw new Error('节点 JSON 为空。没有附加节点策略时可填写 []。')
    let nodes
    try {
        nodes = JSON.parse(value)
    } catch {
        throw new Error('节点 JSON 格式有误。请填写有效的 JSON 数组。')
    }
    if (
        !Array.isArray(nodes) ||
        nodes.some((node) => !node || typeof node !== 'object' || Array.isArray(node) || typeof node.taskDefinitionKey !== 'string')
    )
        throw new Error('节点配置必须为数组，每项需要 taskDefinitionKey。')
    if (new Set(nodes.map((node) => node.taskDefinitionKey)).size !== nodes.length) throw new Error('节点配置的 taskDefinitionKey 重复。')
    for (const node of nodes) {
        if (
            node.inputHints != null &&
            (!Array.isArray(node.inputHints) ||
                node.inputHints.some((hint: any) => !hint || typeof hint.name !== 'string' || !['start', 'complete'].includes(hint.stage)))
        )
            throw new Error(`节点 ${node.taskDefinitionKey} 的 inputHints 需要变量名称和 start / complete 阶段。`)
        const keys = ['taskDefinitionKey', 'pageCode', 'canReassign', 'restrictToRecommended', 'rejectTo', 'callbackUrl', 'inputHints']
        if (Object.keys(node).some(key => !keys.includes(key))) throw new Error('节点策略包含旧字段或未知字段。')
        if (node.rejectTo != null && (!Array.isArray(node.rejectTo) || node.rejectTo.some((key: unknown) => typeof key !== 'string')))
            throw new Error('驳回目标须使用 BPMN 节点 ID。')
    }
    return nodes
}

export function newProcessXml(key: string, name: string): string {
    if (!/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(key)) throw new Error('流程标识使用字母或下划线开头，可包含数字、点和连字符。')
    const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    const callbackFields = frameworkCallbackFields
        .map(
            (field) => `<flowable:field name="${field.name}"><flowable:${field.kind}>${escape(field.value)}</flowable:${field.kind}></flowable:field>`
        )
        .join('')
    return `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="${bpmnNamespace}" xmlns:flowable="${flowableNamespace}" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_${key}" targetNamespace="urn:process-center:workbench">
  <bpmn:process id="${key}" name="${escape(name)}" isExecutable="true">
    <bpmn:startEvent id="StartEvent_1" name="开始" />
    <bpmn:userTask id="Task_1" name="发起申请" flowable:assignee="\${starterAssignee}" />
    <bpmn:serviceTask id="Callback_1" name="流程结束回调" flowable:type="http"><bpmn:extensionElements>${callbackFields}</bpmn:extensionElements></bpmn:serviceTask>
    <bpmn:endEvent id="EndEvent_1" name="结束" />
    <bpmn:sequenceFlow id="Flow_1" sourceRef="StartEvent_1" targetRef="Task_1" />
    <bpmn:sequenceFlow id="Flow_2" sourceRef="Task_1" targetRef="Callback_1" />
    <bpmn:sequenceFlow id="Flow_3" sourceRef="Callback_1" targetRef="EndEvent_1" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="Diagram_1"><bpmndi:BPMNPlane id="Plane_1" bpmnElement="${key}">
    <bpmndi:BPMNShape id="StartEvent_1_di" bpmnElement="StartEvent_1"><dc:Bounds x="180" y="180" width="36" height="36" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="Task_1_di" bpmnElement="Task_1"><dc:Bounds x="280" y="158" width="110" height="80" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="Callback_1_di" bpmnElement="Callback_1"><dc:Bounds x="460" y="158" width="110" height="80" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="EndEvent_1_di" bpmnElement="EndEvent_1"><dc:Bounds x="650" y="180" width="36" height="36" /></bpmndi:BPMNShape>
    <bpmndi:BPMNEdge id="Flow_1_di" bpmnElement="Flow_1"><di:waypoint x="216" y="198" /><di:waypoint x="280" y="198" /></bpmndi:BPMNEdge>
    <bpmndi:BPMNEdge id="Flow_2_di" bpmnElement="Flow_2"><di:waypoint x="390" y="198" /><di:waypoint x="460" y="198" /></bpmndi:BPMNEdge>
    <bpmndi:BPMNEdge id="Flow_3_di" bpmnElement="Flow_3"><di:waypoint x="570" y="198" /><di:waypoint x="650" y="198" /></bpmndi:BPMNEdge>
  </bpmndi:BPMNPlane></bpmndi:BPMNDiagram>
</bpmn:definitions>`
}

export function starterNode(key = 'Task_1'): WorkbenchNode {
    return defaultNode(key)
}

export type ProcessTemplateId = 'simple' | 'serial' | 'branch' | 'parallel'

export const processTemplates: ReadonlyArray<{ id: ProcessTemplateId; name: string; description: string; badge: string }> = [
    { id: 'serial', name: '多级串行审批', description: '发起 → 部门初审 → 领导终审 → 结束回调，适合绝大多数日常审批', badge: '推荐' },
    { id: 'branch', name: '条件分支审批', description: '含排他条件网关，按审批变量分流到复审或直接结束', badge: '分流' },
    { id: 'parallel', name: '多人会签审批', description: '发起后多人同时办理会签，全部同意后触发结束回调', badge: '会签' },
    { id: 'simple', name: '空白单步流程', description: '最简「发起申请 → 结束回调」骨架，适合自由拖拽拼装', badge: '极简' },
]

function randomHex4(): string {
    const bytes = crypto.getRandomValues(new Uint8Array(2))
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export function suggestProcessKey(name?: string): string {
    const raw = (name || '').trim()
    const ascii = raw
        .replace(/[^A-Za-z0-9_.-]+/g, '_')
        .replace(/^[^A-Za-z_]+/, '')
        .replace(/[_.-]{2,}/g, '_')
        .replace(/[_.-]+$/, '')
        .toLowerCase()
    const stamp = new Date().toISOString().slice(0, 10).replaceAll('-', '')
    const suffix = randomHex4()
    if (ascii && ascii.length >= 3 && /^[A-Za-z_][A-Za-z0-9_.-]*$/.test(ascii)) {
        return `${ascii}_${suffix}`
    }
    return `proc_${stamp}_${suffix}`
}

function escapeXml(text: string): string {
    return text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function callbackFieldsXml(): string {
    return frameworkCallbackFields
        .map(
            (field) => `<flowable:field name="${field.name}"><flowable:${field.kind}>${escapeXml(field.value)}</flowable:${field.kind}></flowable:field>`
        )
        .join('')
}

export function createTemplateProcess(templateId: ProcessTemplateId, key: string, name: string): { xml: string; nodes: WorkbenchNode[] } {
    if (templateId === 'simple') {
        return { xml: newProcessXml(key, name), nodes: [] }
    }
    if (!/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(key)) {
        throw new Error('流程标识使用字母或下划线开头，可包含数字、点和连字符。')
    }
    const safeName = escapeXml(name || '新流程')
    const cbFields = callbackFieldsXml()

    if (templateId === 'serial') {
        const xml = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="${bpmnNamespace}" xmlns:flowable="${flowableNamespace}" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_${key}" targetNamespace="urn:process-center:workbench">
  <bpmn:process id="${key}" name="${safeName}" isExecutable="true">
    <bpmn:startEvent id="StartEvent_1" name="开始" />
    <bpmn:userTask id="Task_1" name="发起申请" flowable:assignee="\${starterAssignee}" />
    <bpmn:userTask id="Task_Dept" name="部门初审" />
    <bpmn:userTask id="Task_Leader" name="领导终审" />
    <bpmn:serviceTask id="Callback_1" name="流程结束回调" flowable:type="http"><bpmn:extensionElements>${cbFields}</bpmn:extensionElements></bpmn:serviceTask>
    <bpmn:endEvent id="EndEvent_1" name="结束" />
    <bpmn:sequenceFlow id="Flow_1" sourceRef="StartEvent_1" targetRef="Task_1" />
    <bpmn:sequenceFlow id="Flow_2" sourceRef="Task_1" targetRef="Task_Dept" />
    <bpmn:sequenceFlow id="Flow_3" sourceRef="Task_Dept" targetRef="Task_Leader" />
    <bpmn:sequenceFlow id="Flow_4" sourceRef="Task_Leader" targetRef="Callback_1" />
    <bpmn:sequenceFlow id="Flow_5" sourceRef="Callback_1" targetRef="EndEvent_1" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="Diagram_1"><bpmndi:BPMNPlane id="Plane_1" bpmnElement="${key}">
    <bpmndi:BPMNShape id="StartEvent_1_di" bpmnElement="StartEvent_1"><dc:Bounds x="120" y="180" width="36" height="36" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="Task_1_di" bpmnElement="Task_1"><dc:Bounds x="210" y="158" width="110" height="80" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="Task_Dept_di" bpmnElement="Task_Dept"><dc:Bounds x="380" y="158" width="110" height="80" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="Task_Leader_di" bpmnElement="Task_Leader"><dc:Bounds x="550" y="158" width="110" height="80" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="Callback_1_di" bpmnElement="Callback_1"><dc:Bounds x="720" y="158" width="110" height="80" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="EndEvent_1_di" bpmnElement="EndEvent_1"><dc:Bounds x="890" y="180" width="36" height="36" /></bpmndi:BPMNShape>
    <bpmndi:BPMNEdge id="Flow_1_di" bpmnElement="Flow_1"><di:waypoint x="156" y="198" /><di:waypoint x="210" y="198" /></bpmndi:BPMNEdge>
    <bpmndi:BPMNEdge id="Flow_2_di" bpmnElement="Flow_2"><di:waypoint x="320" y="198" /><di:waypoint x="380" y="198" /></bpmndi:BPMNEdge>
    <bpmndi:BPMNEdge id="Flow_3_di" bpmnElement="Flow_3"><di:waypoint x="490" y="198" /><di:waypoint x="550" y="198" /></bpmndi:BPMNEdge>
    <bpmndi:BPMNEdge id="Flow_4_di" bpmnElement="Flow_4"><di:waypoint x="660" y="198" /><di:waypoint x="720" y="198" /></bpmndi:BPMNEdge>
    <bpmndi:BPMNEdge id="Flow_5_di" bpmnElement="Flow_5"><di:waypoint x="830" y="198" /><di:waypoint x="890" y="198" /></bpmndi:BPMNEdge>
  </bpmndi:BPMNPlane></bpmndi:BPMNDiagram>
</bpmn:definitions>`
        return {
            xml,
            nodes: [
                { taskDefinitionKey: 'Task_Dept', rejectTo: ['Task_1'] },
                { taskDefinitionKey: 'Task_Leader', rejectTo: ['Task_1'] },
            ],
        }
    }

    if (templateId === 'branch') {
        const xml = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="${bpmnNamespace}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:flowable="${flowableNamespace}" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_${key}" targetNamespace="urn:process-center:workbench">
  <bpmn:process id="${key}" name="${safeName}" isExecutable="true">
    <bpmn:startEvent id="StartEvent_1" name="开始" />
    <bpmn:userTask id="Task_1" name="发起申请" flowable:assignee="\${starterAssignee}" />
    <bpmn:userTask id="Task_Review" name="初审办理" />
    <bpmn:exclusiveGateway id="Gateway_1" name="是否需要复审" default="Flow_DirectEnd" />
    <bpmn:userTask id="Task_Final" name="领导复审" />
    <bpmn:serviceTask id="Callback_1" name="流程结束回调" flowable:type="http"><bpmn:extensionElements>${cbFields}</bpmn:extensionElements></bpmn:serviceTask>
    <bpmn:endEvent id="EndEvent_1" name="结束" />
    <bpmn:sequenceFlow id="Flow_1" sourceRef="StartEvent_1" targetRef="Task_1" />
    <bpmn:sequenceFlow id="Flow_2" sourceRef="Task_1" targetRef="Task_Review" />
    <bpmn:sequenceFlow id="Flow_3" sourceRef="Task_Review" targetRef="Gateway_1" />
    <bpmn:sequenceFlow id="Flow_NeedFinal" name="需要复审" sourceRef="Gateway_1" targetRef="Task_Final"><bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">\${needFinal == true}</bpmn:conditionExpression></bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="Flow_DirectEnd" name="直接办结" sourceRef="Gateway_1" targetRef="Callback_1" />
    <bpmn:sequenceFlow id="Flow_4" sourceRef="Task_Final" targetRef="Callback_1" />
    <bpmn:sequenceFlow id="Flow_5" sourceRef="Callback_1" targetRef="EndEvent_1" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="Diagram_1"><bpmndi:BPMNPlane id="Plane_1" bpmnElement="${key}">
    <bpmndi:BPMNShape id="StartEvent_1_di" bpmnElement="StartEvent_1"><dc:Bounds x="110" y="180" width="36" height="36" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="Task_1_di" bpmnElement="Task_1"><dc:Bounds x="195" y="158" width="110" height="80" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="Task_Review_di" bpmnElement="Task_Review"><dc:Bounds x="360" y="158" width="110" height="80" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="Gateway_1_di" bpmnElement="Gateway_1" isMarkerVisible="true"><dc:Bounds x="525" y="173" width="50" height="50" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="Task_Final_di" bpmnElement="Task_Final"><dc:Bounds x="640" y="88" width="110" height="80" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="Callback_1_di" bpmnElement="Callback_1"><dc:Bounds x="815" y="158" width="110" height="80" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="EndEvent_1_di" bpmnElement="EndEvent_1"><dc:Bounds x="980" y="180" width="36" height="36" /></bpmndi:BPMNShape>
    <bpmndi:BPMNEdge id="Flow_1_di" bpmnElement="Flow_1"><di:waypoint x="146" y="198" /><di:waypoint x="195" y="198" /></bpmndi:BPMNEdge>
    <bpmndi:BPMNEdge id="Flow_2_di" bpmnElement="Flow_2"><di:waypoint x="305" y="198" /><di:waypoint x="360" y="198" /></bpmndi:BPMNEdge>
    <bpmndi:BPMNEdge id="Flow_3_di" bpmnElement="Flow_3"><di:waypoint x="470" y="198" /><di:waypoint x="525" y="198" /></bpmndi:BPMNEdge>
    <bpmndi:BPMNEdge id="Flow_NeedFinal_di" bpmnElement="Flow_NeedFinal"><di:waypoint x="550" y="173" /><di:waypoint x="550" y="128" /><di:waypoint x="640" y="128" /></bpmndi:BPMNEdge>
    <bpmndi:BPMNEdge id="Flow_DirectEnd_di" bpmnElement="Flow_DirectEnd"><di:waypoint x="575" y="198" /><di:waypoint x="815" y="198" /></bpmndi:BPMNEdge>
    <bpmndi:BPMNEdge id="Flow_4_di" bpmnElement="Flow_4"><di:waypoint x="750" y="128" /><di:waypoint x="870" y="128" /><di:waypoint x="870" y="158" /></bpmndi:BPMNEdge>
    <bpmndi:BPMNEdge id="Flow_5_di" bpmnElement="Flow_5"><di:waypoint x="925" y="198" /><di:waypoint x="980" y="198" /></bpmndi:BPMNEdge>
  </bpmndi:BPMNPlane></bpmndi:BPMNDiagram>
</bpmn:definitions>`
        return {
            xml,
            nodes: [
                { taskDefinitionKey: 'Task_Review', rejectTo: ['Task_1'] },
                { taskDefinitionKey: 'Task_Final', rejectTo: ['Task_1'] },
            ],
        }
    }

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="${bpmnNamespace}" xmlns:flowable="${flowableNamespace}" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_${key}" targetNamespace="urn:process-center:workbench">
  <bpmn:process id="${key}" name="${safeName}" isExecutable="true">
    <bpmn:startEvent id="StartEvent_1" name="开始" />
    <bpmn:userTask id="Task_1" name="发起申请" flowable:assignee="\${starterAssignee}" />
    <bpmn:userTask id="Task_Countersign" name="多人会签">
      <bpmn:multiInstanceLoopCharacteristics isSequential="false" />
    </bpmn:userTask>
    <bpmn:serviceTask id="Callback_1" name="流程结束回调" flowable:type="http"><bpmn:extensionElements>${cbFields}</bpmn:extensionElements></bpmn:serviceTask>
    <bpmn:endEvent id="EndEvent_1" name="结束" />
    <bpmn:sequenceFlow id="Flow_1" sourceRef="StartEvent_1" targetRef="Task_1" />
    <bpmn:sequenceFlow id="Flow_2" sourceRef="Task_1" targetRef="Task_Countersign" />
    <bpmn:sequenceFlow id="Flow_3" sourceRef="Task_Countersign" targetRef="Callback_1" />
    <bpmn:sequenceFlow id="Flow_4" sourceRef="Callback_1" targetRef="EndEvent_1" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="Diagram_1"><bpmndi:BPMNPlane id="Plane_1" bpmnElement="${key}">
    <bpmndi:BPMNShape id="StartEvent_1_di" bpmnElement="StartEvent_1"><dc:Bounds x="150" y="180" width="36" height="36" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="Task_1_di" bpmnElement="Task_1"><dc:Bounds x="245" y="158" width="110" height="80" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="Task_Countersign_di" bpmnElement="Task_Countersign"><dc:Bounds x="420" y="158" width="110" height="80" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="Callback_1_di" bpmnElement="Callback_1"><dc:Bounds x="595" y="158" width="110" height="80" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="EndEvent_1_di" bpmnElement="EndEvent_1"><dc:Bounds x="770" y="180" width="36" height="36" /></bpmndi:BPMNShape>
    <bpmndi:BPMNEdge id="Flow_1_di" bpmnElement="Flow_1"><di:waypoint x="186" y="198" /><di:waypoint x="245" y="198" /></bpmndi:BPMNEdge>
    <bpmndi:BPMNEdge id="Flow_2_di" bpmnElement="Flow_2"><di:waypoint x="355" y="198" /><di:waypoint x="420" y="198" /></bpmndi:BPMNEdge>
    <bpmndi:BPMNEdge id="Flow_3_di" bpmnElement="Flow_3"><di:waypoint x="530" y="198" /><di:waypoint x="595" y="198" /></bpmndi:BPMNEdge>
    <bpmndi:BPMNEdge id="Flow_4_di" bpmnElement="Flow_4"><di:waypoint x="705" y="198" /><di:waypoint x="770" y="198" /></bpmndi:BPMNEdge>
  </bpmndi:BPMNPlane></bpmndi:BPMNDiagram>
</bpmn:definitions>`
    return {
        xml,
        nodes: [{ taskDefinitionKey: 'Task_Countersign', rejectTo: ['Task_1'] }],
    }
}

export function buildApiSnippets(
    processKey: string,
    tasks: Array<{ id: string; name: string; isStarter?: boolean }>
): { startJson: string; completeJson: string; startCurl: string } {
    const key = processKey || 'sample_process'
    const starter = tasks.find((t) => t.isStarter) || tasks[0]
    const nextTask = tasks.find((t) => !t.isStarter && t.id !== starter?.id) || tasks[1]
    const nodeAssignments = Object.fromEntries(
        tasks
            .filter((t) => !t.isStarter)
            .slice(0, 3)
            .map((t, index) => [
                t.id,
                {
                    candidates: [`EMP_00${index + 1}`],
                    defaultUsers: [`EMP_00${index + 1}`],
                },
            ])
    )
    const startPayload = {
        businessType: key,
        businessId: 'BIZ_DEMO_001',
        businessTitle: '示例业务单据',
        nodeAssignments,
        businessVariables: {},
        callback: {
            url: 'http://biz-service/api/wf/callback',
            timeoutSeconds: 30,
        },
    }
    const completePayload = {
        businessId: 'BIZ_DEMO_001',
        taskId: '<当前待办 taskId>',
        employeeId: 'EMP_001',
        action: 1,
        comment: '同意',
        nextAssignees: nextTask ? { [nextTask.id]: ['EMP_002'] } : {},
        businessVariables: {},
    }
    const startJson = JSON.stringify(startPayload, null, 2)
    const completeJson = JSON.stringify(completePayload, null, 2)
    const startCurl = `curl -X POST http://localhost:5012/api/processes/start \\\n  -H "Content-Type: application/json" \\\n  -H "X-User-Id: EMP_START" \\\n  -d '${JSON.stringify(startPayload)}'`
    return { startJson, completeJson, startCurl }
}
