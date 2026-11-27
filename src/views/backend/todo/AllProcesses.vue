<template>
    <div class="all-processes-page">
        <header class="page-heading">
            <div>
                <h1>全部流程</h1>
                <p>查看全部审批轮次，执行流程收回、任务转派及投递运维。</p>
            </div>
            <el-button :icon="Refresh" :loading="loading" @click="resetPages">刷新</el-button>
        </header>

        <el-form class="filter-panel" :inline="true" :model="filters" @submit.prevent="resetPages">
            <el-form-item label="业务 ID">
                <el-input v-model="filters.businessId" placeholder="输入完整业务 ID" clearable @keyup.enter="resetPages" />
            </el-form-item>
            <el-form-item label="业务类型">
                <el-select v-model="filters.businessType" filterable allow-create default-first-option clearable placeholder="全部业务类型">
                    <el-option v-for="(item, key) in businessTypeMap" :key="key" :label="item.label" :value="key" />
                </el-select>
            </el-form-item>
            <el-form-item label="流程状态">
                <el-select v-model="filters.status" clearable placeholder="全部状态">
                    <el-option v-for="status in statuses" :key="status.value" :label="status.label" :value="status.value" />
                </el-select>
            </el-form-item>
            <el-form-item label="发起人">
                <el-input v-model="filters.createdBy" clearable placeholder="输入发起人工号" @keyup.enter="resetPages" />
            </el-form-item>
            <el-form-item label="发起时间">
                <el-date-picker
                    v-model="filters.dateRange"
                    type="daterange"
                    value-format="YYYY-MM-DD"
                    start-placeholder="开始日期"
                    end-placeholder="结束日期"
                    range-separator="至"
                />
            </el-form-item>
            <el-form-item>
                <el-button type="primary" :icon="Search" :loading="loading" @click="resetPages">搜索</el-button>
                <el-button @click="resetFilters">重置</el-button>
            </el-form-item>
        </el-form>

        <section class="records-panel">
            <div class="records-heading">
                <span
                    >流程记录 <strong>{{ total.toLocaleString() }}</strong> 条</span
                >
                <span class="muted">包含进行中、已完成和已终止的审批轮次</span>
            </div>
            <el-alert v-if="listError" title="流程列表加载失败，请重试。" type="error" :closable="false" show-icon />
            <el-table v-loading="loading" :data="rows" row-key="processInstanceId" empty-text="暂无匹配的流程记录">
                <el-table-column label="业务名称 / ID" min-width="260">
                    <template #default="{ row }">
                        <div class="business-title">{{ row.businessTitle || row.businessId }}</div>
                        <div v-if="row.businessTitle" class="muted">{{ row.businessId }}</div>
                    </template>
                </el-table-column>
                <el-table-column label="业务类型 / 流程定义" min-width="200">
                    <template #default="{ row }">
                        <div>{{ businessTypeMap[row.businessType]?.label || row.businessType }}</div>
                        <div class="muted">
                            {{ row.processDefinitionKey }}<span v-if="row.processDefinitionVersion"> · V{{ row.processDefinitionVersion }}</span>
                        </div>
                    </template>
                </el-table-column>
                <el-table-column label="审批轮次" width="100">
                    <template #default="{ row }">第 {{ row.approvalRound || 1 }} 轮</template>
                </el-table-column>
                <el-table-column label="流程状态" width="110">
                    <template #default="{ row }"><StatusTag :status="row.status" /></template>
                </el-table-column>
                <el-table-column prop="createdBy" label="发起人" min-width="145" show-overflow-tooltip>
                    <template #default="{ row }">{{ formatWorkflowUser(row.createdBy, row.createdByName) || '—' }}</template>
                </el-table-column>
                <el-table-column label="发起时间" width="175">
                    <template #default="{ row }">{{ formatDate(row.createdTime) }}</template>
                </el-table-column>
                <el-table-column label="结束时间" width="175">
                    <template #default="{ row }">{{ formatDate(row.completedTime) }}</template>
                </el-table-column>
                <el-table-column label="操作" width="265" fixed="right">
                    <template #default="{ row }">
                        <el-button type="primary" link :icon="View" @click="openDetail(row)">查看</el-button>
                        <el-button type="primary" link @click="openOperations(row)">运维操作</el-button>
                        <el-button v-if="row.status === 'running'" type="danger" link @click="openOperations(row, 'terminate')">收回流程</el-button>
                    </template>
                </el-table-column>
            </el-table>
            <div class="cursor-pagination">
                <el-select :model-value="pageSize" aria-label="每页条数" :disabled="loading" @change="changePageSize">
                    <el-option v-for="size in [20, 50, 100]" :key="size" :label="`${size} 条 / 页`" :value="size" />
                </el-select>
                <span>第 {{ pageIndex }} 页</span>
                <el-button :disabled="loading || pageIndex === 1" @click="loadPage(pageIndex - 1)">上一页</el-button>
                <el-button :disabled="loading || !hasMore || listError" @click="loadPage(pageIndex + 1)">下一页</el-button>
            </div>
        </section>

        <el-alert v-if="detailError" :title="detailError" type="error" :closable="true" @close="detailError = ''" />
        <ApplicationViewDrawer
            v-model="drawerVisible"
            :app-info="currentApp"
            :flow-data="flowData"
            :flow-loading="detailLoading"
            :nodes="detailNodes"
            :nodes-loading="detailLoading"
        />
        <ProcessOperationsDrawer
            v-model="operationsVisible"
            :row="operationRow"
            :initial-action="initialOperation"
            :can-view-deliveries="!!deliveryMenu"
            @changed="resetPages"
            @deliveries="openDeliveries"
        />
    </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Refresh, Search, View } from '@element-plus/icons-vue'
import { getProcessList, getProcessProgress, getFlowRender } from '/@/api/workflow/processApi'
import { businessTypeMap } from '/@/components/todo/workflowConstants'
import { formatDate } from '/@/workflow-shared/workflowUtils.js'
import { formatWorkflowUser } from '/@/workflow-shared/workflowUtils.js'
import { buildApplicationHistoryNodes } from '/@/workflow-shared/approvalHistory.js'
import StatusTag from '/@/workflow-shared/StatusTag.vue'
import ApplicationViewDrawer from '/@/components/todo/ApplicationViewDrawer.vue'
import ProcessOperationsDrawer from '/@/components/todo/ProcessOperationsDrawer.vue'
import { useNavTabs } from '/@/stores/navTabs'
import { processDateRange } from '/@/workflow-shared/processFilters.js'

const route = useRoute()
const router = useRouter()
const navTabs = useNavTabs()
const operationsVisible = ref(false)
const operationRow = ref(null)
const initialOperation = ref('')
function openOperations(row, action = '') {
    operationRow.value = { ...row }
    initialOperation.value = action
    operationsVisible.value = true
}
const deliveryMenu = computed(() => {
    const queue = [...navTabs.state.tabsViewRoutes]
    while (queue.length) {
        const menu = queue.shift()
        if (typeof menu.component === 'string' && menu.component.endsWith('/todo/FailedDelivery.vue')) return menu
        if (menu.children) queue.push(...menu.children)
    }
    return null
})
function openDeliveries(row) {
    if (!deliveryMenu.value) return
    operationsVisible.value = false
    router.push({ path: deliveryMenu.value.path, query: { businessId: row.businessId, processInstanceId: row.processInstanceId, status: '' } })
}
const statuses = [
    { value: 'running', label: '进行中' },
    { value: 'completed', label: '已完成' },
    { value: 'terminated', label: '已终止' },
    { value: 'callback_failed', label: '回调失败' },
]
const filters = reactive({ businessId: '', businessType: '', status: '', createdBy: '', dateRange: [] })
const appliedFilters = ref({})
const rows = ref([])
const total = ref(0)
const loading = ref(false)
const listError = ref(false)
const pageSize = ref(20)
const pageIndex = ref(1)
const hasMore = ref(false)
let cursors = { 1: undefined }
let listVersion = 0

async function loadPage(index) {
    const version = ++listVersion
    loading.value = true
    listError.value = false
    try {
        const result = await getProcessList({
            ...appliedFilters.value,
            useCursor: true,
            cursor: cursors[index],
            pageIndex: index,
            pageSize: pageSize.value,
        })
        if (version !== listVersion) return
        rows.value = result.items || []
        total.value = result.total || 0
        pageIndex.value = index
        hasMore.value = !!result.hasMore && !!result.nextCursor
        cursors[index + 1] = result.nextCursor
    } catch {
        if (version === listVersion) {
            listError.value = true
            rows.value = []
            total.value = 0
            hasMore.value = false
        }
    } finally {
        if (version === listVersion) loading.value = false
    }
}
function resetPages() {
    appliedFilters.value = {
        businessId: filters.businessId.trim() || undefined,
        businessType: filters.businessType || undefined,
        status: filters.status || undefined,
        createdBy: filters.createdBy.trim() || undefined,
        ...processDateRange(filters.dateRange),
    }
    cursors = { 1: undefined }
    return loadPage(1)
}
function resetFilters() {
    Object.assign(filters, { businessId: '', businessType: '', status: '', createdBy: '', dateRange: [] })
    resetPages()
}
function changePageSize(size) {
    pageSize.value = size
    resetPages()
}

const drawerVisible = ref(false)
const currentApp = ref(null)
const flowData = ref(null)
const detailNodes = ref([])
const detailLoading = ref(false)
const detailError = ref('')
let detailVersion = 0
async function openDetail(row) {
    const version = ++detailVersion
    currentApp.value = { ...row, title: row.businessTitle || row.businessId, applicant: formatWorkflowUser(row.createdBy, row.createdByName) || '—' }
    flowData.value = null
    detailNodes.value = []
    detailError.value = ''
    detailLoading.value = true
    drawerVisible.value = true
    const [progress, flow] = await Promise.allSettled([
        getProcessProgress(row.businessId, row.processInstanceId),
        getFlowRender(row.businessId, row.processInstanceId),
    ])
    if (version !== detailVersion) return
    detailLoading.value = false
    if (flow.status === 'fulfilled' && flow.value.processInstanceId === row.processInstanceId) flowData.value = flow.value
    if (progress.status !== 'fulfilled' || progress.value.processInstanceId !== row.processInstanceId) {
        detailError.value = '该轮流程详情加载失败，请重试。'
        return
    }
    detailNodes.value = [
        ...buildApplicationHistoryNodes(progress.value.auditHistory),
        ...(progress.value.currentNodes || []).map((node) => ({
            nodeKey: node.taskId,
            nodeId: node.nodeId,
            nodeName: node.nodeName,
            nodeSemantic: node.nodeSemantic,
            operator: node.assignee,
            operatorName: node.assigneeName,
            pageCode: node.pageCode,
            completedAt: null,
        })),
    ]
}
function applyRoute() {
    const queryText = (value) => (typeof value === 'string' ? value : '')
    filters.businessId = queryText(route.query.businessId)
    filters.status = queryText(route.query.status)
    resetPages().then(() => {
        const row = rows.value.find((item) => item.processInstanceId === route.query.processInstanceId)
        if (row) openDetail(row)
    })
}
watch(() => route.query, applyRoute)
watch(drawerVisible, (visible) => {
    if (!visible) {
        detailVersion++
        detailLoading.value = false
    }
})
onMounted(applyRoute)
onBeforeUnmount(() => {
    listVersion++
    detailVersion++
})
</script>

<style scoped>
.all-processes-page {
    padding: 24px;
    min-height: 100%;
    background: var(--wf-bg);
}
.page-heading {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    margin-bottom: 20px;
}
h1 {
    margin: 0 0 8px;
    font-size: 24px;
    color: var(--wf-ink);
}
p,
.muted {
    color: var(--wf-ink-3);
    font-size: 13px;
    margin: 0;
}
.filter-panel,
.records-panel {
    background: var(--wf-canvas);
    padding: 20px;
    border-radius: var(--wf-radius-lg);
    box-shadow: var(--wf-shadow-card);
}
.filter-panel {
    margin-bottom: 16px;
}
.filter-panel :deep(.el-input),
.filter-panel :deep(.el-select) {
    width: 200px;
}
.filter-panel :deep(.el-date-editor) {
    width: 270px;
}
.records-heading {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 16px;
}
.records-heading strong {
    color: var(--wf-primary);
    margin: 0 4px;
}
.business-title {
    font-weight: 600;
    overflow-wrap: anywhere;
}
.cursor-pagination {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 12px;
    margin-top: 20px;
}
.cursor-pagination .el-select {
    width: 130px;
}
@media (max-width: 768px) {
    .all-processes-page {
        padding: 12px;
    }
    .records-heading {
        flex-direction: column;
    }
    .cursor-pagination {
        flex-wrap: wrap;
    }
}
</style>
