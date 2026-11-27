<template>
    <div class="designer">
        <div class="designer-stage" :inert="busy">
            <aside class="node-palette" aria-label="节点库">
                <h2>添加节点</h2>
                <div v-for="group in groups" :key="group.label" class="palette-group">
                    <h3>{{ group.label }}</h3>
                    <button
                        v-for="kind in group.kinds"
                        :key="kind"
                        type="button"
                        class="palette-item"
                        draggable="true"
                        :class="{ placing: placingKind === kind }"
                        @click="insert(kind, $event)"
                        @dragstart.prevent="insert(kind, $event, true)"
                    >
                        <span class="node-glyph" :data-kind="kind" :class="nodeTypes[kind].icon" aria-hidden="true" />
                        {{ nodeTypes[kind].label }}
                    </button>
                </div>
            </aside>

            <section class="drawing" aria-label="流程图">
                <div class="canvas-tools">
                    <div class="history-tools">
                        <button type="button" title="撤销 BPMN 编辑" aria-label="撤销" :disabled="!history.undo" @click="canvas?.command('undo')">
                            <el-icon><RefreshLeft /></el-icon>
                        </button>
                        <button type="button" title="重做 BPMN 编辑" aria-label="重做" :disabled="!history.redo" @click="canvas?.command('redo')">
                            <el-icon><RefreshRight /></el-icon>
                        </button>
                    </div>
                    <button type="button" class="connect-tool" @click="connect">
                        <el-icon><Connection /></el-icon> 连线
                    </button>
                    <button type="button" class="layout-tool" title="自动整理节点与连线布局" @click="runAutoLayout">
                        <el-icon><MagicStick /></el-icon> 整理布局
                    </button>
                    <div class="context-tools" v-if="selection && !instruction">
                        <span class="context-name" :title="selectionLabel">{{ selectionLabel }}</span>
                        <button
                            v-if="placement === 'append' || placement === 'insert'"
                            type="button"
                            class="context-add"
                            title="直接添加下一个审批节点"
                            @click="quickInsert('user')"
                        >
                            <el-icon><Plus /></el-icon>审批
                        </button>
                        <el-dropdown v-if="placement !== 'place'" trigger="click" @command="quickInsert">
                            <button type="button" class="context-add">
                                <el-icon><Plus /></el-icon>{{ insertLabel }}<el-icon><ArrowDown /></el-icon>
                            </button>
                            <template #dropdown>
                                <el-dropdown-menu>
                                    <el-dropdown-item v-for="kind in contextualKinds" :key="kind" :command="kind">
                                        <span class="quick-icon" :class="nodeTypes[kind].icon" /> {{ nodeTypes[kind].label }}
                                    </el-dropdown-item>
                                </el-dropdown-menu>
                            </template>
                        </el-dropdown>
                        <button
                            v-if="selection.type !== 'bpmn:Process'"
                            type="button"
                            class="context-delete"
                            title="删除当前选中元素 (Delete)"
                            @click="removeElement(selection.id)"
                        >
                            <el-icon><Delete /></el-icon> 删除
                        </button>
                    </div>
                </div>
                <WorkbenchCanvas
                    ref="canvas"
                    @ready="$emit('ready')"
                    @change="updateDiagram(true)"
                    @select="selection = $event"
                    @warnings="$emit('warnings', $event)"
                    @zoom="zoom = $event"
                    @interaction-end="clearInstruction"
                />
                <div v-if="instruction" class="canvas-instruction" role="status">{{ instruction }}</div>
                <div class="viewport-tools">
                    <button type="button" aria-label="缩小" title="缩小" @click="canvas?.command('zoomOut')">
                        <el-icon><Minus /></el-icon>
                    </button>
                    <span>{{ Math.round(zoom * 100) }}%</span>
                    <button type="button" aria-label="放大" title="放大" @click="canvas?.command('zoomIn')">
                        <el-icon><Plus /></el-icon>
                    </button>
                    <button type="button" class="fit" title="适应画布" @click="canvas?.command('fit')">
                        <el-icon><FullScreen /></el-icon><span>适应</span>
                    </button>
                </div>
            </section>

            <WorkbenchInspector
                ref="inspector"
                :key="loadedDiagram"
                class="designer-inspector"
                :element="selection"
                :tasks="tasks"
                :policy="policy"
                :issues="visibleIssues.filter((issue) => issue.elementId === selection?.id)"
                @edit="edit"
                @focus="focus"
                @policy="setPolicy"
                @callback="callback"
                @delete="removeElement"
                @generate-branches="generateBranches"
                @pending-rule="setPendingRule"
            />
        </div>

        <section class="problems" aria-label="流程检查">
            <button type="button" class="problems-header" :aria-expanded="expanded" @click="expanded = !expanded">
                <el-icon><component :is="expanded ? ArrowDown : ArrowRight" /></el-icon>
                <strong>流程检查</strong>
                <span v-if="errorCount" class="problem-count error">{{ errorCount }} 个错误</span>
                <span v-if="warningCount" class="problem-count warning">{{ warningCount }} 个提醒</span>
                <span v-if="pendingIds.length" class="problem-count warning">{{ pendingIds.length }} 条条件待保存</span>
                <span class="check-state">{{ status }}</span>
            </button>
            <div v-if="expanded" class="problems-list">
                <p v-if="!visibleIssues.length" class="no-issues">{{ checked ? '当前版本已通过发布检查。' : '运行「校验流程」检查当前文件。' }}</p>
                <template v-for="(issue, index) in visibleIssues" :key="issue.code + issue.elementId + index">
                    <button v-if="issue.elementId" type="button" class="problem-row" @click="focus(issue.elementId)">
                        <span :class="issue.severity">{{ issue.severity === 'error' ? '错误' : '提醒' }}</span>
                        <b>{{ issueLocation(issue.elementId) }}</b>
                        <span>{{ issue.message }}</span>
                        <el-icon><ArrowRight /></el-icon>
                    </button>
                    <p v-else class="problem-row">
                        <span :class="issue.severity">{{ issue.severity === 'error' ? '错误' : '提醒' }}</span> <b>整个流程</b
                        ><span>{{ issue.message }}</span>
                    </p>
                </template>
            </div>
        </section>
    </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowDown, ArrowRight, Connection, Delete, FullScreen, MagicStick, Minus, Plus, RefreshLeft, RefreshRight } from '@element-plus/icons-vue'
import WorkbenchCanvas from './WorkbenchCanvas.vue'
import WorkbenchInspector from './WorkbenchInspector.vue'
import { elementName, nodeTypes, placementFor, type DesignerPatch, type DesignerSelection, type NodeKind } from './designerModel'
import type { WorkbenchNode } from './workbenchModel'
import type { WorkbenchIssue } from '/@/api/workflow/workbenchApi'

const props = defineProps<{ nodes: WorkbenchNode[]; issues: WorkbenchIssue[]; checked: boolean; busy: boolean }>()
const emit = defineEmits<{
    ready: []
    change: [taskKeys: string[]]
    error: [error: unknown]
    warnings: [messages: string[]]
    policy: [id: string, patch: Partial<WorkbenchNode>]
    draftChange: [pending: boolean]
}>()
const canvas = ref<InstanceType<typeof WorkbenchCanvas>>()
const inspector = ref<InstanceType<typeof WorkbenchInspector>>()
const selection = ref<DesignerSelection | null>(null)
const elements = ref<DesignerSelection[]>([])
const history = ref({ undo: false, redo: false })
const zoom = ref(1)
const loadedDiagram = ref(0)
const instruction = ref('')
const placingKind = ref<NodeKind>()
const pendingRules = ref(new Set<string>())
const expanded = ref(false)
const mainKinds: NodeKind[] = ['user', 'exclusive', 'parallel', 'end', 'callback']
const groups: { label: string; kinds: NodeKind[] }[] = [
    { label: '办理与分路', kinds: ['user', 'exclusive', 'parallel'] },
    { label: '开始与结束', kinds: ['start', 'end', 'callback'] },
]
const tasks = computed(() => elements.value.filter((element) => element.type === 'bpmn:UserTask'))
const policy = computed(() => props.nodes.find((node) => node.taskDefinitionKey === selection.value?.id))
const placement = computed(() => placementFor(selection.value))
const contextualKinds = computed(() => (placement.value === 'insert' ? mainKinds.filter((kind) => kind !== 'end') : mainKinds))
const insertLabel = computed(() => ({ insert: '插入步骤', append: '接在后面', branch: '新增出口', place: '放置节点' })[placement.value])
const selectionLabel = computed(() => {
    const element = selection.value
    if (!element) return ''
    if (element.type === 'bpmn:SequenceFlow' && !element.name && element.source && element.target) {
        return elementName(element.source) + ' → ' + elementName(element.target)
    }
    return elementName(element)
})

function updateDiagram(changed = false) {
    elements.value = canvas.value!.diagramElements()
    history.value = canvas.value!.history()
    if (changed)
        emit(
            'change',
            tasks.value.map((task) => task.id)
        )
}
async function load(xml: string) {
    await canvas.value!.importXml(xml)
    pendingRules.value.clear()
    loadedDiagram.value++
    expanded.value = false
    clearInstruction()
    updateDiagram()
}
function focus(id: string) {
    canvas.value?.focus(id)
}
function clearInstruction() {
    instruction.value = ''
    placingKind.value = undefined
}
function insert(kind: NodeKind, event: MouseEvent, drag = false) {
    try {
        if (canvas.value!.addNode(kind, event, drag)) {
            placingKind.value = kind
            instruction.value = drag ? '拖到目标位置放置，按 Esc 取消' : '点击画布放置「' + nodeTypes[kind].label + '」，按 Esc 取消'
        }
    } catch (error) {
        emit('error', error)
    }
}
function quickInsert(kind: NodeKind) {
    // Context actions place the element without starting a free-placement gesture.
    insert(kind, new MouseEvent('click'))
}
function connect(event: MouseEvent) {
    const step = canvas.value!.connectNodes(event)
    instruction.value = step === 'target' ? '点击目标节点完成连线，按 Esc 取消' : '先点击起点，再点击目标节点，按 Esc 取消'
}
function edit(id: string, patch: DesignerPatch) {
    try {
        canvas.value!.updateElement(id, patch)
    } catch (error) {
        emit('error', error)
    }
}
function callback(id: string) {
    try {
        canvas.value!.applyCallback(id)
    } catch (error) {
        emit('error', error)
    }
}
function removeElement(id?: string) {
    try {
        canvas.value!.deleteElement(id)
    } catch (error) {
        emit('error', error)
    }
}
function generateBranches(gatewayId: string) {
    try {
        canvas.value!.generateYesNoBranches(gatewayId)
    } catch (error) {
        emit('error', error)
    }
}
async function runAutoLayout() {
    try {
        await canvas.value!.autoLayout()
    } catch (error) {
        emit('error', error)
    }
}
function setPolicy(patch: Partial<WorkbenchNode>) {
    if (selection.value?.type === 'bpmn:UserTask') emit('policy', selection.value.id, patch)
}
function setPendingRule(id: string, pending: boolean) {
    if (pending) pendingRules.value.add(id)
    else pendingRules.value.delete(id)
}
const pendingIds = computed(() =>
    elements.value
        .filter((element) => element.source?.type === 'bpmn:ExclusiveGateway' && pendingRules.value.has(element.id))
        .map((element) => element.id)
)
watch(
    () => pendingIds.value.length > 0,
    (value) => emit('draftChange', value)
)
function requireSavedConditions() {
    if (!pendingIds.value.length) return
    if (selection.value && pendingIds.value.includes(selection.value.id) && inspector.value?.flushPendingRule()) {
        pendingRules.value.delete(selection.value.id)
        if (!pendingIds.value.length) return
    }
    focus(pendingIds.value[0])
    throw new Error('分支条件有未保存的编辑，请完善并保存条件后继续。')
}

const visibleIssues = computed(() => {
    const issues = [...props.issues]
    for (const element of elements.value) {
        if (element.type === 'bpmn:ExclusiveGateway' && element.outgoing.length > 1) {
            for (const flow of element.outgoing) {
                if (
                    flow.isDefault ||
                    flow.condition.trim() ||
                    issues.some((issue) => issue.code === 'BRANCH_CONDITION_REQUIRED' && issue.elementId === flow.id)
                )
                    continue
                issues.push({
                    severity: 'error',
                    code: 'BRANCH_CONDITION_REQUIRED',
                    elementId: flow.id,
                    field: 'conditionExpression',
                    message: '为这条路径设置条件，或将它设为默认出口。',
                })
            }
        }
        if (
            ['bpmn:UserTask', 'bpmn:ServiceTask', 'bpmn:ExclusiveGateway', 'bpmn:ParallelGateway'].includes(element.type) &&
            !element.outgoing.length
        ) {
            issues.push({
                severity: 'warning',
                code: 'UNCONNECTED_ELEMENT',
                elementId: element.id,
                field: '',
                message: element.incomingCount ? '该节点还没有后续步骤或结束事件。' : '此节点尚未连接到流程。',
            })
        }
    }
    return issues
})
const errorCount = computed(() => visibleIssues.value.filter((issue) => issue.severity === 'error').length)
const warningCount = computed(() => visibleIssues.value.length - errorCount.value)
const status = computed(() => (props.checked ? (errorCount.value ? '需要修正' : '已通过校验') : '待发布校验'))
function issueLocation(id: string) {
    const element = elements.value.find((item) => item.id === id)
    if (!element) return id
    return element.type === 'bpmn:SequenceFlow' && !element.name && element.target ? '前往 ' + elementName(element.target) : elementName(element)
}
function showProblems() {
    expanded.value = true
}
defineExpose({ canvas, load, showProblems, requireSavedConditions })
</script>

<style scoped>
.designer {
    border: 1px solid var(--wb-line);
    border-radius: 9px;
    overflow: hidden;
    background: #fff;
}
.designer-stage {
    display: grid;
    grid-template-columns: 150px minmax(0, 1fr) 300px;
    height: clamp(510px, calc(100vh - 268px), 900px);
    min-width: 0;
}
.node-palette {
    padding: 15px 10px;
    border-right: 1px solid var(--wb-line);
    overflow: auto;
}
.node-palette h2 {
    font-size: 14px;
    margin: 0 4px 15px;
}
.palette-group + .palette-group {
    margin-top: 14px;
    padding-top: 12px;
    border-top: 1px solid var(--wb-line);
}
.palette-group h3 {
    font-size: 11px;
    color: var(--wb-muted);
    margin: 0 4px 6px;
    font-weight: 550;
}
.palette-item {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 4px;
    border: 1px solid transparent;
    border-radius: 6px;
    background: #fff;
    color: var(--wb-ink);
    cursor: grab;
    white-space: nowrap;
    text-align: left;
    font: inherit;
    font-size: 12px;
}
.palette-item:hover,
.palette-item.placing {
    background: var(--wf-primary-light);
    border-color: #dbe1f1;
}
.node-glyph {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 5px;
    background: #f1f4fa;
    color: #43567a;
    font-size: 17px;
}
.node-glyph[data-kind='user'] {
    background: #e9effd;
    color: #315fbd;
}
.node-glyph[data-kind='exclusive'],
.node-glyph[data-kind='parallel'] {
    background: #fff3db;
    color: #886122;
}
.node-glyph[data-kind='start'] {
    background: #e8f5ed;
    color: #28794d;
}
.drawing {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
}
.canvas-tools {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    min-height: 44px;
    gap: 6px;
    padding: 5px 9px;
    border-bottom: 1px solid var(--wb-line);
    background: #fff;
    z-index: 2;
}
.history-tools {
    display: flex;
    gap: 2px;
    padding-right: 5px;
    border-right: 1px solid var(--wb-line);
}
.canvas-tools button,
.viewport-tools button {
    display: inline-flex;
    gap: 5px;
    align-items: center;
    justify-content: center;
    padding: 5px 7px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--wf-ink-2);
    cursor: pointer;
    font: inherit;
    font-size: 12px;
    white-space: nowrap;
}
.canvas-tools button:hover:not(:disabled),
.viewport-tools button:hover {
    background: var(--wf-primary-light);
    color: var(--wb-accent);
}
.canvas-tools button:disabled {
    opacity: 0.42;
    cursor: default;
}
.context-tools {
    flex: 1;
    display: flex;
    gap: 5px;
    align-items: center;
    justify-content: flex-end;
    min-width: 80px;
}
.context-name {
    font-size: 12px;
    color: var(--wb-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.canvas-tools .context-add {
    background: var(--wf-primary-light);
    color: var(--wb-accent);
}
.canvas-tools .context-delete:hover:not(:disabled) {
    background: #fff0ee;
    color: #a82c24;
}
.quick-icon {
    margin-right: 6px;
}
.canvas-instruction,
.viewport-tools {
    position: absolute;
    bottom: 14px;
    left: 12px;
    z-index: 2;
    border: 1px solid var(--wb-line);
    border-radius: 6px;
    background: #fff;
}
.canvas-instruction {
    left: 12px;
    bottom: auto;
    top: 55px;
    padding: 5px 8px;
    font-size: 11px;
    color: var(--wf-ink-2);
    pointer-events: none;
}
.viewport-tools {
    display: flex;
    align-items: center;
    gap: 3px;
    padding: 2px;
    box-shadow: var(--wf-shadow-card);
}
.viewport-tools > span {
    min-width: 35px;
    text-align: center;
    color: var(--wb-muted);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
}
.viewport-tools .fit {
    border-left: 1px solid var(--wb-line);
    border-radius: 0;
}
.designer-inspector {
    border-left: 1px solid var(--wb-line);
}
.problems {
    border-top: 1px solid var(--wb-line);
}
.problems-header {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 10px 12px;
    border: 0;
    background: #fff;
    color: var(--wb-ink);
    font: inherit;
    font-size: 12px;
    text-align: left;
    cursor: pointer;
    flex-wrap: wrap;
}
.problems-header:hover {
    background: #f8f9fd;
}
.problem-count {
    border-radius: 4px;
    padding: 2px 5px;
}
.error {
    color: #a82c24;
}
.warning {
    color: #875600;
}
.problem-count.error {
    background: #fff0ee;
}
.problem-count.warning {
    background: #fff4de;
}
.check-state {
    margin-left: auto;
    color: var(--wb-muted);
}
.problems-list {
    max-height: 205px;
    overflow: auto;
    border-top: 1px solid var(--wb-line);
    padding: 4px 0;
}
.no-issues {
    font-size: 12px;
    color: var(--wb-muted);
    margin: 0;
    padding: 12px;
}
.problem-row {
    display: grid;
    grid-template-columns: 32px minmax(95px, 18%) minmax(0, 1fr) 15px;
    align-items: baseline;
    gap: 8px;
    width: 100%;
    background: #fff;
    color: var(--wb-ink);
    border: 0;
    padding: 8px 12px;
    margin: 0;
    text-align: left;
    font: inherit;
    font-size: 12px;
}
.problem-row b {
    overflow-wrap: anywhere;
}
button.problem-row {
    cursor: pointer;
}
button.problem-row:hover {
    background: var(--wf-primary-light);
}
@container (max-width: 1080px) {
    .designer-stage {
        grid-template-columns: 118px minmax(0, 1fr) 260px;
    }
    .node-palette {
        padding-inline: 7px;
    }
}
@container (max-width: 820px) {
    .designer-stage {
        height: auto;
        grid-template-columns: minmax(0, 1fr) 248px;
        grid-template-rows: auto 460px;
    }
    .node-palette {
        grid-column: 1 / -1;
        display: flex;
        align-items: center;
        gap: 10px;
        border-right: 0;
        border-bottom: 1px solid var(--wb-line);
        padding: 6px 8px;
        flex-wrap: wrap;
    }
    .node-palette h2 {
        margin: 0;
        font-size: 12px;
    }
    .palette-group {
        display: flex;
        flex-wrap: wrap;
    }
    .palette-group + .palette-group {
        margin: 0;
        padding: 0;
        border: 0;
    }
    .palette-group h3 {
        display: none;
    }
    .palette-item {
        width: auto;
    }
    .context-name {
        display: none;
    }
}
@container (max-width: 560px) {
    .designer-stage {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto 390px auto;
    }
    .designer-inspector {
        border-left: 0;
        border-top: 1px solid var(--wb-line);
        max-height: 480px;
    }
    .node-palette h2 {
        flex: 0 0 100%;
    }
    .canvas-tools {
        min-height: 44px;
    }
    .problem-row {
        grid-template-columns: 28px 80px minmax(0, 1fr) 12px;
        gap: 4px;
    }
}
</style>
