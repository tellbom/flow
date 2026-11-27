// Choices come from the task's bound BPMN, including paths with no assignee slot.
export function workflowBranchGroups(preview) {
    return (preview?.variables || []).filter(variable => !variable.readOnly).map(variable => ({
        variable: variable.name,
        type: variable.type,
        label: `分支选择：${variable.name}`,
        value: variable.missing ? undefined : variable.value,
        options: variable.options?.length ? variable.options : variable.type === 'boolean'
            ? [{ value: true, label: '是', targetNames: [] }, { value: false, label: '否', targetNames: [] }]
            : [],
    }))
}

export function parseBranchInput(value, type) {
    if (value === '') return undefined
    if (type === 'string') return value
    const parsed = JSON.parse(value)
    if (type === 'number' && (typeof parsed !== 'number' || !Number.isFinite(parsed))) throw new Error('请输入有效数字')
    return parsed
}
