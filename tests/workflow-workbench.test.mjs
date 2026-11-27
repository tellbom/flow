import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'
import { BpmnModdle } from 'bpmn-moddle'

async function moduleUrl(path, imports = {}) {
    const source = await readFile(new URL('../src/' + path, import.meta.url), 'utf8')
    let javascript = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText
    for (const [specifier, url] of Object.entries(imports)) javascript = javascript.replace("'" + specifier + "'", "'" + url + "'")
    return 'data:text/javascript;base64,' + Buffer.from(javascript).toString('base64')
}

const workbenchModule = await moduleUrl('components/workflow-workbench/workbenchModel.ts')
const {
    parseConfiguration,
    newProcessXml,
    newRequestId,
    starterNode,
    suggestProcessKey,
    createTemplateProcess,
    processTemplates,
    buildApiSnippets,
    flowableModdle,
    configurationModdle,
    frameworkCallbackProperties,
    directEntryTaskId,
    serializePolicies,
} = await import(workbenchModule)
const { readVariables, readPeople } = await import(await moduleUrl('components/workflow-workbench/runnerInputs.ts'))
const { buildBranchRule, readBranchRule, placementFor } = await import(await moduleUrl('components/workflow-workbench/designerModel.ts'))
const { automaticAssignment } = await import(
    await moduleUrl('components/workflow-workbench/assignmentBindings.ts', {
        './workbenchModel': workbenchModule,
        '../../utils/sha256': await moduleUrl('utils/sha256.ts'),
    })
)
const { formatPrettyJson, highlightJsonHtml } = await import(await moduleUrl('components/workflow-workbench/jsonFormat.ts'))

const requestStub =
    'data:text/javascript;base64,' +
    Buffer.from(
        `
    export const responses = new Map();
    export function createProcessRequest(request) {
        return Promise.resolve(responses.get(request.url));
    }
`
    ).toString('base64')
const { responses } = await import(requestStub)
const { compileWorkbenchArtifact, getWorkbenchArtifact } = await import(
    await moduleUrl('api/workflow/workbenchApi.ts', { './processAxios': requestStub })
)

test('工作台在提交发布前识别旧的节点策略接口，回读也给出同样的版本诊断', async () => {
    const compileUrl = '/api/flowable/workbench/compile'
    const artifactUrl = '/api/flowable/workbench/definitions/test_v4/artifact'
    const legacy = { valid: true, bpmnXml: '<definitions/>', slotConfigJson: '[]', issues: [] }
    responses.set(compileUrl, legacy)
    responses.set(artifactUrl, legacy)
    await assert.rejects(compileWorkbenchArtifact(legacy.bpmnXml, '[]'), /旧接口字段 slotConfigJson/)
    await assert.rejects(getWorkbenchArtifact('test_v4'), /旧接口字段 slotConfigJson/)
})

test('区分接口缺少节点策略和编辑器中的无效 JSON', async () => {
    responses.set('/api/flowable/workbench/definitions/test_no_policy/artifact', { bpmnXml: '<definitions/>' })
    await assert.rejects(getWorkbenchArtifact('test_no_policy'), /接口缺少有效的节点策略 JSON/)
    assert.throws(() => parseConfiguration(undefined), /节点 JSON 为空/)
    assert.throws(() => parseConfiguration('undefined'), /节点 JSON 格式有误/)
    assert.deepEqual(parseConfiguration('[{"taskDefinitionKey":"Task_1"}]'), [{ taskDefinitionKey: 'Task_1' }])
})

const emptyAssignment = { assignee: '', collection: '', elementVariable: '', candidateUsers: '', candidateGroups: '', hasBpmnLoopInput: false }

test('设计器使用与服务端一致的节点变量，单人和会签变量相互独立', () => {
    const id = '财务-审批.1'
    const key = createHash('sha256').update(id).digest('hex').slice(0, 16).toUpperCase()
    const single = automaticAssignment(id, false, false, emptyAssignment)
    assert.equal(single.assignee, '${assignee_' + key + '}')
    const multi = automaticAssignment(id, true, false, emptyAssignment)
    assert.equal(multi.collection, '${assignees_' + key + '}')
    assert.equal(multi.elementVariable, 'person_' + key)
    assert.equal(multi.assignee, '${' + multi.elementVariable + '.asText()}')
    assert.deepEqual(automaticAssignment(id, true, false, { ...emptyAssignment, ...multi }), multi)
    assert.notEqual(automaticAssignment('other', true, false, emptyAssignment).collection, multi.collection)
})

test('只有明确的单人发起步骤使用发起人绑定，已有的自定义绑定保持原样', () => {
    const outgoing = [{ source: 'start', target: 'review', hasCondition: false }]
    assert.equal(directEntryTaskId(['start'], outgoing, ['review']), 'review')
    assert.equal(directEntryTaskId(['start'], [...outgoing, { ...outgoing[0], target: 'other' }], ['review']), undefined)
    assert.equal(directEntryTaskId(['start'], [{ ...outgoing[0], hasCondition: true }], ['review']), undefined)
    assert.equal(automaticAssignment('review', false, true, emptyAssignment).assignee, '${starterAssignee}')
    assert.match(automaticAssignment('review', true, true, emptyAssignment).collection, /^\$\{assignees_/)
    assert.equal(automaticAssignment('review', false, true, { ...emptyAssignment, assignee: '${configuredUser}' }), undefined)
    assert.equal(automaticAssignment('review', false, true, { ...emptyAssignment, candidateGroups: 'reviewers' }), undefined)
    assert.equal(automaticAssignment('review', true, true, { ...emptyAssignment, hasBpmnLoopInput: true }), undefined)
})

test('条件表单与 Flowable 表达式往返保留布尔、数字与文本的类型', () => {
    const rules = [
        [{ field: 'approved', operator: '==', type: 'boolean', value: 'false' }, '${approved == false}'],
        [{ field: 'amount', operator: '>=', type: 'number', value: '-1.50' }, '${amount >= -1.50}'],
        [{ field: 'region', operator: '!=', type: 'text', value: '研发' }, "${region != '研发'}"],
        [{ field: 'status', operator: '==', type: 'text', value: "client's review" }, '${status == "client\'s review"}'],
    ]
    for (const [rule, expression] of rules) {
        assert.equal(buildBranchRule(rule), expression)
        assert.deepEqual(readBranchRule(expression), rule)
    }
})

test('表达式表单拒绝不适用的比较与拼接，已有复杂表达式由源码编辑', () => {
    assert.equal(readBranchRule('${a > 1 && b > 2}'), null)
    assert.equal(readBranchRule('${text > "A"}'), null)
    assert.throws(() => buildBranchRule({ field: 'some.value', operator: '==', type: 'boolean', value: 'true' }))
    assert.throws(() => buildBranchRule({ field: 'amount', operator: '==', type: 'number', value: '1 + 2' }))
    assert.throws(() => buildBranchRule({ field: 'text', operator: '==', type: 'text', value: 'both " and \' quotes' }))
})

test('只有显式选中网关才新增出口，已有下一步的审批节点保持原连线', () => {
    assert.equal(placementFor(null), 'place')
    assert.equal(placementFor({ type: 'bpmn:SequenceFlow' }), 'insert')
    assert.equal(placementFor({ type: 'bpmn:ParallelGateway', outgoing: ['flow'] }), 'branch')
    assert.equal(placementFor({ type: 'bpmn:UserTask', outgoing: ['flow'] }), 'place')
    assert.equal(placementFor({ type: 'bpmn:UserTask', outgoing: [] }), 'append')
})

test('联调变量按 JSON 保留类型、原始值和表达式文本，不计算或强制转换', () => {
    const input = {
        enabled: true,
        disabled: false,
        one: 1,
        two: 2,
        text: 'false',
        literal: '${decision == true}',
        list: ['001', 2],
        object: { x: 1 },
        empty: null,
    }
    const result = readVariables(Object.entries(input).map(([name, value]) => ({ name, value: JSON.stringify(value) })))
    assert.deepEqual(JSON.parse(JSON.stringify(result)), input)
    assert.equal(readVariables([{ name: '__proto__', value: '{"polluted":true}' }]).__proto__.polluted, true)
    assert.equal({}.polluted, undefined)
    assert.throws(() => readVariables([{ name: 'x', value: '1 + 2' }]), /有效 JSON/)
    assert.throws(
        () =>
            readVariables([
                { name: 'x', value: 'true' },
                { name: 'x', value: 'false' },
            ]),
        /重复/
    )
})

test('手填工号保留前导零，并移除重复工号', () => {
    assert.deepEqual(readPeople('001, 002，001'), ['001', '002'])
})

test('节点变量输入提示往返保留，并拒绝损坏的提示结构', () => {
    const config = [{ ...starterNode(), inputHints: [{ name: 'decision', stage: 'complete', description: 'true 或 false' }] }]
    assert.deepEqual(parseConfiguration(JSON.stringify(config))[0].inputHints, config[0].inputHints)
    assert.throws(() => parseConfiguration('[{"taskDefinitionKey":"x","inputHints":[null]}]'), /inputHints/)
})

test('策略保留独立的限选和转派开关，保留显式关闭节点回调', () => {
    const nodes = parseConfiguration(
        JSON.stringify([
            { taskDefinitionKey: 'one' },
            { taskDefinitionKey: 'two', canReassign: true, restrictToRecommended: true, callbackUrl: null },
        ])
    )
    assert.deepEqual(Object.keys(nodes[0]), ['taskDefinitionKey'])
    assert.equal(nodes[1].canReassign, true)
    assert.equal(nodes[1].callbackUrl, null)
})
test('无效配置在进入属性面板前被拒绝', () => {
    for (const value of [
        '{}',
        '[null]',
        '[{"taskDefinitionKey":"x"},{"taskDefinitionKey":"x"}]',
        '[{"taskDefinitionKey":"x","slots":{}}]',
        '[{"taskDefinitionKey":"x","rejectOptions":[null]}]',
    ])
        assert.throws(() => parseConfiguration(value))
})
test('HTTP 内网请求标识可用且每次发起意图不同', () => {
    const ids = Array.from({ length: 100 }, () => newRequestId())
    assert.equal(new Set(ids).size, ids.length)
    assert.match(ids[0], /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
})
test('新流程包含可执行定义、发起人表达式和图形坐标，名称正确转义', async () => {
    const xml = newProcessXml('sample_process', 'A&B <审批>')
    const moddle = new BpmnModdle({ flowable: flowableModdle, pc: configurationModdle })
    const { rootElement, warnings } = await moddle.fromXML(xml)
    assert.deepEqual(warnings, [])
    const process = rootElement.rootElements[0]
    assert.equal(process.name, 'A&B <审批>')
    assert.equal(process.isExecutable, true)
    assert.equal(process.flowElements.find((node) => node.id === 'Task_1').get('flowable:assignee'), '${starterAssignee}')
    assert.equal(rootElement.diagrams.length, 1)
    assert.deepEqual(starterNode(), { taskDefinitionKey: 'Task_1' })
    assert.throws(() => newProcessXml('bad"key', 'invalid'))
})
test('Flowable 异步、失败重试、HTTP 字段和嵌入配置往返保留', async () => {
    const xml = `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" xmlns:pc="urn:process-center:configuration:2" targetNamespace="urn:test"><process id="roundtrip" isExecutable="true"><extensionElements><pc:nodeConfigurations>[{"taskDefinitionKey":"review","callbackUrl":null}]</pc:nodeConfigurations></extensionElements><serviceTask id="callback" flowable:type="http" flowable:async="true"><extensionElements><flowable:field name="requestMethod"><flowable:string>POST</flowable:string></flowable:field><flowable:field name="requestUrl"><flowable:expression>\${frameworkCallbackUrl}</flowable:expression></flowable:field><flowable:failedJobRetryTimeCycle>R5/PT10S</flowable:failedJobRetryTimeCycle></extensionElements></serviceTask></process></definitions>`
    const moddle = new BpmnModdle({ flowable: flowableModdle, pc: configurationModdle })
    const first = await moddle.fromXML(xml)
    assert.deepEqual(first.warnings, [])
    const serialized = await moddle.toXML(first.rootElement)
    const second = await moddle.fromXML(serialized.xml)
    assert.deepEqual(second.warnings, [])
    const process = second.rootElement.rootElements[0]
    const service = process.flowElements[0]
    assert.equal(service.get('flowable:async'), true)
    assert.equal(service.get('flowable:type'), 'http')
    assert.equal(service.extensionElements.values[0].string.value, 'POST')
    assert.equal(service.extensionElements.values[1].expression.value, '${frameworkCallbackUrl}')
    assert.equal(service.extensionElements.values[2].value, 'R5/PT10S')
    assert.equal(JSON.parse(process.extensionElements.values[0].value)[0].callbackUrl, null)
})

test('框架回调预设替换重复请求参数，保留重试与监听器并可往返序列化', async () => {
    const moddle = new BpmnModdle({ flowable: flowableModdle })
    const xml = `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="urn:test"><process id="preset" isExecutable="true"><serviceTask id="callback" flowable:delegateExpression="\${oldHandler}"><extensionElements><flowable:field name="requestUrl"><flowable:string>old-url</flowable:string></flowable:field><flowable:field name="requestUrl"><flowable:string>duplicate-url</flowable:string></flowable:field><flowable:failedJobRetryTimeCycle>R3/PT5S</flowable:failedJobRetryTimeCycle><flowable:executionListener event="end" class="KeepListener" /></extensionElements></serviceTask></process></definitions>`
    const first = await moddle.fromXML(xml)
    const task = first.rootElement.rootElements[0].flowElements[0]
    const properties = frameworkCallbackProperties(moddle, task.extensionElements.values)
    Object.entries(properties).forEach(([key, value]) => task.set(key, value))
    properties.extensionElements.$parent = task
    // 重复应用不会累积相同 HTTP 字段。
    task.extensionElements = frameworkCallbackProperties(moddle, task.extensionElements.values).extensionElements
    task.extensionElements.$parent = task
    const saved = await moddle.toXML(first.rootElement)
    const roundtrip = await moddle.fromXML(saved.xml)
    assert.deepEqual(roundtrip.warnings, [])
    const result = roundtrip.rootElement.rootElements[0].flowElements[0]
    assert.equal(result.get('flowable:type'), 'http')
    assert.equal(result.get('flowable:delegateExpression'), undefined)
    const fields = result.extensionElements.values.filter((value) => value.$type === 'flowable:Field')
    assert.equal(fields.length, 4)
    assert.equal(fields.find((field) => field.name === 'requestUrl').expression.value, '${frameworkCallbackUrl}')
    assert.equal(fields.find((field) => field.name === 'requestMethod').string.value, 'POST')
    assert.match(fields.find((field) => field.name === 'requestBody').expression.value, /\$\{execution.processInstanceId\}/)
    assert.equal(result.extensionElements.values.find((value) => value.$type === 'flowable:FailedJobRetryTimeCycle').value, 'R3/PT5S')
    assert.equal(result.extensionElements.values.find((value) => value.$type === 'flowable:ExecutionListener').class, 'KeepListener')
    assert.equal(starterNode('custom_starter').taskDefinitionKey, 'custom_starter')
})

test('流程引擎模板生成有效 BPMN、合法标识自动建议以及可复用接入代码片段', async () => {
    const moddle = new BpmnModdle({ flowable: flowableModdle, pc: configurationModdle })
    for (const candidateName of ['采购审批申请', 'Purchase Approval', '', '123测试']) {
        const suggested = suggestProcessKey(candidateName)
        assert.match(suggested, /^[A-Za-z_][A-Za-z0-9_.-]*$/)
    }

    for (const tpl of processTemplates) {
        const key = suggestProcessKey(tpl.name)
        const result = createTemplateProcess(tpl.id, key, tpl.name)
        const parsed = await moddle.fromXML(result.xml)
        assert.deepEqual(parsed.warnings, [])
        const process = parsed.rootElement.rootElements[0]
        assert.equal(process.id, key)
        assert.equal(process.isExecutable, true)
        assert.equal(parsed.rootElement.diagrams.length, 1)
        const starterTask = process.flowElements.find((node) => node.id === 'Task_1')
        assert.equal(starterTask.get('flowable:assignee'), '${starterAssignee}')
        const validatedPolicies = parseConfiguration(JSON.stringify(result.nodes))
        if (tpl.id === 'simple') {
            assert.equal(validatedPolicies.length, 0)
        } else {
            assert.ok(validatedPolicies.length >= 1)
            assert.ok(validatedPolicies.every((item) => Object.keys(item).length > 1))
        }
    }

    assert.equal(serializePolicies([{ taskDefinitionKey: 'Task_1' }], newProcessXml('p1', '测试')), '[]')
    assert.deepEqual(
        JSON.parse(
            serializePolicies(
                [{ taskDefinitionKey: 'Task_1' }, { taskDefinitionKey: 'Task_2', rejectTo: ['Task_1'] }],
                newProcessXml('p1', '测试')
            )
        ),
        [{ taskDefinitionKey: 'Task_2', rejectTo: ['Task_1'] }]
    )

    const snippets = buildApiSnippets('purchase_flow', [
        { id: 'Task_1', name: '发起', isStarter: true },
        { id: 'Task_Dept', name: '部门审批', isStarter: false },
    ])
    const startObj = JSON.parse(snippets.startJson)
    const completeObj = JSON.parse(snippets.completeJson)
    assert.equal(startObj.businessType, 'purchase_flow')
    assert.ok(startObj.nodeAssignments.Task_Dept)
    assert.deepEqual(completeObj.nextAssignees, { Task_Dept: ['EMP_002'] })
    assert.match(snippets.startCurl, /X-User-Id: EMP_START/)
})

test('美化 JSON 格式化与语法高亮支持字符串重排、令牌着色和 XSS 转义', () => {
    const compact = JSON.stringify({
        ok: true,
        count: 2,
        empty: null,
        nestedJson: '{"inner":1}',
        html: '<script>alert("x")</script>',
    })
    const pretty = formatPrettyJson(compact)
    assert.match(pretty, /\n  "ok": true,/)
    const reparsed = JSON.parse(pretty)
    assert.equal(reparsed.count, 2)
    assert.equal(formatPrettyJson('not-json'), 'not-json')

    const html = highlightJsonHtml(pretty)
    assert.match(html, /<span class="jv-key">&quot;ok&quot;<\/span>: <span class="jv-bool">true<\/span>/)
    assert.match(html, /<span class="jv-number">2<\/span>/)
    assert.match(html, /<span class="jv-null">null<\/span>/)
    assert.match(html, /<span class="jv-string">/)
    assert.doesNotMatch(html, /<script>/)
    assert.match(html, /&lt;script&gt;/)
})
