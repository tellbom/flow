import { formatWorkflowUser } from './workflowUtils.js'

export function getApprovalRecordOperator(record) {
    return formatWorkflowUser(record?.operatorId, record?.operatorName)
}

export function buildAuditHistoryMap(items) {
    const map = {}
    ;(items ?? []).forEach((item) => {
        if (item?.taskId) map[item.taskId] = item
    })
    return map
}

export function buildApplicationHistoryNodes(auditHistory) {
    const roundCounter = new Map()
    const taskRounds = new Map()

    return (auditHistory ?? []).map((record, index) => {
        const nodeId = record.taskDefinitionKey
        const taskKey = `${nodeId}:${record.taskId}`
        if (!taskRounds.has(taskKey)) {
            const round = (roundCounter.get(nodeId) ?? 0) + 1
            roundCounter.set(nodeId, round)
            taskRounds.set(taskKey, round)
        }

        return {
            nodeKey: record.action === 'reassign' ? `${record.taskId}:reassign:${index}` : record.taskId,
            taskId: record.taskId,
            action: record.action,
            nodeId,
            nodeName: record.nodeName ?? nodeId,
            nodeSemantic: record.nodeSemantic ?? '',
            operator: record.operatorId ?? '',
            operatorName: record.operatorName ?? null,
            completedAt: record.operatedAt ?? null,
            approveComment: record.comment ?? null,
            pageCode: record.pageCode ?? null,
            slotSelections: record.slotSelections ?? [],
            outcome: { approve: 'approved', reject: 'rejected_return', reassign: 'reassigned' }[record.action] ?? '',
            round: taskRounds.get(taskKey),
        }
    })
}
