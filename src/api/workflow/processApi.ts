/**
 * processApi.ts
 * 流程中心所有接口封装
 *
 * 路径建议：src/api/workflow/processApi.ts
 * 依赖：./processAxios
 *
 * PATCH-R05 变更（对齐 C# DTO）+ PATCH-S01 变更（推荐确认模式恢复）：
 *
 * DTO 修正：
 *   PendingTaskDto
 *     + pageUrl: string | null        — iframe 直用 URL，后端已拼好上下文参数
 *     + isAfterConvergencePoint: bool — 是否过不可撤回节点
 *     + roleKey: string
 *     + requiredSlots: SlotDefinition[]
 *     + slotRecommendedUsers: Record<string,string[]>
 *     + restrictToRecommended: Record<string,boolean>
 *     createTime 字段名与后端保持一致（C# DateTime → JSON string）
 *
 *   CompleteTaskRequest
 *     taskId 改为必传
 *     nextSlotSelections 改为必传（无槽位传 []）
 *     businessVariables 保持可选
 *
 *   AuditRecordDto
 *     + pageCode: string              — 节点页面编码快照（供历史 iframe 拼 URL）
 *     + rejectCode: string | null
 *     + rejectTargetNodeKey: string | null
 *     + hasOutOfRecommendedRange: bool | null
 *     + recommendedUsersSnapshot: Record<string,string[]>
 *     + restrictToRecommendedSnapshot: Record<string,bool>
 *     slotSelections 类型改为 SlotSelectionRecordDto[]（字段更精确）
 *
 *   FlowRenderDto — 对齐 ProcessFlowRenderDto.cs 实际字段名
 *     nodes 元素类型改为 FlowNodeDto（含 state / assignees / isMultiInstance）
 *     edges 元素类型改为 FlowEdgeDto（含 state / label）
 *     activeTaskRenders → activeTasks: ActiveTaskRenderDto[]
 *     completedRecords 类型改为 CompletedRecordRenderDto
 *     + rejectHistory: RejectHistoryRenderDto[]
 *     + hasRejectHistory: bool
 *     + walkedNodeIds: string[]
 *     移除旧 bpmnXml（FlowRenderDto 无此字段）
 *
 *   保持移除：
 *     AssigneeContract / RoleAssignment / LoopAssignment / LoopItem
 *     AuditHistoryItem（getAuditHistory 复用 AuditRecordDto，无需独立类型）
 */

import { createProcessRequest } from './processAxios'
import { useAdminInfo } from '/@/stores/adminInfo'

// ══════════════════════════════════════════════════════════════
//  公共
// ══════════════════════════════════════════════════════════════

export interface PageResult<T> {
  items:     T[]
  total:     number
  pageIndex: number
  pageSize:  number
  hasMore?: boolean
  nextCursor?: string | null
  totalIsExact?: boolean
}

// ══════════════════════════════════════════════════════════════
//  BPMN 部署
// ══════════════════════════════════════════════════════════════

export interface DeployNodeSummary {
  taskDefinitionKey: string
  nodeSemantic: string
  pageCode?: string
  callbackUrl?: string | null
  isStarterNode: boolean
  canReject: boolean
  canReassign: boolean
  restrictToRecommended: boolean
}

export interface DeployBpmnResponse {
  deploymentId:         string
  processDefinitionKey: string
  nodes:                DeployNodeSummary[]
  deploymentRequestId?: string
  businessVersion?: string
  deploymentStatus?: string
  bpmnSha256?: string
  reused?: boolean
  processDefinitionName?: string
  version?: number
  deploymentTime?: string
  nodeSemanticCount?: number
}

export interface NodeConfigDetail extends DeployNodeSummary {
  rejectOptions: RejectOption[]
}

export interface RejectOption {
  rejectCode:   string
  label:        string
  description?: string
}

// ══════════════════════════════════════════════════════════════
//  待办任务
//  对齐 PendingTaskDto.cs（Phase 10 修正版）
// ══════════════════════════════════════════════════════════════

export interface PendingTaskDto {
  /** Flowable Task ID，并行场景 complete 时传入 */
  taskId:       string

  /** 任务名称（来自 BPMN userTask name） */
  taskName:     string

  processInstanceId: string
  processDefinitionKey: string
  processDefinitionVersion: number | null
  taskDefinitionKey: string

  /** 业务 ID */
  businessId:   string

  /** 业务类型 */
  businessType: string

  /** 发起时填写的业务标题；允许为空 */
  businessTitle: string | null

  /** 列表主标题；业务标题为空时由后端回退到 businessId */
  businessDisplayName: string

  /** 发起人工号 */
  createdBy: string | null
  createdByName?: string | null

  /** 流程发起时间 */
  processCreatedTime: string

  /** 流程实例状态，例如 running */
  processStatus: string

  /**
   * 节点业务语义
   * 示例：GROUP_LEADER_CONFIRM / INSPECTION_OFFICE_REVIEW
   */
  nodeSemantic: string

  /**
   * 节点级角色 Key（PATCH-S01 新增）
   * 当前节点处理角色 Key。
   *
   * V1.3：仅表示“谁处理当前节点”，不能用于下游 slot 推荐人组装。
   */
  roleKey:      string

  /** 发起人针对当前节点填写的实例级详细说明；允许为空 */
  nodeDescription: string | null

  /** 列表可直接展示的操作说明；未填写节点说明时由后端生成回退文案 */
  actionDescription: string

  assignee: string | null
  assigneeName?: string | null
  owner: string | null
  ownerName?: string | null
  dueDate: string | null
  isOverdue: boolean

  /**
   * 原始页面配置编码
   * 对 iframe 流程：为业务系统 URL，流程中心拼好 pageUrl
   */
  pageCode:     string

  /**
   * iframe 直用的完整 URL
   * 后端已追加 businessId / taskId / businessType / nodeId 等上下文参数
   * null 表示 PageCode 不是 URL
   */
  pageUrl:      string | null


  /** 任务创建时间（UTC ISO 字符串） */
  createTime:   string

  /** 任务优先级（来自 Flowable） */
  priority:     number

  /** 当前节点是否可以驳回 */
  canReject:    boolean

  /** 当前节点是否允许转派；只有 true 时展示转派入口 */
  canReassign:  boolean
  restrictToRecommended?: boolean
  assignmentCandidates?: string[]

  /** 驳回配置列表 */
  rejectOptions: RejectOption[]

  /**
   * 当前节点需要填写的选人槽位定义列表（PATCH-S01 恢复）
   * 推荐确认模式下前端据此渲染 SelectedUserBar + DefaultAssigneeBar
   * conditionalOn 不为空的槽位需经 evaluateCondition 后才激活
   */

  /**
   * 下一节点选人池。
   * key = slotKey
   * value = 推荐人工号数组
   * V1.3 固定读取规则：slotRecommendedUsers[slot.slotKey] ?? []
   */


  /**
   * 选人范围限制标志（PATCH-S01 新增）
   * key = slotKey
   * value = true 表示该槽位只能从推荐人中选择
   * 后端只审计不拦截，前端负责交互约束
   */
}

export interface GetPendingTasksParams {
  employeeId?:  string
  EmployeeId?:  string
  keyword?:     string
  Keyword?:     string
  taskId?:      string
  TaskId?:      string
  businessId?:  string
  BusinessId?:  string
  businessType?: string[]
  BusinessType?: string[]
  pageIndex?:   number
  PageIndex?:   number
  pageSize?:    number
  PageSize?:    number
}

// ══════════════════════════════════════════════════════════════
//  完成任务
// ══════════════════════════════════════════════════════════════

export interface CompleteTaskRequest {
  /** 业务 ID */
  businessId:   string

  /**
   * Flowable Task ID（PATCH-S01 改为必传）
   * 串行节点也必传，统一策略避免遗漏并行场景
   * 来源：PendingTaskDto.taskId
   */
  taskId:       string

  /** 1=通过  2=驳回 */
  action:       1 | 2

  /** 审批意见（选填） */
  comment?:     string

  nextAssignees?: Record<string, string[]>

  /**
   * 业务变量（选填）
   * conditionalOn 网关条件变量在此传入
   */
  businessVariables?:  Record<string, any>

  /** action=2 时必传：驳回配置编码 */
  rejectCode?:         string

  /** action=2 时必传：驳回原因 */
  rejectReason?:       string

  employeeId?:         string
  EmployeeId?:         string
}

// ══════════════════════════════════════════════════════════════
//  转派任务
// ══════════════════════════════════════════════════════════════

export interface ReassignTaskRequest {
  businessId:   string
  processInstanceId?: string
  taskId:       string
  /** 新处理人工号列表（转派场景通常只有一人） */
  newAssignees: string[]
  reason?:      string
  /** 操作人工号，由前端注入 adminInfo.userid */
  operatorId?:  string
}

// ══════════════════════════════════════════════════════════════
//  启动流程（业务系统调用，流程中心前端一般不直接发起）
// ══════════════════════════════════════════════════════════════

export interface StartProcessCallback {
  url:             string
  timeoutSeconds?: number
  retryCount?: number
  headers?: Record<string, string>
}

export interface StartProcessRequest {
  userName?: string
  businessType:       string
  businessId:         string
  businessTitle?:    string
  /** 每次发起意图生成一次，网络重试复用；重新送审时生成新值。 */
  requestId:         string
  nodeAssignments?: Record<string, { candidates?: string[]; defaultUsers?: string[]; description?: string }>
  businessVariables?: Record<string, any>
  callback?:          StartProcessCallback
}

export interface StartProcessResponse {
  processInstanceId: string
  businessId:        string
  firstTaskId:       string
  firstNodeSemantic: string
  firstPageCode:     string
}

// ══════════════════════════════════════════════════════════════
//  终止流程
// ══════════════════════════════════════════════════════════════

export interface TerminateProcessRequest {
  businessId: string
  processInstanceId?: string
  reason:     string
}

// ══════════════════════════════════════════════════════════════
//  流程进度（ProcessProgressDto.cs）
// ══════════════════════════════════════════════════════════════

/** 当前活动节点（实时来自 Flowable） */
export interface CurrentNodeDto {
  /** Flowable Task ID */
  taskId:        string
  /** taskDefinitionKey */
  nodeId:        string
  nodeName:      string
  nodeSemantic:  string
  pageCode:      string
  /** 已认领则有值，候选人模式为 null */
  assignee:      string | null
  assigneeName?: string | null
  candidateUsers: string[]
  candidateUserNames?: Record<string, string>
  createTime:    string


}

/** 选人快照（AuditRecordDto.SlotSelections 元素，对齐 SlotSelectionRecordDto.cs） */
export interface SlotSelectionRecordDto {
  slotKey: string
  label:   string
  users:   string[]
  userNames?: Record<string, string>
}

/**
 * 审批历史记录（来自 ES ProcessAuditRecord）
 * 对齐 AuditRecordDto.cs
 */
export interface AuditRecordDto {
  nodeName?: string | null
  /** Flowable Task ID；节点驳回重走后仍保持唯一 */
  taskId:            string

  /** taskDefinitionKey */
  taskDefinitionKey: string

  /** 节点语义 */
  nodeSemantic:      string

  /**
   * 节点页面编码快照
   * 写入时固化，不随后续部署变更。
   * 前端用此字段构造历史节点只读 iframe URL：
   *   pageCode + ?businessId=xxx&taskDefinitionKey=xxx&mode=readonly
   */
  pageCode:          string

  /** 'approve' | 'reject' */
  action:            string

  /** 操作人工号 */
  operatorId:        string
  operatorName?: string | null

  /** 审批意见 */
  comment:           string | null

  /** 驳回原因（action=reject 时有值） */
  rejectReason:      string | null

  /** 驳回配置编码 */
  rejectCode:        string | null

  /** 驳回目标节点 Key */
  rejectTargetNodeKey: string | null

  /** 操作时间（UTC ISO） */
  operatedAt:        string

  /** 本次选人快照 */
  slotSelections:    SlotSelectionRecordDto[]

  /** 是否有超出推荐范围的选人，null=不适用 */
  hasOutOfRecommendedRange: boolean | null

  /** 完成任务时推荐人快照（按 slotKey） */
  recommendedUsersSnapshot:      Record<string, string[]>
  recommendedUserNames?: Record<string, string>

  /** 完成任务时限制推荐范围快照（按 slotKey） */
  restrictToRecommendedSnapshot: Record<string, boolean>
}

export interface ProcessProgressDto {
  businessId:           string
  processInstanceId:    string
  processDefinitionKey: string
  businessType:         string
  /** running | completed | rejected | terminated | callback_failed */
  status:               string
  createdBy:            string
  createdByName?: string | null
  createdTime:          string
  completedTime:        string | null
  currentNodes:         CurrentNodeDto[]
  /** 按操作时间升序 */
  auditHistory:         AuditRecordDto[]
}

// ══════════════════════════════════════════════════════════════
//  流程图渲染（ProcessFlowRenderDto.cs）
// ══════════════════════════════════════════════════════════════

/**
 * 流程图节点
 * state: completed | active | rejected | pending | skipped
 */
export interface FlowNodeDto {
  id:             string
  label:          string
  /** userTask | serviceTask | startEvent | endEvent | parallelGateway | exclusiveGateway | inclusiveGateway */
  nodeType:       string
  /** completed | active | rejected | pending | skipped */
  state:          string
  assignees:      string[]
  assigneeNames?: Record<string, string>
  completedAt:    string | null
  isMultiInstance: boolean
  x:              number | null
  y:              number | null
  width:          number | null
  height:         number | null
}

/**
 * 流程图边
 * state: walked | active | pending | rejected
 */
export interface FlowEdgeDto {
  id:     string
  source: string
  target: string
  /** walked | active | pending | rejected */
  state:  string
  /** 排他网关分支标签 */
  label:  string | null
}

/** 当前活动任务渲染（实时来自 Flowable） */
export interface ActiveTaskRenderDto {
  taskId:         string
  nodeId:         string
  nodeName:       string
  assignee:       string
  assigneeName?: string | null
  candidateUsers: string[]
  candidateUserNames?: Record<string, string>
  createdAt:      string
  waitingSeconds: number
}

/** 已完成审批记录渲染（来自 ES） */
export interface CompletedRecordRenderDto {
  taskId:          string
  nodeId:          string
  nodeName:        string
  operatorId:      string
  operatorName?: string | null
  startTime:       string
  endTime:         string
  durationSeconds: number
  /** approved | rejected_terminate | rejected_return */
  outcome:         string
  rejectReason:    string | null
  comment:         string | null
  round:           number
}

/** 驳回轨迹渲染 */
export interface RejectHistoryRenderDto {
  rejectId:       string
  rejectBy:       string
  rejectNodeId:   string
  rejectNodeName: string
  targetNodeId:   string
  targetNodeName: string
  rejectReason:   string
  rejectTime:     string
}

/** 流程图渲染完整 DTO */
export interface FlowRenderDto {
  businessId:           string
  processInstanceId:    string
  processDefinitionKey: string
  businessType:         string
  /** running | completed | rejected | terminated | callback_failed */
  status:               string
  createdBy:            string
  createdByName?: string | null
  createdTime:          string
  completedTime:        string | null
  /** 是否有驳回历史（控制前端"驳回轨迹"区域显示） */
  hasRejectHistory:     boolean
  /** 已走过节点 ID 列表（用于边染色） */
  walkedNodeIds:        string[]
  nodes:                FlowNodeDto[]
  edges:                FlowEdgeDto[]
  /** 当前活动任务 */
  activeTasks:          ActiveTaskRenderDto[]
  /** 已完成审批记录 */
  completedRecords:     CompletedRecordRenderDto[]
  /** 驳回轨迹列表 */
  rejectHistory:        RejectHistoryRenderDto[]
}

// ══════════════════════════════════════════════════════════════
//  流程状态（轻量查询）
// ══════════════════════════════════════════════════════════════

export interface ProcessStatusDto {
  businessId:        string
  processInstanceId: string
  status:            string
}

// ══════════════════════════════════════════════════════════════
//  流程列表（我的申请）
// ══════════════════════════════════════════════════════════════

export interface ProcessListItem {
  businessId:        string
  businessType:      string
  businessTitle?:    string | null
  processDefinitionKey: string
  processDefinitionVersion?: number | null
  approvalRound?: number
  processInstanceId: string
  status:            string
  createdBy:         string
  createdByName?: string | null
  createdTime:       string
  completedTime:     string | null
  currentNodeNames?: string[]
}

export interface GetProcessListParams {
  businessId?:   string
  BusinessId?:   string
  businessType?: string
  BusinessType?: string
  status?:       string
  Status?:       string
  createdBy?:    string
  CreatedBy?:    string
  createdTimeFrom?: string
  createdTimeTo?: string
  useCursor?: boolean
  cursor?: string
  pageIndex?:    number
  PageIndex?:    number
  pageSize?:     number
  PageSize?:     number
}

// ══════════════════════════════════════════════════════════════
//  API 函数
// ══════════════════════════════════════════════════════════════

// ── BPMN 部署 ─────────────────────────────────────────────────

/** POST /api/flowable/bpmn/deploy */
export function deployBpmn(formData: FormData) {
  return createProcessRequest<DeployBpmnResponse>(
    {
      url:     '/api/flowable/bpmn/deploy',
      method:  'POST',
      data:    formData,
      timeout: 120_000,
      headers: { 'Content-Type': 'multipart/form-data' },
    },
    { showSuccessMessage: true, responseMode: 'raw' }
  )
}

/** GET /api/flowable/bpmn/{processDefinitionKey}/nodes */
export function getBpmnNodes(processDefinitionKey: string) {
  return createProcessRequest<NodeConfigDetail[]>({
    url:    `/api/flowable/bpmn/${encodeURIComponent(processDefinitionKey)}/nodes`,
    method: 'GET',
  }, { responseMode: 'raw' })
}

/** V4 部署是否已激活，返回原始 DTO。 */
export function getBpmnStartability(processDefinitionKey: string) {
  return createProcessRequest<{ processDefinitionKey: string; processDefinitionId: string; version: number; canStart: boolean }>({
    url: `/api/flowable/bpmn/${encodeURIComponent(processDefinitionKey)}/startability`, method: 'GET',
  }, { responseMode: 'raw' })
}

export function getBpmnDeploymentStatus(processDefinitionKey: string, businessVersion: string) {
  return createProcessRequest<{
    processDefinitionKey: string; businessVersion: string; deploymentRequestId: string; bpmnSha256: string;
    status: string; completedStep: string; lastError: string | null; processDefinitionId: string;
    flowableVersion: number | null; canStart: boolean;
  }>({ url: '/api/flowable/bpmn/deployments/status', method: 'GET', params: { processDefinitionKey, businessVersion } }, { responseMode: 'raw' })
}

// ── 流程生命周期 ──────────────────────────────────────────────

/** POST /api/processes/start */
export function startProcess(data: StartProcessRequest) {
  return createProcessRequest<StartProcessResponse>(
    { url: '/api/processes/start', method: 'POST', data },
    { loading: true }
  )
}

/** POST /api/processes/terminate */
export function terminateProcess(data: TerminateProcessRequest) {
  return createProcessRequest<null>(
    { url: '/api/processes/terminate', method: 'POST', data },
    { showSuccessMessage: true }
  )
}

export interface ProcessOperationsDto {
  businessId: string
  processInstanceId: string
  flowState: string
  isLatestRound: boolean
  isActive: boolean
  unavailableReason: string | null
  taskConfigurationWarning?: string | null
  availableActions: string[]
  tasks: Array<{
    taskId: string; taskDefinitionKey: string; taskName: string; assignee: string | null; assigneeName?: string | null;
    candidateUsers: string[]; candidateUserNames?: Record<string, string>; createTime: string; canReassign: boolean; restrictToRecommended?: boolean; assignmentCandidates?: string[];
  }>
}

export function getProcessOperations(businessId: string, processInstanceId: string) {
  return createProcessRequest<ProcessOperationsDto>({
    url: `/api/processes/${encodeURIComponent(businessId)}/operations`, method: 'GET', params: { processInstanceId },
  })
}

// ── 任务操作 ──────────────────────────────────────────────────

/** GET /api/tasks/pending */
export function getPendingTasks(params: GetPendingTasksParams = {}) {
  const normalizedParams = {
    employeeId:   params.employeeId   ?? params.EmployeeId,
    keyword:      params.keyword      ?? params.Keyword,
    taskId:       params.taskId       ?? params.TaskId,
    businessId:   params.businessId   ?? params.BusinessId,
    businessType: params.businessType ?? params.BusinessType,
    pageIndex:    params.pageIndex    ?? params.PageIndex,
    pageSize:     params.pageSize     ?? params.PageSize,
  }

  return createProcessRequest<PageResult<PendingTaskDto>>({
    url:    '/api/tasks/pending',
    method: 'GET',
    params: normalizedParams,
    paramsSerializer: { indexes: null },
  })
}

/**
 * POST /api/tasks/complete
 * action=1 通过，action=2 驳回
 * v2 契约：nextAssignees 按 BPMN 节点 ID 提交，businessVariables 按需传递
 */
export function completeTask(data: CompleteTaskRequest) {
  const adminInfo = useAdminInfo()
  const { EmployeeId, ...rest } = data
  const normalizedData = {
    ...rest,
    employeeId: data.employeeId ?? EmployeeId ?? adminInfo.userid,
  }

  return createProcessRequest<null>(
    { url: '/api/tasks/complete', method: 'POST', data: normalizedData },
    { loading: true, showSuccessMessage: true }
  )
}

/** POST /api/tasks/reassign */
export function reassignTask(data: ReassignTaskRequest) {
  return createProcessRequest<null>(
    { url: '/api/tasks/reassign', method: 'POST', data },
    { showSuccessMessage: true }
  )
}

// ── 流程查询 ──────────────────────────────────────────────────

/** GET /api/processes/{businessId}/progress */
export function getProcessProgress(businessId: string, processInstanceId?: string) {
  return createProcessRequest<ProcessProgressDto>({
    url:    `/api/processes/${encodeURIComponent(businessId)}/progress`,
    method: 'GET',
    params: { processInstanceId },
  })
}

/** GET /api/processes/{businessId}/flow-render */
export function getFlowRender(businessId: string, processInstanceId?: string) {
  return createProcessRequest<FlowRenderDto>({
    url:    `/api/processes/${encodeURIComponent(businessId)}/flow-render`,
    method: 'GET',
    params: { processInstanceId },
  })
}

/**
 * GET /api/processes/{businessId}/audit-history
 * 返回完整 AuditRecordDto[]（包含 pageCode 快照，供 ApplicationViewDrawer 构造历史 iframe URL）
 */
export function getAuditHistory(businessId: string, processInstanceId?: string) {
  return createProcessRequest<AuditRecordDto[]>({
    url:    `/api/processes/${encodeURIComponent(businessId)}/audit-history`,
    method: 'GET',
    params: { processInstanceId },
  })
}

/** GET /api/processes/{businessId}/status */
export function getProcessStatus(businessId: string) {
  return createProcessRequest<ProcessStatusDto>({
    url:    `/api/processes/${encodeURIComponent(businessId)}/status`,
    method: 'GET',
  })
}

/** GET /api/processes */
export function getProcessList(params: GetProcessListParams = {}) {
  const normalizedParams = {
    businessId:      params.businessId   ?? params.BusinessId,
    businessType:    params.businessType ?? params.BusinessType,
    status:          params.status       ?? params.Status,
    createdBy:       params.createdBy    ?? params.CreatedBy,
    createdTimeFrom: params.createdTimeFrom,
    createdTimeTo:   params.createdTimeTo,
    useCursor:       params.useCursor,
    cursor:          params.cursor,
    pageIndex:       params.pageIndex    ?? params.PageIndex,
    pageSize:        params.pageSize     ?? params.PageSize,
  }

  return createProcessRequest<PageResult<ProcessListItem>>({
    url:    '/api/processes',
    method: 'GET',
    params: normalizedParams,
  })
}
