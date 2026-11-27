export interface VariableInput {
    name: string
    value: string
}

// 值只按用户输入的 JSON 读取；不执行表达式，不猜测布尔值、数字或分支。
export function readVariables(rows: VariableInput[]): Record<string, unknown> {
    const values: Record<string, unknown> = Object.create(null)
    for (const row of rows) {
        if (!row.name && !row.value) continue
        if (!row.name || row.name !== row.name.trim()) throw new Error('变量名称不能为空或包含首尾空格。')
        if (Object.hasOwn(values, row.name)) throw new Error(`变量 ${row.name} 重复。`)
        try {
            values[row.name] = JSON.parse(row.value)
        } catch {
            throw new Error(`变量 ${row.name} 的值不是有效 JSON；文本请使用双引号。`)
        }
    }
    return values
}

export function readPeople(text: string): string[] {
    return [...new Set(text.split(/[,，\s]+/).filter(Boolean))]
}

export function objectJson(text: string): Record<string, any> {
    const value = JSON.parse(text)
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('请求必须为 JSON 对象。')
    return value
}
