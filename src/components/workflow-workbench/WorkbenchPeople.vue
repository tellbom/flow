<template>
    <div v-if="assignments.length" class="people-inputs">
        <div class="people-header">
            <h4>{{ title || '指定下一步处理人' }}</h4>
            <el-button v-if="canFillCurrentUser" link type="primary" size="small" @click="fillWithCurrentUser">
                填我自己（{{ currentUserId }}）
            </el-button>
        </div>
        <div v-for="node in assignments" :key="node.nodeId" class="person-slot">
            <label :for="`${idPrefix}-${node.nodeId}`">
                <span>{{ node.label }}</span>
                <el-tag size="small" type="info" effect="plain">{{ node.mode === 'single' ? '单人审批' : '可填多人' }}</el-tag>
            </label>
            <el-select
                v-if="node.restrictToRecommended"
                :id="`${idPrefix}-${node.nodeId}`"
                :model-value="node.mode === 'single' ? selected(node)[0] : selected(node)"
                :multiple="node.mode === 'multiple'"
                clearable
                :placeholder="node.candidates.length ? '请从预设候选名单中选择' : '发起时未提供候选名单'"
                @update:model-value="update(node.nodeId, Array.isArray($event) ? $event.join(',') : $event || '')"
            >
                <el-option v-for="user in node.candidates" :key="user" :label="user" :value="user" />
            </el-select>
            <el-input
                v-else
                :id="`${idPrefix}-${node.nodeId}`"
                :model-value="modelValue[node.nodeId] ?? node.defaultUsers.join(',')"
                clearable
                :placeholder="node.mode === 'single' ? '请输入 1 位处理人工号' : '请输入处理人工号，多人用逗号分隔'"
                @update:model-value="update(node.nodeId, $event)"
            />
            <small v-if="node.defaultUsers.length">
                {{
                    modelValue[node.nodeId] === undefined
                        ? `已自动带入默认处理人：${node.defaultUsers.join('、')}（可直接沿用或修改）`
                        : `默认处理人：${node.defaultUsers.join('、')}`
                }}
            </small>
        </div>
    </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import type { WorkflowAssignment } from '/@/api/workflow/workbenchApi'
import { readPeople } from './runnerInputs'

const props = defineProps<{
    assignments: WorkflowAssignment[]
    modelValue: Record<string, string>
    title?: string
    idPrefix: string
    currentUserId?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [value: Record<string, string>] }>()

const canFillCurrentUser = computed(() => {
    const uid = props.currentUserId?.trim()
    if (!uid) return false
    return props.assignments.some((node) => !node.restrictToRecommended || node.candidates.includes(uid))
})

function selected(node: WorkflowAssignment) {
    return readPeople(props.modelValue[node.nodeId] ?? node.defaultUsers.join(','))
}

function update(nodeId: string, value: string) {
    emit('update:modelValue', { ...props.modelValue, [nodeId]: value })
}

function fillWithCurrentUser() {
    const uid = props.currentUserId?.trim()
    if (!uid) return
    const next = { ...props.modelValue }
    for (const node of props.assignments) {
        if (!node.restrictToRecommended || node.candidates.includes(uid)) {
            next[node.nodeId] = uid
        }
    }
    emit('update:modelValue', next)
}
</script>
<style scoped>
.people-inputs {
    margin: 18px 0;
}
.people-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 12px;
}
h4 {
    font-size: 13px;
    margin: 0;
    font-weight: 600;
}
.person-slot {
    margin: 14px 0;
}
label {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    color: var(--wf-ink-2);
    margin-bottom: 8px;
}
small {
    display: block;
    font-size: 12px;
    color: var(--wf-ink-3);
    line-height: 1.6;
    margin-top: 6px;
    overflow-wrap: anywhere;
}
</style>
