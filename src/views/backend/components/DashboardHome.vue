<template>
    <div class="home-workbench">
        <header class="home-banner">
            <div class="banner-icon">
                <el-icon :size="34"><Document /></el-icon>
            </div>
            <div class="banner-copy">
                <h1>统一流程处理工作台</h1>
                <p>集中处理待办任务，跟踪已提交的申请，让每一步进展清晰可见。</p>
            </div>
            <div class="banner-actions">
                <span>{{ updatedLabel }}</span
                ><el-button :icon="Refresh" :loading="pendingLoading || applicationsLoading" :disabled="!identity" @click="refresh(true)"
                    >刷新工作台</el-button
                >
            </div>
        </header>

        <div class="home-main-grid">
            <section class="home-card pending-card" aria-labelledby="pending-heading">
                <div class="home-card-heading">
                    <div class="card-title">
                        <span class="title-icon"
                            ><el-icon><List /></el-icon
                        ></span>
                        <h2 id="pending-heading">我的待办</h2>
                        <span class="count-pill">{{ pendingCount }}</span>
                    </div>
                    <el-button link type="primary" :disabled="!targetFor('todo')" @click="navigate('todo')"
                        >查看全部 <el-icon><ArrowRight /></el-icon
                    ></el-button>
                </div>
                <div v-if="pendingError" class="home-error" role="alert">
                    <span>{{ pendingError }}</span
                    ><el-button text type="primary" @click="loadPending(true)">重新加载</el-button>
                </div>
                <el-skeleton v-if="pendingLoading && !pending.items.length" :rows="5" animated class="home-skeleton" />
                <el-table
                    v-else
                    :data="pending.items"
                    class="home-table"
                    :empty-text="identity ? '暂无待办任务' : '正在确认登录信息'"
                    row-key="taskId"
                >
                    <el-table-column label="任务名称" min-width="180"
                        ><template #default="{ row }"
                            ><div class="row-title" :title="row.businessDisplayName || row.businessTitle || row.businessId">
                                {{ row.businessDisplayName || row.businessTitle || row.businessId }}
                                <span v-if="row.isOverdue" class="overdue-badge">已逾期</span>
                            </div>
                            <div
                                v-if="(row.businessDisplayName || row.businessTitle || row.businessId) !== row.businessId"
                                class="row-subtitle"
                                :title="row.businessId"
                            >
                                {{ row.businessId }}
                            </div></template
                        ></el-table-column
                    >
                    <el-table-column label="业务类型" min-width="115"
                        ><template #default="{ row }"
                            ><span class="muted" :title="row.businessType">{{ typeLabel(row.businessType) }}</span></template
                        ></el-table-column
                    >
                    <el-table-column label="到达时间" width="142"
                        ><template #default="{ row }">{{ dateLabel(row.createTime) }}</template></el-table-column
                    >
                    <el-table-column prop="taskName" label="当前节点" min-width="115" show-overflow-tooltip />
                    <el-table-column label="操作" width="78" align="right"
                        ><template #default="{ row }"
                            ><el-button type="primary" :disabled="!targetFor('todo')" @click="openTask(row)">办理</el-button></template
                        ></el-table-column
                    >
                </el-table>
                <div class="card-footnote">
                    展示最近 {{ pending.items.length }} 项{{ pending.totalIsExact === false ? '，完整匹配结果请在待办页查看' : '' }}
                </div>
            </section>

            <section class="home-card applications-card" aria-labelledby="applications-heading">
                <div class="home-card-heading">
                    <div class="card-title">
                        <span class="title-icon"
                            ><el-icon><Document /></el-icon
                        ></span>
                        <h2 id="applications-heading">我的申请</h2>
                        <span class="count-pill neutral">{{ applicationsCount }}</span>
                    </div>
                    <el-button link type="primary" :disabled="!targetFor('application')" @click="navigate('application')"
                        >查看全部 <el-icon><ArrowRight /></el-icon
                    ></el-button>
                </div>
                <div v-if="applicationsError" class="home-error" role="alert">
                    <span>{{ applicationsError }}</span
                    ><el-button text type="primary" @click="loadApplications(true)">重新加载</el-button>
                </div>
                <el-skeleton v-if="applicationsLoading && !applications.items.length" :rows="5" animated class="home-skeleton" />
                <el-table
                    v-else
                    :data="applications.items"
                    class="home-table"
                    :empty-text="identity ? '暂无已提交的申请' : '正在确认登录信息'"
                    row-key="processInstanceId"
                >
                    <el-table-column label="申请名称" min-width="150"
                        ><template #default="{ row }"
                            ><div class="row-title" :title="row.businessTitle || row.businessId">{{ row.businessTitle || row.businessId }}</div>
                            <div v-if="row.businessTitle && row.businessTitle !== row.businessId" class="row-subtitle" :title="row.businessId">
                                {{ row.businessId }}
                            </div></template
                        ></el-table-column
                    >
                    <el-table-column label="提交时间" width="142"
                        ><template #default="{ row }">{{ dateLabel(row.createdTime) }}</template></el-table-column
                    >
                    <el-table-column label="当前状态" width="100"
                        ><template #default="{ row }"><StatusTag :status="row.status" :show-dot="false" /></template
                    ></el-table-column>
                    <el-table-column label="操作" width="88" align="right"
                        ><template #default="{ row }"
                            ><el-button link type="primary" :disabled="!targetFor('application')" @click="openApplication(row)"
                                >查看详情</el-button
                            ></template
                        ></el-table-column
                    >
                </el-table>
                <div class="card-footnote">展示本人最近 {{ applications.items.length }} 项申请</div>
            </section>
        </div>

        <div class="home-bottom-grid">
            <section class="home-card shortcuts-card" aria-labelledby="shortcuts-heading">
                <div class="home-card-heading">
                    <div class="card-title">
                        <span class="title-icon"
                            ><el-icon><Grid /></el-icon
                        ></span>
                        <h2 id="shortcuts-heading">常用功能</h2>
                    </div>
                </div>
                <div class="shortcut-grid">
                    <button v-for="item in shortcuts" :key="item.key" class="shortcut" @click="navigate(item.key)">
                        <span class="shortcut-icon"
                            ><el-icon :size="25"><component :is="item.icon" /></el-icon></span
                        ><span
                            ><strong>{{ item.title }}</strong
                            ><small>{{ item.description }}</small></span
                        ><el-icon class="shortcut-arrow"><ArrowRight /></el-icon>
                    </button>
                </div>
                <p v-if="!shortcuts.length" class="empty-note">当前账号暂无可用入口，请联系管理员确认菜单权限。</p>
            </section>
            <section class="home-card guide-card" aria-labelledby="guide-heading">
                <div class="home-card-heading">
                    <div class="card-title">
                        <span class="title-icon"
                            ><el-icon><QuestionFilled /></el-icon
                        ></span>
                        <h2 id="guide-heading">使用指引</h2>
                    </div>
                    <span class="quiet-label">从这里开始</span>
                </div>
                <ol class="guide-list">
                    <li>
                        <span>01</span>
                        <div>
                            <strong>处理当前待办</strong>
                            <p>点击“办理”进入任务，查看业务信息并完成本次审批。</p>
                        </div>
                    </li>
                    <li>
                        <span>02</span>
                        <div>
                            <strong>跟踪我的申请</strong>
                            <p>从“查看详情”了解指定审批轮次的进度和办理记录。</p>
                        </div>
                    </li>
                    <li>
                        <span>03</span>
                        <div>
                            <strong>查找更多记录</strong>
                            <p>点击“查看全部”，在对应页面按业务 ID 等条件查询。</p>
                        </div>
                    </li>
                </ol>
            </section>
        </div>
    </div>
</template>

<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useRouter, type RouteLocationRaw, type RouteRecordName } from 'vue-router'
import { ArrowRight, Document, Grid, List, Operation, QuestionFilled, Refresh, Search } from '@element-plus/icons-vue'
import { useAdminInfo } from '/@/stores/adminInfo'
import { useNavTabs } from '/@/stores/navTabs'
import { routePush } from '/@/utils/router'
import { getPendingTasks, getProcessList, type PendingTaskDto, type ProcessListItem } from '/@/api/workflow/processApi'
import { dashboardCache } from '/@/workflow-shared/dashboardData.js'
import { businessTypeMap } from '/@/components/todo/workflowConstants.js'
import StatusTag from '/@/workflow-shared/StatusTag.vue'

interface MenuRoute {
    path: string
    name?: RouteRecordName | null
    component?: unknown
    children?: MenuRoute[]
}
type PendingSummary = Pick<
    PendingTaskDto,
    'taskId' | 'taskName' | 'businessId' | 'businessTitle' | 'businessDisplayName' | 'businessType' | 'createTime' | 'isOverdue'
>
interface PendingPage {
    items: PendingSummary[]
    total: number
    totalIsExact?: boolean
}
interface ApplicationPage {
    items: ProcessListItem[]
    total: number
}
const admin = useAdminInfo(),
    navTabs = useNavTabs(),
    router = useRouter()
const identity = computed(() => (admin.userid?.trim() ? JSON.stringify([admin.userid.trim(), admin.project || '']) : ''))
const pending = ref<PendingPage>({ items: [], total: 0 }),
    applications = ref<ApplicationPage>({ items: [], total: 0 })
const pendingLoading = ref(false),
    applicationsLoading = ref(false)
const pendingError = ref(''),
    applicationsError = ref('')
const pendingAt = ref(0),
    applicationsAt = ref(0)
let generation = 0,
    disposed = false
const pendingCount = computed(() =>
    pendingAt.value ? (pending.value.totalIsExact === false ? `${pending.value.items.length} · 本页` : pending.value.total) : '—'
)
const applicationsCount = computed(() => (applicationsAt.value ? applications.value.total : '—'))
const updatedLabel = computed(() => {
    const at = Math.min(pendingAt.value || Infinity, applicationsAt.value || Infinity)
    return Number.isFinite(at) ? '最近更新 ' + new Date(at).toLocaleTimeString('zh-CN', { hour12: false }) : '待办与申请，一处掌握'
})
async function loadPending(force = false) {
    const owner = identity.value,
        version = generation,
        employeeId = admin.userid?.trim()
    if (!owner || pendingLoading.value) return
    pendingLoading.value = true
    pendingError.value = ''
    try {
        const result = await dashboardCache.load(
            owner,
            'pending',
            async () => {
                const page = await getPendingTasks({ employeeId, pageIndex: 1, pageSize: 5 })
                return {
                    total: page.total,
                    totalIsExact: page.totalIsExact,
                    items: page.items
                        .slice(0, 5)
                        .map(({ taskId, taskName, businessId, businessTitle, businessDisplayName, businessType, createTime, isOverdue }) => ({
                            taskId,
                            taskName,
                            businessId,
                            businessTitle,
                            businessDisplayName,
                            businessType,
                            createTime,
                            isOverdue,
                        })),
                }
            },
            force
        )
        if (disposed || owner !== identity.value || version !== generation) return
        pending.value = result.data
        pendingAt.value = result.at
    } catch {
        if (!disposed && owner === identity.value && version === generation) pendingError.value = '待办暂时无法加载，请稍后重试。'
    } finally {
        if (!disposed && owner === identity.value && version === generation) pendingLoading.value = false
    }
}
async function loadApplications(force = false) {
    const owner = identity.value,
        version = generation,
        employeeId = admin.userid?.trim()
    if (!owner || applicationsLoading.value) return
    applicationsLoading.value = true
    applicationsError.value = ''
    try {
        const result = await dashboardCache.load(
            owner,
            'applications',
            async () => {
                const page = await getProcessList({ createdBy: employeeId, pageIndex: 1, pageSize: 5 })
                return { total: page.total, items: page.items.slice(0, 5) }
            },
            force
        )
        if (disposed || owner !== identity.value || version !== generation) return
        applications.value = result.data
        applicationsAt.value = result.at
    } catch {
        if (!disposed && owner === identity.value && version === generation) applicationsError.value = '申请暂时无法加载，请稍后重试。'
    } finally {
        if (!disposed && owner === identity.value && version === generation) applicationsLoading.value = false
    }
}
async function refresh(force = false) {
    await Promise.allSettled([loadPending(force), loadApplications(force)])
}
const destinations = {
    todo: { component: 'todo/MyTodo.vue', fallback: 'MyTodo', title: '我的待办', description: '处理待办任务，及时完成审批', icon: List },
    application: {
        component: 'todo/MyApplication.vue',
        fallback: 'MyApplication',
        title: '我的申请',
        description: '查看已提交的申请进展',
        icon: Document,
    },
    search: {
        component: 'todo/AllProcesses.vue',
        fallback: 'todo/allprocesses',
        title: '流程查询',
        description: '查询流程轮次和执行记录',
        icon: Search,
    },
    workbench: {
        component: 'todo/WorkflowWorkbench.vue',
        fallback: 'todo/workflowWorkbench',
        title: '流程工作台',
        description: '设计、发布并测试流程',
        icon: Operation,
    },
}
type Destination = keyof typeof destinations
function targetFor(key: Destination) {
    const definition = destinations[key]
    const stack: MenuRoute[] = [...(navTabs.state.tabsViewRoutes as unknown as MenuRoute[])]
    while (stack.length) {
        const menu = stack.shift()!
        if (typeof menu.component === 'string' && menu.component.endsWith(definition.component)) return menu
        if (menu.children?.length) stack.push(...menu.children)
    }
    return router.hasRoute(definition.fallback) ? { name: definition.fallback, path: '' } : undefined
}
const shortcuts = computed(() =>
    (Object.keys(destinations) as Destination[]).filter((key) => targetFor(key)).map((key) => ({ key, ...destinations[key] }))
)
function navigate(key: Destination, query: Record<string, string> = {}) {
    const menu = targetFor(key)
    if (!menu) return
    dashboardCache.invalidate(identity.value)
    const target: RouteLocationRaw = menu.name ? { name: menu.name, query } : { path: menu.path, query }
    routePush(target)
}
function openTask(task: PendingSummary) {
    navigate('todo', { type: 'todo', taskId: task.taskId, businessId: task.businessId })
}
function openApplication(row: ProcessListItem) {
    navigate('application', { type: 'application', businessId: row.businessId, processInstanceId: row.processInstanceId })
}
function typeLabel(type: string) {
    return (businessTypeMap as Record<string, { label: string }>)[type]?.label || type || '—'
}
function dateLabel(value: string) {
    const date = new Date(value)
    return !value || Number.isNaN(date.getTime())
        ? '—'
        : date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
}
watch(
    identity,
    () => {
        generation++
        pending.value = { items: [], total: 0 }
        applications.value = { items: [], total: 0 }
        pendingAt.value = applicationsAt.value = 0
        pendingLoading.value = applicationsLoading.value = false
        pendingError.value = applicationsError.value = ''
        void refresh()
    },
    { immediate: true }
)
onActivated(() => {
    void refresh()
})
onDeactivated(() => {
    generation++
    pendingLoading.value = applicationsLoading.value = false
})
onBeforeUnmount(() => {
    disposed = true
    generation++
})
</script>

<style scoped>
.home-workbench {
    width: 100%;
    max-width: none;
    margin: 0;
    padding: 20px 18px;
    box-sizing: border-box;
    color: var(--wf-ink, #162238);
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', sans-serif;
}
.home-banner {
    position: relative;
    overflow: hidden;
    display: flex;
    align-items: center;
    gap: 24px;
    min-height: 104px;
    padding: 20px 32px;
    box-sizing: border-box;
    margin-bottom: 20px;
    border: 1px solid #d8e8ff;
    border-radius: 12px;
    background: linear-gradient(110deg, #eaf3ff 0%, #f5f9ff 58%, #e8f2ff 100%);
}
.home-banner::after {
    content: '';
    position: absolute;
    right: 8%;
    top: -120px;
    width: 520px;
    height: 250px;
    border-bottom: 12px solid #ffffff70;
    border-radius: 50%;
    transform: rotate(-20deg);
    pointer-events: none;
}
.banner-icon {
    flex: 0 0 64px;
    height: 64px;
    display: grid;
    place-items: center;
    border-radius: 18px;
    background: #d9eaff;
    color: var(--wf-primary, #0066cc);
}
.banner-copy {
    flex: 1;
    position: relative;
    z-index: 1;
}
.banner-copy h1 {
    font-size: 25px;
    line-height: 1.4;
    margin: 0 0 6px;
    font-weight: 650;
    letter-spacing: -0.4px;
}
.banner-copy p {
    margin: 0;
    color: #5c6a80;
    font-size: 14px;
    line-height: 1.7;
}
.banner-actions {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 10px;
}
.banner-actions > span {
    font-size: 12px;
    color: #708097;
    white-space: nowrap;
}
.banner-actions .el-button {
    margin: 0;
    color: var(--wf-primary, #0066cc);
    background: #ffffffb0;
    border-color: #cdddf4;
}
.home-main-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
    gap: 18px;
}
.home-bottom-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
    gap: 18px;
    margin-top: 18px;
}
.home-card {
    min-width: 0;
    padding: 22px;
    border: 1px solid var(--wf-border, #e4eaf2);
    border-radius: 12px;
    background: #fff;
}
.home-card-heading,
.card-title {
    display: flex;
    align-items: center;
    gap: 12px;
}
.home-card-heading {
    justify-content: space-between;
    min-height: 34px;
    margin-bottom: 18px;
}
.card-title {
    min-width: 0;
    gap: 10px;
}
.card-title h2 {
    margin: 0;
    font-size: 18px;
    font-weight: 650;
    white-space: nowrap;
}
.title-icon {
    display: grid;
    place-items: center;
    flex: 0 0 31px;
    height: 31px;
    border-radius: 9px;
    color: var(--wf-primary, #0066cc);
    background: #edf5ff;
    font-size: 22px;
}
.count-pill {
    padding: 3px 9px;
    border-radius: 20px;
    background: #fff0f0;
    color: #e34646;
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
}
.count-pill.neutral {
    color: #527397;
    background: #f0f5fb;
}
.home-card-heading .el-button {
    flex-shrink: 0;
    gap: 4px;
    font-size: 12px;
}
.home-table {
    --el-table-border-color: #edf1f6;
    --el-table-header-bg-color: #f5f8fc;
    --el-table-row-hover-bg-color: #f8fbff;
    --el-table-text-color: #4f5c70;
    --el-table-header-text-color: #647186;
    font-size: 13px;
}
.home-table :deep(th.el-table__cell) {
    height: 42px;
    font-weight: 500;
}
.home-table :deep(td.el-table__cell) {
    height: 54px;
    padding: 8px 0;
}
.home-table :deep(.cell) {
    padding: 0 10px;
}
.home-table :deep(.el-button) {
    font-size: 12px;
}
.home-table :deep(.el-button--primary:not(.is-link)) {
    padding: 8px 14px;
    min-height: 30px;
}
.row-title {
    color: #1e2a40;
    font-size: 14px;
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.row-subtitle {
    color: #8b96a7;
    font-size: 11px;
    line-height: 1.6;
    margin-top: 3px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.muted {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: #748196;
}
.overdue-badge {
    display: inline-block;
    color: #d74c4c;
    background: #fff0f0;
    border-radius: 4px;
    padding: 0 5px;
    margin-left: 4px;
    font-size: 10px;
}
.card-footnote {
    margin-top: 13px;
    font-size: 11px;
    color: #8a96a8;
}
.home-skeleton {
    padding: 22px 4px;
    min-height: 330px;
}
.home-error {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    color: #aa5e38;
    background: #fff8f0;
    border-radius: 8px;
    padding: 8px 12px;
    font-size: 12px;
    margin-bottom: 12px;
}
.shortcut-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
}
.shortcut {
    display: flex;
    align-items: center;
    gap: 15px;
    min-width: 0;
    padding: 18px;
    border: 1px solid #e3edfb;
    border-radius: 9px;
    background: #f7faff;
    text-align: left;
    cursor: pointer;
    font-family: inherit;
    transition:
        border-color 0.15s,
        background 0.15s;
}
.shortcut:hover,
.shortcut:focus-visible {
    border-color: #a9c9f3;
    background: #eff6ff;
    outline: 2px solid transparent;
}
.shortcut-icon {
    display: grid;
    place-items: center;
    flex: 0 0 44px;
    height: 44px;
    border-radius: 50%;
    color: var(--wf-primary, #0066cc);
    background: #e8f1ff;
}
.shortcut strong {
    display: block;
    color: #22314b;
    font-size: 14px;
    font-weight: 600;
}
.shortcut small {
    display: block;
    color: #8490a1;
    font-size: 12px;
    line-height: 1.6;
    margin-top: 4px;
}
.shortcut-arrow {
    color: #8c9bb0;
    margin-left: auto;
    flex-shrink: 0;
}
.quiet-label,
.empty-note {
    color: #8a96a8;
    font-size: 12px;
}
.guide-list {
    list-style: none;
    padding: 0;
    margin: 0;
}
.guide-list li {
    display: flex;
    align-items: flex-start;
    gap: 13px;
    padding: 12px 0;
    border-bottom: 1px solid #edf1f6;
}
.guide-list li:first-child {
    padding-top: 2px;
}
.guide-list li:last-child {
    border-bottom: 0;
    padding-bottom: 0;
}
.guide-list li > span {
    color: #9eb1ca;
    font-size: 12px;
    line-height: 20px;
}
.guide-list strong {
    font-weight: 500;
    font-size: 13px;
}
.guide-list p {
    margin: 4px 0 0;
    font-size: 12px;
    line-height: 1.6;
    color: #8390a2;
}
@media (max-width: 1280px) {
    .home-main-grid {
        grid-template-columns: minmax(0, 1fr);
    }
    .home-banner {
        padding: 22px;
    }
    .home-bottom-grid {
        grid-template-columns: 1fr 1fr;
    }
    .shortcut {
        padding: 14px 12px;
        gap: 10px;
    }
    .shortcut small {
        font-size: 11px;
    }
}
@media (max-width: 780px) {
    .home-workbench {
        padding: 16px;
    }
    .home-banner {
        gap: 14px;
        flex-wrap: wrap;
        padding: 20px;
    }
    .banner-copy h1 {
        font-size: 21px;
    }
    .banner-copy {
        min-width: 180px;
    }
    .banner-icon {
        flex-basis: 52px;
        height: 52px;
        border-radius: 14px;
    }
    .banner-actions {
        width: 100%;
        flex-direction: row;
        justify-content: space-between;
        align-items: center;
    }
    .home-bottom-grid {
        grid-template-columns: 1fr;
    }
    .home-card {
        padding: 18px 14px;
    }
    .card-title h2 {
        font-size: 16px;
    }
    .shortcut-grid {
        gap: 10px;
    }
    .home-card-heading {
        gap: 8px;
    }
    .count-pill {
        padding: 3px 6px;
    }
    .card-title {
        gap: 7px;
    }
}
@media (max-width: 420px) {
    .shortcut-grid {
        grid-template-columns: 1fr;
    }
    .banner-copy {
        min-width: 160px;
    }
    .banner-copy h1 {
        font-size: 19px;
    }
    .title-icon {
        display: none;
    }
}
</style>
