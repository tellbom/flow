<template>
    <div class="wb-page">
        <header class="wb-heading">
            <div class="wb-brand">
                <div class="wb-brand-icon">
                    <el-icon><Connection /></el-icon>
                </div>
                <div>
                    <h1>流程开发工作台</h1>
                </div>
            </div>
            <div class="wb-heading-actions">
                <span class="wb-save-state"><i :class="{ dirty }" />{{ dirty ? '有未发布修改' : sourceLabel }}</span
                ><el-button v-if="apiTrace.length" text @click="openApiTraceDrawer()">接口调试日志 ({{ apiTrace.length }})</el-button
                ><el-button :icon="FolderOpened" @click="showDefinitions">打开流程</el-button
                ><el-button :icon="Plus" @click="newVisible = true">新建</el-button>
            </div>
        </header>
        <nav class="wb-nav">
            <button :class="{ active: tab === 'design' }" @click="tab = 'design'">
                <el-icon><EditPen /></el-icon> 流程设计</button
            ><button :class="{ active: tab === 'test' }" @click="openRunner">
                <el-icon><VideoPlay /></el-icon> 流程测试</button
            ><button :class="{ active: tab === 'definitions' }" @click="openLibrary">
                <el-icon><FolderOpened /></el-icon> 已发布流程</button
            ><span>Flowable · {{ processKey || '未命名流程' }}</span>
        </nav>
        <section v-show="tab === 'design'" class="wb-design" aria-label="流程设计">
            <div class="wb-design-toolbar">
                <label class="wb-title-slot">
                    <span>流程名称</span>
                    <WorkbenchTextField :model-value="processName" :disabled="busy" maxlength="120" aria-label="流程名称" @change="renameProcess" />
                </label>
                <div class="wb-tools">
                    <el-dropdown trigger="click" :disabled="busy" @command="fileAction">
                        <el-button :icon="Document" :disabled="busy"
                            >文件与设置 <el-icon class="wb-menu-arrow"><ArrowDown /></el-icon
                        ></el-button>
                        <template #dropdown>
                            <el-dropdown-menu>
                                <el-dropdown-item command="import" :icon="Upload">导入 BPMN / JSON</el-dropdown-item>
                                <el-dropdown-item command="export" :icon="Download">导出配套文件</el-dropdown-item>
                                <el-dropdown-item command="source" :icon="Document" divided>查看与编辑源文件</el-dropdown-item>
                                <el-dropdown-item command="snippets" :icon="Connection">查看业务接入示例</el-dropdown-item>
                                <el-dropdown-item command="settings" :icon="Setting">编辑流程标识</el-dropdown-item>
                            </el-dropdown-menu>
                        </template>
                    </el-dropdown>
                    <el-button :icon="CircleCheck" :disabled="busy" @click="validate">校验流程</el-button>
                    <el-button type="primary" :disabled="busy" @click="publish">发布到 Flowable</el-button>
                </div>
            </div>
            <input ref="fileInput" type="file" multiple accept=".bpmn,.xml,.json" hidden @change="importFiles" />
            <el-alert v-if="errorMessage" :title="errorMessage" type="error" show-icon @close="errorMessage = ''" />
            <WorkbenchDesigner
                ref="designer"
                :busy="busy"
                :nodes="activeNodes"
                :checked="checkedRevision === revision"
                :issues="checkedRevision === revision ? issues : []"
                @ready="initialize"
                @change="onCanvasChange"
                @error="fail"
                @warnings="importWarnings = $event"
                @policy="updatePolicy"
                @draft-change="hasConditionDraft = $event"
            />
        </section>
        <WorkbenchDefinitions
            v-if="libraryOpened"
            v-show="tab === 'definitions'"
            :busy="busy"
            :active="tab === 'definitions'"
            @edit="openDefinition"
            @test="(key) => openDefinition(key, true)"
        />
        <WorkbenchRunner
            v-if="runnerOpened"
            v-show="tab === 'test'"
            :key="runnerKey"
            :process-key="processKey"
            :process-name="processName"
            :nodes="activeNodes"
            :unpublished="dirty"
            :active="tab === 'test'"
            @active="canvas?.highlight($event)"
            @design="tab = 'design'"
        />

        <el-dialog v-model="settingsVisible" title="流程标识" width="min(440px, 92vw)">
            <el-form label-position="top" @submit.prevent="saveProcessKey">
                <el-form-item label="流程标识">
                    <el-input v-model="draftKey" aria-label="流程标识" placeholder="purchase_approval" />
                </el-form-item>
            </el-form>
            <template #footer>
                <el-button @click="settingsVisible = false">取消</el-button>
                <el-button type="primary" @click="saveProcessKey">保存</el-button>
            </template>
        </el-dialog>
        <el-dialog v-model="newVisible" title="新建流程" width="min(560px, 94vw)"
            ><el-form label-position="top"
                ><el-form-item label="选择起始模板">
                    <div class="wb-template-grid">
                        <button
                            v-for="tpl in processTemplates"
                            :key="tpl.id"
                            type="button"
                            class="wb-template-card"
                            :class="{ active: newTemplate === tpl.id }"
                            @click="newTemplate = tpl.id"
                        >
                            <div class="wb-template-head">
                                <strong>{{ tpl.name }}</strong>
                                <span>{{ tpl.badge }}</span>
                            </div>
                            <p>{{ tpl.description }}</p>
                        </button>
                    </div>
                </el-form-item>
                <el-form-item label="流程名称"><el-input v-model="newName" placeholder="例如：采购申请审批" /></el-form-item
                ><el-form-item label="流程标识（留空自动生成）"
                    ><el-input v-model="newKey" placeholder="留空将自动生成合法英文标识，如 proc_20261125_a1b2" /></el-form-item></el-form
            ><template #footer
                ><el-button @click="newVisible = false">取消</el-button><el-button type="primary" @click="createNew">创建画布</el-button></template
            ></el-dialog
        >
        <el-dialog v-model="snippetsVisible" title="业务系统快速接入示例" width="min(680px, 94vw)">
            <p class="wb-snippet-tip">
                以下示例根据当前画布节点自动生成。内网模式下无需传 Token，携带 <code>X-User-Id</code> 请求头即可联调；若未在
                <code>BusinessTypeProcessMapping</code> 配映射，请用流程标识 <code>{{ processKey }}</code> 作为默认业务类型或联系管理员补充映射。
            </p>
            <el-tabs v-model="snippetTab">
                <el-tab-pane label="1. 启动流程 (POST /api/processes/start)" name="start">
                    <div class="wb-snippet-bar">
                        <span>请求体 JSON</span>
                        <el-button size="small" @click="copyText(apiSnippets.startJson)">复制 JSON</el-button>
                    </div>
                    <el-input :model-value="apiSnippets.startJson" type="textarea" :rows="14" readonly class="wb-code" />
                </el-tab-pane>
                <el-tab-pane label="2. 办理任务 (POST /api/tasks/complete)" name="complete">
                    <div class="wb-snippet-bar">
                        <span>请求体 JSON</span>
                        <el-button size="small" @click="copyText(apiSnippets.completeJson)">复制 JSON</el-button>
                    </div>
                    <el-input :model-value="apiSnippets.completeJson" type="textarea" :rows="12" readonly class="wb-code" />
                </el-tab-pane>
                <el-tab-pane label="3. curl 一键测试" name="curl">
                    <div class="wb-snippet-bar">
                        <span>Shell 命令</span>
                        <el-button size="small" @click="copyText(apiSnippets.startCurl)">复制 curl</el-button>
                    </div>
                    <el-input :model-value="apiSnippets.startCurl" type="textarea" :rows="7" readonly class="wb-code" />
                </el-tab-pane>
            </el-tabs>
        </el-dialog>
        <el-dialog v-model="definitionsVisible" title="从 Flowable 打开流程" width="780px"
            ><div class="wb-definition-search">
                <el-input v-model="definitionKeyword" placeholder="按流程名称搜索" clearable @keyup.enter="loadDefinitions(1)" /><el-button
                    :loading="definitionsLoading"
                    @click="loadDefinitions(1)"
                    >查询</el-button
                >
            </div>
            <el-alert v-if="definitionError" :title="definitionError" type="error" :closable="false" /><el-table
                v-loading="definitionsLoading"
                :data="definitions"
                empty-text="没有匹配的流程定义"
                ><el-table-column prop="name" label="流程名称" min-width="180" /><el-table-column
                    prop="key"
                    label="流程标识"
                    min-width="220"
                /><el-table-column label="操作" width="90"
                    ><template #default="{ row }"
                        ><el-button link type="primary" :disabled="busy" @click="openDefinition(row.key)">打开</el-button></template
                    ></el-table-column
                ></el-table
            ><el-pagination
                class="wb-pagination"
                layout="prev, pager, next, total"
                :current-page="definitionPage"
                :page-size="20"
                :total="definitionTotal"
                @current-change="loadDefinitions"
        /></el-dialog>
        <el-drawer v-model="sourceVisible" title="BPMN 与节点 JSON" size="70%" :close-on-click-modal="false"
            ><el-tabs v-model="sourceTab"
                ><el-tab-pane label="BPMN XML" name="xml"
                    ><el-input v-model="sourceXml" type="textarea" :rows="27" spellcheck="false" class="wb-code" /></el-tab-pane
                ><el-tab-pane label="节点 JSON" name="json"
                    ><el-input v-model="sourceJson" type="textarea" :rows="27" spellcheck="false" class="wb-code" /></el-tab-pane></el-tabs
            ><template #footer
                ><el-button @click="sourceVisible = false">取消</el-button
                ><el-button type="primary" :loading="busy" @click="applySource">应用到画布</el-button></template
            ></el-drawer
        >
        <el-drawer v-model="apiDrawerVisible" title="设计器接口调试日志" size="min(760px, 92vw)">
            <div v-if="apiTrace.length" class="wb-api-drawer-bar">
                <el-select v-model="selectedApiTraceId" size="small" class="wb-api-select" placeholder="选择接口返回记录">
                    <el-option
                        v-for="item in apiTrace"
                        :key="item.id"
                        :value="item.id"
                        :label="`${item.ok ? '[成功]' : '[失败]'} ${item.label} (${item.endpoint}) · ${item.time}`"
                    />
                </el-select>
                <el-button size="small" text @click="clearApiTrace">清空记录</el-button>
            </div>
            <WorkbenchJsonViewer
                v-if="activeApiTrace"
                :value="activeApiTrace.response"
                :title="activeApiTrace.label"
                :endpoint="activeApiTrace.endpoint"
                :ok="activeApiTrace.ok"
                :time="activeApiTrace.time"
                max-height="calc(100vh - 230px)"
            />
            <el-empty v-else description="暂未记录到流程中心接口返回，点击校验或发布后可在此查看" :image-size="56" />
        </el-drawer>
    </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
    ArrowDown,
    Connection,
    EditPen,
    VideoPlay,
    FolderOpened,
    Plus,
    Upload,
    Download,
    CircleCheck,
    Document,
    Setting,
} from '@element-plus/icons-vue'
import WorkbenchDesigner from '/@/components/workflow-workbench/WorkbenchDesigner.vue'
import WorkbenchRunner from '/@/components/workflow-workbench/WorkbenchRunner.vue'
import WorkbenchDefinitions from '/@/components/workflow-workbench/WorkbenchDefinitions.vue'
import WorkbenchTextField from '/@/components/workflow-workbench/WorkbenchTextField.vue'
import WorkbenchJsonViewer from '/@/components/workflow-workbench/WorkbenchJsonViewer.vue'
import {
    buildApiSnippets,
    createTemplateProcess,
    defaultNode,
    parseConfiguration,
    processTemplates,
    suggestProcessKey,
    newProcessXml,
    type ProcessTemplateId,
    type WorkbenchNode,
    serializePolicies,
} from '/@/components/workflow-workbench/workbenchModel'
import {
    compileWorkbenchArtifact,
    getWorkbenchDefinitions,
    getWorkbenchArtifact,
    type WorkbenchIssue,
    type WorkbenchDefinition,
    type WorkbenchArtifact,
} from '/@/api/workflow/workbenchApi'
import { deployBpmn } from '/@/api/workflow/processApi'

const designer = ref<InstanceType<typeof WorkbenchDesigner>>()
const canvas = computed(() => designer.value?.canvas)
const fileInput = ref<HTMLInputElement>()
const tab = ref('design')
const settingsVisible = ref(false)
const draftKey = ref('')
const hasConditionDraft = ref(false)
const runnerOpened = ref(false)
const libraryOpened = ref(false)
const runnerKey = ref(0)
const processKey = ref('new_process')
const processName = ref('新流程')
const nodes = ref<WorkbenchNode[]>([])
const taskKeys = ref(new Set<string>())
const seenTaskKeys = new Set<string>()
const activeNodes = computed(() =>
    nodes.value.filter((node) => taskKeys.value.has(node.taskDefinitionKey) || !seenTaskKeys.has(node.taskDefinitionKey))
)
const revision = ref(0)
const publishedRevision = ref(0)
const checkedRevision = ref(-1)
const dirty = computed(() => revision.value !== publishedRevision.value || hasConditionDraft.value)
const sourceLabel = ref('本地编辑')
const busy = ref(false)
const errorMessage = ref('')
const importWarnings = ref<string[]>([])
const issues = ref<WorkbenchIssue[]>([])
interface ApiTraceEntry {
    id: number
    label: string
    endpoint: string
    ok: boolean
    time: string
    response: unknown
}
const apiTrace = ref<ApiTraceEntry[]>([])
const selectedApiTraceId = ref<number | undefined>(undefined)
const apiDrawerVisible = ref(false)
let nextApiTraceId = 1
const activeApiTrace = computed(() => apiTrace.value.find((entry) => entry.id === selectedApiTraceId.value) ?? apiTrace.value[0] ?? null)
function recordApiTrace(label: string, endpoint: string, ok: boolean, response: unknown) {
    const entry: ApiTraceEntry = {
        id: nextApiTraceId++,
        label,
        endpoint,
        ok,
        time: new Date().toLocaleTimeString(),
        response: response ?? null,
    }
    apiTrace.value = [entry, ...apiTrace.value].slice(0, 30)
    selectedApiTraceId.value = entry.id
}
function openApiTraceDrawer(id?: number) {
    if (id !== undefined) selectedApiTraceId.value = id
    apiDrawerVisible.value = true
}
function clearApiTrace() {
    apiTrace.value = []
    selectedApiTraceId.value = undefined
}
let definitionGeneration = 0

function errorText(error: unknown, fallback = '操作失败') {
    const details = error as { response?: { data?: { message?: string } }; message?: string }
    return details?.response?.data?.message || details?.message || fallback
}
function fail(error: unknown) {
    errorMessage.value = errorText(error)
    if (tab.value !== 'design') ElMessage.error(errorMessage.value)
}
async function action(operation: () => Promise<void>) {
    if (busy.value) return
    busy.value = true
    errorMessage.value = ''
    try {
        await operation()
    } catch (error) {
        fail(error)
    } finally {
        busy.value = false
    }
}
function onCanvasChange(keys: string[]) {
    const editor = canvas.value!
    const info = editor.processInfo()
    processKey.value = info.key
    processName.value = info.name
    taskKeys.value = new Set(keys)
    taskKeys.value.forEach((key) => seenTaskKeys.add(key))
    revision.value++
}
function updatePolicy(id: string, patch: Partial<WorkbenchNode>) {
    const index = nodes.value.findIndex((node) => node.taskDefinitionKey === id)
    const current = nodes.value[index] || defaultNode(id)
    const next = { ...current, ...patch }
    if (JSON.stringify(current) === JSON.stringify(next)) return
    if (index === -1) nodes.value.push(next)
    else nodes.value.splice(index, 1, next)
    revision.value++
}
async function loadXml(xml: string, configuration: string, clean = false) {
    const nextNodes = parseConfiguration(configuration)
    await designer.value!.load(xml)
    seenTaskKeys.clear()
    nodes.value = nextNodes
    hasConditionDraft.value = false
    onCanvasChange(
        canvas
            .value!.diagramElements()
            .filter((element) => element.type === 'bpmn:UserTask')
            .map((element) => element.id)
    )
    issues.value = []
    checkedRevision.value = -1
    if (clean) publishedRevision.value = revision.value
}
async function initialize() {
    await nextTick()
    await action(async () => {
        await loadXml(newProcessXml(processKey.value, processName.value), '[]', true)
    })
}
function renameProcess(name: string) {
    try {
        canvas.value!.updateProcess(processKey.value, name.trim())
    } catch (error) {
        fail(error)
    }
}
function saveProcessKey() {
    try {
        canvas.value!.updateProcess(draftKey.value.trim(), processName.value)
        settingsVisible.value = false
    } catch (error) {
        fail(error)
    }
}
const snippetsVisible = ref(false)
const snippetTab = ref('start')
const apiSnippets = computed(() => {
    const elements = canvas.value
        ? canvas.value
              .diagramElements()
              .filter((el) => el.type === 'bpmn:UserTask')
              .map((el) => ({ id: el.id, name: el.name || el.id, isStarter: el.isStarter }))
        : []
    return buildApiSnippets(processKey.value, elements)
})
async function copyText(text: string) {
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text)
            ElMessage.success('已复制到剪贴板')
            return
        }
    } catch {
        // fallback below
    }
    const input = document.createElement('textarea')
    input.value = text
    document.body.appendChild(input)
    input.select()
    document.execCommand('copy')
    document.body.removeChild(input)
    ElMessage.success('已复制到剪贴板')
}
function fileAction(command: string) {
    if (command === 'import') fileInput.value?.click()
    if (command === 'export') void exportFiles()
    if (command === 'source') void openSource()
    if (command === 'snippets') snippetsVisible.value = true
    if (command === 'settings') {
        draftKey.value = processKey.value
        settingsVisible.value = true
    }
}
async function compile(): Promise<WorkbenchArtifact> {
    designer.value!.requireSavedConditions()
    checkedRevision.value = -1
    canvas.value!.updateProcess(processKey.value, processName.value)
    const atRevision = revision.value
    const xml = await canvas.value!.exportXml()
    let result: WorkbenchArtifact
    try {
        result = await compileWorkbenchArtifact(xml, serializePolicies(activeNodes.value, xml))
    } catch (error: any) {
        recordApiTrace('校验流程定义', 'POST /api/flowable/workbench/compile', false, error?.response?.data ?? { message: errorText(error) })
        throw error
    }
    recordApiTrace('校验流程定义', 'POST /api/flowable/workbench/compile', result.valid && !importWarnings.value.length, result)
    if (atRevision !== revision.value) throw new Error('检查期间文件发生变化，请重新检查。')
    if (result.valid) parseConfiguration(result.nodeConfigJson)
    issues.value = [
        ...importWarnings.value.map((message) => ({
            severity: 'error' as const,
            code: 'IMPORT_WARNING',
            elementId: '',
            field: 'xml',
            message: `导入扩展需要确认：${message}`,
        })),
        ...result.issues,
    ]
    checkedRevision.value = revision.value
    designer.value?.showProblems()
    return { ...result, valid: result.valid && !importWarnings.value.length }
}
async function validate() {
    await action(async () => {
        await compile()
    })
}
function download(name: string, content: string, type: string) {
    const url = URL.createObjectURL(new Blob([content], { type }))
    const link = document.createElement('a')
    link.href = url
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
}
async function exportFiles() {
    await action(async () => {
        const result = await compile()
        if (!result.valid) throw new Error('文件校验未通过，请先修正错误。')
        download(`${result.processDefinitionKey}.bpmn`, result.bpmnXml, 'application/xml')
        download(`${result.processDefinitionKey}_policy.json`, result.nodeConfigJson, 'application/json')
    })
}
async function publish() {
    await action(async () => {
        const result = await compile()
        if (!result.valid) throw new Error('文件校验未通过，请先修正错误。')
        try {
            await ElMessageBox.confirm('发布后，新发起的流程将使用此定义。', '发布到 Flowable', {
                confirmButtonText: '确认发布',
                cancelButtonText: '返回设计',
                type: 'warning',
            })
        } catch {
            return
        }
        const form = new FormData()
        form.append('file', new File([result.bpmnXml], `${result.processDefinitionKey}.bpmn`, { type: 'application/xml' }))
        form.append('nodeConfigJson', result.nodeConfigJson)
        let deployment: Awaited<ReturnType<typeof deployBpmn>>
        try {
            deployment = await deployBpmn(form)
        } catch (error: any) {
            recordApiTrace('发布流程到 Flowable', 'POST /api/bpmn/deploy', false, error?.response?.data ?? { message: errorText(error) })
            throw error
        }
        recordApiTrace(
            '发布流程到 Flowable',
            'POST /api/bpmn/deploy',
            deployment.deploymentStatus === 'ACTIVE' || deployment.deploymentStatus === 'active',
            deployment
        )
        if (deployment.deploymentStatus !== 'ACTIVE' && deployment.deploymentStatus !== 'active')
            throw new Error('部署尚未激活，请查看部署结果后重试。')
        sourceLabel.value = '已发布到 Flowable'
        publishedRevision.value = revision.value
        const version = deployment.version
        try {
            if (!version || !Number.isInteger(version) || version < 1) throw new Error('发布响应缺少版本号。')
            const deployed = await getWorkbenchArtifact(result.processDefinitionKey, version)
            recordApiTrace(
                '回读已发布流程定义',
                `GET /api/flowable/workbench/definitions/${result.processDefinitionKey}/artifact?version=${version}`,
                true,
                { definition: deployed.definition, assignmentNodes: deployed.assignmentNodes, nodeConfigJson: deployed.nodeConfigJson }
            )
            if (deployed.definition.version !== version || deployed.definition.deploymentId !== deployment.deploymentId)
                throw new Error('回读到的版本与本次发布不一致。')
            await loadXml(deployed.bpmnXml, deployed.nodeConfigJson, true)
        } catch (error: any) {
            recordApiTrace(
                '回读已发布流程定义',
                `GET /api/flowable/workbench/definitions/${result.processDefinitionKey}/artifact`,
                false,
                error?.response?.data ?? { message: errorText(error) }
            )
            const label = version ? `版本 v${version}` : '流程'
            throw new Error(`Flowable 已激活${label}，回读失败。请在「已发布流程」中核对。${errorText(error)}`)
        }
        ElMessage.success('已覆盖发布，并从 Flowable 回读文件')
    })
}
function openRunner() {
    runnerOpened.value = true
    tab.value = 'test'
}
function openLibrary() {
    libraryOpened.value = true
    tab.value = 'definitions'
}
const newVisible = ref(false)
const newKey = ref('')
const newName = ref('')
const newTemplate = ref<ProcessTemplateId>('serial')
async function allowReplace(): Promise<boolean> {
    if (!dirty.value) return true
    try {
        await ElMessageBox.confirm('当前画布有未发布修改，继续会覆盖本地编辑内容。', '替换当前画布', {
            confirmButtonText: '继续',
            cancelButtonText: '保留编辑',
            type: 'warning',
        })
        return true
    } catch {
        return false
    }
}
async function createNew() {
    if (!(await allowReplace())) return
    await action(async () => {
        const resolvedName = newName.value.trim() || '新流程'
        const resolvedKey = newKey.value.trim() || suggestProcessKey(resolvedName)
        const tpl = createTemplateProcess(newTemplate.value, resolvedKey, resolvedName)
        await loadXml(tpl.xml, JSON.stringify(tpl.nodes))
        sourceLabel.value = '本地编辑'
        newVisible.value = false
        newKey.value = ''
        newName.value = ''
        tab.value = 'design'
        runnerOpened.value = false
        runnerKey.value++
    })
}
async function importFiles(event: Event) {
    const files = Array.from((event.target as HTMLInputElement).files || [])
    ;(event.target as HTMLInputElement).value = ''
    if (!files.length || !(await allowReplace())) return
    await action(async () => {
        const xmlFiles = files.filter((file) => /\.(bpmn|xml)$/i.test(file.name))
        const jsonFiles = files.filter((file) => /\.json$/i.test(file.name))
        if (xmlFiles.length > 1 || jsonFiles.length > 1) throw new Error('每次导入一个 BPMN 和一个可选的节点 JSON。')
        const xml = xmlFiles[0] ? await xmlFiles[0].text() : await canvas.value!.exportXml()
        const doc = new DOMParser().parseFromString(xml, 'application/xml')
        const embedded = doc.getElementsByTagNameNS('urn:process-center:configuration:2', 'nodeConfigurations')[0]?.textContent
        const json = jsonFiles[0] ? await jsonFiles[0].text() : xmlFiles[0] ? embedded || '[]' : JSON.stringify(activeNodes.value)
        await loadXml(xml, json)
        sourceLabel.value = '文件导入'
        tab.value = 'design'
        runnerOpened.value = false
        runnerKey.value++
    })
}
const definitionsVisible = ref(false)
const definitions = ref<WorkbenchDefinition[]>([])
const definitionKeyword = ref('')
const definitionPage = ref(1)
const definitionTotal = ref(0)
const definitionsLoading = ref(false)
const definitionError = ref('')
async function showDefinitions() {
    definitionsVisible.value = true
    await loadDefinitions(1)
}
async function loadDefinitions(page: number) {
    const generation = ++definitionGeneration
    definitionsLoading.value = true
    definitionError.value = ''
    try {
        const result = await getWorkbenchDefinitions(definitionKeyword.value, page)
        if (generation === definitionGeneration) {
            definitions.value = result.items
            definitionTotal.value = result.total
            definitionPage.value = page
            recordApiTrace('查询流程定义列表', 'GET /api/flowable/workbench/definitions', true, result)
        }
    } catch (error: any) {
        if (generation === definitionGeneration) {
            definitions.value = []
            definitionTotal.value = 0
            definitionError.value = error.message || '流程定义读取失败。'
            recordApiTrace('查询流程定义列表', 'GET /api/flowable/workbench/definitions', false, error?.response?.data ?? { message: definitionError.value })
        }
    } finally {
        if (generation === definitionGeneration) definitionsLoading.value = false
    }
}
async function openDefinition(key: string, startTest = false) {
    if (!(await allowReplace())) return
    await action(async () => {
        let asset: Awaited<ReturnType<typeof getWorkbenchArtifact>>
        try {
            asset = await getWorkbenchArtifact(key)
        } catch (error: any) {
            recordApiTrace('读取 Flowable 流程定义', `GET /api/flowable/workbench/definitions/${key}/artifact`, false, error?.response?.data ?? { message: errorText(error) })
            throw error
        }
        recordApiTrace('读取 Flowable 流程定义', `GET /api/flowable/workbench/definitions/${key}/artifact`, true, {
            definition: asset.definition,
            assignmentNodes: asset.assignmentNodes,
            nodeConfigJson: asset.nodeConfigJson,
        })
        await loadXml(asset.bpmnXml, asset.nodeConfigJson, true)
        sourceLabel.value = 'Flowable 已部署定义'
        definitionsVisible.value = false
        runnerOpened.value = false
        runnerKey.value++
        tab.value = 'design'
        if (startTest) openRunner()
    })
}
const sourceVisible = ref(false)
const sourceTab = ref('xml')
const sourceXml = ref('')
const sourceJson = ref('')
async function openSource() {
    await action(async () => {
        designer.value!.requireSavedConditions()
        sourceXml.value = await canvas.value!.exportXml()
        sourceJson.value = serializePolicies(activeNodes.value, sourceXml.value)
        sourceVisible.value = true
    })
}
async function applySource() {
    await action(async () => {
        await loadXml(sourceXml.value, sourceJson.value)
        sourceVisible.value = false
    })
}
function beforeUnload(event: BeforeUnloadEvent) {
    if (dirty.value) {
        event.preventDefault()
        event.returnValue = ''
    }
}
window.addEventListener('beforeunload', beforeUnload)
onBeforeUnmount(() => window.removeEventListener('beforeunload', beforeUnload))
onBeforeRouteLeave(async () => await allowReplace())
</script>

<style scoped>
.wb-page {
    --wb-accent: var(--wf-primary);
    --wb-ink: var(--wf-ink);
    --wb-muted: var(--wf-ink-3);
    --wb-line: var(--wf-border);
    --wb-surface: var(--wf-canvas);
    color: var(--wb-ink);
    background: var(--wf-bg-section);
    min-height: calc(100vh - 145px);
    border: 1px solid var(--wb-line);
    border-radius: 10px;
    overflow: hidden;
    container-type: inline-size;
}
.wb-heading,
.wb-brand,
.wb-heading-actions,
.wb-nav,
.wb-design-toolbar,
.wb-tools,
.wb-title-slot {
    display: flex;
    align-items: center;
}
.wb-heading {
    justify-content: space-between;
    gap: 12px;
    padding: 12px 16px;
    background: var(--wb-surface);
}
.wb-brand {
    gap: 9px;
    min-width: 0;
}
.wb-brand-icon {
    display: grid;
    place-items: center;
    flex: 0 0 32px;
    height: 32px;
    background: var(--wf-primary-light);
    color: var(--wb-accent);
    font-size: 19px;
    border-radius: 7px;
}
h1 {
    margin: 0;
    font-size: 18px;
    font-weight: 650;
}
.wb-heading-actions {
    flex-wrap: wrap;
    gap: 8px;
}
.wb-save-state {
    display: inline-flex;
    align-items: center;
    white-space: nowrap;
    font-size: 12px;
    color: var(--wb-muted);
    margin-right: 4px;
}
.wb-save-state i {
    width: 6px;
    height: 6px;
    background: var(--wf-success);
    border-radius: 50%;
    margin-right: 6px;
}
.wb-save-state i.dirty {
    background: var(--wf-warning);
}
.wb-nav {
    gap: 20px;
    padding: 0 16px;
    border-bottom: 1px solid var(--wb-line);
    background: var(--wb-surface);
}
.wb-nav button {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 10px 1px 9px;
    border: 0;
    border-bottom: 2px solid transparent;
    color: var(--wf-ink-2);
    background: transparent;
    font-size: 13px;
    font-family: inherit;
    cursor: pointer;
    white-space: nowrap;
}
.wb-nav button.active {
    border-color: var(--wb-accent);
    color: var(--wb-accent);
    font-weight: 600;
}
.wb-nav button:hover {
    color: var(--wb-accent);
}
.wb-nav > span {
    margin-left: auto;
    color: var(--wb-muted);
    font-size: 11px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.wb-design {
    display: grid;
    gap: 8px;
    padding: 10px 12px;
}
.wb-design-toolbar {
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
}
.wb-title-slot {
    gap: 8px;
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
}
.wb-title-slot .el-input {
    width: clamp(140px, 20vw, 285px);
}
.wb-tools {
    gap: 7px;
    flex-wrap: wrap;
}
.wb-heading-actions :deep(.el-button + .el-button),
.wb-tools :deep(.el-button + .el-button) {
    margin-left: 0;
}
.wb-menu-arrow {
    margin-left: 4px;
}
.wb-definition-search {
    display: flex;
    gap: 12px;
    margin-bottom: 16px;
}
.wb-pagination {
    margin-top: 20px;
    justify-content: flex-end;
}
.wb-code :deep(textarea) {
    font-family: Consolas, monospace;
    font-size: 12px;
    line-height: 1.7;
}
.wb-template-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
    width: 100%;
}
.wb-template-card {
    text-align: left;
    padding: 10px 12px;
    border: 1px solid var(--wb-line);
    border-radius: 8px;
    background: #fff;
    cursor: pointer;
    font: inherit;
    transition: border-color 0.15s, background 0.15s;
}
.wb-template-card:hover {
    border-color: var(--wb-accent);
    background: #f8faff;
}
.wb-template-card.active {
    border-color: var(--wb-accent);
    background: var(--wf-primary-light);
}
.wb-template-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 4px;
}
.wb-template-head strong {
    font-size: 13px;
    color: var(--wb-ink);
}
.wb-template-head span {
    font-size: 11px;
    padding: 1px 6px;
    border-radius: 999px;
    background: #eef2ff;
    color: var(--wb-accent);
}
.wb-template-card p {
    margin: 0;
    font-size: 11px;
    line-height: 1.45;
    color: var(--wb-muted);
}
.wb-snippet-tip {
    margin: 0 0 12px;
    font-size: 12px;
    color: var(--wb-muted);
    line-height: 1.6;
}
.wb-snippet-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
    font-size: 12px;
    color: var(--wb-muted);
}
.wb-api-drawer-bar {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 12px;
}
.wb-api-select {
    flex: 1;
}
@container (max-width: 600px) {
    .wb-heading {
        flex-wrap: wrap;
    }
    .wb-nav {
        gap: 12px;
    }
    .wb-nav > span {
        display: none;
    }
    .wb-design {
        padding: 8px;
    }
}
</style>
