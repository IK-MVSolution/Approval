export const CONTROL_ITEMS = [
  { value: "spec_product_change", label: "Spec. of Product change" },
  { value: "material_supplier_change", label: "Material or supplier change" },
  { value: "processes_change", label: "Processes change" },
  { value: "condition_change", label: "Condition change" },
  { value: "method_change", label: "Method change" },
  { value: "production_machine_change", label: "Production machine change" },
  { value: "support_machine_change", label: "Support machine change" },
  { value: "measurement_machine_change", label: "Measurement machine/tooling change" },
  { value: "production_condition_change", label: "Production Condition change" },
  { value: "jig_tool_die_fixture_change", label: "Jig / Tool / Die / Fixture Change" },
];

export const JNHK_CONDITIONS = [
  "Packing materials",
  "Process flow",
  "PMP",
  "Measuring theory / method",
  "Drawing change of dies / tools / fixtures",
  "LASER welding conditions excluding lamp and LASER power",
];

export const SITE_OPTIONS = ["DDS", "MFG#1", "MFG#2", "ENG#1", "ENG#2", "QA", "QIE", "DEV"];
export const DEPARTMENT_OPTIONS = [
  "QA",
  "QIE",
  "Engineering",
  "Manufacturing",
  "Production Control",
  "Production Engineering",
  "Facilities / Admin / SHE",
];
export const RELATED_SECTION_OPTIONS = ["MFG1", "MFG2", "ENG1", "ENG2", "QA", "QE", "DEV", "MCA", "POS", "Fac. Admin", "SHE"];
export const CONTROL_RANK_OPTIONS = ["", "A", "B", "C"];
export const DEFAULT_REVIEW_ROW = { section: "", reviewedName: "", review: "", comments: "" };
export const makeDefaultReviewRows = (size = 6) =>
  Array.from({ length: size }, () => ({ ...DEFAULT_REVIEW_ROW }));

export const PART2_SECTION_GROUPS = [
  { section: "MFG 1", rowCount: 2 },
  { section: "MFG 2", rowCount: 2 },
  { section: "ENG 2", rowCount: 5 },
  { section: "QE", rowCount: 3 },
  { section: "QA", rowCount: 2 },
];
export const makeDefaultPart2ReviewRows = () =>
  PART2_SECTION_GROUPS.flatMap((g) =>
    Array.from({ length: g.rowCount }, () => ({ ...DEFAULT_REVIEW_ROW, section: g.section }))
  );

export const PART_SECTIONS = [
  { id: "part1", title: "Part 1", subtitle: "Proposal of change request and impact assessment" },
  { id: "part2", title: "Part 2", subtitle: "Implement request change" },
  { id: "part3", title: "Part 3", subtitle: "TNHK PCN review result and approval / Global PCN JNHK" },
  { id: "part4", title: "Part 4", subtitle: "Result form and internal approval" },
];

export const FLOW_PALETTE = {
  background: "#E9EEF5",
  accent: "#EB1C24",
};

const PHASE_STATUS_LABELS = {
  request: "On-Process PART 1",
  implement: "On-Process PART 2",
  review: "On-Process PART 3",
  closure: "On-Process PART 4",
};

const CURRENT_PART_STATUS_LABELS = {
  part1: "On-Process PART 1",
  part2: "On-Process PART 2",
  part3: "On-Process PART 3",
  part4: "On-Process PART 4",
};

function normalizeText(value) {
  return String(value ?? "").trim();
}

function humanizeLabel(value) {
  const text = normalizeText(value);
  if (!text) return "";
  return text
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function getCurrentPartKey(recordLike) {
  const phase = normalizeText(recordLike?.phase).toLowerCase();
  const phaseStatus = normalizeText(recordLike?.phaseStatus).toLowerCase();

  if (phase === "request" && phaseStatus !== "approved") return "part1";
  if ((phase === "request" && phaseStatus === "approved") || phase === "implement") return "part2";
  if (phase === "review") return phaseStatus === "approved" ? "part4" : "part3";
  if (phase === "implement" && phaseStatus === "approved") return "part3";
  if (phase === "closure") return "part4";
  return "";
}

export function getInternalChangeStatusLabel(recordLike) {
  const manualStatus = normalizeText(recordLike?.customerFormMeta?.statusLabel);
  if (manualStatus) return manualStatus;

  const rawStatus = normalizeText(recordLike?.status).toLowerCase();
  if (rawStatus === "cancelled") return "Cancelled";
  if (rawStatus === "rejected") return "Rejected";
  if (rawStatus === "completed") return "Completed";
  if (rawStatus === "draft") return "Draft";

  const currentPartKey = getCurrentPartKey(recordLike);
  if (CURRENT_PART_STATUS_LABELS[currentPartKey]) {
    return CURRENT_PART_STATUS_LABELS[currentPartKey];
  }

  const phase = normalizeText(recordLike?.phase).toLowerCase();
  if (PHASE_STATUS_LABELS[phase]) {
    return PHASE_STATUS_LABELS[phase];
  }

  const phaseStatus = normalizeText(recordLike?.phaseStatus).toLowerCase();
  if (phaseStatus === "approved") return "Approved";
  if (phaseStatus === "pending") return "Pending";
  if (phaseStatus === "in_progress") return "In Progress";

  return humanizeLabel(recordLike?.status) || humanizeLabel(recordLike?.phaseStatus) || "-";
}

export const PHASE_ORDER = {
  request: 1,
  implement: 2,
  review: 3,
  closure: 4,
  completed: 5,
  cancelled: 6,
};

export const STEP_STATE_STYLE = {
  done: {
    bg: "#ECFDF3",
    borderColor: "#16A34A",
    accentColor: "#16A34A",
    badgeColorScheme: "green",
    badgeText: "DONE",
  },
  in_progress: {
    bg: "#EFF6FF",
    borderColor: "#2563EB",
    accentColor: "#2563EB",
    badgeColorScheme: "blue",
    badgeText: "IN PROGRESS",
  },
  not_started: {
    bg: "#F8FAFC",
    borderColor: "#94A3B8",
    accentColor: "#94A3B8",
    badgeColorScheme: "gray",
    badgeText: "NOT STARTED",
  },
};

export const emptyForm = {
  id: null,
  docNo: "",
  revision: 0,
  parentRequestId: null,
  requesterName: "",
  requesterEmail: "",
  requesterDepartment: "",
  issueDate: "",
  modelName: "",
  customerName: "",
  partNo: "",
  implementedProcessesText: "",
  detailOfChange: "",
  reasonOfChange: "",
  applyToOtherSites: "no_need",
  jnhkApproval: "no_need",
  reasonImplementBeforeApproved: "",
  urgencyType: "",
  specificImpact: "",
  changeClassification: "",
  trialBeforeChange: "need",
  trialPlanDate: "",
  expectedPermanentDate: "",
  requesterSectionRemark: "",
  requesterSectionCheckedBy: "",
  requesterSectionCheckedAt: "",
  planEffectiveDate: "",
  implementedDate: "",
  monitorRequired: false,
  siteName: "",
  controlRank: "",
  customerApprovalRequired: false,
  status: "draft",
  currentStep: "draft",
  phase: "request",
  phaseStatus: "draft",
  phaseStep: "draft",
  pendingReason: "",
  cancelReason: "",
  implementSubmittedAt: null,
  closureSubmittedAt: null,
  jnhkSubmittedAt: null,
  jnhkResultDate: "",
  informCustomerRequired: "",
  informCustomerRemark: "",
  monitoringRequestRequired: "",
  monitoringRequestDetail: "",
  followupAuditRequired: "",
  followupAuditDetail: "",
  part32RequestFromRequester: "yes",
  part32InformToJnhkDate: "",
  part32JnhkInformDate: "",
  part32GpcnApprovedResult: "",
  part32JnhkRemark: "",
  closureTraceabilityDetail: "",
  closureDocumentsUpdatedDetail: "",
  closureCustomerApprovalResult: "no",
  closureCustomerApprovalDetail: "",
  closureMonitoringResultRequired: "no",
  closureMonitoringResultDetail: "",
  closureFollowupAuditRequired: "no",
  closureFollowupAuditDetail: "",
  customerFormVersion: "pcn-4part-v1",
  customerFormMeta: {
    pcnNo: "",
    statusLabel: "",
    expectedImplementDate: "",
    part1DescriptionKeywords: "",
    urgencyReason: "",
    urgencyRemark: "",
    specificImpactRemark: "",
    changeClassificationDetails: "",
    attachedPlanRemark: "",
    part1RequesterBlock: {
      requesters: { name: "", date: "", comments: "" },
      chief: { name: "", email: "", date: "", comments: "" },
      manager: { name: "", date: "", comments: "" },
      dgm: { name: "", date: "", comments: "" },
      jCoordinator: { name: "", date: "", comments: "" },
    },
    part2Remark: "",
    part2NeedPermanentImplement: "yes",
    part2ExpectationDate: "",
    part2RemarkDetail: "",
    part2ConcernedSections: [],
    part2ConcernedSectionsTouched: false,
    part2RequesterBlock: {
      requesters: { name: "", date: "", comments: "" },
      chief: { name: "", email: "", date: "", comments: "" },
      manager: { name: "", date: "", comments: "" },
      dgm: { name: "", date: "", comments: "" },
      jCoordinator: { name: "", date: "", comments: "" },
    },
    part2RequesterRemark: "",
    part3Review: {
      qualityImpact: "PASS",
      qualityImpactReason: "",
      qualityImpactRemark: "",
      informChangeToCustomerRemark: "",
      requestDataAfterChangeRemark: "",
      requestFollowUpAuditRemark: "",
    },
  },
  part1ConcernedSections: [],
  part1ReviewRows: makeDefaultReviewRows(6),
  part2ReviewRows: makeDefaultPart2ReviewRows(),
  part3SignoffMatrix: {
    cqeDevStaff: {
      receivedName: "",
      receivedEmail: "",
      receivedDate: "",
      receivedComment: "",
      reviewedName: "",
      reviewedEmail: "",
      reviewedDate: "",
      reviewedComment: "",
      managerName: "",
      managerEmail: "",
      managerDate: "",
      comment: "",
    },
    fgm: { name: "", email: "", date: "", comment: "" },
    vp: { decision: "", name: "", email: "", date: "", rowComment: "", comment: "" },
    jnhk: {
      pcnCoordinatorName: "",
      pcnCoordinatorDate: "",
      ppdMgr: "",
      engMgr: "",
      komaMfgMgr: "",
      komaPeMgr: "",
      cqeMgr: "",
      qaDirectorSign: "",
      qaDirectorDecision: "",
      remark: "",
    },
  },
  part4ClosureSignoff: {
    requester: { name: "", email: "", issueDate: "", comment: "" },
    chief: { name: "", email: "", issueDate: "", comment: "" },
    chiefApprovers: [],
    managerApprovers: [],
    manager: { name: "", email: "", issueDate: "", comment: "" },
    dgm: { name: "", email: "", issueDate: "", comment: "" },
    jCoordinator: { name: "", email: "", issueDate: "", comment: "" },
    cqeRouting: { reviewRequired: "" },
    cqeDev: {
      judgementReceivedName: "",
      judgementReceivedEmail: "",
      judgementIssueDate: "",
      judgementComment: "",
      reviewedName: "",
      reviewedEmail: "",
      reviewedIssueDate: "",
      reviewedComment: "",
      managerName: "",
      managerEmail: "",
      managerIssueDate: "",
      managerComment: "",
    },
  },
  updatedAt: null,
  theme: "",
  projectName: "",
  periodStart: "",
  periodEnd: "",
  manHours: "",
  cost: "",
  purpose: "",
  challenges: "",
  internalEvaluation: {},
  relatedDepartments: "",
  specialNotes: "",
};

export const emptyRoutePlan = {
  chief: { name: "", email: "", department: "" },
  chiefApprovers: [],
  requestManager: { name: "", email: "", department: "" },
  requestManagerApprovers: [],
  dgm: { name: "", email: "", department: "" },
  jCoordinator: { name: "", email: "", department: "" },
  qaCoordinator: { name: "", email: "", department: "" },
  customerContact: { name: "", email: "", department: "" },
  relatedManagers: [],
};

export const emptyDocument = {
  documentName: "",
  documentNumber: "",
  responsible: "",
  dueDate: "",
};

export const today = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
