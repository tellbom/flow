<template><div ref="host" class="workbench-canvas" tabindex="0" aria-label="BPMN 流程编辑画布" /></template>

<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'
import BpmnModeler from 'bpmn-js/lib/Modeler'
import 'bpmn-js/dist/assets/diagram-js.css'
import 'bpmn-js/dist/assets/bpmn-js.css'
import 'bpmn-js/dist/assets/bpmn-font/css/bpmn.css'
import { flowableModdle, configurationModdle, directEntryTaskId, frameworkCallbackProperties } from './workbenchModel'
import { automaticAssignment, generateBpmnAssignments } from './assignmentBindings'
import { nodeTypes, placementFor, type DesignerPatch, type DesignerSelection, type ElementLink, type NodeKind } from './designerModel'

const emit = defineEmits<{
    ready: []
    change: []
    select: [element: DesignerSelection | null]
    warnings: [messages: string[]]
    zoom: [scale: number]
    interactionEnd: []
}>()
const host = ref<HTMLElement>()
function DesignerContextPad(contextPad: any) {
    contextPad.registerProvider(500, {
        getContextPadEntries: () => (entries: Record<string, unknown>) =>
            Object.fromEntries(Object.entries(entries).filter(([key]) => ['connect', 'replace', 'delete', 'append.text-annotation'].includes(key))),
    })
}
DesignerContextPad.$inject = ['contextPad']
let modeler: any
let selected: any = null
let importing = false
let resizeObserver: ResizeObserver | undefined
let resizeFrame = 0
const translate = (text: string, replacements?: Record<string, string>) => {
    const labels: Record<string, string> = {
        'Create start event': '开始事件',
        'Create end event': '结束事件',
        'Create task': '任务',
        'Create expanded sub-process': '子流程',
        'Create exclusive gateway': '排他网关',
        'Activate the hand tool': '移动画布',
        'Activate the lasso tool': '框选',
        'Activate the create/remove space tool': '调整间距',
        'Activate the global connect tool': '连接节点',
        Remove: '删除',
        Delete: '删除',
        'Connect to other element': '连接到其他节点',
        'Add text annotation': '添加批注',
        'Change element': '更换节点类型',
        'User task': '人工任务',
        Task: '普通任务',
        'Service task': '服务任务',
        'Exclusive gateway': '排他网关',
        'Parallel gateway': '并行网关',
        'End event': '结束事件',
        'Start event': '开始事件',
        'Append user task': '添加人工任务',
        'Append task': '添加任务',
        'Append end event': '添加结束事件',
        'Append gateway': '添加网关',
        'Connect using Sequence/MessageFlow or Association': '连接节点',
    }
    let translated = labels[text] || text
    Object.entries(replacements || {}).forEach(([key, value]) => {
        translated = translated.replace(`{${key}}`, value)
    })
    return translated
}
onMounted(() => {
    modeler = new BpmnModeler({
        container: host.value,
        moddleExtensions: { flowable: flowableModdle, pc: configurationModdle },
        additionalModules: [{ translate: ['value', translate], __init__: ['designerContextPad'], designerContextPad: ['type', DesignerContextPad] }],
    } as any)
    modeler.get('commandStack').registerHandler(
        'workbench.edit',
        class {
            preExecute(context: { update: () => void }) {
                context.update()
            }
            execute() {}
            revert() {}
        }
    )
    modeler.on('selection.changed', (event: any) => {
        const single = event.newSelection.length === 1 ? event.newSelection[0] : null
        selected = single?.labelTarget || single
        emit('select', snapshot(selected))
    })
    modeler.on('commandStack.changed', () => {
        if (importing) return
        emit('change')
        emit('select', snapshot(selected))
    })
    modeler.on('canvas.viewbox.changed', (event: any) => emit('zoom', event.viewbox.scale))
    modeler.on(['create.cleanup', 'connect.cleanup', 'global-connect.cleanup', 'drag.canceled'], () => emit('interactionEnd'))
    let previousWidth = 0
    let previousHeight = 0
    resizeObserver = new ResizeObserver(([entry]) => {
        const { width, height } = entry.contentRect
        if (!width || !height) {
            previousWidth = 0
            previousHeight = 0
            cancelAnimationFrame(resizeFrame)
            return
        }
        if (width === previousWidth && height === previousHeight) return
        previousWidth = width
        previousHeight = height
        cancelAnimationFrame(resizeFrame)
        resizeFrame = requestAnimationFrame(() => {
            const canvas = modeler.get('canvas')
            canvas.resized()
            // 面板换行或窗口缩放后重新居中，避免流程沿用旧画布坐标被裁切。
            if (!importing && canvas.getRootElement()) fitCanvas()
        })
    })
    resizeObserver.observe(host.value!)
    host.value?.addEventListener('keydown', onCanvasKeydown)
    emit('ready')
})
onBeforeUnmount(() => {
    host.value?.removeEventListener('keydown', onCanvasKeydown)
    resizeObserver?.disconnect()
    cancelAnimationFrame(resizeFrame)
    modeler?.destroy()
})

function onCanvasKeydown(event: KeyboardEvent) {
    if (event.key !== 'Delete' && event.key !== 'Backspace') return
    const target = event.target as HTMLElement | null
    if (!target || target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
    if (target.closest?.('.djs-direct-editing-parent')) return
    if (selected && selected.type !== 'bpmn:Process') {
        event.preventDefault()
        deleteElement(selected.id)
    }
}

function link(element: any): ElementLink {
    return { id: element.id, name: element.businessObject.name || '', type: element.type }
}
function canvasEntryTaskId(): string | undefined {
    const process = modeler.getDefinitions()?.rootElements.find((element: any) => element.$type === 'bpmn:Process')
    const elements: any[] = process?.flowElements || []
    return directEntryTaskId(
        elements.filter((element) => element.$type === 'bpmn:StartEvent').map((element) => element.id),
        elements
            .filter((element) => element.$type === 'bpmn:SequenceFlow')
            .map((element) => ({
                source: element.sourceRef?.id || '',
                target: element.targetRef?.id || '',
                hasCondition: !!element.conditionExpression,
            })),
        elements.filter((element) => element.$type === 'bpmn:UserTask').map((element) => element.id)
    )
}
function snapshot(element: any, entryTaskId = canvasEntryTaskId() || ''): DesignerSelection | null {
    if (!element || !modeler.get('elementRegistry').get(element.id)) return null
    const bo = element.businessObject
    const loop = bo.loopCharacteristics?.$type === 'bpmn:MultiInstanceLoopCharacteristics' ? bo.loopCharacteristics : undefined
    const completion = loop?.completionCondition?.body || ''
    const value = (key: string) => bo.get(`flowable:${key}`) ?? bo.$attrs?.[`flowable:${key}`] ?? ''
    const assignment = {
        assignee: value('assignee'),
        candidateUsers: value('candidateUsers'),
        candidateGroups: value('candidateGroups'),
        collection: loop?.get('flowable:collection') || '',
        elementVariable: loop?.get('flowable:elementVariable') || '',
        hasBpmnLoopInput: !!(loop?.loopDataInputRef || loop?.loopCardinality),
    }
    const generated = element.type === 'bpmn:UserTask' ? automaticAssignment(element.id, !!loop, element.id === entryTaskId, assignment) : undefined
    const { assignee, collection, elementVariable } = generated ?? assignment
    return {
        ...link(element),
        parentId: element.parent?.id || '',
        isStarter: !loop && assignee === '${starterAssignee}',
        automaticBinding: !!generated,
        assignee,
        mode: !loop
            ? 'single'
            : loop.isSequential
              ? 'sequential'
              : completion.replaceAll(' ', '') === '${nrOfCompletedInstances>=1}'
                ? 'any'
                : completion
                  ? 'custom'
                  : 'all',
        collection,
        elementVariable,
        completion,
        condition: bo.conditionExpression?.body || '',
        isDefault: element.source?.businessObject?.default === bo,
        source: element.source ? link(element.source) : undefined,
        target: element.target ? link(element.target) : undefined,
        incomingCount: element.incoming?.filter(isSequence).length || 0,
        outgoing: (element.outgoing || []).filter(isSequence).map((flow: any) => ({
            ...link(flow),
            target: link(flow.target),
            condition: flow.businessObject.conditionExpression?.body || '',
            isDefault: bo.default === flow.businessObject,
        })),
        serviceType: value('type'),
        implementation: value('delegateExpression') || value('class') || value('expression'),
    }
}

function isSequence(element: any) {
    return element.type === 'bpmn:SequenceFlow'
}

function diagramElements(): DesignerSelection[] {
    const entry = canvasEntryTaskId() || ''
    return (modeler.get('elementRegistry').getAll() as any[])
        .filter((element) => !element.labelTarget && (isSequence(element) || element.businessObject?.$instanceOf('bpmn:FlowNode')))
        .map((element) => snapshot(element, entry)!)
}

async function applyAutoLayoutXml(xml: string, force = false): Promise<string> {
    const original = new DOMParser().parseFromString(xml, 'application/xml')
    if (original.querySelector('parsererror')) throw new Error('BPMN XML 格式错误。')
    const diagramNamespace = 'http://www.omg.org/spec/BPMN/20100524/DI'
    const existingDiagrams = Array.from(original.getElementsByTagNameNS(diagramNamespace, 'BPMNDiagram'))
    // Flowable 历史资源可能只有空的 Diagram/Plane 外壳，并没有任何节点坐标。
    if (!force && existingDiagrams.some((diagram) => diagram.getElementsByTagNameNS(diagramNamespace, 'BPMNShape').length)) {
        return xml
    }
    const { layoutProcess } = await import('bpmn-auto-layout')
    // 布局器依赖 incoming/outgoing 引用，旧手写文件通常只保留 sequenceFlow。
    // 引用仅补在布局副本中，原始执行 XML 不受影响。
    const layoutInput = original.cloneNode(true) as Document
    for (const flow of Array.from(layoutInput.getElementsByTagNameNS('http://www.omg.org/spec/BPMN/20100524/MODEL', 'sequenceFlow'))) {
        const flowId = flow.getAttribute('id')
        if (!flowId) continue
        for (const [attribute, reference] of [
            ['sourceRef', 'outgoing'],
            ['targetRef', 'incoming'],
        ]) {
            const node = Array.from(flow.parentElement?.children || []).find(
                (element) => element.getAttribute('id') === flow.getAttribute(attribute)
            )
            if (!node || Array.from(node.children).some((element) => element.localName === reference && element.textContent === flowId))
                continue
            const link = layoutInput.createElementNS('http://www.omg.org/spec/BPMN/20100524/MODEL', 'bpmn:' + reference)
            link.textContent = flowId
            node.appendChild(link)
        }
    }
    const layout = new DOMParser().parseFromString(await layoutProcess(new XMLSerializer().serializeToString(layoutInput)), 'application/xml')
    // 自动布局只取 DI，绝不使用布局器重写原始执行语义或未知扩展。
    const diagram = layout.getElementsByTagNameNS(diagramNamespace, 'BPMNDiagram')[0]
    if (!diagram) throw new Error('无法为此流程自动布局，请确保节点之间连线完整。')
    for (const attribute of Array.from(layout.documentElement.attributes))
        if (attribute.name.startsWith('xmlns:') && !original.documentElement.hasAttribute(attribute.name))
            original.documentElement.setAttributeNS('http://www.w3.org/2000/xmlns/', attribute.name, attribute.value)
    existingDiagrams.forEach((existing) => existing.remove())
    original.documentElement.appendChild(original.importNode(diagram, true))
    return new XMLSerializer().serializeToString(original)
}

async function importXml(xml: string) {
    importing = true
    try {
        xml = await applyAutoLayoutXml(xml, false)
        const { warnings } = await modeler.importXML(xml)
        emit(
            'warnings',
            (warnings || []).map((warning: any) => warning.message || String(warning))
        )
        fitCanvas()
        selected = null
        emit('select', null)
    } finally {
        importing = false
    }
}

async function autoLayout() {
    const { xml } = await modeler.saveXML({ format: true })
    const relaid = await applyAutoLayoutXml(xml, true)
    importing = true
    try {
        await modeler.importXML(relaid)
        fitCanvas()
        selected = null
        emit('select', null)
    } finally {
        importing = false
    }
    emit('change')
}
async function exportXml(): Promise<string> {
    const { xml } = await modeler.saveXML({ format: true })
    return generateBpmnAssignments(xml)
}
function updateElement(id: string, patch: DesignerPatch) {
    const element = modeler.get('elementRegistry').get(id)
    if (!element) throw new Error('此元素已从画布移除。')
    const current = snapshot(element)!
    if (Object.entries(patch).every(([key, value]) => current[key as keyof DesignerPatch] === value)) return
    const value = { ...current, ...patch }
    const moddle = modeler.get('moddle')
    const modeling = modeler.get('modeling')
    const modeChanged = 'mode' in patch && current.mode !== value.mode
    const assignmentKindChanged = modeChanged && (current.mode === 'single') !== (value.mode === 'single')
    const bindingEdited = 'assignee' in patch || 'collection' in patch || 'elementVariable' in patch
    // When editing a generated binding, persist the other generated values with the override.
    const keepGeneratedFields = current.automaticBinding && bindingEdited
    const renameAssigneeReference =
        'elementVariable' in patch &&
        !('assignee' in patch) &&
        !!current.elementVariable &&
        current.assignee === '${' + current.elementVariable + '.asText()}'
    if (renameAssigneeReference && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(value.elementVariable))
        throw new Error('集合内单人变量需使用有效的变量名，例如 reviewer。')
    const update = () => {
        const properties: Record<string, any> = {}
        if ('name' in patch) properties.name = value.name || undefined
        if ('assignee' in patch || keepGeneratedFields || renameAssigneeReference)
            properties['flowable:assignee'] = renameAssigneeReference ? '${' + value.elementVariable + '.asText()}' : value.assignee || undefined
        if (assignmentKindChanged) {
            properties['flowable:assignee'] = undefined
            properties['flowable:candidateUsers'] = undefined
            properties['flowable:candidateGroups'] = undefined
        }
        const loopChanged = keepGeneratedFields || ['mode', 'collection', 'elementVariable', 'completion'].some((key) => key in patch)
        if (element.type === 'bpmn:UserTask' && assignmentKindChanged && value.mode === 'single') properties.loopCharacteristics = undefined
        if (element.type === 'bpmn:UserTask' && loopChanged && value.mode !== 'single') {
            const previousLoop = element.businessObject.loopCharacteristics
            const existing = previousLoop?.$type === 'bpmn:MultiInstanceLoopCharacteristics' ? previousLoop : undefined
            const loop = existing || moddle.create('bpmn:MultiInstanceLoopCharacteristics')
            const loopProperties: Record<string, any> = {
                isSequential: value.mode === 'sequential',
            }
            if ('collection' in patch || keepGeneratedFields) loopProperties['flowable:collection'] = value.collection || undefined
            if ('elementVariable' in patch || keepGeneratedFields) loopProperties['flowable:elementVariable'] = value.elementVariable || undefined
            const condition =
                !modeChanged || value.mode === 'custom' ? value.completion : value.mode === 'any' ? '${nrOfCompletedInstances >= 1}' : ''
            if (condition !== (existing?.completionCondition?.body || '')) {
                loopProperties.completionCondition = condition
                    ? moddle.create('bpmn:FormalExpression', { body: condition, language: existing?.completionCondition?.language })
                    : undefined
                if (loopProperties.completionCondition) loopProperties.completionCondition.$parent = loop
            }
            if (existing) modeling.updateModdleProperties(element, loop, loopProperties)
            else {
                Object.entries(loopProperties).forEach(([key, val]) => loop.set(key, val))
                properties.loopCharacteristics = loop
                loop.$parent = element.businessObject
            }
        }
        if (isSequence(element)) {
            if ('condition' in patch && value.condition !== current.condition) {
                const expression = value.condition ? moddle.create('bpmn:FormalExpression', { body: value.condition }) : undefined
                if (expression) expression.$parent = element.businessObject
                properties.conditionExpression = expression
            }
            const source = element.source
            if ('isDefault' in patch && source?.type === 'bpmn:ExclusiveGateway' && value.isDefault !== current.isDefault) {
                modeling.updateProperties(source, { default: value.isDefault ? element.businessObject : undefined })
            }
        }
        if (Object.keys(properties).length) modeling.updateProperties(element, properties)
    }
    modeler.get('commandStack').execute('workbench.edit', { update })
}
function processInfo() {
    const definition = modeler.getDefinitions().rootElements.find((element: any) => element.$type === 'bpmn:Process')
    return { key: definition?.id || '', name: definition?.name || '' }
}
function updateProcess(key: string, name: string) {
    if (!/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(key)) throw new Error('流程标识格式不正确。')
    const root = modeler.getDefinitions().rootElements.find((element: any) => element.$type === 'bpmn:Process')
    if (root?.id === key && (root.name || '') === name && root.isExecutable) return
    const element = modeler.get('elementRegistry').get(root.id)
    if (!element) throw new Error('请在 XML 中修改此协作流程的标识。')
    modeler.get('modeling').updateProperties(element, { id: key, name, isExecutable: true })
}
function focus(id: string) {
    const element = modeler.get('elementRegistry').get(id)
    if (element) {
        modeler.get('canvas').scrollToElement(element)
        modeler.get('selection').select(element)
    }
}
function makeShape(kind: NodeKind) {
    const { type, label } = nodeTypes[kind]
    const moddle = modeler.get('moddle')
    const bo = modeler.get('bpmnFactory').create(type, { name: label })
    if (kind === 'callback') {
        const properties = frameworkCallbackProperties(moddle)
        Object.entries(properties).forEach(([key, value]) => bo.set(key, value))
        properties.extensionElements.$parent = bo
    }
    return modeler.get('elementFactory').createShape({ type, businessObject: bo })
}

function insertPosition(flow: any, shape: any) {
    const spans = flow.waypoints
        .slice(1)
        .map((end: { x: number; y: number }, index: number) => {
            const start = flow.waypoints[index]
            return { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2, length: Math.hypot(end.x - start.x, end.y - start.y) }
        })
        .sort((a: { length: number }, b: { length: number }) => b.length - a.length)
    const { x, y } = spans[0]
    const nearby = flow.parent.children.filter((element: any) => !element.waypoints && !element.labelTarget)
    const overlaps = (candidateY: number) =>
        nearby.some(
            (element: any) =>
                x + shape.width / 2 + 16 > element.x &&
                x - shape.width / 2 - 16 < element.x + element.width &&
                candidateY + shape.height / 2 + 16 > element.y &&
                candidateY - shape.height / 2 - 16 < element.y + element.height
        )
    if (!overlaps(y)) return { x, y }
    let offset = 120
    while (overlaps(y + offset) && overlaps(y - offset)) offset += 120
    return { x, y: overlaps(y + offset) ? y - offset : y + offset }
}

function makeInsertionRoom(flow: any, shape: any) {
    const { parent, source, target, waypoints } = flow
    if (parent.type !== 'bpmn:Process' || waypoints.length !== 2 || waypoints[0].y !== waypoints[1].y) return
    const gap = target.x - (source.x + source.width)
    const extra = shape.width + 112 - gap
    if (gap <= 0 || extra <= 0) return
    // Shift shapes after a straight, left-to-right connection to keep new steps aligned.
    const affected = parent.children.filter((element: any) => !element.waypoints && !element.labelTarget && element.x >= target.x)
    modeler.get('modeling').moveElements(affected, { x: extra, y: 0 })
}

function addNode(kind: NodeKind, event: MouseEvent, freePlacement = false): boolean {
    const shape = makeShape(kind)
    const operation = kind === 'start' || freePlacement ? 'place' : placementFor(snapshot(selected))
    if (operation === 'place') {
        modeler.get('create').start(event, shape)
        return true
    }
    const rules = modeler.get('bpmnRules')
    if (operation === 'insert') {
        if (kind === 'end') throw new Error('要结束一条路径，请从该路径的末端添加结束事件。')
        const flow = selected
        const candidate = { businessObject: shape.businessObject, parent: flow.parent }
        if (
            !rules.canInsert(shape, flow) ||
            !rules.canConnectSequenceFlow(flow.source, candidate) ||
            !rules.canConnectSequenceFlow(candidate, flow.target)
        )
            throw new Error('此节点无法插到这条连线上。')
        modeler.get('commandStack').execute('workbench.edit', {
            update: () => {
                const modeling = modeler.get('modeling')
                const target = flow.target
                makeInsertionRoom(flow, shape)
                const position = insertPosition(flow, shape)
                modeling.createShape(shape, position, flow.parent)
                // Keep the original exit on its gateway so its condition and default reference stay valid.
                modeling.reconnectEnd(flow, shape, position)
                modeling.connect(shape, target, { type: 'bpmn:SequenceFlow' })
            },
        })
    } else {
        modeler.get('autoPlace').append(selected, shape)
    }
    focus(shape.id)
    return false
}

function connectNodes(event: MouseEvent) {
    const current = snapshot(selected)
    if (
        current &&
        [
            'bpmn:StartEvent',
            'bpmn:UserTask',
            'bpmn:ServiceTask',
            'bpmn:Task',
            'bpmn:SubProcess',
            'bpmn:ExclusiveGateway',
            'bpmn:ParallelGateway',
            'bpmn:InclusiveGateway',
        ].includes(current.type)
    ) {
        modeler.get('connect').start(event, selected, undefined, true)
        return 'target'
    }
    modeler.get('globalConnect').start(event, true)
    return 'source'
}

function applyCallback(id: string) {
    const element = modeler.get('elementRegistry').get(id)
    if (element?.type !== 'bpmn:ServiceTask') throw new Error('先选择服务任务。')
    const properties = frameworkCallbackProperties(modeler.get('moddle'), element.businessObject.extensionElements?.values || [])
    properties.extensionElements.$parent = element.businessObject
    modeler.get('modeling').updateProperties(element, { ...properties, name: element.businessObject.name || '结束回调' })
}
function deleteElement(id?: string) {
    const target = id ? modeler.get('elementRegistry').get(id) : selected
    if (!target || target.type === 'bpmn:Process') return
    modeler.get('modeling').removeElements([target])
}
function generateYesNoBranches(gatewayId: string) {
    const registry = modeler.get('elementRegistry')
    const gateway = registry.get(gatewayId)
    if (!gateway || gateway.type !== 'bpmn:ExclusiveGateway') throw new Error('请先选中一个排他网关。')
    modeler.get('commandStack').execute('workbench.edit', {
        update: () => {
            const modeling = modeler.get('modeling')
            const moddle = modeler.get('moddle')
            const approveShape = makeShape('user')
            approveShape.businessObject.name = '通过后复审'
            modeling.createShape(approveShape, { x: gateway.x + 195, y: gateway.y - 55 }, gateway.parent)
            const approveFlow = modeling.connect(gateway, approveShape, { type: 'bpmn:SequenceFlow' })
            const approveExpr = moddle.create('bpmn:FormalExpression', { body: '${approved == true}' })
            approveExpr.$parent = approveFlow.businessObject
            modeling.updateProperties(approveFlow, { name: '通过', conditionExpression: approveExpr })

            const existingEnd =
                registry
                    .getAll()
                    .find((el: any) => !el.labelTarget && el.parent === gateway.parent && el.type === 'bpmn:ServiceTask' && el.id?.startsWith('Callback')) ||
                registry
                    .getAll()
                    .find((el: any) => !el.labelTarget && el.parent === gateway.parent && el.type === 'bpmn:EndEvent')
            let rejectTarget = existingEnd
            if (!rejectTarget) {
                rejectTarget = makeShape('end')
                modeling.createShape(rejectTarget, { x: gateway.x + 195, y: gateway.y + 85 }, gateway.parent)
            }
            const rejectFlow = modeling.connect(gateway, rejectTarget, { type: 'bpmn:SequenceFlow' })
            modeling.updateProperties(rejectFlow, { name: '不通过（默认）' })
            modeling.updateProperties(gateway, { default: rejectFlow.businessObject })
        },
    })
    focus(gateway.id)
}
function fitCanvas() {
    const canvas = modeler.get('canvas')
    const { inner, outer } = canvas.viewbox(false)
    if (!inner.width || !inner.height || !outer.width || !outer.height) return
    const left = 28
    const top = 28
    const width = Math.max(1, outer.width - left - 24)
    const height = Math.max(1, outer.height - top - 72)
    const scale = Math.max(0.1, Math.min(1, width / (inner.width + 48), height / (inner.height + 48)))
    canvas.viewbox({
        x: inner.x - (width / scale - inner.width) / 2 - left / scale,
        y: inner.y - (height / scale - inner.height) / 2 - top / scale,
        width: outer.width / scale,
        height: outer.height / scale,
    })
}
function command(action: 'undo' | 'redo' | 'fit' | 'zoomIn' | 'zoomOut') {
    if (action === 'undo' || action === 'redo') modeler.get('commandStack')[action]()
    else if (action === 'fit') fitCanvas()
    else {
        const canvas = modeler.get('canvas')
        canvas.zoom(canvas.zoom() * (action === 'zoomIn' ? 1.2 : 1 / 1.2))
    }
}
function history() {
    const stack = modeler.get('commandStack')
    return { undo: stack.canUndo(), redo: stack.canRedo() }
}
function highlight(ids: string[]) {
    const canvas = modeler.get('canvas')
    modeler
        .get('elementRegistry')
        .getAll()
        .forEach((element: any) => canvas.removeMarker(element.id, 'wb-active-node'))
    ids.forEach((id) => {
        if (modeler.get('elementRegistry').get(id)) canvas.addMarker(id, 'wb-active-node')
    })
}
defineExpose({
    importXml,
    exportXml,
    autoLayout,
    updateElement,
    processInfo,
    updateProcess,
    focus,
    command,
    highlight,
    addNode,
    deleteElement,
    generateYesNoBranches,
    applyCallback,
    connectNodes,
    diagramElements,
    history,
})
</script>

<style scoped>
.workbench-canvas {
    width: 100%;
    height: 0;
    flex: 1;
    min-height: 0;
    outline: none;
    background-color: #f7f8fc;
    background-image: radial-gradient(circle, #d9dfeb 1px, transparent 1px);
    background-size: 20px 20px;
}
.workbench-canvas :deep(.djs-palette) {
    display: none;
}
.workbench-canvas :deep(.djs-container > svg:focus) {
    outline: none;
}
.workbench-canvas :deep(.djs-container > svg:focus-visible) {
    outline: 2px solid var(--wf-primary-border);
    outline-offset: -2px;
}
.workbench-canvas :deep(.djs-context-pad .entry:hover) {
    background: var(--wf-primary-light);
    color: var(--wf-primary);
}
.workbench-canvas :deep(.djs-context-pad) {
    transform: translateY(calc(-100% + 2px));
}
.workbench-canvas :deep(.djs-context-pad .entry) {
    color: var(--wf-ink-2);
}
.workbench-canvas :deep(.wb-active-node .djs-visual > :first-child) {
    stroke: var(--wf-primary) !important;
    stroke-width: 3px !important;
}
.workbench-canvas :deep(.bjs-powered-by) {
    bottom: 12px;
    right: 12px;
}
</style>
