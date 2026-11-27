/**
 * failedDeliveryApi.ts
 * 失败投递（Callback Outbox）管理接口封装
 *
 * 契约依据：V4 Failed Delivery / Callback Outbox 管理 API
 *   GET    /api/admin/failed-deliveries                    分页查询
 *   GET    /api/admin/failed-deliveries/{deliveryId}       详情（lastError 为完整堆栈）
 *   POST   /api/admin/failed-deliveries/{deliveryId}/retry           重试投递
 *   POST   /api/admin/failed-deliveries/{deliveryId}/cancel          取消后续投递
 *
 * 约束：availableActions 由 V4 Outbox 当前状态决定，前端不自行推导动作。
 */

import { createProcessRequest } from './processAxios'

// ══════════════════════════════════════════════════════════════
//  DTO
// ══════════════════════════════════════════════════════════════

export type DeliverySource = 'callback_outbox'
export type DeliveryType = string
export type DeliveryStatus = 'pending' | 'processing' | 'retry_waiting' | 'succeeded' | 'dead_letter' | 'cancelled'
export type DeliveryProcessState = 'running' | 'completed' | 'rejected' | 'terminated' | 'not_active'
export type DeliveryAction = 'retry_delivery' | 'cancel_delivery'

export interface FailedDeliveryDto {
    deliveryId: string
    source: DeliverySource
    sourceId: string
    deliveryType: DeliveryType
    businessId: string
    businessTitle?: string | null
    processInstanceId: string
    processState: DeliveryProcessState
    activityId: string
    target?: string | null
    targetSystem?: string | null
    payloadJson?: string | null
    requestHeaders?: Record<string, string> | null
    status: DeliveryStatus
    attemptCount: number
    nextAttemptAt?: string | null
    lastHttpStatus: number | null
    /** 列表为摘要，详情为完整的最后投递异常 */
    lastError: string | null
    createdAt: string
    updatedAt: string
    completedAt?: string | null
    /** 后端计算，前端只按此渲染按钮 */
    availableActions: DeliveryAction[]
}

export interface FailedDeliveryListDto {
    items: FailedDeliveryDto[]
    total: number
    pageIndex: number
    pageSize: number
}

export interface DeliveryActionResultDto {
    deliveryId: string
    action: DeliveryAction
    status: DeliveryStatus
}

// ══════════════════════════════════════════════════════════════
//  查询参数
// ══════════════════════════════════════════════════════════════

export interface GetFailedDeliveriesParams {
    businessId?: string
    processInstanceId?: string
    source?: string
    status?: string
    deliveryType?: string
    pageIndex?: number
    pageSize?: number
}

// ══════════════════════════════════════════════════════════════
//  接口
// ══════════════════════════════════════════════════════════════

/** GET /api/admin/failed-deliveries — 分页查询失败投递列表 */
export function getFailedDeliveries(params: GetFailedDeliveriesParams = {}) {
    return createProcessRequest<FailedDeliveryListDto>({
        url: '/api/admin/failed-deliveries',
        method: 'GET',
        params,
    })
}

/** GET /api/admin/failed-deliveries/{deliveryId} — 详情（含完整异常堆栈） */
export function getFailedDeliveryDetail(deliveryId: string) {
    return createProcessRequest<FailedDeliveryDto>({
        url: `/api/admin/failed-deliveries/${encodeURIComponent(deliveryId)}`,
        method: 'GET',
    })
}

/** POST /api/admin/failed-deliveries/{deliveryId}/retry — 重试投递（reason 可选） */
export function retryFailedDelivery(deliveryId: string, reason?: string) {
    return createProcessRequest<DeliveryActionResultDto>({
        url: `/api/admin/failed-deliveries/${encodeURIComponent(deliveryId)}/retry`,
        method: 'POST',
        data: { reason: reason || undefined },
    })
}

/** POST /api/admin/failed-deliveries/{deliveryId}/cancel — 永久取消后续投递 */
export function cancelFailedDelivery(deliveryId: string, reason?: string) {
    return createProcessRequest<DeliveryActionResultDto>({
        url: `/api/admin/failed-deliveries/${encodeURIComponent(deliveryId)}/cancel`,
        method: 'POST',
        data: { reason: reason || undefined },
    })
}
