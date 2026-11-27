<template>
    <DashboardHome />
</template>

<script setup lang="ts">
import DashboardHome from './components/DashboardHome.vue'

// 旧图表组件保留类型兼容，首页不再挂载它们或执行统计、审计请求。
export interface StatusCounts {
    running: number
    completed: number
    terminated: number
    callback_failed: number
}
export interface ActivityEntry {
    id: number
    action: string
    operatorId: string
    businessId: string
    nodeSemantic: string
    operatedAt: string
    slotLabel?: string
    rejectReason?: string
}
export interface DailyAuditPoint {
    d: string
    approve: number
    reject: number
    reassign: number
}
</script>
