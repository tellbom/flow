<template>
    <aside class="inspector" aria-label="元素属性">
        <header class="inspector-heading" v-if="element">
            <span class="element-icon" :class="elementIcon" aria-hidden="true" />
            <div>
                <p>{{ typeLabel }}</p>
                <h2>{{ elementName(element) }}</h2>
            </div>
        </header>
        <header v-else class="inspector-heading">
            <div>
                <p>流程结构</p>
                <h2>人工审批节点</h2>
            </div>
        </header>

        <div v-if="!element" class="inspector-body overview">
            <p class="hint">点击画布上的节点或连线编辑。要在两个步骤间增加审批，先选中它们之间的连线。</p>
            <button v-for="node in tasks" :key="node.id" type="button" class="route-row" @click="$emit('focus', node.id)">
                <span class="bpmn-icon-user-task" aria-hidden="true" />
                <span>{{ elementName(node) }}</span>
                <span class="row-end">{{ node.isStarter ? '发起人' : '编辑 ›' }}</span>
            </button>
            <p v-if="!tasks.length" class="hint">使用左侧的「人工审批」添加办理节点。</p>
        </div>

        <div v-else :key="element.id" class="inspector-body">
            <section v-if="issues.length" class="element-issues" aria-label="当前元素的问题">
                <p v-for="issue in issues" :key="issue.code + issue.message" :class="issue.severity">{{ issue.message }}</p>
            </section>
            <section class="property-section">
                <label class="field">
                    <span>{{ isFlow ? '连线名称' : '节点名称' }}</span>
                    <WorkbenchTextField :model-value="element.name" :placeholder="elementName(element)" @change="edit({ name: $event.trim() })" />
                </label>
            </section>

            <template v-if="isTask">
                <section class="property-section">
                    <h3>人员如何办理</h3>
                    <el-select :model-value="element.mode" aria-label="办理方式" @change="setTaskMode">
                        <el-option v-for="mode in visibleTaskModes" :key="mode.value" :value="mode.value" :label="mode.label" />
                    </el-select>
                    <p class="hint">
                        {{ element.isStarter ? '由发起当前流程的人办理。' : taskModes.find((mode) => mode.value === element?.mode)?.description }}
                    </p>
                </section>
                <section class="property-section">
                    <h3>办理权限</h3>
                    <div class="switch-row">
                        <label for="inspector-candidate-lock">仅限推荐人员</label>
                        <el-switch
                            id="inspector-candidate-lock"
                            :model-value="!!policy?.restrictToRecommended"
                            @change="$emit('policy', { restrictToRecommended: !!$event })"
                        />
                    </div>
                    <div class="switch-row">
                        <label for="inspector-transfer">允许转派</label>
                        <el-switch
                            id="inspector-transfer"
                            :model-value="!!policy?.canReassign"
                            @change="$emit('policy', { canReassign: !!$event })"
                        />
                    </div>
                    <div class="field">
                        <div class="field-label-row">
                            <span>可退回到</span>
                            <el-button v-if="starterTask && !hasStarterReject" link type="primary" size="small" @click="addStarterReject">
                                + 退回发起人
                            </el-button>
                        </div>
                        <el-select
                            :model-value="policy?.rejectTo || []"
                            aria-label="可退回到"
                            multiple
                            clearable
                            collapse-tags
                            placeholder="选择人工节点"
                            @change="$emit('policy', { rejectTo: $event })"
                        >
                            <el-option v-for="node in rejectTargets" :key="node.id" :value="node.id" :label="elementName(node)">
                                <span>{{ elementName(node) }}</span
                                ><small class="target-id">{{ node.id }}</small>
                            </el-option>
                        </el-select>
                    </div>
                </section>
                <section class="property-section">
                    <h3>业务页面与回调</h3>
                    <label class="field">
                        <span>业务页面标识</span>
                        <WorkbenchTextField
                            :model-value="policy?.pageCode"
                            placeholder="例如：/forms/purchase-approve"
                            @change="$emit('policy', { pageCode: $event.trim() })"
                        />
                    </label>
                    <div class="field">
                        <span>节点回调</span>
                        <el-select :model-value="callbackMode" aria-label="节点回调" @change="setCallback">
                            <el-option value="inherit" label="继承流程回调" />
                            <el-option value="disabled" label="禁用此节点回调" />
                            <el-option value="custom" label="自定义地址" />
                        </el-select>
                        <WorkbenchTextField
                            v-if="callbackMode === 'custom'"
                            :model-value="policy?.callbackUrl || ''"
                            aria-label="节点回调地址"
                            placeholder="https://业务系统/回调接口"
                            @change="setCallbackUrl"
                        />
                        <div v-if="callbackMode === 'custom'" class="callback-helper">
                            <el-button link type="primary" size="small" @click="setCallbackUrl(workbenchMockCallbackUrl)">
                                填入模拟接收地址
                            </el-button>
                            <p class="hint">写入节点 JSON 的 <code>callbackUrl</code> 字段；每办理完此节点即向该地址 POST 回调通知 JSON。</p>
                        </div>
                    </div>
                </section>
                <details class="property-section advanced">
                    <summary>引擎高级绑定（技术人员）</summary>
                    <div class="advanced-fields">
                        <h3>人员绑定</h3>
                        <p v-if="element.automaticBinding" class="hint">默认值由工作台生成。对接已有流程变量时可在这里修改。</p>
                        <label class="field">
                            <span>办理人表达式</span>
                            <WorkbenchTextField :model-value="element.assignee" @change="edit({ assignee: $event.trim() })" />
                        </label>
                        <div class="switch-row">
                            <label for="inspector-sequential">依次办理</label>
                            <el-switch
                                id="inspector-sequential"
                                :model-value="element.mode === 'sequential'"
                                @change="setTaskMode($event ? 'sequential' : 'all')"
                            />
                        </div>
                        <template v-if="element.mode !== 'single'">
                            <label class="field">
                                <span>人员集合</span>
                                <WorkbenchTextField :model-value="element.collection" @change="edit({ collection: $event.trim() })" />
                            </label>
                            <label class="field">
                                <span>集合内单人变量</span>
                                <WorkbenchTextField :model-value="element.elementVariable" @change="edit({ elementVariable: $event.trim() })" />
                            </label>
                            <label class="field">
                                <span>自定义完成条件</span>
                                <WorkbenchTextField :model-value="element.completion" @change="edit({ completion: $event.trim() })" />
                            </label>
                        </template>
                        <div class="hint-header">
                            <h3>联调变量提示</h3>
                            <el-button size="small" @click="addHint">添加</el-button>
                        </div>
                        <div v-for="(hint, index) in policy?.inputHints || []" :key="index" class="input-hint">
                            <WorkbenchTextField
                                :model-value="hint.name"
                                placeholder="变量名称"
                                aria-label="变量名称"
                                @change="updateHint(index, { name: $event.trim() })"
                            />
                            <el-select :model-value="hint.stage" aria-label="填写阶段" @change="updateHint(index, { stage: $event })">
                                <el-option value="start" label="发起时填写" />
                                <el-option value="complete" label="办理此节点时填写" />
                            </el-select>
                            <WorkbenchTextField
                                :model-value="hint.description"
                                placeholder="填写说明"
                                aria-label="填写说明"
                                @change="updateHint(index, { description: $event })"
                            />
                            <el-button text type="danger" size="small" @click="removeHint(index)">删除提示</el-button>
                        </div>
                    </div>
                </details>
            </template>

            <section v-if="isGateway || element.outgoing.length" class="property-section">
                <h3>
                    {{ isGateway ? '出口连线' : '下一步连线' }} <span>{{ element.outgoing.length }}</span>
                </h3>
                <p v-if="isGateway" class="hint">{{ gatewayHint }}</p>
                <el-button
                    v-if="isExclusive && element.outgoing.length === 0"
                    type="primary"
                    plain
                    size="small"
                    style="margin-top: 8px; width: 100%"
                    @click="$emit('generateBranches', element.id)"
                >
                    一键生成「通过 / 不通过」双分支
                </el-button>
                <button v-for="branch in element.outgoing" :key="branch.id" type="button" class="route-row" @click="$emit('focus', branch.id)">
                    <span class="bpmn-icon-connection-multi" aria-hidden="true" />
                    <span>{{ branch.name || elementName(branch.target) }}</span>
                    <span
                        class="row-end"
                        :title="branch.condition || undefined"
                        :class="{
                            attention:
                                isExclusive &&
                                ((element.outgoing.length > 1 && !branch.isDefault && !branch.condition) || isDuplicateBranch(branch)),
                            duplicate: isExclusive && isDuplicateBranch(branch),
                        }"
                    >
                        {{
                            isExclusive
                                ? branch.isDefault
                                    ? '默认'
                                    : branch.condition
                                      ? isDuplicateBranch(branch)
                                        ? `重复：${branch.condition}`
                                        : branch.condition
                                      : element.outgoing.length > 1
                                        ? '待设置'
                                        : '直接通过'
                                : '›'
                        }}
                    </span>
                </button>
            </section>

            <section v-if="isFlow && element.source && element.target" class="property-section">
                <div class="flow-path">
                    <button type="button" @click="$emit('focus', element.source.id)">{{ elementName(element.source) }}</button>
                    <span aria-hidden="true">→</span>
                    <button type="button" @click="$emit('focus', element.target.id)">{{ elementName(element.target) }}</button>
                </div>
                <template v-if="element.source.type === 'bpmn:ExclusiveGateway'">
                    <h3>何时走这条线</h3>
                    <div class="choice-group" aria-label="分支方式">
                        <button type="button" :aria-pressed="!editingDefault" @click="editingDefault = false">满足条件时</button>
                        <button type="button" :aria-pressed="element.isDefault && editingDefault" @click="useDefault">其他条件都不满足时</button>
                    </div>
                    <p v-if="editingDefault" class="hint">此网关只保留一个默认出口。</p>
                    <template v-else>
                        <label class="field expression-toggle">
                            <el-switch v-model="expressionMode" aria-label="使用 Flowable 表达式" /> 使用 Flowable 表达式
                        </label>
                        <label v-if="expressionMode" class="field">
                            <span>条件表达式</span>
                            <el-input v-model="expression" type="textarea" :rows="3" placeholder="${decision == true}" @blur="tryAutoSaveRule" />
                        </label>
                        <template v-else>
                            <label class="field">
                                <span>流程变量</span>
                                <el-input v-model="rule.field" placeholder="例如 amount" @blur="tryAutoSaveRule" />
                            </label>
                            <div class="rule-comparison">
                                <div class="field">
                                    <span>比较方式</span>
                                    <el-select v-model="rule.operator" aria-label="比较方式" @change="tryAutoSaveRule">
                                        <el-option v-for="operator in operators" :key="operator.value" v-bind="operator" />
                                    </el-select>
                                </div>
                                <div class="field">
                                    <span>值的类型</span>
                                    <el-select v-model="rule.type" aria-label="值的类型" @change="changeRuleType">
                                        <el-option label="是 / 否" value="boolean" />
                                        <el-option label="数字" value="number" />
                                        <el-option label="文本" value="text" />
                                    </el-select>
                                </div>
                            </div>
                            <div v-if="rule.type === 'boolean'" class="field">
                                <span>比较值</span>
                                <el-select v-model="rule.value" aria-label="比较值" @change="tryAutoSaveRule">
                                    <el-option label="是（true）" value="true" />
                                    <el-option label="否（false）" value="false" />
                                </el-select>
                            </div>
                            <label v-else class="field">
                                <span>比较值</span>
                                <el-input v-model="rule.value" :placeholder="rule.type === 'number' ? '例如 1000' : '例如 已通过'" @blur="tryAutoSaveRule" />
                            </label>
                        </template>
                        <div class="rule-actions">
                            <el-button class="save-rule" :disabled="!ruleChanged" @click="saveRule">保存条件</el-button>
                            <el-button v-if="!expressionMode && rule.field.trim()" class="save-rule" text type="primary" @click="syncFlowNameFromRule">
                                同步连线名称
                            </el-button>
                        </div>
                        <p v-if="ruleError" class="field-error" role="alert">{{ ruleError }}</p>
                    </template>
                </template>
                <template v-else-if="element.source.type === 'bpmn:ParallelGateway'">
                    <p class="hint">网关触发时，这条连线与其他出口一同执行。</p>
                </template>
                <details v-else-if="element.condition" class="advanced">
                    <summary>已有 Flowable 条件</summary>
                    <WorkbenchTextField
                        :model-value="element.condition"
                        type="textarea"
                        :rows="3"
                        aria-label="已有条件表达式"
                        @change="edit({ condition: $event.trim() })"
                    />
                </details>
            </section>

            <section v-if="element.type === 'bpmn:ServiceTask'" class="property-section">
                <h3>服务实现</h3>
                <p class="hint">{{ element.serviceType || element.implementation || '待配置' }}</p>
                <el-button @click="replaceService">使用框架回调</el-button>
            </section>
            <details class="property-section technical">
                <summary>元素标识</summary>
                <code>{{ element.id }}</code>
            </details>
            <div v-if="element.type !== 'bpmn:Process'" class="property-section inspector-danger">
                <el-button text type="danger" size="small" @click="$emit('delete', element.id)">
                    删除此{{ isFlow ? '连线' : '节点' }}
                </el-button>
            </div>
        </div>
    </aside>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessageBox } from 'element-plus'
import type { WorkbenchIssue } from '/@/api/workflow/workbenchApi'
import { workbenchMockCallbackUrl, type WorkbenchNode } from './workbenchModel'
import WorkbenchTextField from './WorkbenchTextField.vue'
import {
    buildBranchRule,
    elementName,
    nodeTypes,
    readBranchRule,
    type BranchRule,
    type DesignerPatch,
    type DesignerSelection,
    type TaskMode,
} from './designerModel'

const props = defineProps<{ element: DesignerSelection | null; tasks: DesignerSelection[]; policy?: WorkbenchNode; issues: WorkbenchIssue[] }>()
const emit = defineEmits<{
    edit: [id: string, patch: DesignerPatch]
    focus: [id: string]
    policy: [patch: Partial<WorkbenchNode>]
    callback: [id: string]
    delete: [id: string]
    generateBranches: [id: string]
    pendingRule: [id: string, pending: boolean]
}>()

const isTask = computed(() => props.element?.type === 'bpmn:UserTask')
const isFlow = computed(() => props.element?.type === 'bpmn:SequenceFlow')
const isExclusive = computed(() => props.element?.type === 'bpmn:ExclusiveGateway')
const isGateway = computed(() => isExclusive.value || props.element?.type === 'bpmn:ParallelGateway')
const elementInfo = computed(() => Object.values(nodeTypes).find((node) => node.type === props.element?.type))
const typeLabel = computed(() =>
    isFlow.value
        ? '流程连线'
        : props.element?.isStarter
          ? '流程发起'
          : isExclusive.value
            ? '排他网关'
            : props.element?.type === 'bpmn:ServiceTask'
              ? '服务任务'
              : elementInfo.value?.label || 'BPMN 元素'
)
const elementIcon = computed(() => (isFlow.value ? 'bpmn-icon-connection-multi' : elementInfo.value?.icon || 'bpmn-icon-task'))
const gatewayHint = computed(() =>
    isExclusive.value
        ? '设置各出口的判断条件，也可以指定一个默认出口。'
        : props.element!.outgoing.length > 1
          ? '各出口同时执行。进入各分支的人员由发起时预置，或在到达网关前一起确认。'
          : props.element!.incomingCount > 1
            ? '等待所有进入的并行路径到达后，再继续执行。'
            : '添加多个出口即可同时启动多条路径。'
)
const duplicateConditions = computed(() => {
    const counts = new Map<string, number>()
    if (!isExclusive.value || !props.element) return new Set<string>()
    for (const branch of props.element.outgoing) {
        if (branch.isDefault || !branch.condition.trim()) continue
        const normalized = branch.condition.replace(/\s+/g, '')
        counts.set(normalized, (counts.get(normalized) ?? 0) + 1)
    }
    return new Set([...counts.entries()].filter(([, count]) => count > 1).map(([key]) => key))
})
function isDuplicateBranch(branch: { isDefault: boolean; condition: string }): boolean {
    if (branch.isDefault || !branch.condition.trim()) return false
    return duplicateConditions.value.has(branch.condition.replace(/\s+/g, ''))
}
const rejectTargets = computed(() => props.tasks.filter((node) => node.parentId === props.element?.parentId && node.id !== props.element?.id))
const starterTask = computed(() => rejectTargets.value.find((node) => node.isStarter))
const hasStarterReject = computed(() => !!starterTask.value && !!(props.policy?.rejectTo || []).includes(starterTask.value.id))
function addStarterReject() {
    if (!starterTask.value) return
    const current = props.policy?.rejectTo || []
    if (!current.includes(starterTask.value.id)) emit('policy', { rejectTo: [...current, starterTask.value.id] })
}

const taskModes: { value: TaskMode; label: string; description: string }[] = [
    { value: 'single', label: '单人办理', description: '由一名办理人完成。' },
    { value: 'all', label: '并行会签', description: '同时下发给选定人员，全部完成后继续。' },
    { value: 'any', label: '并行或签', description: '同时下发给选定人员，有一人完成即可继续。' },
    { value: 'sequential', label: '依次办理', description: '按照人员顺序逐个办理。' },
    { value: 'custom', label: '自定义多人条件', description: '使用 Flowable 完成表达式。' },
]
const visibleTaskModes = computed(() =>
    taskModes.filter((mode) => ['single', 'all', 'any'].includes(mode.value) || mode.value === props.element?.mode)
)
function edit(patch: DesignerPatch) {
    if (props.element) emit('edit', props.element.id, patch)
}
async function setTaskMode(mode: TaskMode) {
    const task = props.element!
    const crossesAssignmentType = (task.mode === 'single') !== (mode === 'single')
    if (crossesAssignmentType && !task.automaticBinding) {
        try {
            await ElMessageBox.confirm('切换办理方式会替换此节点已有的人员绑定。工作台会按新方式自动生成绑定。', '更换人员绑定', {
                confirmButtonText: '切换',
                cancelButtonText: '保留',
                type: 'warning',
            })
        } catch {
            return
        }
    }
    emit('edit', task.id, { mode })
}

const customCallback = ref(false)
watch(
    () => [props.element?.id, props.policy?.callbackUrl],
    () => {
        customCallback.value = typeof props.policy?.callbackUrl === 'string'
    },
    { immediate: true }
)
const callbackMode = computed(() => (customCallback.value ? 'custom' : props.policy?.callbackUrl === null ? 'disabled' : 'inherit'))
function setCallback(mode: string) {
    customCallback.value = mode === 'custom'
    if (mode !== 'custom') emit('policy', { callbackUrl: mode === 'disabled' ? null : undefined })
}
function setCallbackUrl(url: string) {
    emit('policy', { callbackUrl: url.trim() || undefined })
}
type Hint = NonNullable<WorkbenchNode['inputHints']>[number]
function addHint() {
    emit('policy', { inputHints: [...(props.policy?.inputHints || []), { name: '', stage: 'complete' }] })
}
function updateHint(index: number, patch: Partial<Hint>) {
    emit('policy', { inputHints: props.policy?.inputHints?.map((hint, i) => (i === index ? { ...hint, ...patch } : hint)) })
}
function removeHint(index: number) {
    emit('policy', { inputHints: props.policy?.inputHints?.filter((_, i) => i !== index) })
}
async function replaceService() {
    const id = props.element!.id
    try {
        await ElMessageBox.confirm('将服务实现设置为流程中心的结束回调。', '设置服务任务', {
            confirmButtonText: '应用回调',
            cancelButtonText: '取消',
        })
        emit('callback', id)
    } catch {
        return
    }
}

const blankRuleForName = (name?: string): BranchRule => ({
    field: '',
    operator: '==',
    type: 'boolean',
    value: /^(否|不通过|拒绝|不同意|驳回|false)$/i.test((name || '').trim()) ? 'false' : 'true',
})
const rule = ref(blankRuleForName())
const expression = ref('')
const expressionMode = ref(false)
const editingDefault = ref(false)
const ruleError = ref('')
// Keep incomplete edits for this connection while the operator inspects another element.
const drafts = new Map<string, { condition: string; isDefault: boolean; rule: BranchRule; expression: string; expressionMode: boolean }>()
const operators = computed(() => [
    { value: '==', label: '等于' },
    { value: '!=', label: '不等于' },
    ...(rule.value.type === 'number'
        ? [
              { value: '>', label: '大于' },
              { value: '>=', label: '大于或等于' },
              { value: '<', label: '小于' },
              { value: '<=', label: '小于或等于' },
          ]
        : []),
])
function changeRuleType(type: BranchRule['type']) {
    rule.value.operator = '=='
    rule.value.value = type === 'boolean' ? 'true' : ''
    if (type === 'boolean') tryAutoSaveRule()
}
watch(
    [() => props.element?.id, () => props.element?.condition, () => props.element?.isDefault],
    () => {
        const element = props.element
        const condition = element?.condition || ''
        const parsed = readBranchRule(condition)
        const draft = element ? drafts.get(element.id) : undefined
        const available = draft && draft.condition === condition && draft.isDefault === element?.isDefault ? draft : undefined
        rule.value = available ? { ...available.rule } : parsed || blankRuleForName(element?.name)
        expression.value = available?.expression ?? condition
        expressionMode.value = available?.expressionMode ?? (!!condition && !parsed)
        editingDefault.value = !!element?.isDefault && !available
        ruleError.value = ''
    },
    { immediate: true, flush: 'sync' }
)
const ruleChanged = computed(() => {
    if (!props.element || editingDefault.value) return false
    if (expressionMode.value) return expression.value.trim() !== props.element.condition
    const parsed = readBranchRule(props.element.condition)
    return JSON.stringify(rule.value) !== JSON.stringify(parsed || blankRuleForName(props.element.name))
})
watch(
    [rule, expression, expressionMode, editingDefault],
    () => {
        const element = props.element
        if (element?.source?.type !== 'bpmn:ExclusiveGateway') return
        ruleError.value = ''
        if (ruleChanged.value) {
            drafts.set(element.id, {
                condition: element.condition,
                isDefault: element.isDefault,
                rule: { ...rule.value },
                expression: expression.value,
                expressionMode: expressionMode.value,
            })
        } else drafts.delete(element.id)
        emit('pendingRule', element.id, ruleChanged.value)
    },
    { deep: true }
)
watch(expressionMode, (raw) => {
    if (!raw) {
        const parsed = readBranchRule(expression.value.trim())
        if (parsed) rule.value = parsed
    }
})
function tryAutoSaveRule() {
    if (!props.element || editingDefault.value || props.element.source?.type !== 'bpmn:ExclusiveGateway') return
    if (!ruleChanged.value) return
    try {
        const condition = expressionMode.value ? expression.value.trim() : buildBranchRule(rule.value)
        if (!condition) return
        edit({ condition, isDefault: false })
    } catch {
        // 规则未填完整时不打断输入
    }
}
function flushPendingRule(): boolean {
    if (!props.element || editingDefault.value || props.element.source?.type !== 'bpmn:ExclusiveGateway') return false
    if (!ruleChanged.value) return true
    try {
        const condition = expressionMode.value ? expression.value.trim() : buildBranchRule(rule.value)
        if (!condition) return false
        edit({ condition, isDefault: false })
        return true
    } catch {
        return false
    }
}
function syncFlowNameFromRule() {
    const field = rule.value.field.trim()
    if (!field) return
    let label: string
    if (rule.value.type === 'boolean' && (rule.value.operator === '==' || rule.value.operator === '!=')) {
        const isTrue = rule.value.operator === '==' ? rule.value.value === 'true' : rule.value.value !== 'true'
        label = isTrue ? '是' : '否'
    } else {
        label = `${field} ${rule.value.operator} ${rule.value.value}`.trim()
    }
    edit({ name: label })
}
function saveRule() {
    try {
        const condition = expressionMode.value ? expression.value.trim() : buildBranchRule(rule.value)
        if (!condition) throw new Error('填写条件，或将该出口设为默认。')
        edit({ condition, isDefault: false })
    } catch (error) {
        ruleError.value = (error as Error).message
    }
}
function useDefault() {
    editingDefault.value = true
    edit({ isDefault: true, condition: '' })
}
defineExpose({ flushPendingRule })
</script>

<style scoped>
.inspector {
    background: #fff;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
}
.inspector-heading {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 14px 15px;
    border-bottom: 1px solid var(--wb-line);
}
.inspector-heading > div {
    min-width: 0;
}
.inspector-heading p {
    margin: 0 0 3px;
    font-size: 12px;
    color: var(--wb-muted);
}
.inspector-heading h2 {
    font-size: 16px;
    line-height: 1.35;
    margin: 0;
    overflow-wrap: anywhere;
}
.element-icon {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    flex: 0 0 34px;
    border-radius: 7px;
    background: var(--wf-primary-light);
    color: var(--wb-accent);
    font-size: 18px;
}
.inspector-body {
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
}
.property-section,
.overview {
    padding: 13px 15px;
}
.property-section + .property-section {
    border-top: 1px solid var(--wb-line);
}
.property-section h3 {
    font-size: 13px;
    font-weight: 650;
    margin: 0 0 10px;
}
.property-section h3 span {
    margin-left: 4px;
    color: var(--wb-muted);
    font-weight: 400;
}
.field {
    display: grid;
    gap: 5px;
    min-width: 0;
    font-size: 12px;
    font-weight: 550;
}
.field + .field,
.switch-row + .field {
    margin-top: 9px;
}
.field-label-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
}
.rule-actions {
    display: flex;
    align-items: center;
    gap: 8px;
}
.inspector-danger {
    padding-top: 8px;
    padding-bottom: 10px;
}
.hint {
    color: var(--wb-muted);
    font-size: 12px;
    line-height: 1.55;
    margin: 7px 0 0;
}
.hint:first-child {
    margin-top: 0;
}
.callback-helper {
    margin-top: 6px;
    display: grid;
    gap: 4px;
    justify-items: start;
}
.callback-helper .hint {
    margin: 0;
}
.overview .hint {
    margin-bottom: 10px;
}
.switch-row,
.hint-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 13px;
}
.hint-header {
    margin-top: 12px;
}
.hint-header h3 {
    margin: 0;
}
.advanced summary,
.technical summary {
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    color: var(--wf-ink-2);
}
.advanced-fields,
.input-hint {
    display: grid;
    gap: 8px;
    padding-top: 10px;
}
.input-hint {
    padding: 8px;
    border: 1px solid var(--wb-line);
    border-radius: 6px;
}
.input-hint :deep(.el-button) {
    justify-self: start;
}
.technical code {
    display: block;
    margin-top: 8px;
    word-break: break-word;
    font-size: 11px;
    color: var(--wb-muted);
}
.advanced-fields > h3,
.advanced-fields > .hint {
    margin: 0;
}
.advanced-fields > h3:not(:first-child) {
    margin-top: 10px;
}
.target-id {
    color: var(--wb-muted);
    margin-left: 9px;
}
.route-row {
    width: 100%;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 8px;
    align-items: center;
    text-align: left;
    padding: 8px;
    margin-top: 5px;
    border: 1px solid var(--wb-line);
    border-radius: 6px;
    background: #fff;
    color: var(--wb-ink);
    cursor: pointer;
}
.route-row:hover,
.flow-path button:hover {
    background: var(--wf-primary-light);
    color: var(--wb-accent);
}
.route-row span:nth-child(2) {
    overflow-wrap: anywhere;
}
.row-end {
    color: var(--wb-muted);
    font-size: 11px;
    max-width: 145px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.row-end.attention {
    color: #945900;
}
.row-end.duplicate {
    color: #b91c1c;
    font-weight: 600;
}
.flow-path {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    margin-bottom: 12px;
    color: var(--wb-muted);
    font-size: 12px;
}
.flow-path button {
    border: 0;
    border-radius: 4px;
    background: #eef1f8;
    padding: 4px 6px;
    color: var(--wb-ink);
    cursor: pointer;
    text-align: left;
    overflow-wrap: anywhere;
}
.choice-group {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 3px;
    border-radius: 6px;
    background: #f0f2f7;
}
.choice-group button {
    flex: 1 1 auto;
    cursor: pointer;
    border: 1px solid transparent;
    padding: 5px;
    border-radius: 4px;
    background: transparent;
    color: var(--wf-ink-2);
    font-size: 12px;
}
.choice-group button[aria-pressed='true'] {
    background: white;
    border-color: var(--wb-line);
    color: var(--wb-accent);
    font-weight: 650;
}
.expression-toggle {
    display: flex;
    align-items: center;
    margin: 8px 0 5px;
}
.rule-comparison {
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-items: start;
    gap: 8px;
    margin: 9px 0;
}
.rule-comparison .field {
    margin: 0;
}
.save-rule {
    margin-top: 10px;
}
.field-error,
.element-issues p {
    font-size: 12px;
    margin: 0;
    padding: 8px;
    background: #fff3f1;
    color: #a82c24;
    border-radius: 5px;
    line-height: 1.5;
}
.field-error {
    margin-top: 8px;
}
.element-issues {
    display: grid;
    gap: 5px;
    margin: 10px 15px 0;
}
.element-issues .warning {
    background: #fff7e6;
    color: #875600;
}
</style>
