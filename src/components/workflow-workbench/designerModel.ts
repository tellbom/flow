export const nodeTypes = {
    start: { type: 'bpmn:StartEvent', label: '开始事件', icon: 'bpmn-icon-start-event-none' },
    user: { type: 'bpmn:UserTask', label: '人工审批', icon: 'bpmn-icon-user-task' },
    exclusive: { type: 'bpmn:ExclusiveGateway', label: '条件分支', icon: 'bpmn-icon-gateway-xor' },
    parallel: { type: 'bpmn:ParallelGateway', label: '并行网关', icon: 'bpmn-icon-gateway-parallel' },
    end: { type: 'bpmn:EndEvent', label: '结束事件', icon: 'bpmn-icon-end-event-none' },
    callback: { type: 'bpmn:ServiceTask', label: '结束回调', icon: 'bpmn-icon-service-task' },
} as const

export type NodeKind = keyof typeof nodeTypes
export type TaskMode = 'single' | 'sequential' | 'all' | 'any' | 'custom'

export interface ElementLink {
    id: string
    name: string
    type: string
}

export interface BranchLink extends ElementLink {
    condition: string
    isDefault: boolean
    target: ElementLink
}

export interface DesignerSelection extends ElementLink {
    parentId: string
    mode: TaskMode
    isStarter: boolean
    automaticBinding: boolean
    assignee: string
    collection: string
    elementVariable: string
    completion: string
    condition: string
    isDefault: boolean
    source?: ElementLink
    target?: ElementLink
    outgoing: BranchLink[]
    incomingCount: number
    serviceType: string
    implementation: string
}

export type DesignerPatch = Partial<
    Pick<DesignerSelection, 'name' | 'mode' | 'assignee' | 'collection' | 'elementVariable' | 'completion' | 'condition' | 'isDefault'>
>

export function elementName(element: ElementLink) {
    return (
        element.name ||
        Object.values(nodeTypes).find((node) => node.type === element.type)?.label ||
        (element.type === 'bpmn:SequenceFlow' ? '连线' : element.id)
    )
}

export function placementFor(selection: DesignerSelection | null): 'insert' | 'branch' | 'append' | 'place' {
    if (selection?.type === 'bpmn:SequenceFlow') return 'insert'
    if (selection?.type === 'bpmn:ExclusiveGateway' || selection?.type === 'bpmn:ParallelGateway') return 'branch'
    if (
        selection &&
        !selection.outgoing.length &&
        ['bpmn:StartEvent', 'bpmn:UserTask', 'bpmn:ServiceTask', 'bpmn:Task', 'bpmn:SubProcess'].includes(selection.type)
    )
        return 'append'
    return 'place'
}

export interface BranchRule {
    field: string
    operator: string
    type: 'boolean' | 'number' | 'text'
    value: string
}

export function readBranchRule(expression: string): BranchRule | null {
    const match = /^\$\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*(==|!=|>=|<=|>|<)\s*(true|false|-?\d+(?:\.\d+)?|'[^'\\\r\n]*'|"[^"\\\r\n]*")\s*\}$/.exec(
        expression
    )
    if (!match) return null
    const [, field, operator, literal] = match
    const type = literal === 'true' || literal === 'false' ? 'boolean' : /^[-\d]/.test(literal) ? 'number' : 'text'
    if (type !== 'number' && operator !== '==' && operator !== '!=') return null
    return { field, operator, type, value: type === 'text' ? literal.slice(1, -1) : literal }
}

export function buildBranchRule(rule: BranchRule): string {
    const field = rule.field.trim()
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(field)) throw new Error('填写有效的流程变量名，例如 amount。')
    const operators = rule.type === 'number' ? ['==', '!=', '>=', '<=', '>', '<'] : ['==', '!=']
    if (!operators.includes(rule.operator)) throw new Error('请选择适用的比较方式。')
    let literal = rule.value
    if (rule.type === 'boolean' && !['true', 'false'].includes(literal)) throw new Error('请选择是或否。')
    if (rule.type === 'number') {
        literal = literal.trim()
        if (!/^-?\d+(?:\.\d+)?$/.test(literal)) throw new Error('填写有效的数字。')
    }
    if (rule.type === 'text') {
        if (/[\\\r\n]/.test(literal) || (literal.includes("'") && literal.includes('"'))) {
            throw new Error('此文本需要使用表达式编辑。')
        }
        const quote = literal.includes("'") ? '"' : "'"
        literal = quote + literal + quote
    }
    return '${' + field + ' ' + rule.operator + ' ' + literal + '}'
}
