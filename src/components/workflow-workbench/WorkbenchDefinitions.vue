<template>
    <section class="definition-library">
        <div class="library-heading">
            <div>
                <h2>已发布流程</h2>
                <p>从 Flowable 读取已定义的 BPMN 文件，选择流程进入逐步联调。</p>
            </div>
            <el-button :loading="loading" :disabled="busy" @click="load(page)">刷新列表</el-button>
        </div>
        <div class="library-search">
            <el-input v-model="keyword" placeholder="按流程名称搜索" clearable aria-label="流程定义搜索" @keyup.enter="load(1)" @clear="load(1)" />
            <el-button type="primary" :loading="loading" @click="load(1)">查询</el-button>
            <span>共 {{ total }} 个流程</span>
        </div>
        <el-alert v-if="error" :title="error" type="error" :closable="false" />
        <el-table v-loading="loading" :data="definitions" row-key="key" empty-text="没有匹配的已发布流程">
            <el-table-column prop="name" label="流程名称" min-width="170" show-overflow-tooltip />
            <el-table-column prop="key" label="流程标识" min-width="210" show-overflow-tooltip />
            <el-table-column prop="resourceName" label="BPMN 文件" min-width="190" show-overflow-tooltip>
                <template #default="{ row }">{{ row.resourceName || '未提供资源名称' }}</template>
            </el-table-column>
            <el-table-column label="操作" width="300" fixed="right">
                <template #default="{ row }">
                    <div class="row-actions">
                        <el-button link type="primary" :disabled="busy || fileBusy" @click="view(row.key)">查看文件</el-button>
                        <el-button link type="primary" :disabled="busy || fileBusy" @click="emit('edit', row.key)">编辑</el-button>
                        <el-button link type="primary" :disabled="busy || fileBusy" @click="emit('test', row.key)">发起测试</el-button>
                        <el-button link type="primary" :disabled="busy || fileBusy" @click="exportDefinition(row.key)">导出</el-button>
                    </div>
                </template>
            </el-table-column>
        </el-table>
        <el-pagination
            class="library-pagination"
            :current-page="page"
            :page-size="20"
            :total="total"
            layout="prev, pager, next, total"
            @current-change="load"
        />
        <p class="library-note">“发起测试”载入所选流程的正式联调表单，填写业务信息、人员和变量后提交。已有实例仍可按业务 ID 找回。</p>
        <el-drawer v-model="previewVisible" :title="(preview?.definition.name || '流程') + ' · 已发布文件'" size="min(90%, 1100px)">
            
            <el-tabs v-model="previewTab">
                <el-tab-pane label="BPMN XML" name="bpmn"
                    ><el-input
                        :model-value="preview?.bpmnXml || ''"
                        type="textarea"
                        :rows="27"
                        readonly
                        class="library-code"
                        aria-label="已发布 BPMN 文件"
                /></el-tab-pane>
                <el-tab-pane label="节点 JSON" name="json"
                    ><el-input
                        :model-value="preview?.nodeConfigJson || ''"
                        type="textarea"
                        :rows="27"
                        readonly
                        class="library-code"
                        aria-label="已发布节点 JSON"
                /></el-tab-pane>
            </el-tabs>
            <template #footer
                ><el-button @click="previewVisible = false">关闭</el-button
                ><el-button type="primary" :disabled="busy || !preview" @click="editPreview">载入画布编辑</el-button></template
            >
        </el-drawer>
    </section>
</template>
<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { getWorkbenchDefinitions, getWorkbenchArtifact, type WorkbenchDefinition } from '/@/api/workflow/workbenchApi'

const props = defineProps<{ busy?: boolean; active?: boolean }>()
const emit = defineEmits<{ edit: [key: string]; test: [key: string] }>()
const keyword = ref('')
const page = ref(1)
const total = ref(0)
const loading = ref(false)
const fileBusy = ref(false)
const error = ref('')
const definitions = ref<WorkbenchDefinition[]>([])
const preview = ref<Awaited<ReturnType<typeof getWorkbenchArtifact>> | null>(null)
const previewVisible = ref(false)
const previewTab = ref('bpmn')
let generation = 0
async function load(nextPage: number) {
    const request = ++generation
    loading.value = true
    error.value = ''
    try {
        const result = await getWorkbenchDefinitions(keyword.value, nextPage)
        if (request !== generation) return
        definitions.value = result.items
        total.value = result.total
        page.value = nextPage
    } catch (failure: any) {
        if (request !== generation) return
        definitions.value = []
        total.value = 0
        error.value = failure.response?.data?.message || failure.message || '读取流程定义失败。'
    } finally {
        if (request === generation) loading.value = false
    }
}
async function view(key: string) {
    if (fileBusy.value) return
    fileBusy.value = true
    try {
        preview.value = await getWorkbenchArtifact(key)
        previewTab.value = 'bpmn'
        previewVisible.value = true
    } catch (failure: any) {
        ElMessage.error(failure.message || '读取流程文件失败。')
    } finally {
        fileBusy.value = false
    }
}
function download(name: string, content: string, type: string) {
    const url = URL.createObjectURL(new Blob([content], { type }))
    const link = document.createElement('a')
    link.href = url
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
}
async function exportDefinition(key: string) {
    if (fileBusy.value) return
    fileBusy.value = true
    try {
        const artifact = await getWorkbenchArtifact(key)
        download(key + '.bpmn', artifact.bpmnXml, 'application/xml')
        download(key + '_policy.json', artifact.nodeConfigJson, 'application/json')
    } catch (failure: any) {
        ElMessage.error(failure.message || '导出流程文件失败。')
    } finally {
        fileBusy.value = false
    }
}
function editPreview() {
    if (!preview.value) return
    previewVisible.value = false
    emit('edit', preview.value.definition.key)
}
onMounted(() => load(1))
watch(
    () => props.active,
    (active) => {
        if (active) void load(page.value)
    }
)
</script>
<style scoped>
.definition-library {
    padding: 24px;
    color: var(--wf-ink);
    background: var(--wf-canvas);
}
.library-heading {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    margin-bottom: 20px;
}
h2 {
    margin: 0 0 8px;
    font-size: 20px;
    font-weight: 600;
}
p {
    margin: 0;
    color: var(--wf-ink-3);
    font-size: 13px;
    line-height: 1.6;
}
.library-search {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    margin-bottom: 20px;
}
.library-search .el-input {
    width: 320px;
    max-width: 100%;
}
.library-search span {
    font-size: 12px;
    color: var(--wf-ink-3);
}
.row-actions {
    display: flex;
    align-items: center;
    gap: 16px;
}
.row-actions :deep(.el-button + .el-button) {
    margin-left: 0;
}
.library-pagination {
    margin-top: 20px;
    justify-content: flex-end;
}
.library-note {
    margin-top: 20px;
    padding: 12px;
    border-radius: var(--wf-radius-sm);
    background: var(--wf-primary-light);
    color: var(--wf-ink-2);
}
.library-code :deep(textarea) {
    font-family: Consolas, monospace;
    font-size: 12px;
    line-height: 1.7;
}
.definition-library > .el-alert {
    margin-bottom: 16px;
}
@media (max-width: 760px) {
    .definition-library {
        padding: 16px;
    }
    .library-heading {
        flex-wrap: wrap;
    }
    .library-search .el-input {
        width: 100%;
    }
}
</style>
