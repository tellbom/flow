// 日期选择器按本地自然日包含结束日，再转换为后端约定的 UTC。
export function processDateRange(range) {
    if (!range?.[0] || !range?.[1]) return {}
    const start = new Date(`${range[0]}T00:00:00`)
    const end = new Date(`${range[1]}T23:59:59.999`)
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return {}
    return { createdTimeFrom: start.toISOString(), createdTimeTo: end.toISOString() }
}
