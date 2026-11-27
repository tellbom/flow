<template>
    <div class="jv-card">
        <div class="jv-header">
            <div class="jv-meta">
                <span v-if="ok !== undefined" class="jv-badge" :class="ok ? 'ok' : 'err'">{{ ok ? '成功' : '失败' }}</span>
                <strong v-if="title" class="jv-title">{{ title }}</strong>
                <code v-if="endpoint" class="jv-endpoint">{{ endpoint }}</code>
                <span v-if="time" class="jv-time">{{ time }}</span>
            </div>
            <div class="jv-actions">
                <span v-if="formattedText" class="jv-lines">{{ lineCount }} 行</span>
                <el-button size="small" text class="jv-copy" :disabled="!formattedText" @click="copyJson">复制 JSON</el-button>
            </div>
        </div>
        <div v-if="!formattedText && emptyText" class="jv-empty">{{ emptyText }}</div>
        <pre v-else class="jv-pre" :style="{ maxHeight: maxHeight || '360px' }"><code v-html="highlightedHtml" /></pre>
    </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { ElMessage } from 'element-plus'
import { formatPrettyJson, highlightJsonHtml } from './jsonFormat'

const props = defineProps<{
    value: unknown
    title?: string
    endpoint?: string
    ok?: boolean
    time?: string
    maxHeight?: string
    emptyText?: string
}>()

const formattedText = computed(() => formatPrettyJson(props.value))
const lineCount = computed(() => (formattedText.value ? formattedText.value.split('\n').length : 0))
const highlightedHtml = computed(() => highlightJsonHtml(formattedText.value))

async function copyJson() {
    if (!formattedText.value) return
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(formattedText.value)
            ElMessage.success('已复制 JSON')
            return
        }
    } catch {
        // Fallback for non-HTTPS intranet contexts
    }
    const input = document.createElement('textarea')
    input.value = formattedText.value
    document.body.appendChild(input)
    input.select()
    document.execCommand('copy')
    document.body.removeChild(input)
    ElMessage.success('已复制 JSON')
}
</script>

<style scoped>
.jv-card {
    border: 1px solid #1e293b;
    border-radius: 10px;
    overflow: hidden;
    background: #0f172a;
    color: #e2e8f0;
}
.jv-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
    padding: 10px 14px;
    background: #1e293b;
    border-bottom: 1px solid #334155;
}
.jv-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
}
.jv-badge {
    font-size: 11px;
    font-weight: 600;
    padding: 2px 8px;
    border-radius: 999px;
}
.jv-badge.ok {
    background: rgba(34, 197, 94, 0.18);
    color: #4ade80;
}
.jv-badge.err {
    background: rgba(248, 113, 113, 0.18);
    color: #fca5a5;
}
.jv-title {
    font-size: 12px;
    font-weight: 600;
    color: #f8fafc;
}
.jv-endpoint {
    font-family: var(--wb-font-code, Consolas, monospace);
    font-size: 11px;
    color: #93c5fd;
    background: rgba(59, 130, 246, 0.14);
    padding: 2px 7px;
    border-radius: 5px;
    overflow-wrap: anywhere;
}
.jv-time,
.jv-lines {
    font-size: 11px;
    color: #94a3b8;
}
.jv-actions {
    display: flex;
    align-items: center;
    gap: 10px;
}
.jv-copy {
    color: #93c5fd !important;
}
.jv-empty {
    padding: 18px 16px;
    font-size: 12px;
    color: #94a3b8;
}
.jv-pre {
    margin: 0;
    padding: 14px 16px;
    overflow: auto;
    white-space: pre;
    font-family: var(--wb-font-code, Consolas, monospace);
    font-size: 12px;
    line-height: 1.65;
    tab-size: 2;
    color: #e2e8f0;
    background: #0f172a;
}
.jv-pre :deep(.jv-key) {
    color: #7dd3fc;
}
.jv-pre :deep(.jv-string) {
    color: #86efac;
}
.jv-pre :deep(.jv-number) {
    color: #fcd34d;
}
.jv-pre :deep(.jv-bool) {
    color: #f9a8d4;
}
.jv-pre :deep(.jv-null) {
    color: #cbd5e1;
    font-style: italic;
}
</style>
