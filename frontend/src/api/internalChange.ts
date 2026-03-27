import http, { API_BASE_URL } from "./http";
import { getAuthToken } from "../utils/authStorage";

export type RoutePlanContact = {
  name?: string;
  email?: string;
  department?: string;
  role?: string;
};

export type RoutePlan = {
  site?: string;
  requesterSection?: string;
  chief?: RoutePlanContact;
  requestManager?: RoutePlanContact;
  dgm?: RoutePlanContact;
  // legacy field (older records)
  dom?: RoutePlanContact;
  jCoordinator?: RoutePlanContact;
  relatedManagers?: RoutePlanContact[];
  qaCoordinator?: RoutePlanContact;
  customerContact?: RoutePlanContact;
};

export type RouteUser = {
  id: number;
  name: string;
  email: string;
  department?: string;
  position?: string;
  role?: string;
  systemRole?: string;
};

export type ChangeRelatedDocument = {
  id?: number;
  documentName?: string;
  documentNumber?: string;
  responsible?: string;
  dueDate?: string;
};

export type ChangeAttachment = {
  id?: number;
  fileName?: string;
  fileType?: string;
  filePath?: string;
};

export type ChangeRequestPayload = {
  docNo?: string;
  revision?: number;
  parentRequestId?: number | null;
  requesterId?: number | null;
  requesterName?: string;
  requesterEmail?: string;
  requesterDepartment?: string;
  issueDate?: string;
  modelName?: string;
  customerName?: string;
  partNo?: string;
  controlItems?: string[];
  implementedProcesses?: string[];
  detailOfChange?: string;
  reasonOfChange?: string;
  applyToOtherSites?: "need" | "no_need" | string;
  jnhkApproval?: "need" | "no_need" | string;
  jnhkConditions?: string[];
  askForApprovedBeforeChange?: boolean;
  planEffectiveDate?: string;
  implementedDate?: string;
  implementBeforeApproved?: boolean;
  reasonImplementBeforeApproved?: string;
  urgencyType?: "urgent" | "preventive" | string;
  specificImpact?: "yes" | "no" | string;
  changeClassification?: "temporary" | "permanent" | "other" | string;
  trialBeforeChange?: "need" | "no_need" | string;
  trialPlanDate?: string;
  expectedPermanentDate?: string;
  requesterSectionRemark?: string;
  requesterSectionCheckedBy?: string;
  requesterSectionCheckedAt?: string;
  relatedDocuments?: ChangeRelatedDocument[];
  attachments?: ChangeAttachment[];
  status?: string;
  currentStep?: string;
  phase?: "request" | "implement" | "review" | "closure" | "completed" | "cancelled" | string;
  phaseStatus?: "draft" | "in_progress" | "pending" | "approved" | "rejected" | "cancelled" | string;
  phaseStep?: string;
  pendingReason?: string;
  cancelReason?: string;
  implementSubmittedAt?: string;
  closureSubmittedAt?: string;
  jnhkSubmittedAt?: string;
  jnhkResultDate?: string;
  monitorRequired?: boolean;
  followupStatus?: string;
  isHidden?: boolean;
  followups?: ChangeFollowUp[];
  siteName?: string;
  impactedUnits?: string[];
  routePlan?: RoutePlan;
  controlRank?: string;
  execReviewRequired?: boolean;
  execReviewStatus?: string;
  fgmComment?: string;
  fgmSignedAt?: string;
  vpComment?: string;
  vpSignedAt?: string;
  jnhkReference?: string;
  jnhkSentAt?: string;
  jnhkApprovedAt?: string;
  jnhkResult?: string;
  jnhkComment?: string;
  customerApprovalRequired?: boolean;
  customerApprovalStatus?: string;
  customerApprovalDate?: string;
  customerApprovalReference?: string;
  customerApprovalComment?: string;
  monitoringPlanNote?: string;
  qaCloseoutStatus?: string;
  qaCloseoutComment?: string;
  qaCloseoutCompletedAt?: string;
  qaCloseoutCompletedBy?: string;
  qualityImpactResult?: "pass" | "not_pass" | "pending" | string;
  qualityImpactReason?: string;
  informCustomerRequired?: "yes" | "no" | string;
  informCustomerRemark?: string;
  monitoringRequestRequired?: "yes" | "no" | string;
  monitoringRequestDetail?: string;
  followupAuditRequired?: "yes" | "no" | string;
  followupAuditDetail?: string;
  part32RequestFromRequester?: "yes" | "no" | string;
  part32InformToJnhkDate?: string;
  part32JnhkInformDate?: string;
  part32GpcnApprovedResult?: "approved" | "conditional" | "rejected" | string;
  part32JnhkRemark?: string;
  closureTraceabilityDetail?: string;
  closureDocumentsUpdatedDetail?: string;
  closureCustomerApprovalResult?: "yes" | "no" | string;
  closureCustomerApprovalDetail?: string;
  closureMonitoringResultRequired?: "yes" | "no" | string;
  closureMonitoringResultDetail?: string;
  closureFollowupAuditRequired?: "yes" | "no" | string;
  closureFollowupAuditDetail?: string;
  customerFormVersion?: string;
  customerFormMeta?: Record<string, unknown>;
  part1ConcernedSections?: string[];
  part1ReviewRows?: Array<Record<string, unknown>>;
  part2ReviewRows?: Array<Record<string, unknown>>;
  part3SignoffMatrix?: Record<string, unknown>;
  part4ClosureSignoff?: Record<string, unknown>;
  theme?: string;
  projectName?: string;
  periodStart?: string;
  periodEnd?: string;
  manHours?: string;
  cost?: string;
  purpose?: string;
  challenges?: string;
  internalEvaluation?: Record<string, { score?: number | string; comment?: string }>;
  relatedDepartments?: string;
  specialNotes?: string;
  hiddenReason?: string;
  hiddenBy?: string;
  hiddenAt?: string;
};

export type ChangeFollowUp = {
  id?: number;
  itemType: string;
  description?: string;
  responsible?: string;
  dueDate?: string;
  status?: string;
  stage?: string;
  comment?: string;
  result?: string;
  updatedBy?: string;
  evidenceFileName?: string;
  evidenceFilePath?: string;
  evidenceFileType?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type ChangeApproval = {
  id: number;
  stepKey: string;
  stepLabel: string;
  assigneeRole?: string;
  assigneeEmail?: string;
  orderIndex?: number;
  status: string;
  decision?: string;
  comment?: string;
  actedAt?: string;
  dueDate?: string;
};

export type ChangeRequest = ChangeRequestPayload & {
  id: number;
  createdAt?: string;
  updatedAt?: string;
  attachments: ChangeAttachment[];
  relatedDocuments: ChangeRelatedDocument[];
  approvals?: ChangeApproval[];
  followups?: ChangeFollowUp[];
};

export type ChangeTask = {
  approval: ChangeApproval;
  changeRequest: {
    id: number;
    docNo?: string;
    requesterName?: string;
    customerName?: string;
    modelName?: string;
    issueDate?: string;
    status?: string;
    currentStep?: string;
    phase?: string;
    phaseStatus?: string;
    phaseStep?: string;
  };
};

export type ChangeSummary = {
  total: number;
  statusCounts: Record<string, number>;
  stepCounts: Record<string, number>;
  pendingFollowups: number;
  overdueFollowups: number;
  generatedAt: string;
  branchStats?: {
    controlRankCounts: Record<string, number>;
    execPending: number;
    jnhkRequired: number;
    jnhkPending: number;
    customerPending: number;
    monitorRequired: number;
    monitorOverdue: number;
  };
};

export type ApprovalDecisionPayload = {
  decision: "acknowledge" | "approve" | "reject" | "hold";
  comment?: string;
  actorEmail?: string;
  actorRole?: string;
  part32RequestFromRequester?: "yes" | "no" | string;
  part32InformToJnhkDate?: string;
  part32JnhkInformDate?: string;
  part32GpcnApprovedResult?: "approved" | "conditional" | "rejected" | string;
  part32JnhkRemark?: string;
  part3SignoffMatrix?: Record<string, unknown>;
  part4ClosureSignoff?: Record<string, unknown>;
};

export type AuditLogEntry = {
  id: number;
  module?: string;
  action?: string;
  actorEmail?: string;
  actorRole?: string;
  actorName?: string;
  reference?: string;
  description?: string;
  createdAt?: string;
  metadata?: Record<string, unknown> | null;
};

export const internalChangeApi = {
  getNextDocNo: () => http.get<{ doc_no: string }>("/internal-change/next-docno"),
  list: (params?: { includeHidden?: boolean }) => {
    const query = new URLSearchParams();
    if (params?.includeHidden) query.append("include_hidden", "true");
    const suffix = query.toString() ? `?${query.toString()}` : "";
    return http.get<{ items: ChangeRequest[] }>(`/internal-change${suffix}`);
  },
  create: (payload: ChangeRequestPayload) => http.post<{ item: ChangeRequest }>("/internal-change", payload),
  getById: (id: number) => http.get<ChangeRequest>(`/internal-change/${id}`),
  update: (id: number, payload: ChangeRequestPayload) =>
    http.patch<{ item: ChangeRequest }>(`/internal-change/${id}`, payload),
  submit: (id: number) => http.post<{ item: ChangeRequest }>(`/internal-change/${id}/submit`, undefined, { timeoutMs: 90_000 }),
  submitImplementPhase: (id: number, actor?: { actorRole?: string; actorEmail?: string }) =>
    http.post<{ item: ChangeRequest }>(`/internal-change/${id}/phase/implement/submit`, actor || {}, { timeoutMs: 90_000 }),
  submitReviewRouting: (id: number, actor?: { actorRole?: string; actorEmail?: string }) =>
    http.post<{ item: ChangeRequest }>(`/internal-change/${id}/review/routing/submit`, actor || {}, { timeoutMs: 90_000 }),
  submitClosurePhase: (id: number, actor?: { actorRole?: string; actorEmail?: string }) =>
    http.post<{ item: ChangeRequest }>(`/internal-change/${id}/phase/closure/submit`, actor || {}, { timeoutMs: 90_000 }),
  pendingBack: (id: number, reason: string, actor?: { actorRole?: string; actorEmail?: string }) =>
    http.post<{ item: ChangeRequest }>(`/internal-change/${id}/pending-back`, { reason, ...(actor || {}) }, { timeoutMs: 90_000 }),
  cancelRequest: (id: number, reason: string, actor?: { actorRole?: string; actorEmail?: string }) =>
    http.post<{ item: ChangeRequest }>(`/internal-change/${id}/cancel`, { reason, ...(actor || {}) }, { timeoutMs: 90_000 }),
  submitJnhk: (id: number, actor?: { actorRole?: string; actorEmail?: string }) =>
    http.post<{ item: ChangeRequest }>(`/internal-change/${id}/jnhk/submit`, actor || {}, { timeoutMs: 90_000 }),
  updateJnhkResult: (
    id: number,
    payload: { result: "approved" | "conditional" | "rejected"; resultDate?: string; comment?: string; actorRole?: string; actorEmail?: string },
  ) =>
    http.post<{ item: ChangeRequest }>(`/internal-change/${id}/jnhk/result`, payload, { timeoutMs: 90_000 }),
  listTasks: (params: { role?: string; email?: string; phase?: string; phaseStatus?: string }) => {
    const query = new URLSearchParams();
    if (params.role) query.append("role", params.role);
    if (params.email) query.append("email", params.email);
    if (params.phase) query.append("phase", params.phase);
    if (params.phaseStatus) query.append("phase_status", params.phaseStatus);
    const suffix = query.toString() ? `?${query.toString()}` : "";
    return http.get<{ items: ChangeTask[] }>(`/internal-change/tasks${suffix}`);
  },
  decide: (approvalId: number, payload: ApprovalDecisionPayload) =>
    http.post<{ item: ChangeRequest }>(`/internal-change/approvals/${approvalId}/decision`, payload, { timeoutMs: 90_000 }),
  receive: (approvalId: number, payload: { actorRole?: string; actorEmail?: string; comment?: string }) =>
    http.post<{ item: ChangeRequest }>(`/internal-change/approvals/${approvalId}/receive`, payload, { timeoutMs: 90_000 }),
  getSummary: (params?: { includeHidden?: boolean }) => {
    const query = new URLSearchParams();
    if (params?.includeHidden) query.append("include_hidden", "true");
    const suffix = query.toString() ? `?${query.toString()}` : "";
    return http.get<ChangeSummary>(`/internal-change/summary${suffix}`);
  },
  getSteps: () => http.get<{ steps: { stepKey: string; label: string; role?: string; optional?: boolean }[] }>(
    "/internal-change/steps",
  ),
  listRouteUsers: () => http.get<{ users: RouteUser[] }>("/internal-change/route-users"),
  getFollowups: (requestId: number) =>
    http.get<{ items: ChangeFollowUp[] }>(`/internal-change/${requestId}/followups`),
  createFollowup: (requestId: number, payload: Partial<ChangeFollowUp>) =>
    http.post<{ item: ChangeFollowUp; request: ChangeRequest }>(`/internal-change/${requestId}/followups`, payload),
  updateFollowup: (followupId: number, payload: Partial<ChangeFollowUp>) =>
    http.patch<{ item: ChangeFollowUp; request: ChangeRequest }>(`/internal-change/followups/${followupId}`, payload),
  queryFollowups: (params: { responsible?: string; status?: string; includeHidden?: boolean }) => {
    const query = new URLSearchParams();
    if (params.responsible) query.append("responsible", params.responsible);
    if (params.status) query.append("status", params.status);
    if (params.includeHidden) query.append("include_hidden", "true");
    const suffix = query.toString() ? `?${query.toString()}` : "";
    return http.get<{ items: { followup: ChangeFollowUp; changeRequest: ChangeRequest }[] }>(
      `/internal-change/followups${suffix}`,
    );
  },
  setVisibility: (
    requestId: number,
    hidden: boolean,
    options?: { reason?: string; actorEmail?: string; actorName?: string },
  ) =>
    http.post<{ item: ChangeRequest }>(`/internal-change/${requestId}/visibility`, {
      hidden,
      reason: options?.reason,
      actorEmail: options?.actorEmail,
      actorName: options?.actorName,
    }),
  remind: (requestId: number) =>
    http.post<{ message: string }>(`/internal-change/${requestId}/remind`, {}),
  getAuditLogs: (requestId: number) =>
    http.get<{ items: AuditLogEntry[] }>(`/internal-change/${requestId}/audit-logs`),
  deleteRequest: (id: number, actor?: { actorRole?: string; actorEmail?: string }) =>
    http.post<{ message: string }>(`/internal-change/${id}/delete`, actor || {}),
  exportCsv: async (params?: { includeHidden?: boolean }) => {
    const query = new URLSearchParams();
    if (params?.includeHidden) query.append("include_hidden", "true");
    const suffix = query.toString() ? `?${query.toString()}` : "";

    const headers: Record<string, string> = { Accept: "text/csv" };
    const token = getAuthToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;

    const response = await fetch(`${API_BASE_URL}/internal-change/export${suffix}`, {
      method: "GET",
      headers,
      credentials: "include",
    });

    if (!response.ok) {
      throw new Error(`Failed to export data (status ${response.status})`);
    }

    return response.blob();
  },
  exportPdf: async (params?: { includeHidden?: boolean }) => {
    const query = new URLSearchParams();
    query.append("format", "pdf");
    if (params?.includeHidden) query.append("include_hidden", "true");
    const suffix = query.toString() ? `?${query.toString()}` : "";

    const headers: Record<string, string> = { Accept: "application/pdf" };
    const token = getAuthToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;

    const response = await fetch(`${API_BASE_URL}/internal-change/export${suffix}`, {
      method: "GET",
      headers,
      credentials: "include",
    });

    if (!response.ok) {
      throw new Error(`Failed to export data (status ${response.status})`);
    }

    return response.blob();
  },
  exportRequestPdf: async (id: number) => {
    const headers: Record<string, string> = { Accept: "application/pdf" };
    const token = getAuthToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const response = await fetch(`${API_BASE_URL}/internal-change/${id}/export`, {
      method: "GET",
      headers,
      credentials: "include",
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error?.error || "Unable to export request");
    }
    return response.blob();
  },
  /** Export Part 3.2 as Excel template for JNHK to fill offline (send by email, then import back). */
  exportPart32Excel: async (id: number): Promise<Blob> => {
    const headers: Record<string, string> = {};
    const token = getAuthToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const response = await fetch(`${API_BASE_URL}/internal-change/${id}/part32/export-excel`, {
      method: "GET",
      headers,
      credentials: "include",
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err?.error || "Unable to export Part 3.2 template");
    }
    return response.blob();
  },
  /** Import filled Part 3.2 Excel from JNHK (updates Part 3.2 fields and stamp images). */
  importPart32Excel: async (
    id: number,
    file: File,
    actor?: { actorRole?: string; actorEmail?: string },
  ): Promise<{ message: string; item: ChangeRequest }> => {
    const form = new FormData();
    form.append("file", file);
    if (actor?.actorRole) form.append("actorRole", actor.actorRole);
    if (actor?.actorEmail) form.append("actorEmail", actor.actorEmail);
    const headers: Record<string, string> = {};
    const token = getAuthToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const response = await fetch(`${API_BASE_URL}/internal-change/${id}/part32/import-excel`, {
      method: "POST",
      headers,
      body: form,
      credentials: "include",
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error((data as { error?: string })?.error || "Import failed");
    }
    return data as { message: string; item: ChangeRequest };
  },
};

export default internalChangeApi;
