<template>
    <section class="runner">
        <header class="runner-heading">
            <div>
                <span class="runner-eyebrow">FLOW TEST</span>
                <h2>一步一步，验证你的流程。</h2>
                <p>先检查发布状态，再从首个实际任务开始办理。</p>
            </div>
            <div class="heading-actions">
                <el-button :loading="busy" @click="recoveryVisible = true">按业务 ID 找回实例</el-button
                ><el-button :loading="busy" @click="refreshDefinition">重新检查</el-button>
            </div>
        </header>
        <div class="definition-status" :class="{ standalone: readiness?.canStart && stage !== 1 }">
            <div>
                <strong>{{ publishedArtifact?.definition.name || processName }}</strong
                ><code>{{ processKey }}</code
                ><span v-if="publishedArtifact">v{{ publishedArtifact.definition.version }}</span>
            </div>
            <el-tag :type="readiness?.canStart ? 'success' : 'warning'">{{ readiness?.canStart ? '可以发起' : '暂不能发起' }}</el-tag>
        </div>
        <div v-if="readiness && (stage === 1 || !readiness.canStart)" class="gate-grid">
            <div v-for="gate in readiness.checks" :key="gate.code" class="gate-item" :class="{ passed: gate.passed }">
                <span class="gate-mark">{{ gate.passed ? '✓' : '!' }}</span>
                <div>
                    <strong>{{ gate.label }}</strong>
                    <p>{{ gate.detail }}</p>
                </div>
            </div>
        </div>
        <div v-if="readiness && !readiness.canStart" class="gate-resolution">
            <div>
                <strong>先完成发布，再开始测试</strong>
                <p>ACTIVE 表示当前版本已由流程中心完成发布登记。校验后正式发布，再回来重新检查；在途实例继续使用原版本。</p>
            </div>
            <el-button type="primary" plain @click="emit('design')">去设计页校验并发布</el-button>
        </div>
        <el-alert v-if="unpublished" title="画布有未发布修改，请发布后再发起。已有实例继续使用其绑定定义。" type="warning" :closable="false" />
        <el-alert v-if="definitionError" :title="definitionError" type="error" :closable="false" />
        <el-alert v-if="actionError" :title="actionError" type="error" :closable="true" @close="actionError = ''" />
        <div class="runner-workspace">
            <aside class="test-sidebar">
                <div class="sidebar-label">本次测试</div>
                <button class="stage-link" :class="{ current: stage === 1 }" @click="stage = 1">
                    <span>01</span>
                    <div><strong>检查与发起</strong><small>使用当前登录人发起</small></div>
                </button>
                <button class="stage-link" :class="{ current: stage === 2 }" :disabled="!selectedRun" @click="stage = 2">
                    <span>02</span>
                    <div><strong>逐节点办理</strong><small>从首个实际任务开始</small></div>
                </button>
                <button class="stage-link" :class="{ current: stage === 3 }" :disabled="!selectedRun" @click="stage = 3">
                    <span>03</span>
                    <div><strong>结果与回调</strong><small>核对路径和实际投递</small></div>
                </button>
                <div v-if="selectedRun" class="sidebar-instance">
                    <span>当前实例</span><strong>{{ selectedRun.businessId }}</strong
                    ><code>{{ selectedRun.processInstanceId }}</code
                    ><el-tag v-if="operations" :type="operations.flowState === 'completed' ? 'success' : 'info'">{{ stateLabel }}</el-tag>
                </div>
                <el-button v-if="selectedRun" class="sidebar-refresh" :loading="busy" @click="refreshRun">刷新执行状态</el-button>
                <el-select
                    v-if="runs.length"
                    v-model="selectedRunId"
                    class="history-select"
                    :disabled="busy"
                    placeholder="切换历史测试"
                    @change="changeRun"
                    ><el-option v-for="run in runs" :key="run.processInstanceId" :value="run.processInstanceId" :label="run.businessId"
                /></el-select>
            </aside>
            <main class="test-main">
                <section v-if="selectedRun && stage !== 1" class="runner-card flow-state-card">
                    <div class="card-heading">
                        <div>
                            <span class="section-kicker">LIVE / FLOW</span>
                            <h3>流程执行位置</h3>
                        </div>
                        <div class="flow-card-actions">
                            <el-button link size="small" @click="showFlowGraph = !showFlowGraph">{{ showFlowGraph ? '收起流程图' : '展开流程图' }}</el-button>
                            <el-tag :type="operations?.isActive ? 'primary' : 'info'">{{ stateLabel || '读取中' }}</el-tag>
                        </div>
                    </div>
                    <div v-show="showFlowGraph">
                        <p class="hint">
                            {{
                                operations?.isActive
                                    ? '当前：' + (operations.tasks.map((task) => task.taskName || task.taskDefinitionKey).join('、') || '引擎执行中')
                                    : stateLabel
                            }}
                            · 节点颜色表示实际办理状态，连线展示流程结构。
                        </p>
                        <FlowGraph v-if="instanceGraph" :data="instanceGraph" :loading="false" :error="''" />
                        <el-empty v-else description="流程图尚未读取，可刷新执行状态重试" :image-size="48" />
                    </div>
                </section>
                <section v-if="stage === 1" class="runner-card">
                    <div class="card-heading">
                        <div>
                            <span class="section-kicker">01 / START</span>
                            <h3>发起一次流程测试</h3>
                        </div>
                        <span class="quiet-tag">真实流程 · 手动逐步执行</span>
                    </div>
                    <div class="starter-context">
                        <span class="person-avatar">人</span>
                        <div>
                            <strong>发起人：{{ startForm.userName.trim() || admin.username || admin.userid }}</strong>
                            <p>工号 {{ admin.userid }} · {{ starterLabel ? '首节点：' + starterLabel : '首个任务以实际引擎返回为准' }}</p>
                        </div>
                    </div>
                    <p class="starter-note">发起后会创建真实测试实例并停在第一个任务节点，随后可在下一步逐个节点模拟审批。</p>
                    <el-form label-position="top" :disabled="busy" @submit.prevent="start">
                        <div class="field-row">
                            <el-form-item label="本次测试名称"
                                ><el-input v-model="startForm.businessTitle" placeholder="为本次测试起一个容易辨认的名字"
                            /></el-form-item>
                            <el-form-item label="发起人姓名（可选）">
                                <el-input v-model="startForm.userName" maxlength="128" placeholder="留空时使用登录令牌中的姓名" />
                            </el-form-item>
                        </div>
                        <WorkbenchVariables
                            v-if="startHints.length"
                            v-model="startVariables"
                            :hints="startHints"
                            title="流程需要填写的信息"
                            :allow-custom="false"
                        />
                        <div class="callback-summary">
                            <div>
                                <strong>流程默认回调地址（兜底，可选）</strong>
                                <p v-if="startForm.callbackUrl">
                                    已设为 <code>{{ startForm.callbackUrl }}</code>；未在节点 JSON 单独配置或禁用的节点，推进/驳回/结束时将向此地址 POST 业务回调 JSON。
                                </p>
                                <p v-else>
                                    节点 JSON 已配 <code>callbackUrl</code> 时优先用节点配置；未单独配置的节点可在此设置流程默认地址，或一键填入工作台内置模拟地址以实时查看回调 JSON。
                                </p>
                            </div>
                            <div class="callback-summary-actions">
                                <el-button
                                    v-if="startForm.callbackUrl !== workbenchMockCallbackUrl"
                                    size="small"
                                    type="primary"
                                    plain
                                    @click="useMockCallbackUrl"
                                >
                                    填入模拟接收地址
                                </el-button>
                                <el-button v-if="startForm.callbackUrl" size="small" text @click="startForm.callbackUrl = ''">清空</el-button>
                                <el-button size="small" text type="primary" @click="startPanels = ['settings']">高级设置</el-button>
                            </div>
                        </div>
                        <footer class="card-footer">
                            <span>{{ readiness?.canStart ? '准备好后，从第一个任务开始。' : '请先处理上方未通过的发布检查。' }}</span
                            ><el-button
                                type="primary"
                                size="large"
                                :disabled="unpublished || !publishedArtifact || !readiness?.canStart"
                                :loading="busy"
                                @click="start"
                                >开始流程测试</el-button
                            >
                        </footer>
                        <el-collapse v-model="startPanels" class="advanced-panel">
                            <el-collapse-item v-if="assignmentNodes.length" title="预置人员与候选名单（可选）" name="initial">
                                <div v-for="node in assignmentNodes" :key="node.nodeId" class="start-person">
                                    <h4>{{ node.label }}</h4>
                                    <div class="field-row">
                                        <el-form-item label="默认办理人">
                                            <el-input v-model="startPeople[node.nodeId]" placeholder="工号，多人用逗号分隔" />
                                        </el-form-item>
                                        <el-form-item :label="node.restrictToRecommended ? '候选名单（该节点限选）' : '候选名单'">
                                            <el-input v-model="candidatePeople[node.nodeId]" placeholder="工号，多人用逗号分隔" />
                                        </el-form-item>
                                    </div>
                                </div>
                            </el-collapse-item>
                            <el-collapse-item title="高级配置 · 业务标识、回调与自定义变量" name="settings">
                                <div class="field-row">
                                    <el-form-item label="业务类型（当前流程）"><el-input v-model="startForm.businessType" readonly /></el-form-item
                                    ><el-form-item label="业务 ID"><el-input v-model="startForm.businessId" /></el-form-item>
                                </div>
                                <el-form-item label="回调接收地址（可选）">
                                    <el-input v-model="startForm.callbackUrl" placeholder="填写实际可访问的业务回调接收地址">
                                        <template #append>
                                            <el-button @click="useMockCallbackUrl">填入模拟地址</el-button>
                                        </template>
                                    </el-input>
                                </el-form-item>
                                <p class="hint">发起人由登录身份确定。业务变量不能覆盖发起人工号。</p>
                                <WorkbenchVariables v-model="startVariables" :hints="startHints" title="自定义启动变量" />
                                <el-checkbox v-model="startAdvanced">直接编辑完整启动请求 JSON</el-checkbox
                                ><el-button text @click="generateStart">从当前表单生成</el-button>
                                <el-input
                                    v-if="startAdvanced"
                                    id="wb-start-request"
                                    v-model="startJson"
                                    type="textarea"
                                    :rows="12"
                                    class="code-input"
                                    aria-label="完整启动请求 JSON"
                                />
                                <p class="hint">失败重试沿用 requestId；“新建一次发起”生成新的业务 ID 和 requestId。</p>
                                <el-button text @click="newIntent">新建一次发起</el-button>
                            </el-collapse-item>
                        </el-collapse>
                    </el-form>
                </section>
                <section v-if="stage === 2" class="runner-card">
                    <div class="card-heading">
                        <div>
                            <span class="section-kicker">02 / RUN</span>
                            <h3>{{ currentIsStarter ? '完成发起人提交' : selectedTask?.taskName || '办理当前步骤' }}</h3>
                        </div>
                        <el-button :loading="busy" @click="refreshRun">刷新</el-button>
                    </div>
                    <el-alert v-if="runError" :title="runError" type="error" :closable="false" />
                    <el-alert
                        v-if="operations?.taskConfigurationWarning"
                        :title="operations.taskConfigurationWarning"
                        type="warning"
                        :closable="false"
                    />
                    <div v-if="operations && !operations.isActive" class="step-empty">
                        <span class="result-symbol">✓</span>
                        <h3>{{ stateLabel }}</h3>
                        <p>当前没有可办理任务，可以继续核对执行结果和业务回调。</p>
                        <el-button type="primary" @click="stage = 3">查看结果</el-button>
                    </div>
                    <div v-else-if="!operations?.tasks.length" class="step-empty">
                        <h3>等待引擎执行</h3>
                        <p>暂无人工任务，可能正在执行服务、定时或消息事件。刷新后查看真实执行位置。</p>
                    </div>
                    <template v-else>
                        <div v-if="operations.tasks.length > 1" class="task-choices-section">
                            <div class="task-choices-heading">
                                当前有 {{ operations.tasks.length }} 个并行待办，点击切换办理目标
                            </div>
                            <div class="task-choices">
                                <button
                                    v-for="task in operations.tasks"
                                    :key="task.taskId"
                                    type="button"
                                    :class="{ selected: selectedTask?.taskId === task.taskId }"
                                    :disabled="busy"
                                    @click="selectTask(task)"
                                >
                                    <span class="task-dot" />
                                    <div>
                                        <strong>{{ task.taskName || task.taskDefinitionKey }}</strong
                                        ><small>处理人 {{ formatWorkflowUser(task.assignee, task.assigneeName) || '待认领' }}</small>
                                    </div>
                                    <span>{{ selectedTask?.taskId === task.taskId ? '当前办理中' : '切换 →' }}</span>
                                </button>
                            </div>
                        </div>
                        <div v-if="selectedTask" class="task-editor">
                            <div class="task-context-banner">
                                <div class="task-context">
                                    <div class="task-context-title">
                                        <el-tag :type="currentIsStarter ? 'primary' : 'info'">{{ currentIsStarter ? '首节点 · 发起' : '当前审批节点' }}</el-tag>
                                        <strong>{{ selectedTask.taskName || selectedTask.taskDefinitionKey }}</strong>
                                    </div>
                                    <div class="actor-chips">
                                        <span>模拟身份：<strong>{{ actor || '待填写' }}</strong></span>
                                        <el-button
                                            v-if="selectedTask.assignee && actor !== selectedTask.assignee"
                                            link
                                            type="primary"
                                            @click="switchActor(selectedTask.assignee)"
                                            >切换为任务指派人 ({{ selectedTask.assignee }})</el-button
                                        ><el-button
                                            v-if="admin.userid && actor !== admin.userid"
                                            link
                                            @click="switchActor(admin.userid)"
                                            >切回我 ({{ admin.userid }})</el-button
                                        ><el-button v-if="pendingTask?.pageUrl" link type="primary" @click="openBusinessPage">打开业务页面 ↗</el-button>
                                    </div>
                                </div>
                                <p v-if="pendingTask?.actionDescription" class="task-action-desc">{{ pendingTask.actionDescription }}</p>
                                <p class="step-guidance">{{ stepGuidance }}</p>
                            </div>
                            <el-form label-position="top" :disabled="busy">
                                <template v-if="pendingTask">
                                    <el-form-item v-if="hasMultipleOperations" label="办理方式" class="operation-selector">
                                        <el-radio-group v-model="operation" class="operation-tabs" @change="completeJson = ''">
                                            <el-radio value="approve" label="approve" border>同意并通过</el-radio>
                                            <el-radio v-if="canRejectTask" value="reject" label="reject" border>驳回退回</el-radio>
                                            <el-radio v-if="canReassignTask" value="reassign" label="reassign" border>转派他人</el-radio>
                                        </el-radio-group>
                                    </el-form-item>
                                    <template v-if="operation === 'reject'"
                                        ><el-form-item label="驳回到"
                                            ><el-select v-model="rejectCode"
                                                ><el-option
                                                    v-for="target in pendingTask.rejectOptions"
                                                    :key="target.rejectCode"
                                                    :value="target.rejectCode"
                                                    :label="target.label" /></el-select></el-form-item
                                        ><el-form-item label="驳回原因"><el-input v-model="rejectReason" type="textarea" :rows="2" /></el-form-item
                                    ></template>
                                    <template v-if="operation === 'reassign'"
                                        ><el-form-item label="转派给"
                                            ><el-input v-model="reassignPeople" placeholder="工号，多人用逗号分隔" /></el-form-item
                                        ><el-form-item label="转派原因"><el-input v-model="reassignReason" /></el-form-item
                                    ></template>
                                    <template v-else
                                        ><template v-if="operation === 'approve'"
                                            ><div v-if="hasEditableBranches || nextStepError || (nextStep && !nextStep.resolved)" class="branch-preview">
                                                <div class="input-heading">
                                                    <strong>分支条件选择</strong
                                                    ><el-button text :loading="nextStepBusy" @click="refreshNextStep">刷新路径</el-button>
                                                </div>
                                                <p class="hint">
                                                    当前节点后有条件分支，选择条件后将自动计算下一步节点。
                                                </p>
                                                <el-form-item
                                                    v-for="variable in editableBranchVariables"
                                                    :key="variable.name"
                                                    :label="variable.name"
                                                >
                                                    <el-select
                                                        v-if="variable.options?.length"
                                                        :model-value="branchValue(variable.name, variable.type)"
                                                        :aria-label="'分支变量 ' + variable.name"
                                                        placeholder="选择办理路径"
                                                        @update:model-value="setBranchValue(variable.name, $event, variable.type)"
                                                    >
                                                        <el-option v-for="option in variable.options"
                                                            :key="JSON.stringify(option.value)" :label="option.label"
                                                            :value="typeof option.value === 'string' ? option.value : JSON.stringify(option.value)" />
                                                    </el-select>
                                                    <el-input
                                                        v-else
                                                        :model-value="branchValue(variable.name, variable.type)"
                                                        :aria-label="'分支变量 ' + variable.name"
                                                        :placeholder="variable.type === 'number' ? '输入数字' : '输入分支值'"
                                                        @update:model-value="setBranchValue(variable.name, $event, variable.type)"
                                                    />
                                                </el-form-item>
                                                <el-alert v-if="nextStepError" :title="nextStepError" type="error" :closable="false" />
                                                <div v-else-if="nextStepBusy" class="branch-loading">正在计算下一步路径…</div>
                                                <div v-else-if="nextStep?.resolved" class="branch-result-strip">
                                                    命中下一步：<strong :title="(nextStep.nextNodes || []).map((n) => n.id).join('、')">{{ nextTargetSummary || '流程结束' }}</strong>
                                                </div>
                                                <el-alert v-else :title="nextStep?.message || '请填写分支条件以确认后续路径'" type="info" :closable="false" />
                                            </div>
                                            <div v-else class="flow-route-strip">
                                                <span class="route-label">提交后流向：</span>
                                                <template v-if="nextStepBusy || !nextStep">
                                                    <span class="route-loading">正在读取下一步流向…</span>
                                                </template>
                                                <template v-else-if="nextStep.nextNodes.length">
                                                    <span class="route-pill current">{{ selectedTask.taskName || selectedTask.taskDefinitionKey }}</span>
                                                    <span class="route-arrow">→</span>
                                                    <span
                                                        v-for="node in nextStep.nextNodes"
                                                        :key="node.id"
                                                        class="route-pill next"
                                                        :title="node.id"
                                                    >
                                                        {{ node.name || node.id }}
                                                    </span>
                                                </template>
                                                <template v-else>
                                                    <span class="route-pill end">流程结束</span>
                                                </template>
                                            </div>
                                            <WorkbenchPeople
                                                v-if="nextStep?.resolved && !nextStepBusy"
                                                v-model="nextPeople"
                                                :assignments="nextStep.requiresPresetAssignees ? [] : nextStep.assignments"
                                                :current-user-id="admin.userid"
                                                id-prefix="wb-next-person"
                                                title="指定下一步处理人"
                                            />
                                            <p v-if="nextStep?.resolved && !nextStepBusy && nextStep.requiresPresetAssignees" class="hint">
                                                下一步处理人将沿用发起时预置的人员配置。
                                            </p>
                                            <p
                                                v-else-if="nextStep?.resolved && !nextStepBusy && !nextStep.assignments.length && nextStep.nextNodes.length"
                                                class="hint"
                                            >
                                                下一步处理人已由流程自动指定，无需手动选人。
                                            </p>
                                            <WorkbenchVariables
                                                v-if="additionalTaskHints.length"
                                                v-model="additionalTaskVariables"
                                                :hints="additionalTaskHints"
                                                title="本节点需要填写的信息"
                                                :allow-custom="false" /></template
                                        ><el-form-item label="办理意见（选填）"
                                            ><el-input v-model="comment" placeholder="填写本次办理说明" /></el-form-item
                                    ></template>
                                    <footer class="card-footer primary-submit-bar">
                                        <span v-if="operation === 'approve' && missingAssigneeLabels.length" class="missing-hint">
                                            请先确认「{{ missingAssigneeLabels.join('、') }}」的处理人工号
                                        </span>
                                        <span v-else>{{ currentIsStarter ? '确认信息无误后，点击右侧按钮提交发起并推进流程。' : '点击提交后将真实推进引擎并自动载入下一步。' }}</span>
                                        <el-button
                                            :type="submitButtonType"
                                            size="large"
                                            :disabled="!operations?.isActive || (operation === 'approve' && (!nextStep?.resolved || nextStepBusy))"
                                            :loading="busy"
                                            @click="complete"
                                            >{{ submitButtonLabel }}</el-button
                                        >
                                    </footer>
                                </template>
                                <el-collapse class="advanced-panel" :model-value="!pendingTask ? ['task'] : undefined"
                                    ><el-collapse-item title="高级配置 · 操作人、变量与请求 JSON" name="task"
                                        ><el-form-item label="本次操作人工号"><el-input v-model="actor" @input="invalidateTask" /></el-form-item
                                        ><el-button :loading="busy" :disabled="!actor.trim()" @click="readTask">读取当前可操作项</el-button
                                        ><template v-if="pendingTask && operation !== 'reassign'"
                                            ><WorkbenchVariables
                                                v-if="operation === 'approve'"
                                                v-model="taskVariables"
                                                :hints="taskHints"
                                                title="自定义办理变量" /><el-checkbox v-model="completeAdvanced"
                                                >直接编辑完整办理请求 JSON</el-checkbox
                                            ><el-button text @click="generateComplete">从表单生成</el-button
                                            ><el-input
                                                v-if="completeAdvanced"
                                                id="wb-complete-request"
                                                v-model="completeJson"
                                                type="textarea"
                                                :rows="10"
                                                class="code-input"
                                                aria-label="完整办理请求 JSON" /></template></el-collapse-item
                                ></el-collapse>
                            </el-form>
                        </div>
                    </template>
                </section>
                <section v-if="stage === 3" class="runner-card">
                    <div class="card-heading">
                        <div>
                            <span class="section-kicker">03 / RESULT</span>
                            <h3>本次执行结果</h3>
                        </div>
                        <el-button :loading="busy" @click="refreshRun">刷新结果</el-button>
                    </div>
                    <el-alert v-if="runError" :title="runError" type="error" :closable="false" />
                    <div class="result-overview">
                        <strong>{{ stateLabel || '状态待核对' }}</strong>
                        <p>引擎结束和业务回调成功分别核对；每次测试只代表实际走过的一条路径。</p>
                    </div>
                    <h4>已执行节点</h4>
                    <ol v-if="walkedNodes.length" class="walked-nodes">
                        <li v-for="node in walkedNodes" :key="node.id">
                            <span>{{ node.name || node.id }}</span>
                        </li>
                    </ol>
                    <p v-else class="hint">暂无执行路径或记录尚未同步。</p>
                    <h4>业务回调</h4>
                    <el-table :data="deliveries" empty-text="此实例暂无业务回调记录">
                        <el-table-column label="回调事件" min-width="150">
                            <template #default="{ row }">
                                <div class="delivery-event-cell">
                                    <strong>{{ deliveryTypeLabel(row.deliveryType) }}</strong>
                                    <small>{{ row.activityId || row.deliveryType }}</small>
                                </div>
                            </template>
                        </el-table-column>
                        <el-table-column prop="target" label="接收地址" min-width="200" show-overflow-tooltip>
                            <template #default="{ row }">{{ row.target || '-' }}</template>
                        </el-table-column>
                        <el-table-column label="投递状态" width="124">
                            <template #default="{ row }">
                                <el-tag size="small" :type="deliveryStatusTagType(row.status)">{{ deliveryStatusLabel(row.status) }}</el-tag>
                            </template>
                        </el-table-column>
                        <el-table-column prop="lastHttpStatus" label="HTTP" width="76">
                            <template #default="{ row }">{{ row.lastHttpStatus ?? '-' }}</template>
                        </el-table-column>
                        <el-table-column prop="lastError" label="最后错误" min-width="150" show-overflow-tooltip />
                        <el-table-column label="回调 JSON" width="108" fixed="right">
                            <template #default="{ row }">
                                <el-button link type="primary" size="small" @click="inspectDelivery(row)">查看 JSON</el-button>
                            </template>
                        </el-table-column>
                    </el-table>
                    <p class="hint">共 {{ deliveryTotal }} 条，展示前 100 条；点击任意一条「查看 JSON」可在下方查看发往业务系统的完整回调内容。</p>
                    <div v-if="operations?.isActive" class="result-actions">
                        <el-button type="primary" @click="stage = 2">继续办理当前步骤</el-button>
                    </div>
                    <el-button v-else @click="beginAnotherTest">开始新一轮测试</el-button>
                    <el-collapse v-if="selectedRun" class="advanced-panel"
                        ><el-collapse-item title="结束本次联调 · 收回当前实例" name="terminate"
                            ><el-input v-model="terminationReason" placeholder="填写收回原因" /><el-button
                                type="danger"
                                plain
                                :disabled="!operations?.availableActions.includes('terminate') || !terminationReason.trim()"
                                :loading="busy"
                                @click="terminate"
                                >收回当前流程</el-button
                            >
                            <p class="hint">终止当前审批轮次并保留历史，不撤销业务写入或已入队回调。</p></el-collapse-item
                        ></el-collapse
                    >
                </section>
                <section v-if="selectedRun" ref="responseConsoleRef" class="runner-card response-console">
                    <div class="response-console-header">
                        <div class="response-console-title">
                            <strong>通知业务系统的回调 JSON</strong>
                            <el-tag size="small" :type="deliveryTotal ? 'success' : 'info'" effect="plain">
                                {{ deliveryTotal ? `已产生 ${deliveryTotal} 条回调` : '暂未产生回调' }}
                            </el-tag>
                        </div>
                        <div class="response-console-actions">
                            <el-button link size="small" :loading="deliveryBusy" @click="refreshDeliveriesSilent(true)">刷新回调</el-button>
                            <el-button link size="small" @click="showResponseConsole = !showResponseConsole">
                                {{ showResponseConsole ? '收起' : '展开' }}
                            </el-button>
                        </div>
                    </div>
                    <div v-show="showResponseConsole" class="response-console-body">
                        <el-tabs v-model="responseTab">
                            <el-tab-pane label="业务回调通知 JSON" name="callbacks">
                                <div v-if="stage === 2 && selectedTask && callbackConfigSummary" class="callback-policy-strip" :class="callbackConfigSummary.mode">
                                    <span>{{ callbackConfigSummary.text }}</span>
                                </div>
                                <template v-if="deliveries.length && activeDelivery">
                                    <div class="trace-toolbar">
                                        <el-select v-model="selectedDeliveryId" size="small" class="trace-select" placeholder="选择回调通知记录">
                                            <el-option
                                                v-for="item in deliveries"
                                                :key="item.deliveryId"
                                                :value="item.deliveryId"
                                                :label="`[${deliveryStatusLabel(item.status)}${item.lastHttpStatus ? ' · HTTP ' + item.lastHttpStatus : ''}] ${deliveryTypeLabel(item.deliveryType)} (${item.activityId || '-'}) · ${formatDeliveryTime(item.createdAt)}`"
                                            />
                                        </el-select>
                                    </div>
                                    <div class="delivery-meta-strip">
                                        <el-tag size="small" :type="deliveryStatusTagType(activeDelivery.status)">
                                            {{ deliveryStatusLabel(activeDelivery.status) }}
                                        </el-tag>
                                        <span v-if="activeDelivery.lastHttpStatus">HTTP {{ activeDelivery.lastHttpStatus }}</span>
                                        <span>尝试 {{ activeDelivery.attemptCount }} 次</span>
                                        <code v-if="activeDelivery.target" class="delivery-target-url">POST {{ activeDelivery.target }}</code>
                                    </div>
                                    <el-alert
                                        v-if="activeDelivery.lastError"
                                        :title="`投递异常：${activeDelivery.lastError}`"
                                        type="error"
                                        :closable="false"
                                        class="delivery-error-alert"
                                    />
                                    <WorkbenchJsonViewer
                                        :value="activeDelivery.payloadJson ?? null"
                                        :title="`${deliveryTypeLabel(activeDelivery.deliveryType)} · 发往业务系统的回调 JSON`"
                                        :endpoint="activeDelivery.target ? `POST ${activeDelivery.target}` : activeDelivery.deliveryType"
                                        :ok="activeDelivery.status === 'succeeded' ? true : ['dead_letter', 'retry_waiting'].includes(activeDelivery.status) ? false : undefined"
                                        :time="formatDeliveryTime(activeDelivery.createdAt)"
                                        empty-text="该条回调记录未包含 JSON 请求体"
                                    />
                                    <details
                                        v-if="activeDelivery.requestHeaders && Object.keys(activeDelivery.requestHeaders).length"
                                        class="callback-extra-details"
                                    >
                                        <summary>查看随请求携带的自定义 Headers（另自动附带 X-Callback-Event-Id、Idempotency-Key）</summary>
                                        <WorkbenchJsonViewer
                                            :value="activeDelivery.requestHeaders"
                                            title="回调请求头 Headers"
                                        />
                                    </details>
                                    <details class="callback-extra-details">
                                        <summary>对比完整回调契约预览（节点回调 / 流程结束回调 · 未实际发送）</summary>
                                        <div class="callback-preview-bar">
                                            <el-radio-group v-model="previewCallbackKind" size="small">
                                                <el-radio-button value="node" label="node">节点回调 (NodeCompletedCallbackPayload)</el-radio-button>
                                                <el-radio-button value="process_end" label="process_end">流程结束回调 (BusinessCallbackPayload)</el-radio-button>
                                            </el-radio-group>
                                            <span v-if="previewCallbackKind === 'process_end'" class="hint">
                                                流程结束回调仅使用「01 检查与发起」中配置的流程级回调地址，不读取单个节点的 callbackUrl。
                                            </span>
                                        </div>
                                        <WorkbenchJsonViewer
                                            :value="activePreviewPayload"
                                            :title="activePreviewTitle"
                                            endpoint="契约预览 · 未实际发送"
                                        />
                                    </details>
                                </template>
                                <div v-else class="callback-empty-box">
                                    <p class="hint callback-empty-title">
                                        当前测试未配置业务回调地址，不会触发真实外部回调（不打扰业务系统）。
                                    </p>
                                    <p class="hint">
                                        配置节点 JSON 的 <code>callbackUrl</code> 或发起时的流程默认回调地址后，流程中心即按下方对应格式（全部小驼峰）向业务系统 POST JSON；下方按当前实例实时预览实际推送字段：
                                    </p>
                                    <div class="callback-preview-bar">
                                        <el-radio-group v-model="previewCallbackKind" size="small">
                                            <el-radio-button value="node" label="node">节点回调 (NodeCompletedCallbackPayload)</el-radio-button>
                                            <el-radio-button value="process_end" label="process_end">流程结束回调 (BusinessCallbackPayload)</el-radio-button>
                                        </el-radio-group>
                                        <span v-if="previewCallbackKind === 'process_end'" class="hint">
                                            流程结束回调仅使用「01 检查与发起」中配置的流程级回调地址，不读取单个节点的 callbackUrl。
                                        </span>
                                    </div>
                                    <WorkbenchJsonViewer
                                        :value="activePreviewPayload"
                                        :title="activePreviewTitle"
                                        endpoint="契约预览 · 未实际发送"
                                    />
                                </div>
                            </el-tab-pane>
                            <el-tab-pane label="引擎变量" name="variables">
                                <WorkbenchJsonViewer
                                    :value="variables"
                                    title="当前实例引擎变量"
                                    :endpoint="selectedRun ? `GET /api/flowable/workbench/instances/${selectedRun.processInstanceId}/variables` : ''"
                                />
                            </el-tab-pane>
                            <el-tab-pane label="审批与驳回记录" name="audit">
                                <WorkbenchJsonViewer
                                    :value="audit"
                                    title="审批与驳回记录"
                                    :endpoint="selectedRun ? `GET /api/processes/${selectedRun.businessId}/audit-history` : ''"
                                />
                            </el-tab-pane>
                            <el-tab-pane :label="`开发调试 · 接口日志 (${trace.length})`" name="trace">
                                <div v-if="trace.length" class="trace-toolbar">
                                    <el-select v-model="selectedTraceId" size="small" class="trace-select" placeholder="选择接口调试记录">
                                        <el-option
                                            v-for="entry in trace"
                                            :key="entry.id"
                                            :value="entry.id"
                                            :label="`${entry.ok ? '[成功]' : '[失败]'} ${entry.label} (${entry.endpoint}) · ${entry.time}`"
                                        />
                                    </el-select>
                                    <el-radio-group
                                        v-if="activeTrace?.request !== undefined"
                                        v-model="responseViewMode"
                                        size="small"
                                    >
                                        <el-radio-button value="response" label="response">返回数据</el-radio-button>
                                        <el-radio-button value="request" label="request">请求参数</el-radio-button>
                                    </el-radio-group>
                                    <el-button link size="small" @click="clearTrace">清空日志</el-button>
                                </div>
                                <WorkbenchJsonViewer
                                    v-if="activeTrace"
                                    :value="responseViewMode === 'request' && activeTrace.request !== undefined ? activeTrace.request : activeTrace.response"
                                    :title="responseViewMode === 'request' ? `${activeTrace.label} · 请求参数` : activeTrace.label"
                                    :endpoint="activeTrace.endpoint"
                                    :ok="activeTrace.ok"
                                    :time="activeTrace.time"
                                />
                                <p v-else class="hint">暂无接口调用调试记录。</p>
                            </el-tab-pane>
                        </el-tabs>
                    </div>
                </section>
            </main>
        </div>
        <el-dialog v-model="recoveryVisible" title="按业务 ID 找回实例" width="min(92vw, 480px)"
            ><p class="hint">填写已有业务 ID，读取该业务的流程轮次和真实执行位置。</p>
            <el-input v-model="recoveryBusinessId" placeholder="输入业务 ID" @keyup.enter="recoverRuns" /><template #footer
                ><el-button @click="recoveryVisible = false">取消</el-button
                ><el-button type="primary" :loading="busy" @click="recoverRuns">查找并打开</el-button></template
            ></el-dialog
        >
    </section>
</template>
<script setup lang="ts">
import { formatWorkflowUser } from '/@/workflow-shared/workflowUtils.js'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useAdminInfo } from '/@/stores/adminInfo'
import {
    startProcess,
    getProcessOperations,
    getPendingTasks,
    completeTask,
    reassignTask,
    terminateProcess,
    getAuditHistory,
    getProcessList,
    getFlowRender,
    type PendingTaskDto,
    type ProcessOperationsDto,
    type StartProcessRequest,
    type CompleteTaskRequest,
    type FlowRenderDto,
} from '/@/api/workflow/processApi'
import { createProcessRequest } from '/@/api/workflow/processAxios'
import {
    getWorkbenchArtifact,
    getWorkbenchReadiness,
    previewWorkbenchNextStep,
    type WorkbenchReadiness,
    type WorkbenchNextStep,
} from '/@/api/workflow/workbenchApi'
import type { FailedDeliveryDto, FailedDeliveryListDto } from '/@/api/workflow/failedDeliveryApi'
import { newRequestId, parseConfiguration, entryTaskId, workbenchMockCallbackUrl, type WorkbenchNode } from './workbenchModel'
import { readVariables, readPeople, objectJson, type VariableInput } from './runnerInputs'
import WorkbenchVariables from './WorkbenchVariables.vue'
import WorkbenchPeople from './WorkbenchPeople.vue'
import WorkbenchJsonViewer from './WorkbenchJsonViewer.vue'
import FlowGraph from '/@/components/todo/Flowgraph.vue'

const props = defineProps<{ processKey: string; processName: string; nodes: WorkbenchNode[]; unpublished?: boolean; active?: boolean }>()
const emit = defineEmits<{ active: [ids: string[]]; design: [] }>()
const admin = useAdminInfo()
const stage = ref(1)
const startPanels = ref<string[]>([])
const recoveryVisible = ref(false)
const recoveryBusinessId = ref('')
const actionError = ref('')
const readiness = ref<WorkbenchReadiness | null>(null)
interface Run {
    businessId: string
    processInstanceId: string
}
const sessionKey = `workflow-workbench-runs:${admin.userid}`
const startForm = reactive({ businessType: props.processKey, businessId: '', businessTitle: props.processName, userName: '', callbackUrl: '' })
const publishedArtifact = ref<Awaited<ReturnType<typeof getWorkbenchArtifact>> | null>(null)
const definitionError = ref('')
const publishedNodes = computed(() => (publishedArtifact.value ? parseConfiguration(publishedArtifact.value.nodeConfigJson) : []))
const assignmentNodes = computed(() => publishedArtifact.value?.assignmentNodes || [])
const starterLabel = computed(() => {
    if (!publishedArtifact.value) return ''
    const xml = publishedArtifact.value.bpmnXml
    const id = entryTaskId(xml)
    const doc = new DOMParser().parseFromString(xml, 'application/xml')
    return id ? doc.getElementById(id)?.getAttribute('name') || id : ''
})
const startHints = computed(() => publishedNodes.value.flatMap((node) => node.inputHints || []).filter((hint) => hint.stage === 'start'))
const startPeople = ref<Record<string, string>>({})
const candidatePeople = reactive<Record<string, string>>({})
const startVariables = ref<VariableInput[]>([])
const taskVariables = ref<VariableInput[]>([])
const nextPeople = ref<Record<string, string>>({})
const nextStep = ref<WorkbenchNextStep | null>(null)
const nextStepBusy = ref(false)
const nextStepError = ref('')
const branchNames = computed(() => new Set((nextStep.value?.variables || []).map((variable) => variable.name)))
const additionalTaskHints = computed(() => taskHints.value.filter((hint) => !branchNames.value.has(hint.name)))
const additionalTaskVariables = computed({
    get: () => taskVariables.value.filter((row) => !branchNames.value.has(row.name)),
    set: (rows: VariableInput[]) => {
        taskVariables.value = [...taskVariables.value.filter((row) => branchNames.value.has(row.name)), ...rows]
    },
})
let nextStepGeneration = 0
let nextStepTimer: ReturnType<typeof setTimeout> | undefined
const startJson = ref('')
const completeJson = ref('')
const startAdvanced = ref(false)
const completeAdvanced = ref(false)
const runs = ref<Run[]>([])
const selectedRunId = ref('')
const selectedRun = computed(() => runs.value.find((run) => run.processInstanceId === selectedRunId.value))
const operations = ref<ProcessOperationsDto | null>(null)
const selectedTask = ref<ProcessOperationsDto['tasks'][number] | null>(null)
const pendingTask = ref<PendingTaskDto | null>(null)
const instanceNodes = ref<WorkbenchNode[]>([])
const instanceEntryTaskId = ref('')
const currentIsStarter = computed(() =>
    Boolean(instanceEntryTaskId.value && selectedTask.value?.taskDefinitionKey === instanceEntryTaskId.value)
)
const taskHints = computed(() =>
    (instanceNodes.value.find((node) => node.taskDefinitionKey === selectedTask.value?.taskDefinitionKey)?.inputHints || []).filter(
        (hint) => hint.stage === 'complete'
    )
)
const variables = ref<Record<string, unknown>>({})
const audit = ref<unknown[]>([])
const flowRender = ref<FlowRenderDto | null>(null)
// 现有渲染接口没有序列流执行历史，不能把节点的全部出口误标成实际走过的分支。
const instanceGraph = computed(() =>
    flowRender.value ? { ...flowRender.value, edges: flowRender.value.edges.map((edge) => ({ ...edge, state: 'pending' })) } : null
)
const walkedNodes = computed(() =>
    (flowRender.value?.walkedNodeIds || []).map((id) => ({ id, name: flowRender.value?.nodes.find((node) => node.id === id)?.label || '' }))
)
const deliveries = ref<FailedDeliveryDto[]>([])
const deliveryTotal = ref(0)
const selectedDeliveryId = ref<string | undefined>(undefined)
const deliveryBusy = ref(false)
const responseConsoleRef = ref<HTMLElement | null>(null)
const busy = ref(false)
const runError = ref('')
const actor = ref('')
const operation = ref<'approve' | 'reject' | 'reassign'>('approve')
const comment = ref('')
const rejectCode = ref('')
const rejectReason = ref('')
const reassignPeople = ref('')
const reassignReason = ref('')
const terminationReason = ref('开发联调完成，收回当前流程')
const stateLabel = computed(() =>
    !operations.value
        ? ''
        : operations.value.isActive
          ? '运行中'
          : { completed: '本次路径已结束', terminated: '已终止', not_active: '引擎已无活动实例，结束结果待核对' }[operations.value.flowState] ||
            operations.value.flowState
)
interface TraceEntry {
    id: number
    label: string
    endpoint: string
    ok: boolean
    time: string
    request?: unknown
    response: unknown
}
const trace = ref<TraceEntry[]>([])
const selectedTraceId = ref<number | undefined>(undefined)
const responseTab = ref<'callbacks' | 'variables' | 'audit' | 'trace'>('callbacks')
const responseViewMode = ref<'response' | 'request'>('response')
const showResponseConsole = ref(true)
const activeTrace = computed(() => trace.value.find((entry) => entry.id === selectedTraceId.value) ?? trace.value[0] ?? null)
const activeDelivery = computed(
    () => deliveries.value.find((item) => item.deliveryId === selectedDeliveryId.value) ?? deliveries.value[0] ?? null
)
const currentTaskNodePolicy = computed(() =>
    instanceNodes.value.find((node) => node.taskDefinitionKey === selectedTask.value?.taskDefinitionKey)
)
const callbackConfigSummary = computed(() => {
    const policy = currentTaskNodePolicy.value
    if (typeof policy?.callbackUrl === 'string' && policy.callbackUrl.trim()) {
        return {
            mode: 'node',
            text: `当前节点已配置节点级回调（节点 JSON callbackUrl）：${policy.callbackUrl.trim()}`,
        }
    }
    if (policy && policy.callbackUrl === null) {
        return {
            mode: 'disabled',
            text: '当前节点在节点 JSON 中已禁用回调（"callbackUrl": null），点击下一步不会通知业务系统。',
        }
    }
    if (startForm.callbackUrl.trim()) {
        return {
            mode: 'inherit',
            text: `当前节点继承流程级回调地址：${startForm.callbackUrl.trim()}（点击下一步将向该地址 POST 回调 JSON）。`,
        }
    }
    return {
        mode: 'inherit',
        text: '当前节点未配置节点级 callbackUrl，点击下一步仅当发起流程时设置了流程级回调地址才会发送通知。',
    }
})
const previewCallbackKind = ref<'node' | 'process_end'>('node')
watch(
    () => operations.value?.flowState,
    (flowState) => {
        if (flowState === 'completed') previewCallbackKind.value = 'process_end'
        else if (operations.value?.isActive) previewCallbackKind.value = 'node'
    }
)
const latestCompletedAudit = computed<Record<string, unknown> | null>(() => {
    if (!Array.isArray(audit.value) || !audit.value.length) return null
    const candidates = (audit.value as Record<string, unknown>[]).filter((item) => item && item.action !== 'reassign')
    return candidates.length ? candidates[candidates.length - 1] : null
})
const nodeCallbackContractPreview = computed(() => {
    const run = selectedRun.value
    const task = selectedTask.value
    const lastAudit = latestCompletedAudit.value
    const action = typeof lastAudit?.action === 'string' ? lastAudit.action : operation.value === 'reject' ? 'reject' : 'approve'
    const isReject = action === 'reject'
    const fallbackNodeKey = task?.taskDefinitionKey || 'Task_1'
    const auditNodeKey = typeof lastAudit?.taskDefinitionKey === 'string' && lastAudit.taskDefinitionKey ? lastAudit.taskDefinitionKey : fallbackNodeKey
    return {
        businessId: run?.businessId || startForm.businessId || 'WB_EXAMPLE',
        processInstanceId: run?.processInstanceId || '',
        processDefinitionKey: props.processKey,
        businessType: props.processKey,
        callbackType: isReject ? 'REJECT_OCCURRED' : 'NODE_COMPLETED',
        taskDefinitionKey: auditNodeKey,
        nodeSemantic: auditNodeKey,
        rejectTargetNodeKey: isReject
            ? (typeof lastAudit?.rejectTargetNodeKey === 'string' ? lastAudit.rejectTargetNodeKey : rejectCode.value || 'Task_1')
            : '',
        lastAuditRecord: lastAudit
            ? {
                  nodeName: lastAudit.nodeName ?? task?.taskName ?? '',
                  action,
                  operatorId: lastAudit.operatorId ?? actor.value ?? admin.userid ?? '',
                  operatorName: lastAudit.operatorName ?? admin.username ?? '',
                  comment: lastAudit.comment ?? '',
                  rejectReason: lastAudit.rejectReason ?? '',
                  rejectCode: lastAudit.rejectCode ?? '',
                  rejectTargetNodeKey: lastAudit.rejectTargetNodeKey ?? '',
                  operatedAt: lastAudit.operatedAt ?? new Date().toISOString(),
                  slotSelections: Array.isArray(lastAudit.slotSelections) ? lastAudit.slotSelections : [],
              }
            : {
                  nodeName: task?.taskName || '节点名称',
                  action,
                  operatorId: actor.value || admin.userid || '',
                  operatorName: startForm.userName.trim() || admin.username || '',
                  comment: comment.value || '',
                  rejectReason: operation.value === 'reject' ? rejectReason.value : '',
                  rejectCode: operation.value === 'reject' ? rejectCode.value : '',
                  rejectTargetNodeKey: operation.value === 'reject' ? rejectCode.value : '',
                  operatedAt: new Date().toISOString(),
                  slotSelections: [],
              },
        triggeredAt: (typeof lastAudit?.operatedAt === 'string' && lastAudit.operatedAt) || new Date().toISOString(),
        multiInstance: {
            enabled: false,
            nrOfInstances: 0,
            nrOfCompletedInstances: 0,
            nrOfActiveInstances: 0,
        },
    }
})
const processEndCallbackContractPreview = computed(() => {
    const run = selectedRun.value
    const lastAudit = latestCompletedAudit.value
    return {
        businessId: run?.businessId || startForm.businessId || 'WB_EXAMPLE',
        processInstanceId: run?.processInstanceId || '',
        processDefinitionKey: props.processKey,
        businessType: props.processKey,
        status: 'completed',
        completedTime: (typeof lastAudit?.operatedAt === 'string' && lastAudit.operatedAt) || new Date().toISOString(),
    }
})
const activePreviewPayload = computed(() =>
    previewCallbackKind.value === 'process_end' ? processEndCallbackContractPreview.value : nodeCallbackContractPreview.value
)
const activePreviewTitle = computed(() =>
    previewCallbackKind.value === 'process_end'
        ? '流程结束回调 JSON 预览（BusinessCallbackPayload）'
        : '节点完成/驳回回调 JSON 预览（NodeCompletedCallbackPayload）'
)
let nextTraceId = 1
const deliveryTimers: ReturnType<typeof setTimeout>[] = []
const showFlowGraph = ref(true)
const canRejectTask = computed(() => Boolean(pendingTask.value?.canReject && pendingTask.value.rejectOptions.length))
const canReassignTask = computed(() => Boolean(pendingTask.value?.canReassign && selectedTask.value?.canReassign))
const hasMultipleOperations = computed(() => canRejectTask.value || canReassignTask.value)
const editableBranchVariables = computed(() => (nextStep.value?.variables || []).filter((variable) => !variable.readOnly))
const hasEditableBranches = computed(() => editableBranchVariables.value.length > 0)
const nextTargetSummary = computed(() => (nextStep.value?.nextNodes || []).map((node) => node.name || node.id).join('、'))
const missingAssigneeLabels = computed(() => {
    if (!nextStep.value?.resolved || nextStep.value.requiresPresetAssignees) return []
    return nextStep.value.assignments
        .filter((node) => readPeople(nextPeople.value[node.nodeId] ?? node.defaultUsers.join(',')).length === 0)
        .map((node) => node.label)
})
const stepGuidance = computed(() => {
    if (!pendingTask.value) {
        return '当前身份未读取到该待办，可使用上方身份切换按钮，或在下方「高级配置」填写操作人工号后重新读取。'
    }
    if (operation.value === 'reject') {
        return '请选择要退回的目标节点并填写驳回原因，确认后流程将退回至对应节点。'
    }
    if (operation.value === 'reassign') {
        return '请输入要转派的接收人工号，确认后当前任务将移交给对方办理。'
    }
    if (nextStepBusy.value || !nextStep.value) {
        return '正在读取下一步流向与处理人配置，请稍候…'
    }
    if (nextStepError.value || !nextStep.value.resolved) {
        return '当前存在分支条件，请先选择或填写条件变量以确定后续节点。'
    }
    if (!nextStep.value.nextNodes.length) {
        return '当前已是最后一个人工任务，确认后点击提交即可完成本轮流程测试。'
    }
    if (missingAssigneeLabels.value.length) {
        return `请先为「${missingAssigneeLabels.value.join('、')}」指定处理人，再点击提交推进流程。`
    }
    return `下一步将进入「${nextTargetSummary.value}」，确认处理人与意见后即可点击下方按钮提交。`
})
const submitButtonLabel = computed(() => {
    if (operation.value === 'reassign') return '确认转派'
    if (operation.value === 'reject') return '确认驳回'
    if (currentIsStarter.value) {
        return nextTargetSummary.value ? `提交申请，进入「${nextTargetSummary.value}」` : '提交发起并推进'
    }
    if (nextStep.value?.resolved && !nextStep.value.nextNodes.length) {
        return '同意通过并结束流程'
    }
    return nextTargetSummary.value ? `同意通过，进入「${nextTargetSummary.value}」` : '同意通过并推进'
})
const submitButtonType = computed<'primary' | 'danger' | 'warning'>(() =>
    operation.value === 'reject' ? 'danger' : operation.value === 'reassign' ? 'warning' : 'primary'
)
let requestId = newRequestId()
let refreshGeneration = 0

function useMockCallbackUrl() {
    startForm.callbackUrl = workbenchMockCallbackUrl
}
function deliveryTypeLabel(type: string) {
    const map: Record<string, string> = {
        node_completed: '节点完成回调',
        multi_instance_completed: '会签完成回调',
        parallel_join_completed: '并行汇聚回调',
        reject_occurred: '驳回发生回调',
        process_completed: '流程结束回调',
    }
    return map[type?.toLowerCase()] || type || '业务回调'
}
function deliveryStatusLabel(status: string) {
    const map: Record<string, string> = {
        succeeded: '已投递',
        pending: '待投递',
        processing: '投递中',
        retry_waiting: '等待重试',
        dead_letter: '投递失败(死信)',
        cancelled: '已取消',
    }
    return map[status] || status || '未知状态'
}
function deliveryStatusTagType(status: string): 'success' | 'primary' | 'warning' | 'danger' | 'info' {
    if (status === 'succeeded') return 'success'
    if (status === 'pending' || status === 'processing') return 'primary'
    if (status === 'retry_waiting') return 'warning'
    if (status === 'dead_letter') return 'danger'
    return 'info'
}
function formatDeliveryTime(value?: string | null) {
    if (!value) return ''
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleTimeString()
}
function clearDeliveryTimers() {
    while (deliveryTimers.length) clearTimeout(deliveryTimers.pop())
}
function inspectDelivery(row: FailedDeliveryDto) {
    selectedDeliveryId.value = row.deliveryId
    responseTab.value = 'callbacks'
    showResponseConsole.value = true
    responseConsoleRef.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}
async function refreshDeliveriesSilent(manual = false) {
    const run = selectedRun.value
    if (!run) return
    if (manual) deliveryBusy.value = true
    const previousTopId = deliveries.value[0]?.deliveryId
    try {
        const page = await createProcessRequest<FailedDeliveryListDto>(
            {
                url: '/api/admin/failed-deliveries',
                method: 'GET',
                params: { businessId: run.businessId, processInstanceId: run.processInstanceId, status: '', pageSize: 100, pageIndex: 1 },
            },
            { showErrorMessage: false }
        )
        if (selectedRunId.value !== run.processInstanceId) return
        deliveries.value = page.items
        deliveryTotal.value = page.total
        if (page.items.length) {
            const hasNewTop = page.items[0].deliveryId !== previousTopId
            const stillExists = selectedDeliveryId.value && page.items.some((item) => item.deliveryId === selectedDeliveryId.value)
            if (hasNewTop || !stillExists) selectedDeliveryId.value = page.items[0].deliveryId
        } else {
            selectedDeliveryId.value = undefined
        }
    } catch (error: any) {
        if (manual) ElMessage.warning(error?.response?.data?.message || error?.message || '回调记录刷新失败')
    } finally {
        if (manual) deliveryBusy.value = false
    }
}
function scheduleDeliveryRefresh() {
    clearDeliveryTimers()
    const targetRunId = selectedRunId.value
    for (const delay of [1500, 3500]) {
        const timer = setTimeout(() => {
            if (selectedRunId.value !== targetRunId) return
            const hasPending = deliveries.value.some((item) => item.status === 'pending' || item.status === 'processing')
            if (delay === 1500 || hasPending || operations.value?.flowState === 'completed') {
                void refreshDeliveriesSilent(false)
            }
        }, delay)
        deliveryTimers.push(timer)
    }
}
function record(label: string, endpoint: string, ok: boolean, response: unknown, request?: unknown) {
    const entry: TraceEntry = {
        id: nextTraceId++,
        label,
        endpoint,
        ok,
        time: new Date().toLocaleTimeString(),
        response: response ?? null,
        ...(request !== undefined ? { request } : {}),
    }
    trace.value = [entry, ...trace.value].slice(0, 30)
    selectedTraceId.value = entry.id
    responseViewMode.value = 'response'
}
function clearTrace() {
    trace.value = []
    selectedTraceId.value = undefined
}
async function execute(label: string, endpoint: string, fn: () => Promise<unknown>) {
    if (busy.value) return
    busy.value = true
    actionError.value = ''
    try {
        return await fn()
    } catch (error: any) {
        const message = error.response?.data?.message || error.message || '操作失败'
        actionError.value = message
        record(label, endpoint, false, error.response?.data ?? { message })
        ElMessage.error(message)
    } finally {
        busy.value = false
    }
}
async function fetchDefinition() {
    readiness.value = null
    const checks = await getWorkbenchReadiness(props.processKey)
    readiness.value = checks
    if (!checks.definition) throw new Error('Flowable 中尚未找到此流程，请先校验并发布。')
    const asset = await getWorkbenchArtifact(props.processKey)
    parseConfiguration(asset.nodeConfigJson)
    if (checks.definition?.id !== asset.definition.id) throw new Error('检查期间流程版本发生变化，请重新检查。')
    publishedArtifact.value = asset
    readiness.value = checks
    definitionError.value = ''
    return { checks, asset }
}
async function refreshDefinition() {
    await execute('读取 Flowable 已发布定义', `GET /api/flowable/workbench/definitions/${props.processKey}/readiness & /artifact`, async () => {
        try {
            const payload = await fetchDefinition()
            record('读取 Flowable 已发布定义', `GET /api/flowable/workbench/definitions/${props.processKey}/readiness & /artifact`, true, {
                readiness: payload.checks,
                definition: payload.asset.definition,
                assignmentNodes: payload.asset.assignmentNodes,
            })
            return payload.asset
        } catch (error: any) {
            publishedArtifact.value = null
            definitionError.value = error.message || '已发布定义读取失败。'
            throw error
        }
    })
}
function newIntent() {
    try {
        const previous = startAdvanced.value && startJson.value ? objectJson(startJson.value) : null
        requestId = newRequestId()
        startForm.businessId = 'WB_' + Date.now() + '_' + requestId.slice(0, 6)
        startJson.value = previous ? JSON.stringify({ ...previous, businessId: startForm.businessId, requestId }, null, 2) : ''
    } catch {
        ElMessage.error('请先修正启动请求 JSON，再新建一次发起。')
    }
}
function buildStart(): StartProcessRequest {
    const nodeAssignments = Object.fromEntries(assignmentNodes.value
        .map(node => [node.nodeId, {
            candidates: readPeople(candidatePeople[node.nodeId] || ''),
            defaultUsers: readPeople(startPeople.value[node.nodeId] || ''),
        }] as const)
        .filter(([, people]) => people.candidates.length || people.defaultUsers.length))
    return {
        businessType: startForm.businessType,
        businessId: startForm.businessId,
        businessTitle: startForm.businessTitle,
        userName: startForm.userName.trim() || undefined,
        requestId,
        nodeAssignments,
        businessVariables: readVariables(startVariables.value),
        ...(startForm.callbackUrl ? { callback: { url: startForm.callbackUrl } } : {}),
    }
}
function generateStart() {
    try {
        startJson.value = JSON.stringify(buildStart(), null, 2)
        startAdvanced.value = true
    } catch (error: any) {
        ElMessage.error(error.message)
    }
}
function remember(run: Run) {
    runs.value = [run, ...runs.value.filter((item) => item.processInstanceId !== run.processInstanceId)].slice(0, 30)
    selectedRunId.value = run.processInstanceId
    try {
        sessionStorage.setItem(sessionKey, JSON.stringify(runs.value))
    } catch {
        /* 仅保存实例定位信息。 */
    }
}
async function start() {
    const result = await execute('发起流程实例', 'POST /api/processes/start', async () => {
        if (props.unpublished) throw new Error('请先发布画布修改。')
        const boundId = publishedArtifact.value?.definition.id
        const current = await fetchDefinition()
        if (current.asset.definition.id !== boundId) throw new Error('已发布定义发生变化，已重新读取提示；请核对输入后再次发起。')
        if (!readiness.value?.canStart)
            throw new Error(
                readiness.value?.checks
                    .filter((gate) => !gate.passed)
                    .map((gate) => gate.detail)
                    .join('；') || '发布检查未通过，请重新检查。'
            )
        const request = startAdvanced.value ? (objectJson(startJson.value) as StartProcessRequest) : buildStart()
        if (request.businessType !== props.processKey) throw new Error('本页测试的业务类型应保持为当前流程标识：' + props.processKey)
        if (!request.businessId || !request.businessType || !request.requestId)
            throw new Error('请填写业务类型、业务 ID 和 requestId。')
        const startResult = await startProcess(request)
        record('发起流程实例', 'POST /api/processes/start', true, startResult, request)
        remember({ businessId: startResult.businessId, processInstanceId: startResult.processInstanceId })
        await refreshAfterMutation()
        return startResult
    })
    if (result !== undefined) await moveToActualTask()
}
async function recoverRuns() {
    const result = await execute('按业务 ID 找回实例', 'GET /api/processes', async () => {
        const businessId =
            recoveryBusinessId.value.trim() ||
            (!recoveryVisible.value ? (startAdvanced.value ? objectJson(startJson.value).businessId : startForm.businessId) : '')
        if (!businessId) throw new Error('请填写业务 ID。')
        const page = await getProcessList({ businessId, pageSize: 100 })
        if (!page.items.length) throw new Error('未找到此业务 ID 的流程实例，请核对后重试。')
        record('按业务 ID 找回实例', `GET /api/processes?businessId=${businessId}`, true, page, { businessId, pageSize: 100 })
        for (const item of [...page.items].reverse()) remember({ businessId: item.businessId, processInstanceId: item.processInstanceId })
        if (selectedRun.value) await loadRun()
        return page
    })
    if (result !== undefined) {
        recoveryVisible.value = false
        await moveToActualTask()
    }
}
function branchValue(name: string, type = 'boolean') {
    const input = taskVariables.value.find((row) => row.name === name)
    const raw = input?.value ?? (Object.hasOwn(variables.value, name) ? JSON.stringify(variables.value[name]) : '')
    if (type === 'string' && raw) {
        try {
            return String(JSON.parse(raw))
        } catch {
            return raw
        }
    }
    return raw
}
function setBranchValue(name: string, value: string, type = 'boolean') {
    const row = { name, value: type === 'string' ? JSON.stringify(value) : value }
    taskVariables.value = [...taskVariables.value.filter((item) => item.name !== name), row]
}
async function refreshNextStep() {
    const run = selectedRun.value,
        task = pendingTask.value
    const generation = ++nextStepGeneration
    if (!run || !task) {
        nextStep.value = null
        nextStepBusy.value = false
        return
    }
    nextStepBusy.value = true
    nextStepError.value = ''
    const nextStepRequest = {
        businessId: run.businessId,
        taskId: task.taskId,
        businessVariables: readVariables(taskVariables.value),
        ...(actor.value.trim() ? { employeeId: actor.value.trim() } : {}),
    }
    const endpoint = `POST /api/flowable/workbench/instances/${run.processInstanceId}/next-step`
    try {
        const preview = await previewWorkbenchNextStep(
            run.processInstanceId,
            run.businessId,
            task.taskId,
            nextStepRequest.businessVariables,
            actor.value.trim() || undefined
        )
        if (generation !== nextStepGeneration || pendingTask.value?.taskId !== task.taskId) return
        nextStep.value = preview
        record('推演下一步路径', endpoint, true, preview, nextStepRequest)
        // 保留仍在本次路径上的输入；被排除分支的数据不提交到引擎。
        if (preview.resolved)
            nextPeople.value = Object.fromEntries(
                Object.entries(nextPeople.value).filter(([key]) => preview.assignments.some((node) => node.nodeId === key))
            )
    } catch (error: any) {
        if (generation === nextStepGeneration) {
            if (nextStep.value) nextStep.value = { ...nextStep.value, resolved: false, nextNodes: [], assignments: [], flowIds: [] }
            const msg = error.response?.data?.message || error.message || '后续路径读取失败，请重试。'
            nextStepError.value = msg
            record('推演下一步路径', endpoint, false, error.response?.data ?? { message: msg }, nextStepRequest)
        }
    } finally {
        if (generation === nextStepGeneration) nextStepBusy.value = false
    }
}
watch(
    taskVariables,
    () => {
        nextStepGeneration++
        nextStepBusy.value = !!pendingTask.value
        completeJson.value = ''
        clearTimeout(nextStepTimer)
        nextStepTimer = setTimeout(() => refreshNextStep(), 350)
    },
    { deep: true }
)
onBeforeUnmount(() => {
    clearTimeout(nextStepTimer)
    clearDeliveryTimers()
    nextStepGeneration++
})
function beginAnotherTest() {
    newIntent()
    stage.value = 1
}
async function moveToActualTask() {
    stage.value = !operations.value || operations.value.isActive ? 2 : 3
    if (operations.value?.isActive && operations.value.tasks.length === 1) await selectTask(operations.value.tasks[0])
}
async function changeRun() {
    await refreshRun()
    await moveToActualTask()
}
async function loadRun() {
    const run = selectedRun.value
    const generation = ++refreshGeneration
    clearDeliveryTimers()
    operations.value = null
    selectedTask.value = null
    pendingTask.value = null
    completeJson.value = ''
    variables.value = {}
    audit.value = []
    deliveries.value = []
    deliveryTotal.value = 0
    selectedDeliveryId.value = undefined
    flowRender.value = null
    instanceNodes.value = []
    instanceEntryTaskId.value = ''
    runError.value = ''
    emit('active', [])
    if (!run) return
    try {
        const result = await getProcessOperations(run.businessId, run.processInstanceId)
        if (generation !== refreshGeneration) return
        operations.value = result
        emit('active', [...new Set(result.tasks.map((task) => task.taskDefinitionKey))])
        const results = await Promise.allSettled([
            createProcessRequest<Record<string, unknown>>(
                {
                    url: '/api/flowable/workbench/instances/' + encodeURIComponent(run.processInstanceId) + '/variables',
                    method: 'GET',
                    params: { businessId: run.businessId },
                },
                { showErrorMessage: false }
            ),
            getAuditHistory(run.businessId, run.processInstanceId),
            createProcessRequest<FailedDeliveryListDto>(
                {
                    url: '/api/admin/failed-deliveries',
                    method: 'GET',
                    params: { businessId: run.businessId, processInstanceId: run.processInstanceId, status: '', pageSize: 100, pageIndex: 1 },
                },
                { showErrorMessage: false }
            ),
            getFlowRender(run.businessId, run.processInstanceId),
        ])
        if (generation !== refreshGeneration) return
        if (results[0].status === 'fulfilled') variables.value = results[0].value
        if (results[1].status === 'fulfilled') audit.value = results[1].value
        if (results[2].status === 'fulfilled') {
            deliveries.value = results[2].value.items
            deliveryTotal.value = results[2].value.total
            selectedDeliveryId.value = results[2].value.items[0]?.deliveryId
        }
        if (results[3].status === 'fulfilled') flowRender.value = results[3].value
        if (results.some((item) => item.status === 'rejected')) runError.value = '部分变量、路径、审计或投递记录读取失败，可刷新重试。'
        record('查询运行状态', `GET /api/processes/${run.businessId}/operations`, true, {
            operations: result,
            walkedNodeIds: flowRender.value?.walkedNodeIds,
        })
    } catch (error) {
        if (generation === refreshGeneration) {
            runError.value = '引擎状态读取失败，请刷新重试。'
            throw error
        }
    }
}
async function refreshRun() {
    const biz = selectedRun.value?.businessId || ''
    await execute('刷新执行状态', biz ? `GET /api/processes/${biz}/operations` : 'GET /api/processes/{businessId}/operations', loadRun)
    if (operations.value?.isActive && operations.value.tasks.length === 1) await selectTask(operations.value.tasks[0])
}
async function refreshAfterMutation() {
    try {
        await loadRun()
    } catch (error: any) {
        record('操作已成功，刷新状态失败', `GET /api/processes/${selectedRun.value?.businessId || ''}/operations`, false, error.response?.data ?? { message: error.message })
    }
}
function invalidateTask() {
    pendingTask.value = null
    nextStepGeneration++
    nextStep.value = null
    nextStepBusy.value = false
    completeJson.value = ''
}
async function switchActor(userId: string) {
    actor.value = userId
    await readTask()
}
async function selectTask(task: ProcessOperationsDto['tasks'][number]) {
    if (busy.value) return
    selectedTask.value = task
    nextStepGeneration++
    nextStep.value = null
    actor.value = task.assignee || task.candidateUsers?.[0] || admin.userid || ''
    pendingTask.value = null
    completeJson.value = ''
    taskVariables.value = []
    nextPeople.value = {}
    instanceNodes.value = []
    instanceEntryTaskId.value = ''
    operation.value = 'approve'
    comment.value = ''
    rejectCode.value = ''
    rejectReason.value = ''
    reassignPeople.value = ''
    reassignReason.value = ''
    completeAdvanced.value = false
    if (actor.value) await readTask()
}
async function readTask() {
    await execute('读取当前任务待办', 'GET /api/tasks/pending', async () => {
        const run = selectedRun.value,
            task = selectedTask.value
        if (!run || !task || !actor.value.trim()) throw new Error('请选择任务并填写操作人工号。')
        pendingTask.value = null
        const employeeId = actor.value.trim()
        const query = { taskId: task.taskId, businessId: run.businessId, employeeId }
        const page = await getPendingTasks(query)
        if (selectedRunId.value !== run.processInstanceId || selectedTask.value?.taskId !== task.taskId) return
        const pending = page.items.find((item) => item.taskId === task.taskId)
        if (!pending) throw new Error('该工号未读取到此任务的待办，请核对当前处理人。')
        if (!pending.processDefinitionVersion) throw new Error('任务缺少绑定定义版本，不能使用当前画布替代运行配置。')
        const asset = await getWorkbenchArtifact(pending.processDefinitionKey, pending.processDefinitionVersion)
        if (asset.definition.version !== pending.processDefinitionVersion) throw new Error('读取的定义与任务绑定版本不一致，请核对后端接口。')
        instanceNodes.value = parseConfiguration(asset.nodeConfigJson)
        instanceEntryTaskId.value = entryTaskId(asset.bpmnXml) || ''
        pendingTask.value = pending
        operation.value = 'approve'
        record('读取当前任务待办', 'GET /api/tasks/pending', true, pending, query)
        return pending
    })
    if (pendingTask.value) await refreshNextStep()
}
function buildComplete(): CompleteTaskRequest {
    const run = selectedRun.value,
        task = selectedTask.value,
        pending = pendingTask.value
    if (!run || !task || !pending) throw new Error('请先读取当前可操作项。')
    if (operation.value === 'reassign') throw new Error('转派使用独立请求。')
    if (operation.value === 'approve' && (nextStepBusy.value || !nextStep.value?.resolved))
        throw new Error(nextStepError.value || nextStep.value?.message || '请先确定下一步路径。')
    if (
        operation.value === 'reject' &&
        (!pending.canReject || !pending.rejectOptions.some((item) => item.rejectCode === rejectCode.value) || !rejectReason.value.trim())
    )
        throw new Error('请选择允许的驳回目标并填写原因。')
    return {
        businessId: run.businessId,
        taskId: task.taskId,
        employeeId: actor.value.trim(),
        action: operation.value === 'reject' ? 2 : 1,
        comment: comment.value,
        nextAssignees: operation.value === 'approve' && !nextStep.value?.requiresPresetAssignees
            ? Object.fromEntries(Object.entries(nextPeople.value).filter(([, text]) => text.trim())
                .map(([nodeId, text]) => [nodeId, readPeople(text)]))
            : {},
        businessVariables: operation.value === 'approve' ? readVariables(taskVariables.value) : {},
        ...(operation.value === 'reject' ? { rejectCode: rejectCode.value, rejectReason: rejectReason.value } : {}),
    }
}
function generateComplete() {
    try {
        completeJson.value = JSON.stringify(buildComplete(), null, 2)
        completeAdvanced.value = true
    } catch (error: any) {
        ElMessage.error(error.message)
    }
}
async function complete() {
    const label = { approve: '同意并通过任务', reject: '驳回任务', reassign: '转派任务' }[operation.value]
    const endpoint = operation.value === 'reassign' ? 'POST /api/tasks/reassign' : 'POST /api/tasks/complete'
    const result = await execute(label, endpoint, async () => {
        const task = selectedTask.value,
            run = selectedRun.value,
            pending = pendingTask.value
        if (!task || !run || !pending) throw new Error('请先读取当前可操作项。')
        if (operation.value === 'reassign') {
            if (!pending.canReassign || !task.canReassign) throw new Error('当前节点不允许转派。')
            const users = readPeople(reassignPeople.value)
            if (users.length !== 1) throw new Error('请输入一名转派人。')
            const request = { ...run, taskId: task.taskId, newAssignees: users, reason: reassignReason.value, operatorId: actor.value.trim() }
            const res = await reassignTask(request)
            record('转派任务', 'POST /api/tasks/reassign', true, res, request)
            await refreshAfterMutation()
            return res
        }
        const payload = completeAdvanced.value ? (objectJson(completeJson.value) as CompleteTaskRequest) : buildComplete()
        if (payload.businessId !== run.businessId || payload.taskId !== task.taskId) throw new Error('请求与当前选中实例或任务不一致。')
        if (payload.action !== 1 && payload.action !== 2) throw new Error('办理 action 只能为 1 或 2。')
        if (payload.action === 1) {
            const preview = await previewWorkbenchNextStep(
                run.processInstanceId,
                run.businessId,
                task.taskId,
                payload.businessVariables || {},
                actor.value.trim() || undefined
            )
            if (!preview.resolved) throw new Error(preview.message)
        }
        if (
            payload.action === 2 &&
            (!pending.canReject || !pending.rejectOptions.some((item) => item.rejectCode === payload.rejectCode) || !payload.rejectReason?.trim())
        )
            throw new Error('请选择允许的驳回目标并填写原因。')
        const res = await completeTask(payload)
        record(label, 'POST /api/tasks/complete', true, res, payload)
        await refreshAfterMutation()
        scheduleDeliveryRefresh()
        if (deliveries.value.length) responseTab.value = 'callbacks'
        return res
    })
    if (result !== undefined) await moveToActualTask()
}
function openBusinessPage() {
    if (pendingTask.value?.pageUrl) window.open(pendingTask.value.pageUrl, '_blank', 'noopener,noreferrer')
}
async function terminate() {
    const result = await execute('收回当前流程', 'POST /api/processes/terminate', async () => {
        const run = selectedRun.value
        if (!run || !terminationReason.value.trim() || !operations.value?.availableActions.includes('terminate'))
            throw new Error('当前实例不可收回或未填写原因。')
        const request = { ...run, reason: terminationReason.value.trim() }
        await terminateProcess(request)
        await refreshAfterMutation()
        scheduleDeliveryRefresh()
        const response = { ...run, terminationAccepted: true, engineActive: operations.value?.isActive ?? null }
        record('收回当前流程', 'POST /api/processes/terminate', true, response, request)
        return response
    })
    if (result !== undefined) stage.value = 3
}
onMounted(async () => {
    try {
        const stored = JSON.parse(sessionStorage.getItem(sessionKey) || '[]')
        if (Array.isArray(stored))
            runs.value = stored.filter((item) => typeof item?.businessId === 'string' && typeof item?.processInstanceId === 'string').slice(0, 30)
    } catch {
        /* 不信任损坏的本地实例记录。 */
    }
    newIntent()
    await refreshDefinition()
})
watch(
    () => props.active,
    (active) => {
        if (active && !busy.value) void refreshDefinition()
    }
)
</script>

<style scoped>
.runner {
    padding: 32px;
    color: var(--wf-ink);
    container-type: inline-size;
    background: var(--wf-bg-section);
}
.runner > * {
    max-width: 1200px;
    margin-left: auto;
    margin-right: auto;
    box-sizing: border-box;
}
.runner button {
    font-family: inherit;
}
.flow-state-card {
    padding-bottom: 20px;
    margin-bottom: 24px;
}
.flow-state-card :deep(.canvas-shell) {
    max-height: 280px;
    overflow: auto;
}
.flow-card-actions {
    display: flex;
    align-items: center;
    gap: 12px;
}
.branch-preview {
    margin: 18px 0;
    padding: 18px 20px;
    border: 1px solid var(--wf-border);
    border-radius: 12px;
    background: var(--wf-bg-section);
}
.branch-preview .input-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
}
.branch-preview .el-select {
    width: 100%;
}
.branch-loading {
    font-size: 12px;
    color: var(--wf-ink-3);
    padding: 6px 0;
}
.branch-result-strip {
    margin-top: 8px;
    padding: 10px 14px;
    border-radius: 8px;
    background: var(--wf-success-bg);
    color: var(--wf-success-text);
    font-size: 13px;
}
.flow-route-strip {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin: 16px 0;
    padding: 12px 16px;
    border-radius: 10px;
    background: var(--wf-bg-section);
    border: 1px solid var(--wf-border);
    font-size: 13px;
}
.route-label,
.route-loading,
.route-arrow {
    color: var(--wf-ink-3);
    font-size: 12px;
}
.route-pill {
    display: inline-flex;
    align-items: center;
    padding: 4px 10px;
    border-radius: 6px;
    font-size: 12px;
    font-weight: 500;
}
.route-pill.current {
    background: var(--wf-bg-card);
    color: var(--wf-ink-2);
    border: 1px solid var(--wf-border);
}
.route-pill.next {
    background: var(--wf-success-bg);
    color: var(--wf-success-text);
}
.route-pill.end {
    background: var(--wf-primary-light);
    color: var(--wf-primary);
}
.runner-heading,
.heading-actions,
.definition-status,
.definition-status > div,
.card-heading,
.card-footer,
.callback-summary,
.task-context,
.actor-chips,
.trace-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
}
.runner-heading {
    margin-bottom: 24px;
}
.runner-eyebrow,
.section-kicker,
.sidebar-label {
    font-size: 12px;
    letter-spacing: 1.5px;
    color: var(--wf-ink-3);
    font-weight: 500;
}
h2 {
    margin: 8px 0;
    font-family: var(--wb-font-display);
    font-size: 36px;
    font-weight: 400;
    line-height: 1.15;
    letter-spacing: -0.5px;
}
h3 {
    margin: 8px 0 0;
    font-family: var(--wb-font-display);
    font-size: 28px;
    font-weight: 400;
    line-height: 1.2;
    letter-spacing: -0.3px;
}
h4 {
    margin: 24px 0 14px;
    font-size: 13px;
    font-weight: 600;
}
p {
    margin: 6px 0 0;
    font-size: 14px;
    line-height: 1.55;
    color: var(--wf-ink-3);
}
code {
    font-family: var(--wb-font-code);
    font-size: 11px;
    color: var(--wf-ink-3);
    overflow-wrap: anywhere;
}
.definition-status {
    padding: 18px 20px;
    background: var(--wf-canvas);
    border: 1px solid var(--wf-border);
    border-radius: 12px 12px 0 0;
}
.definition-status.standalone {
    border-radius: 12px;
}
.definition-status strong {
    font-size: 15px;
}
.definition-status > div {
    justify-content: flex-start;
    flex-wrap: wrap;
    gap: 12px;
}
.definition-status > div > span {
    font-size: 11px;
    color: var(--wf-ink-3);
}
.gate-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    border: 1px solid var(--wf-border);
    border-top: 0;
    border-radius: 0 0 12px 12px;
    background: var(--wf-canvas);
}
.gate-item {
    display: flex;
    gap: 12px;
    padding: 18px 20px;
}
.gate-item + .gate-item {
    border-left: 1px solid var(--wf-divider);
}
.gate-item strong {
    font-size: 13px;
    font-weight: 500;
}
.gate-item p {
    font-size: 12px;
    margin-top: 5px;
}
.gate-mark {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 22px;
    height: 22px;
    background: var(--wf-warning-bg);
    color: var(--wf-warning-text);
    border-radius: 50%;
    font-size: 12px;
}
.passed .gate-mark {
    background: var(--wf-success-bg);
    color: var(--wf-success-text);
}
.gate-resolution {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
    background: var(--wf-warning-bg);
    border-radius: 10px;
    padding: 16px 20px;
    margin-top: 12px;
}
.gate-resolution strong {
    font-size: 13px;
    color: var(--wf-warning-text);
}
.gate-resolution p {
    color: var(--wf-warning-text);
    font-size: 12px;
}
.runner > .el-alert {
    margin-top: 12px;
}
.runner-workspace {
    display: grid;
    grid-template-columns: 210px minmax(0, 1fr);
    gap: 32px;
    margin-top: 32px;
    align-items: start;
}
.test-sidebar {
    padding: 8px 0;
}
.sidebar-label {
    margin: 0 14px 18px;
}
.stage-link {
    display: flex;
    align-items: center;
    width: 100%;
    text-align: left;
    gap: 12px;
    border: 0;
    background: transparent;
    padding: 16px 14px;
    border-radius: 10px;
    cursor: pointer;
    color: var(--wf-ink-2);
}
.stage-link > span {
    font-size: 11px;
    color: var(--wf-ink-3);
}
.stage-link strong {
    display: block;
    font-size: 13px;
    font-weight: 500;
}
.stage-link small {
    display: block;
    font-size: 11px;
    color: var(--wf-ink-3);
    margin-top: 7px;
}
.stage-link.current {
    background: var(--wf-primary-light);
    color: var(--wf-primary);
}
.stage-link.current > span {
    color: var(--wf-primary);
}
.stage-link:disabled {
    cursor: default;
    opacity: 0.5;
}
.sidebar-instance {
    margin: 24px 14px 16px;
    padding-top: 20px;
    border-top: 1px solid var(--wf-border);
}
.sidebar-instance > span:first-child {
    display: block;
    font-size: 11px;
    color: var(--wf-ink-3);
}
.sidebar-instance strong {
    display: block;
    font-size: 12px;
    font-weight: 500;
    margin: 10px 0 6px;
    overflow-wrap: anywhere;
}
.sidebar-instance code {
    display: block;
    margin-bottom: 12px;
}
.sidebar-refresh {
    margin: 0 14px 12px;
}
.history-select {
    padding: 0 14px;
    box-sizing: border-box;
}
.test-main {
    min-width: 0;
}
.runner-card {
    background: var(--wf-canvas);
    border: 1px solid var(--wf-border);
    border-radius: 12px;
    padding: 32px;
}
.card-heading {
    padding-bottom: 24px;
    margin-bottom: 24px;
    border-bottom: 1px solid var(--wf-divider);
}
.quiet-tag {
    font-size: 11px;
    color: var(--wf-ink-3);
}
.starter-context {
    display: flex;
    gap: 14px;
    align-items: center;
}
.person-avatar {
    display: grid;
    place-items: center;
    width: 42px;
    height: 42px;
    border-radius: 12px;
    background: var(--wf-primary-light);
    color: var(--wf-primary);
    font-size: 14px;
}
.starter-context strong {
    font-size: 13px;
    font-weight: 500;
}
.starter-context p {
    font-size: 12px;
}
.starter-note {
    margin: 18px 0 26px;
    padding-left: 14px;
    border-left: 2px solid var(--wf-primary-border);
    font-size: 12px;
    color: var(--wf-ink-2);
}
.callback-summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 14px;
    padding: 16px 18px;
    border: 1px solid var(--wf-border);
    border-radius: 10px;
    margin: 20px 0;
    background: var(--wf-bg-card);
}
.callback-summary strong,
.callback-summary p {
    font-size: 12px;
}
.callback-summary p {
    margin: 6px 0 0;
    color: var(--wf-ink-2);
    line-height: 1.5;
}
.callback-summary-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
}
.card-footer {
    border-top: 1px solid var(--wf-divider);
    padding-top: 22px;
    margin-top: 28px;
}
.card-footer > span {
    font-size: 12px;
    color: var(--wf-ink-3);
}
.advanced-panel {
    margin-top: 20px;
    border-top: 1px solid var(--wf-divider);
}
.advanced-panel :deep(.el-collapse-item__header),
.diagnostics :deep(.el-collapse-item__header) {
    font-size: 12px;
    color: var(--wf-ink-2);
    background: transparent;
}
.advanced-panel :deep(.el-collapse-item__wrap),
.diagnostics :deep(.el-collapse-item__wrap) {
    background: transparent;
}
.field-row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
}
.runner :deep(.el-form-item__label) {
    font-size: 12px;
}
.runner :deep(.el-form-item) {
    margin-bottom: 20px;
}
.runner :deep(.el-select) {
    width: 100%;
}
.hint {
    font-size: 12px;
    margin: 12px 0;
}
.task-choices-section {
    margin-bottom: 18px;
}
.task-choices-heading {
    font-size: 12px;
    color: var(--wf-ink-3);
    margin-bottom: 8px;
}
.task-choices {
    display: grid;
    gap: 8px;
}
.task-choices button {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    padding: 15px 18px;
    border-radius: 10px;
    border: 1px solid var(--wf-border);
    background: var(--wf-bg-card);
    text-align: left;
    cursor: pointer;
}
.task-choices button.selected {
    background: var(--wf-primary-light);
    border-color: var(--wf-primary-border);
}
.task-choices strong {
    font-size: 13px;
    font-weight: 500;
}
.task-choices small {
    display: block;
    color: var(--wf-ink-3);
    margin-top: 6px;
    font-size: 11px;
}
.task-choices button > span:last-child {
    margin-left: auto;
    font-size: 11px;
    color: var(--wf-primary);
}
.task-dot {
    width: 7px;
    height: 7px;
    background: var(--wf-primary);
    border-radius: 50%;
}
.task-editor {
    margin-top: 8px;
}
.task-context-banner {
    padding: 16px 18px;
    margin-bottom: 20px;
    border-radius: 12px;
    background: var(--wf-bg-section);
    border: 1px solid var(--wf-border);
}
.task-context {
    justify-content: space-between;
    flex-wrap: wrap;
    margin-bottom: 0;
}
.task-context-title {
    display: flex;
    align-items: center;
    gap: 10px;
}
.task-context-title strong {
    font-size: 15px;
    font-weight: 600;
    color: var(--wf-ink);
}
.actor-chips {
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 10px;
    font-size: 12px;
    color: var(--wf-ink-3);
}
.actor-chips strong {
    font-size: 12px;
    font-weight: 600;
    color: var(--wf-ink);
}
.task-action-desc {
    margin: 10px 0 0;
    font-size: 12px;
    color: var(--wf-ink-3);
}
.step-guidance {
    margin: 10px 0 0;
    padding-left: 10px;
    border-left: 3px solid var(--wf-primary);
    font-size: 13px;
    color: var(--wf-ink);
    line-height: 1.5;
}
.operation-selector {
    margin-bottom: 18px;
}
.operation-tabs {
    margin: 0;
}
.primary-submit-bar {
    margin-top: 22px;
    margin-bottom: 8px;
}
.missing-hint {
    color: var(--wf-warning-text);
    font-weight: 500;
}
.result-overview {
    border-radius: 10px;
    background: var(--wf-bg-section);
    padding: 22px;
}
.result-overview strong {
    font-size: 20px;
    font-weight: 600;
}
.walked-nodes {
    padding-left: 24px;
    font-size: 13px;
    color: var(--wf-ink-2);
    line-height: 2.4;
}
.step-empty {
    text-align: center;
    padding: 40px 12px;
}
.step-empty p {
    margin: 12px 0 22px;
}
.result-symbol {
    display: inline-grid;
    place-items: center;
    background: var(--wf-success-bg);
    color: var(--wf-success-text);
    width: 44px;
    height: 44px;
    border-radius: 50%;
}
.result-actions {
    margin: 20px 0;
}
.response-console {
    margin-top: 20px;
    padding: 20px 24px;
}
.response-console-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
}
.response-console-title {
    display: flex;
    align-items: center;
    gap: 10px;
}
.response-console-title strong {
    font-size: 14px;
    font-weight: 600;
}
.response-console-actions {
    display: flex;
    align-items: center;
    gap: 8px;
}
.response-console-body {
    margin-top: 10px;
}
.trace-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
    margin-bottom: 12px;
}
.trace-select {
    flex: 1;
    min-width: 240px;
}
.delivery-event-cell {
    display: grid;
    gap: 2px;
}
.delivery-event-cell strong {
    font-size: 13px;
}
.delivery-event-cell small {
    font-size: 11px;
    color: var(--wf-ink-3);
}
.callback-policy-strip {
    margin-bottom: 12px;
    padding: 9px 12px;
    border-radius: 8px;
    font-size: 12px;
    line-height: 1.5;
    border: 1px solid var(--wf-border);
    background: var(--wf-bg-section);
    color: var(--wf-ink-2);
}
.callback-policy-strip.node {
    border-color: var(--wf-primary-border);
    background: var(--wf-primary-light);
    color: var(--wf-primary);
}
.callback-policy-strip.disabled {
    background: var(--wf-warning-bg);
    color: var(--wf-warning-text);
}
.delivery-meta-strip {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    margin-bottom: 10px;
    font-size: 12px;
    color: var(--wf-ink-2);
}
.delivery-target-url {
    font-family: var(--wb-font-code, Consolas, monospace);
    font-size: 11px;
    padding: 2px 8px;
    border-radius: 6px;
    background: var(--wf-bg-section);
    border: 1px solid var(--wf-border);
    overflow-wrap: anywhere;
}
.delivery-error-alert {
    margin-bottom: 10px;
}
.callback-extra-details {
    margin-top: 12px;
}
.callback-extra-details summary {
    cursor: pointer;
    font-size: 12px;
    color: var(--wf-primary);
    margin-bottom: 8px;
}
.callback-empty-box {
    padding: 14px 16px;
    border-radius: 10px;
    border: 1px dashed var(--wf-border);
    background: var(--wf-bg-section);
}
.callback-empty-title {
    margin-top: 0;
    font-weight: 600;
    color: var(--wf-ink);
}
.callback-preview-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
    margin: 10px 0;
}
.callback-preview-bar .hint {
    margin: 0;
}
.code-input :deep(textarea) {
    font:
        12px/1.7 Consolas,
        monospace;
}
@container (max-width:900px) {
    .runner-heading {
        align-items: flex-start;
        flex-wrap: wrap;
    }
    .runner-workspace {
        grid-template-columns: 1fr;
        gap: 16px;
    }
    .test-sidebar {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
    }
    .sidebar-label {
        display: none;
    }
    .stage-link {
        width: auto;
        flex: 1;
        padding: 12px;
    }
    .stage-link small {
        display: none;
    }
    .sidebar-instance {
        width: 100%;
        margin: 14px 0;
    }
    .sidebar-instance code {
        display: none;
    }
    .sidebar-refresh,
    .history-select {
        display: none;
    }
    .gate-grid {
        grid-template-columns: 1fr;
    }
    .gate-item + .gate-item {
        border-left: 0;
        border-top: 1px solid var(--wf-divider);
    }
    .gate-item {
        padding: 12px 18px;
    }
    .gate-resolution {
        flex-wrap: wrap;
    }
}
@container (max-width:520px) {
    .runner-card {
        padding: 20px;
    }
    .card-heading,
    .card-footer,
    .callback-summary {
        flex-wrap: wrap;
    }
    .field-row {
        grid-template-columns: 1fr;
        gap: 0;
    }
    .stage-link {
        gap: 7px;
    }
    .stage-link strong {
        font-size: 12px;
    }
    .stage-link > span {
        display: none;
    }
    .definition-status code,
    .quiet-tag {
        display: none;
    }
    h2 {
        font-size: 21px;
    }
}
@container (max-width: 900px) {
    h2 {
        font-size: 32px;
    }
}
</style>
