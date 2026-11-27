import { test } from 'node:test'
import assert from 'node:assert/strict'
import { workflowBranchGroups, parseBranchInput } from '../src/workflow-shared/workflowBranchChoices.js'

test('结束分支没有选人槽位也会显示，false 保留布尔类型', () => {
    const groups = workflowBranchGroups({ variables: [{ name: 'continueReview', type: 'boolean', missing: true, options: [
        { value: true, label: '继续审批', targetNames: ['部门审核'] },
        { value: false, label: '直接办结', targetNames: ['结束流程'] },
    ] }], slots: [] })
    assert.equal(groups.length, 1)
    assert.equal(groups[0].options[1].value, false)
    assert.deepEqual(groups[0].options[1].targetNames, ['结束流程'])
    assert.equal(groups[0].value, undefined)
})

test('引擎已有值用于选中状态，字符串 false 不转成布尔，内置审批标志不提供修改', () => {
    const groups = workflowBranchGroups({ variables: [
        { name: 'decision', type: 'string', missing: false, value: 'false', options: [{ value: 'false', label: '结束', targetNames: ['结束流程'] }] },
        { name: 'isApproved', type: 'boolean', missing: false, value: true, readOnly: true },
    ] })
    assert.equal(groups.length, 1)
    assert.equal(groups[0].value, 'false')
    assert.equal(groups[0].options[0].value, 'false')
    assert.equal(parseBranchInput('false', 'string'), 'false')
    assert.equal(parseBranchInput('0', 'number'), 0)
    assert.throws(() => parseBranchInput('false', 'number'))
    assert.equal(parseBranchInput('null', 'json'), null)
    assert.equal(parseBranchInput('', 'number'), undefined)
})
