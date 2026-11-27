<template>
    <div class="variable-inputs">
        <div class="input-heading">
            <strong>{{ title || '业务变量' }}</strong
            ><el-button v-if="allowCustom !== false" text @click="add()">添加变量</el-button>
        </div>
        <p v-if="allowCustom !== false" class="input-note">值按 JSON 原样传递：true、false、1、2；文本写作 "文本"。不计算表达式。</p>
        <div v-if="hints?.length" class="input-hints">
            <div v-for="(hint, index) in hints" :key="index" class="hint-row">
                <span
                    ><code>{{ hint.name || '未命名变量' }}</code
                    ><small v-if="hint.description">{{ hint.description }}</small></span
                >
                <el-button text :disabled="!hint.name || modelValue.some((row) => row.name === hint.name)" @click="add(hint.name)">填写</el-button>
            </div>
        </div>
        <div v-for="(row, index) in modelValue" :key="index" class="variable-row">
            <el-input
                :model-value="row.name"
                :readonly="allowCustom === false"
                aria-label="变量名称"
                placeholder="变量名称"
                @update:model-value="update(index, 'name', $event)"
            />
            <el-input
                :model-value="row.value"
                aria-label="变量值 JSON"
                placeholder="true / false / 1 / 2"
                @update:model-value="update(index, 'value', $event)"
            />
            <el-button text type="danger" aria-label="删除变量" @click="remove(index)">删除</el-button>
        </div>
        <p v-if="!modelValue.length" class="input-note">尚未填写变量；可按提示填写，也可自行添加。</p>
    </div>
</template>
<script setup lang="ts">
import type { VariableInput } from './runnerInputs'
const props = defineProps<{
    modelValue: VariableInput[]
    title?: string
    hints?: Array<{ name: string; description?: string }>
    allowCustom?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: VariableInput[]] }>()
function add(name = '') {
    emit('update:modelValue', [...props.modelValue, { name, value: '' }])
}
function update(index: number, key: keyof VariableInput, value: string) {
    emit(
        'update:modelValue',
        props.modelValue.map((row, i) => (i === index ? { ...row, [key]: value } : row))
    )
}
function remove(index: number) {
    emit(
        'update:modelValue',
        props.modelValue.filter((_, i) => i !== index)
    )
}
</script>
<style scoped>
.variable-inputs {
    margin: 20px 0;
}
.input-heading,
.hint-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
}
.input-heading {
    font-size: 13px;
    color: var(--wf-ink);
}
.input-note {
    font-size: 12px;
    color: var(--wf-ink-3);
    line-height: 1.6;
    margin: 8px 0;
}
.input-hints {
    background: var(--wf-bg-section);
    border-radius: var(--wf-radius-sm);
    padding: 8px 12px;
    margin: 12px 0;
}
.hint-row span {
    min-width: 0;
    overflow-wrap: anywhere;
}
.hint-row code {
    color: var(--wf-primary);
    font-size: 12px;
}
.hint-row small {
    display: block;
    color: var(--wf-ink-2);
    line-height: 1.6;
}
.variable-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
    gap: 8px;
    margin: 8px 0;
}
.variable-row .el-button {
    margin: 0;
}
</style>
