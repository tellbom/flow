<template>
  <div class="my-todo-page">

    <!-- ══ 页头 ══ -->
    <div class="page-header">
      <div class="page-header-left">
        <div class="page-header-icon">
          <el-icon :size="20"><Bell /></el-icon>
        </div>
        <div class="page-header-text">
          <h1 class="page-title">我的待办</h1>
          <p class="page-subtitle">
            {{ totalIsExact ? '共' : '本页匹配' }} <span class="count-highlight">{{ total }}</span> 条任务等待处理
          </p>
        </div>
      </div>

      <div class="page-header-stats">
        <div
          v-for="s in headerStats"
          :key="s.label"
          class="stat-item"
        >
          <div class="stat-val" :class="s.cls">{{ s.val }}</div>
          <div class="stat-label">{{ s.label }}</div>
        </div>
      </div>
    </div>

    <!-- ══ 搜索 ══ -->
    <Commonsearch
      :fields="searchFields"
      @search="handleSearch"
      @reset="handleReset"
    />

    <!-- ══ 表格 ══ -->
    <Commontable
      v-loading="loading"
      :table-data="todoList"
      :columns="tableColumns"
      :total="total"
      :total-is-exact="totalIsExact"
      :has-more="hasMore"
      :current-page="pagination.pageIndex"
      :page-size="pagination.pageSize"
      :show-operation="true"
      :operation-width="140"
      storage-key="my-todo-columns"
      row-key="taskId"
      @page-change="handlePageChange"
      @size-change="handleSizeChange"
    >
      <!-- 任务名称列 -->
      <template #taskName="{ row }">
        <div class="task-name-cell">
          <div class="task-main">{{ row.businessDisplayName || row.businessTitle || row.businessId }}</div>
          <div class="task-sub">
            <span class="task-node">{{ row.taskName }}</span>
            <span>{{ row.businessId }}</span>
          </div>
          <div class="task-action" :title="row.actionDescription">
            {{ row.actionDescription || row.nodeDescription || `请处理当前节点：${row.taskName}` }}
          </div>
        </div>
      </template>

      <template #createdBy="{ row }">
        {{ formatWorkflowUser(row.createdBy, row.createdByName) || '—' }}
      </template>

      <!-- 业务类型列 -->
      <template #businessType="{ row }">
        <el-tag
          :type="businessTypeMap[row.businessType]?.color || 'info'"
          size="small" round effect="plain"
        >{{ businessTypeMap[row.businessType]?.label || row.businessType }}</el-tag>
      </template>

      <!-- 优先级列 -->
      <template #priority="{ row }">
        <el-tag
          :type="priorityMap[row.priority]?.type || ''"
          size="small" round effect="light"
        >
          <span class="priority-dot" :class="`p-${row.priority}`"></span>
          {{ priorityMap[row.priority]?.label || '普通' }}
        </el-tag>
      </template>

      <template #dueDate="{ row }">
        <el-tag v-if="row.isOverdue" type="danger" size="small" effect="light">已逾期</el-tag>
        <span v-else-if="row.dueDate" class="due-time">{{ formatDateTime(row.dueDate) }}</span>
        <span v-else class="no-deadline">无截止时间</span>
      </template>

      <!-- 操作列 -->
      <template #operation="{ row }">
        <el-button
          type="primary" size="small" link
          :icon="Edit"
          @click="openApproveDrawer(row)"
        >处理</el-button>

      </template>
    </Commontable>

    <!-- ══ 审批抽屉 ══ -->
    <TaskApproveDrawer
      v-model="drawerVisible"
      :readonly="false"
      :task-info="currentTask"
      :flow-render-data="currentFlowData"
      :flow-data-loading="flowDataLoading"
      @approved="handleTaskDone"
      @rejected="handleTaskDone"
      @reassigned="handleTaskDone"
    />

  </div>
</template>

<script setup>
import { formatWorkflowUser } from '/@/workflow-shared/workflowUtils.js'
import { ref, computed, reactive, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Bell, Edit } from '@element-plus/icons-vue'
import { useAdminInfo } from '/@/stores/adminInfo'
import Commonsearch from '/@/components/claudetable/Commonsearch.vue'
import Commontable  from '/@/components/claudetable/Commontable.vue'
import TaskApproveDrawer from '/@/components/todo/TaskApproveDrawer.vue'
import { getPendingTasks, getFlowRender } from '/@/api/workflow/processApi'
import { businessTypeMap, priorityMap } from '/@/components/todo/workflowConstants'
import { createWorkflowLinkOpener, WorkflowLinkError } from '/@/workflow-shared/workflowDeepLink.js'

const adminInfo = useAdminInfo()
const route = useRoute()

// ── 状态 ──────────────────────────────────────
const todoList     = ref([])
const total        = ref(0)
const totalIsExact = ref(true)
const hasMore = ref(false)
const searchParams = ref({})
const pagination   = reactive({ pageIndex: 1, pageSize: 20 })
const loading      = ref(false)

const normalizeQueryValue = (value) => Array.isArray(value) ? value[0] : value
const normalizeQueryValues = (value) => {
  if (Array.isArray(value)) return value.filter(Boolean)
  return value ? [value] : []
}

function syncSearchFromRoute() {
  const keyword = normalizeQueryValue(route.query.keyword)
  const taskId = normalizeQueryValue(route.query.taskId)
  const businessId = normalizeQueryValue(route.query.businessId) || normalizeQueryValue(route.query.bussineId)
  const businessType = normalizeQueryValues(route.query.businessType)

  searchParams.value = {
    ...(keyword ? { keyword } : {}),
    ...(taskId ? { taskId } : {}),
    ...(businessId ? { businessId } : {}),
    ...(businessType.length ? { businessType } : {}),
  }
}

// ── 搜索字段配置 ──────────────────────────────
const searchFields = [
  {
    prop: 'businessId', label: '业务 ID', type: 'input',
    placeholder: '完整业务 ID（精确匹配）', width: '240px',
  },
  {
    prop: 'businessType', label: '业务类型', type: 'select', width: '160px',
    multiple: true,
    options: Object.entries(businessTypeMap).map(([k, v]) => ({ value: k, label: v.label })),
  },
]

// ── 表格列配置 ────────────────────────────────
const tableColumns = [
  { prop: 'taskName',         label: '业务 / 待办内容', minWidth: 360 },
  { prop: 'businessType',     label: '业务类型',  width: 120    },
  { prop: 'createdBy',        label: '发起人',    minWidth: 145 },
  { prop: 'priority',         label: '优先级',    width: 90     },
  { prop: 'createTime',       label: '待办到达时间', width: 170 },
  { prop: 'dueDate',          label: '截止状态',  width: 150    },
]

const formatDateTime = (value) => {
  if (!value) return '--'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('zh-CN', { hour12: false })
}

const headerStats = computed(() => {
  const list = todoList.value
  return [
    { label: '紧急', val: list.filter(t => t.priority === 3).length, cls: 'val-danger' },
    { label: '高优先级', val: list.filter(t => t.priority === 2).length, cls: 'val-warning' },
    {
      label: '今日新增',
      val: list.filter(t => {
        const d = new Date(t.createTime)
        const now = new Date()
        return d.toDateString() === now.toDateString()
      }).length,
      cls: 'val-primary',
    },
  ]
})

// ── 数据加载 ──────────────────────────────────
async function loadTodoList() {
  loading.value = true
  try {
    const result = await getPendingTasks({
      employeeId: adminInfo.userid,
      keyword: searchParams.value.keyword || undefined,
      taskId: searchParams.value.taskId || undefined,
      businessId: searchParams.value.businessId || undefined,
      businessType: searchParams.value.businessType?.length
        ? searchParams.value.businessType
        : undefined,
      pageIndex: pagination.pageIndex,
      pageSize: pagination.pageSize,
    })
    todoList.value = result.items ?? []
    total.value = result.total ?? 0
    totalIsExact.value = result.totalIsExact !== false
    hasMore.value = result.hasMore ?? false
  } catch {
    // processAxios 已统一提示
  } finally {
    loading.value = false
  }
}

// ── 搜索 ──────────────────────────────────────
const handleSearch = (params) => {
  searchParams.value = params
  pagination.pageIndex = 1
  loadTodoList()
}
const handleReset = () => {
  searchParams.value = {}
  pagination.pageIndex = 1
  loadTodoList()
}
const handlePageChange = (page) => {
  pagination.pageIndex = page
  loadTodoList()
}
const handleSizeChange = (size) => {
  pagination.pageSize = size
  pagination.pageIndex = 1
  loadTodoList()
}

// ── 打开审批抽屉 ──────────────────────────────
const drawerVisible   = ref(false)
const currentTask     = ref(null)
const currentFlowData = ref(null)
const flowDataLoading = ref(false)
let drawerRequestVersion = 0

const openApproveDrawer = async (row) => {
  const requestVersion = ++drawerRequestVersion
  currentFlowData.value = null
  currentTask.value = {
    taskId:        row.taskId,
    taskName:      row.taskName,
    processInstanceId: row.processInstanceId,
    processDefinitionKey: row.processDefinitionKey,
    processDefinitionVersion: row.processDefinitionVersion ?? null,
    taskDefinitionKey: row.taskDefinitionKey,
    businessId:    row.businessId,
    businessType:  row.businessType,
    businessTitle: row.businessTitle ?? null,
    businessDisplayName: row.businessDisplayName || row.businessTitle || row.businessId,
    createdBy: row.createdBy ?? '',
    createdByName: row.createdByName ?? null,
    processCreatedTime: row.processCreatedTime,
    processStatus: row.processStatus,
    nodeSemantic:  row.nodeSemantic,
    nodeDescription: row.nodeDescription ?? null,
    actionDescription: row.actionDescription || row.nodeDescription || `请处理当前节点：${row.taskName}`,
    assignee: row.assignee ?? null,
    assigneeName: row.assigneeName ?? null,
    owner: row.owner ?? null,
    ownerName: row.ownerName ?? null,
    dueDate: row.dueDate ?? null,
    isOverdue: row.isOverdue ?? false,
    pageCode:      row.pageCode,
    pageUrl:       row.pageUrl ?? null,
    priority:      row.priority,
    createTime:    row.createTime,
    canReject:     row.canReject      ?? false,
    canReassign:   row.canReassign    ?? false,
    restrictToRecommended: row.restrictToRecommended ?? false,
    assignmentCandidates: row.assignmentCandidates ?? [],
    rejectOptions: row.rejectOptions  ?? [],
  }
  drawerVisible.value = true

  flowDataLoading.value = true
  try {
    const flow = await getFlowRender(row.businessId, row.processInstanceId)
    if (requestVersion === drawerRequestVersion) currentFlowData.value = flow
  } catch {
    // 流程图加载失败不影响审批操作
  } finally {
    if (requestVersion === drawerRequestVersion) flowDataLoading.value = false
  }
}

// ── 任务完成回调 ──────────────────────────────
const handleTaskDone = async () => {
  loadTodoList()
}

// ── 初始化 ────────────────────────────────────
const linkOpener = createWorkflowLinkOpener({
  getPendingTasks,
  getEmployeeId: () => adminInfo.userid,
  openTodo: openApproveDrawer,
  onError: error => {
    if (error instanceof WorkflowLinkError) ElMessage.warning(error.message)
  },
})

const openRouteTask = () => {
  drawerRequestVersion++
  drawerVisible.value = false
  return linkOpener.open(route.query, 'todo')
}

onMounted(() => {
  syncSearchFromRoute()
  loadTodoList()
  openRouteTask()
})

watch(
  () => route.query,
  () => {
    syncSearchFromRoute()
    pagination.pageIndex = 1
    loadTodoList()
    openRouteTask()
  }
)
onBeforeUnmount(() => {
  linkOpener.cancel()
  drawerRequestVersion++
})
</script>

<style scoped>
.my-todo-page {
  padding: var(--wf-space-24);
  background: var(--wf-bg);
  min-height: 100vh;
}

.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--wf-space-24);
  background: var(--wf-canvas);
  border-radius: var(--wf-radius-lg);
  padding: var(--wf-space-20) var(--wf-space-24);
  margin-bottom: var(--wf-space-16);
  box-shadow: var(--wf-shadow-card);
}

.page-header-left {
  display: flex;
  align-items: center;
  gap: var(--wf-space-16);
}

.page-header-icon {
  width: 44px;
  height: 44px;
  border-radius: var(--wf-radius-md);
  background: var(--wf-primary-light);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--wf-primary);
}

.page-title {
  font-size: var(--wf-font-xl);
  font-weight: var(--wf-font-weight-bold);
  color: var(--wf-ink);
  letter-spacing: 0;
  margin: 0 0 var(--wf-space-2);
  line-height: var(--wf-line-height-tight);
}

.page-subtitle {
  font-size: var(--wf-font-sm);
  color: var(--wf-ink-3);
  margin: 0;
  line-height: var(--wf-line-height-base);
}

.count-highlight {
  font-weight: var(--wf-font-weight-bold);
  color: var(--wf-primary);
  font-size: var(--wf-font-md);
}

.page-header-stats {
  display: flex;
  gap: var(--wf-space-32);
  flex-shrink: 0;
}

.stat-item {
  text-align: center;
}

.stat-val {
  font-size: var(--wf-font-2xl);
  font-weight: var(--wf-font-weight-black);
  letter-spacing: 0;
  line-height: 1;
  margin-bottom: var(--wf-space-4);
}

.stat-label {
  font-size: var(--wf-font-xs);
  color: var(--wf-ink-3);
  white-space: nowrap;
}

.val-danger { color: var(--wf-danger); }
.val-warning { color: var(--wf-warning); }
.val-primary { color: var(--wf-primary); }
.val-success { color: var(--wf-success); }
.val-neutral { color: var(--wf-ink-2); }

.task-name-cell {
  display: flex;
  flex-direction: column;
  gap: var(--wf-space-2);
}

.task-main {
  font-size: var(--wf-font-md);
  font-weight: var(--wf-font-weight-semibold);
  color: var(--wf-ink);
}

.task-sub {
  font-size: var(--wf-font-sm);
  color: var(--wf-ink-3);
  display: flex;
  align-items: center;
  gap: var(--wf-space-8);
}

.task-node {
  color: var(--wf-primary);
  font-weight: var(--wf-font-weight-semibold);
}

.task-action {
  margin-top: var(--wf-space-2);
  font-size: var(--wf-font-sm);
  color: var(--wf-ink-2);
  line-height: 1.45;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}

.due-time {
  color: var(--wf-ink-2);
  font-size: var(--wf-font-sm);
}

.no-deadline {
  color: var(--wf-ink-disabled);
  font-size: var(--wf-font-sm);
}

.priority-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  margin-right: 5px;
  vertical-align: middle;
  flex-shrink: 0;
}

.p-3 { background: var(--wf-danger); }
.p-2 { background: var(--wf-warning); }
.p-1 { background: var(--wf-ink-3); }
.p-0 { background: var(--wf-neutral); }
</style>
