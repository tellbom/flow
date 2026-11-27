<template>
    <el-drawer
        :model-value="modelValue"
        title="流程运维"
        size="min(900px, 100vw)"
        destroy-on-close
        :close-on-click-modal="false"
        :close-on-press-escape="!submitting"
        :show-close="!submitting"
        @close="closeDrawer"
    >
        <div v-if="row" class="operations-content">
            <h3>{{ row.businessTitle || row.businessId }}</h3>
            <el-descriptions :column="1" border>
                <el-descriptions-item label="业务 ID">{{ row.businessId }}</el-descriptions-item>
                <el-descriptions-item label="流程实例">{{ row.processInstanceId }}</el-descriptions-item>
                <el-descriptions-item label="审批轮次">第 {{ row.approvalRound || 1 }} 轮</el-descriptions-item>
                <el-descriptions-item label="实际状态">{{ loading ? '读取中…' : stateLabel }}</el-descriptions-item>
            </el-descriptions>
            <div class="operations-toolbar">
                <el-button :icon="Refresh" :loading="loading" :disabled="submitting" @click="loadOperations()">刷新状态</el-button>
                <el-button type="danger" :icon="RefreshLeft" :disabled="!canTerminate || loading || submitting" @click="terminateVisible = true"
                    >收回流程</el-button
                >
                <el-button v-if="canViewDeliveries" :disabled="submitting" @click="emit('deliveries', row)">查看 / 处理投递</el-button>
            </div>
            <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon />
            <el-alert v-else-if="operations?.unavailableReason" :title="operations.unavailableReason" type="info" :closable="false" show-icon />
            <h3>当前待办任务</h3>
            <el-alert
                v-if="operations?.taskConfigurationWarning"
                :title="operations.taskConfigurationWarning"
                type="warning"
                :closable="false"
                show-icon
            />
            <el-table v-loading="loading" :data="operations?.tasks || []" row-key="taskId" empty-text="当前没有可操作的待办任务">
                <el-table-column label="节点 / 任务" min-width="190">
                    <template #default="{ row: task }"
                        ><div>{{ task.taskName }}</div>
                        <small class="muted">{{ task.taskId }}</small></template
                    >
                </el-table-column>
                <el-table-column label="处理人 / 候选人" min-width="160">
                    <template #default="{ row: task }">{{ formatWorkflowUser(task.assignee, task.assigneeName) || task.candidateUsers?.map(id => formatWorkflowUser(id, task.candidateUserNames?.[id])).join('、') || '未分配' }}</template>
                </el-table-column>
                <el-table-column label="到达时间" width="170"
                    ><template #default="{ row: task }">{{ formatDate(task.createTime) }}</template></el-table-column
                >
                <el-table-column label="操作" width="110">
                    <template #default="{ row: task }">
                        <el-button link type="primary" :disabled="!task.canReassign || submitting" @click="openReassign(task)">转派</el-button>
                        <div v-if="!task.canReassign" class="muted">节点未开放</div>
                    </template>
                </el-table-column>
            </el-table>
        </div>
    </el-drawer>

    <el-dialog
        v-model="terminateVisible"
        title="收回流程确认"
        width="560px"
        append-to-body
        :close-on-click-modal="false"
        :close-on-press-escape="!submitting"
        :show-close="!submitting"
    >
        <el-alert
            title="收回将终止本轮审批，撤销当前待办并保留历史。原轮次不能恢复，需要审批时可重新发起。"
            type="warning"
            :closable="false"
            show-icon
        />
        <p class="operation-target">
            业务：{{ row?.businessTitle || row?.businessId }}<br />实例：{{ row?.processInstanceId }}<br />轮次：第 {{ row?.approvalRound || 1 }} 轮
        </p>
        <el-form label-position="top">
            <el-form-item label="收回原因（必填）">
                <el-input
                    v-model="terminateReason"
                    type="textarea"
                    :rows="3"
                    maxlength="500"
                    show-word-limit
                    placeholder="请输入本次收回原因"
                    :disabled="submitting"
                />
            </el-form-item>
        </el-form>
        <template #footer
            ><el-button :disabled="submitting" @click="terminateVisible = false">取消</el-button>
            <el-button type="danger" :loading="submitting" :disabled="!terminateReason.trim() || !canTerminate" @click="confirmTerminate"
                >确认收回</el-button
            ></template
        >
    </el-dialog>

    <el-dialog
        v-model="reassignVisible"
        title="转派当前任务"
        width="560px"
        append-to-body
        :close-on-click-modal="false"
        :close-on-press-escape="!submitting"
        :show-close="!submitting"
    >
        <p>节点：{{ targetTask?.taskName }}<br />任务：{{ targetTask?.taskId }}</p>
        <el-form label-position="top">
            <el-form-item label="新处理人">
                <el-select
                    v-model="newAssignees"
                    filterable
                    remote
                    reserve-keyword
                    :remote-method="searchUsers"
                    :loading="usersLoading"
                    placeholder="输入姓名或工号搜索"
                    style="width: 100%"
                    :disabled="submitting"
                    @focus="searchUsers('')"
                >
                    <el-option
                        v-for="user in users"
                        :key="user.userid"
                        :value="user.userid"
                        :label="`${user.username || user.userid}（${user.userid}）`"
                    />
                </el-select>
            </el-form-item>
            <el-form-item label="转派原因（必填）"
                ><el-input
                    v-model="reassignReason"
                    type="textarea"
                    :rows="3"
                    maxlength="500"
                    show-word-limit
                    placeholder="请输入转派原因"
                    :disabled="submitting"
            /></el-form-item>
        </el-form>
        <template #footer
            ><el-button :disabled="submitting" @click="reassignVisible = false">取消</el-button>
            <el-button type="primary" :loading="submitting" :disabled="!newAssignees.length || !reassignReason.trim()" @click="confirmReassign"
                >确认转派</el-button
            ></template
        >
    </el-dialog>
</template>

<script setup>
import { formatWorkflowUser } from '/@/workflow-shared/workflowUtils.js'
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { ElMessage } from 'element-plus'
import { Refresh, RefreshLeft } from '@element-plus/icons-vue'
import { getProcessOperations, terminateProcess, reassignTask } from '/@/api/workflow/processApi'
import { getAdminList } from '/@/api/backend/rbac'
import { formatDate, statusLabel } from '/@/workflow-shared/workflowUtils.js'

const props = defineProps({
    modelValue: Boolean,
    row: { type: Object, default: null },
    initialAction: { type: String, default: '' },
    canViewDeliveries: Boolean,
})
const emit = defineEmits(['update:modelValue', 'changed', 'deliveries'])
const operations = ref(null)
const loading = ref(false)
const submitting = ref(false)
const error = ref('')
const terminateVisible = ref(false)
const terminateReason = ref('')
const reassignVisible = ref(false)
const reassignReason = ref('')
const targetTask = ref(null)
const newAssignees = ref('')
const users = ref([])
const usersLoading = ref(false)
let version = 0
let usersVersion = 0
const canTerminate = computed(() => !!operations.value?.availableActions?.includes('terminate'))
const stateLabel = computed(() =>
    error.value ? '状态读取失败' : operations.value?.flowState === 'not_active' ? '引擎中无活动实例' : statusLabel(operations.value?.flowState)
)

async function loadOperations(initial = false) {
    if (!props.row) return
    const request = ++version
    const snapshot = { ...props.row }
    loading.value = true
    error.value = ''
    operations.value = null
    try {
        const result = await getProcessOperations(snapshot.businessId, snapshot.processInstanceId)
        if (request !== version) return
        if (result.processInstanceId !== snapshot.processInstanceId) throw new Error('流程实例不匹配')
        operations.value = result
        if (initial && props.initialAction === 'terminate' && canTerminate.value) terminateVisible.value = true
    } catch {
        if (request === version) error.value = '运维状态加载失败，请刷新后重试。'
    } finally {
        if (request === version) loading.value = false
    }
}
function closeDrawer() {
    if (submitting.value) return
    version++
    usersVersion++
    terminateVisible.value = false
    reassignVisible.value = false
    emit('update:modelValue', false)
}
async function confirmTerminate() {
    if (submitting.value || !canTerminate.value || !terminateReason.value.trim()) return
    submitting.value = true
    const snapshot = { ...props.row }
    try {
        await terminateProcess({
            businessId: snapshot.businessId,
            processInstanceId: snapshot.processInstanceId,
            reason: terminateReason.value.trim(),
        })
        terminateVisible.value = false
        terminateReason.value = ''
        ElMessage.success('流程已收回，本轮审批已终止')
        emit('changed', snapshot)
    } catch {
        /* API 提示具体错误，随后刷新实际状态。 */
    } finally {
        submitting.value = false
        await loadOperations()
    }
}
function openReassign(task) {
    targetTask.value = { ...task }
    newAssignees.value = ''
    reassignReason.value = ''
    users.value = []
    reassignVisible.value = true
}
async function searchUsers(keyword) {
    const request = ++usersVersion
    if (targetTask.value?.restrictToRecommended) {
        users.value = (targetTask.value.assignmentCandidates || []).map(userid => ({ userid, nickname: userid, username: userid }))
        return
    }
    usersLoading.value = true
    try {
        const term = keyword.trim()
        const results = await Promise.all(
            term
                ? [getAdminList({ keyword: term, page: 1, pageSize: 50 }), getAdminList({ userid: term, page: 1, pageSize: 50 })]
                : [getAdminList({ page: 1, pageSize: 50 })]
        )
        if (request === usersVersion)
            users.value = [...new Map(results.flatMap((result) => result.list || []).map((user) => [user.userid, user])).values()]
    } catch {
        if (request === usersVersion) users.value = []
    } finally {
        if (request === usersVersion) usersLoading.value = false
    }
}
async function confirmReassign() {
    if (submitting.value || !targetTask.value?.canReassign || !newAssignees.value.length || !reassignReason.value.trim()) return
    submitting.value = true
    const snapshot = { ...props.row }
    try {
        await reassignTask({
            businessId: snapshot.businessId,
            processInstanceId: snapshot.processInstanceId,
            taskId: targetTask.value.taskId,
            newAssignees: [newAssignees.value],
            reason: reassignReason.value.trim(),
        })
        reassignVisible.value = false
        ElMessage.success('当前任务已转派')
        emit('changed', snapshot)
    } catch {
        /* API 提示具体错误，随后刷新实际状态。 */
    } finally {
        submitting.value = false
        await loadOperations()
    }
}
watch(
    () => [props.modelValue, props.row?.processInstanceId],
    ([visible]) => {
        version++
        usersVersion++
        terminateVisible.value = false
        reassignVisible.value = false
        terminateReason.value = ''
        if (visible) loadOperations(true)
    },
    { immediate: true }
)
onBeforeUnmount(() => {
    version++
    usersVersion++
})
</script>

<style scoped>
.operations-content h3 {
    margin: 20px 0 14px;
}
.operations-toolbar {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    margin: 20px 0;
}
.operations-toolbar .el-button {
    margin-left: 0;
}
.muted {
    color: var(--wf-ink-3);
    font-size: 12px;
    overflow-wrap: anywhere;
}
.operation-target {
    line-height: 1.8;
    overflow-wrap: anywhere;
}
</style>
