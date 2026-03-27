import measurementIcon from "../../assets/icon-measurement.svg";
import internalChangeIcon from "../../assets/icon-internal-change.svg";

export const FLOW_TABS = [
  { id: "cleanroom", label: "Clean Room Flow" },
  { id: "material", label: "Material Withdraw Flow" },
  { id: "adhesive", label: "Adhesive Flow" },
  { id: "prototype", label: "Prototype Flow" },
  { id: "measurement", label: "Measurement Requests" },
  { id: "internalChange", label: "Internal Change" },
  { id: "nozzle", label: "Nozzle Flow" },
];

export const quickCardsByFlow = {
  cleanroom: [
    {
      icon: "📥",
      title: "Import Clean Room Request",
      description: "Submit a new request before bringing parts or materials into the clean room.",
      path: "/forms/import-cleanroom/request",
      cta: "Submit Request",
      allowedRoles: ["requester"],
    },
    {
      icon: "🗂️",
      title: "My Requests",
      description: "Track your submitted import clean room requests and check the latest approval status.",
      path: "/forms/import-cleanroom/my-requests",
      cta: "Open My Requests",
    },
    {
      icon: "🧑‍✈️",
      title: "Chief Approval Inbox",
      description: "Review and sign off requests before they move to the manager.",
      path: "/qa-review?view=chief",
      cta: "Review Requests",
      allowedRoles: ["chief"],
    },
    {
      icon: "👔",
      title: "Manager Approval Inbox",
      description: "Approve requests that have been cleared by the requester chief.",
      path: "/qa-review?view=manager",
      cta: "Open Inbox",
      allowedRoles: ["manager"],
    },
    {
      icon: "🧪",
      title: "QA Staff Review Queue",
      description: "Review requests after section approval and related acknowledgements.",
      path: "/qa-review?view=qa_staff",
      cta: "Review Queue",
      allowedRoles: ["qa", "qa_staff"],
    },
    {
      icon: "🛡️",
      title: "QA Chief Approval Queue",
      description: "Approve QA-reviewed requests before the final QA manager decision.",
      path: "/qa-review?view=qa_chief",
      cta: "Open Chief Queue",
      allowedRoles: ["qa_head", "qa_section_manager"],
    },
    {
      icon: "✅",
      title: "QA Manager Decisions",
      description: "Finalize approvals or rejections for clean room import requests.",
      path: "/qa-review?view=qa_mgr",
      cta: "Finalize Decisions",
      allowedRoles: ["qa_mgr", "qa_manager"],
    },
  ],
  material: [
    {
      icon: "📋",
      title: "Material Flow Menu",
      description: "Access return, transfer, report, and document tools in one place.",
      path: "/forms/material-withdraw/menu",
      cta: "Open Menu",
    },
    {
      icon: "📦",
      title: "Store Processing Queue",
      description: "View pick tickets waiting for store preparation and issuing.",
      path: "/forms/material-withdraw/store",
      cta: "Open Store Queue",
      allowedRoles: ["store"],
    },
    {
      icon: "🗂️",
      title: "Document Tracker",
      description: "Browse all withdraw documents, statuses, and approvals.",
      path: "/forms/material-withdraw/list",
      cta: "Open List",
    },
    {
      icon: "📈",
      title: "Reports & History",
      description: "Download usage reports and audit the full withdraw history.",
      path: "/forms/material-withdraw/report",
      cta: "Open Report",
    },
  ],
  adhesive: [
    {
      icon: "📥",
      title: "Deposit to Freezer",
      description: "Add new adhesive stock into freezer inventory.",
      path: "/forms/adhesive?tab=deposit",
      cta: "Open Deposit Form",
    },
    {
      icon: "🧴",
      title: "Withdraw Adhesive",
      description: "Record adhesive withdrawal from freezer and usage details.",
      path: "/forms/adhesive?tab=withdraw",
      cta: "Open Withdraw Form",
    },
    {
      icon: "♻️",
      title: "Update Using / Dispose",
      description: "Update adhesive lifecycle after start using or disposal.",
      path: "/forms/adhesive?tab=update",
      cta: "Open Update Panel",
    },
  ],
  prototype: [
    {
      icon: "✨",
      title: "Prototype Request",
      description: "Submit new ideas for product improvements.",
      path: "/forms/new-prototype/new",
      cta: "Start Request",
    },
    {
      icon: "📊",
      title: "Prototype Dashboard",
      description: "View status across all active prototype projects.",
      path: "/forms/new-prototype",
      cta: "Open Dashboard",
    },
  ],
  measurement: [
    {
      iconImage: measurementIcon,
      title: "Measurement Request",
      description: "Submit parts for QA measurement with attachments.",
      path: "/forms/measurement-request/form",
      cta: "Open Form",
    },
  ],
  internalChange: [
    {
      iconImage: internalChangeIcon,
      title: "Internal Change Request",
      description: "Track progress and approvals for internal change items.",
      path: "/forms/internal-change",
      cta: "Open List",
    },
    {
      icon: "🗃️",
      title: "Internal Change Summary",
      description: "Review SOPs, reference files, and overall change progress.",
      path: "/forms/internal-change/summary",
      cta: "Browse Library",
    },
  ],
  nozzle: [
    {
      icon: "🧪",
      title: "Nozzle Flow Dashboard",
      description: "Review nozzle stock, lifecycle status, and open the receive or withdraw form.",
      path: "/forms/nozzle",
      cta: "Open Dashboard",
    },
  ],
};

// Shared styling helpers -----------------------------------------------------
export const PIE_COLORS = ["#2e7d32", "#f9a825", "#c62828"];
export const NOZZLE_SLOTS = [1, 2, 3, 4, 5];
export const NEAR_EXPIRY_MINUTES = 120;

export const thStyle = {
  textAlign: "left",
  fontSize: "12px",
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  color: "#475569",
  borderBottom: "1px solid #e2e8f0",
  padding: "10px 12px",
};

export const tdStyle = { padding: "10px", color: "#444", borderBottom: "1px solid #eee" };

// Cleanroom ------------------------------------------------------------------
export const CLEANROOM_SUMMARY = {
  total: 28,
  approved: 18,
  pending: 7,
  rejected: 3,
};

export const CLEANROOM_CARDS = [
  {
    key: "total",
    icon: "🧼",
    title: "Total submissions",
    description: "Overview of clean room document traffic awaiting QA.",
    value: CLEANROOM_SUMMARY.total,
    color: "#1e88e5",
  },
  {
    key: "pending",
    icon: "⏳",
    title: "Pending QA",
    description: "Documents queueing for verification by QA staff.",
    value: CLEANROOM_SUMMARY.pending,
    color: "#f59e0b",
  },
  {
    key: "approved",
    icon: "✅",
    title: "Approved",
    description: "Forms cleared by QA and ready for production use.",
    value: CLEANROOM_SUMMARY.approved,
    color: "#2e7d32",
  },
  {
    key: "rejected",
    icon: "🚫",
    title: "Rejected",
    description: "Items requiring rework or follow-up actions.",
    value: CLEANROOM_SUMMARY.rejected,
    color: "#c62828",
  },
];

export const CLEANROOM_RECORDS = [
  {
    id: "CR-240601",
    doc_no: "CR-240601",
    part_name: "Visor Assembly",
    location: "Clean Zone A",
    qa_result: "Pass",
    status: "Filed",
  },
  {
    id: "CR-240602",
    doc_no: "CR-240602",
    part_name: "Shock Absorber Cap",
    location: "Clean Zone B",
    qa_result: "Pass",
    status: "Filed",
  },
  {
    id: "CR-240603",
    doc_no: "CR-240603",
    part_name: "HVAC Panel",
    location: "Clean Zone C",
    qa_result: "Fail",
    status: "Rework",
  },
  {
    id: "CR-240604",
    doc_no: "CR-240604",
    part_name: "Seat Frame Cover",
    location: "Clean Zone B",
    qa_result: "Pending",
    status: "QA Review",
  },
  {
    id: "CR-240605",
    doc_no: "CR-240605",
    part_name: "Handle Grip",
    location: "Clean Zone A",
    qa_result: "Pass",
    status: "Filed",
  },
  {
    id: "CR-240606",
    doc_no: "CR-240606",
    part_name: "Door Trim",
    location: "Clean Zone D",
    qa_result: "Pending",
    status: "QA Review",
  },
];

// Prototype ------------------------------------------------------------------
export const PROTOTYPE_STATUS_META = {
  in_design: { label: "Design", fg: "#2563eb", bg: "rgba(37, 99, 235, 0.12)" },
  in_build: { label: "Fabrication", fg: "#7c3aed", bg: "rgba(124, 58, 237, 0.16)" },
  testing: { label: "Testing", fg: "#d97706", bg: "rgba(217, 119, 6, 0.16)" },
  awaiting_signoff: { label: "Awaiting Sign-off", fg: "#0f766e", bg: "rgba(15, 118, 110, 0.16)" },
  blocked: { label: "Blocked", fg: "#b91c1c", bg: "rgba(185, 28, 28, 0.14)" },
  completed: { label: "Completed", fg: "#15803d", bg: "rgba(21, 128, 61, 0.16)" },
};

export const PROTOTYPE_STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "in_design", label: PROTOTYPE_STATUS_META.in_design.label },
  { value: "in_build", label: PROTOTYPE_STATUS_META.in_build.label },
  { value: "testing", label: PROTOTYPE_STATUS_META.testing.label },
  { value: "awaiting_signoff", label: PROTOTYPE_STATUS_META.awaiting_signoff.label },
  { value: "blocked", label: PROTOTYPE_STATUS_META.blocked.label },
  { value: "completed", label: PROTOTYPE_STATUS_META.completed.label },
];

export const PROTOTYPE_PHASES = [
  { id: "idea", label: "Idea" },
  { id: "design", label: "Design" },
  { id: "fabrication", label: "Fabrication" },
  { id: "testing", label: "Testing" },
  { id: "approval", label: "Approval" },
];

export const PROTOTYPE_PROJECTS = [
  {
    id: "PT-24001",
    name: "Front Shock Mount v3",
    owner: "Somchai T.",
    phase: "fabrication",
    status: "in_build",
    priority: "high",
    startDate: "2024-05-20",
    targetDate: "2024-07-05",
    updatedAt: "2024-06-29T09:10:00Z",
  },
  {
    id: "PT-24011",
    name: "Door Trim Clip Gen-2",
    owner: "Napat P.",
    phase: "testing",
    status: "testing",
    priority: "medium",
    startDate: "2024-04-10",
    targetDate: "2024-07-12",
    updatedAt: "2024-06-30T04:20:00Z",
  },
  {
    id: "PT-24014",
    name: "Seat Rail Insert",
    owner: "Nicha R.",
    phase: "design",
    status: "in_design",
    priority: "low",
    startDate: "2024-06-01",
    targetDate: "2024-07-22",
    updatedAt: "2024-06-27T07:45:00Z",
  },
  {
    id: "PT-24020",
    name: "Battery Bracket Rev-A",
    owner: "Wasan K.",
    phase: "approval",
    status: "awaiting_signoff",
    priority: "high",
    startDate: "2024-03-18",
    targetDate: "2024-06-24",
    updatedAt: "2024-06-28T12:12:00Z",
  },
  {
    id: "PT-24008",
    name: "HVAC Housing Prototype",
    owner: "Somchai T.",
    phase: "testing",
    status: "blocked",
    priority: "high",
    startDate: "2024-04-01",
    targetDate: "2024-06-20",
    updatedAt: "2024-06-25T02:30:00Z",
  },
  {
    id: "PT-24003",
    name: "Steering Cover Redesign",
    owner: "Supatra L.",
    phase: "approval",
    status: "completed",
    priority: "medium",
    startDate: "2024-02-14",
    targetDate: "2024-05-30",
    updatedAt: "2024-06-10T05:58:00Z",
  },
];

export const PROTOTYPE_ACTIVITIES = [
  {
    id: "act-1",
    projectId: "PT-24001",
    message: "Machining completed and handed over to QA for initial checks.",
    actor: "Somchai T.",
    timestamp: "2024-06-29T09:45:00Z",
  },
  {
    id: "act-2",
    projectId: "PT-24008",
    message: "Testing paused pending replacement of pressure sensor module.",
    actor: "Napat P.",
    timestamp: "2024-06-28T18:12:00Z",
  },
  {
    id: "act-3",
    projectId: "PT-24011",
    message: "Updated fixture design shared with QA for review.",
    actor: "Nicha R.",
    timestamp: "2024-06-28T12:22:00Z",
  },
  {
    id: "act-4",
    projectId: "PT-24020",
    message: "Manager sign-off pending final dimensional report.",
    actor: "Wasan K.",
    timestamp: "2024-06-27T09:05:00Z",
  },
  {
    id: "act-5",
    projectId: "PT-24003",
    message: "Prototype archived and documentation stored in PLM.",
    actor: "Supatra L.",
    timestamp: "2024-06-25T06:12:00Z",
  },
];

export const PROTOTYPE_TREND = [
  { month: "Jan", completed: 4, in_progress: 6, blocked: 1 },
  { month: "Feb", completed: 5, in_progress: 5, blocked: 1 },
  { month: "Mar", completed: 6, in_progress: 4, blocked: 2 },
  { month: "Apr", completed: 7, in_progress: 3, blocked: 1 },
  { month: "May", completed: 8, in_progress: 5, blocked: 2 },
  { month: "Jun", completed: 9, in_progress: 4, blocked: 1 },
];

// Material -------------------------------------------------------------------
export const MATERIAL_STATUS_META = {
  submitted: { label: "Submitted", fg: "#2563eb", bg: "rgba(37, 99, 235, 0.12)" },
  pending: { label: "Picking", fg: "#d97706", bg: "rgba(217, 119, 6, 0.16)" },
  completed: { label: "Completed", fg: "#16a34a", bg: "rgba(22, 163, 74, 0.16)" },
  rejected: { label: "Rejected", fg: "#b91c1c", bg: "rgba(185, 28, 28, 0.16)" },
};

export const MATERIAL_STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "submitted", label: MATERIAL_STATUS_META.submitted.label },
  { value: "pending", label: MATERIAL_STATUS_META.pending.label },
  { value: "completed", label: MATERIAL_STATUS_META.completed.label },
  { value: "rejected", label: MATERIAL_STATUS_META.rejected.label },
];

export const MATERIAL_REQUESTS = [
  {
    id: "MR-240601",
    requestNo: "MR-240601",
    partName: "Front Spindle",
    line: "Line A",
    priority: "high",
    status: "pending",
    requestedAt: "2024-06-30T02:15:00Z",
    fulfilledAt: null,
  },
  {
    id: "MR-240602",
    requestNo: "MR-240602",
    partName: "Door Trim Screw",
    line: "Line B",
    priority: "medium",
    status: "completed",
    requestedAt: "2024-06-29T06:12:00Z",
    fulfilledAt: "2024-06-29T09:25:00Z",
  },
  {
    id: "MR-240603",
    requestNo: "MR-240603",
    partName: "HVAC Filter",
    line: "Line C",
    priority: "low",
    status: "submitted",
    requestedAt: "2024-06-30T04:50:00Z",
    fulfilledAt: null,
  },
  {
    id: "MR-240604",
    requestNo: "MR-240604",
    partName: "Seat Rail Cover",
    line: "Line A",
    priority: "high",
    status: "completed",
    requestedAt: "2024-06-28T03:35:00Z",
    fulfilledAt: "2024-06-28T05:05:00Z",
  },
  {
    id: "MR-240605",
    requestNo: "MR-240605",
    partName: "Dash Panel Clip",
    line: "Line D",
    priority: "medium",
    status: "rejected",
    requestedAt: "2024-06-27T07:45:00Z",
    fulfilledAt: null,
  },
  {
    id: "MR-240606",
    requestNo: "MR-240606",
    partName: "Rear Trim Bracket",
    line: "Line B",
    priority: "high",
    status: "completed",
    requestedAt: "2024-06-26T01:18:00Z",
    fulfilledAt: "2024-06-26T04:00:00Z",
  },
];

export const MATERIAL_TREND = [
  { week: "Week 1", completed: 32, pending: 6, rejected: 2, avg_lead_time: 3.4 },
  { week: "Week 2", completed: 28, pending: 9, rejected: 3, avg_lead_time: 3.9 },
  { week: "Week 3", completed: 34, pending: 5, rejected: 1, avg_lead_time: 3.1 },
  { week: "Week 4", completed: 36, pending: 4, rejected: 1, avg_lead_time: 2.8 },
];

export const MATERIAL_ALERTS = [
  {
    id: "mt-alert-1",
    message: "Line A requesting high volume of fasteners. Confirm safety stock.",
    severity: "high",
    timestamp: "2024-06-30T06:15:00Z",
  },
  {
    id: "mt-alert-2",
    message: "Two requests rejected this week due to incorrect BOM reference.",
    severity: "medium",
    timestamp: "2024-06-29T21:45:00Z",
  },
  {
    id: "mt-alert-3",
    message: "Average lead time improved by 15% compared to last month.",
    severity: "info",
    timestamp: "2024-06-29T10:30:00Z",
  },
];

// Nozzle ---------------------------------------------------------------------
export const NOZZLE_STATUS_META = {
  scheduled: { label: "Scheduled", fg: "#2563eb", bg: "rgba(37, 99, 235, 0.12)" },
  in_use: { label: "In production", fg: "#16a34a", bg: "rgba(22, 163, 74, 0.16)" },
  cleaning: { label: "Cleaning", fg: "#d97706", bg: "rgba(217, 119, 6, 0.16)" },
  spare: { label: "Spare", fg: "#64748b", bg: "rgba(148, 163, 184, 0.16)" },
};

export const NOZZLE_STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "scheduled", label: NOZZLE_STATUS_META.scheduled.label },
  { value: "in_use", label: NOZZLE_STATUS_META.in_use.label },
  { value: "cleaning", label: NOZZLE_STATUS_META.cleaning.label },
  { value: "spare", label: NOZZLE_STATUS_META.spare.label },
];

export const NOZZLE_ASSETS = [
  {
    nozzleId: "NZ-4015",
    type: "2K High Flow",
    size: "Ø3.2 mm",
    line: "Line M1",
    location: "Station 4",
    status: "in_use",
    cycles: 182,
    maintenanceThreshold: 220,
    lastUsed: "2024-06-30T04:45:00Z",
    lastCleaned: "2024-06-27T08:10:00Z",
    technician: "Anurak",
  },
  {
    nozzleId: "NZ-3021",
    type: "Spray Jet",
    size: "Ø2.0 mm",
    line: "Line M2",
    location: "Station 2",
    status: "scheduled",
    cycles: 42,
    maintenanceThreshold: 250,
    lastUsed: "2024-06-29T03:35:00Z",
    lastCleaned: "2024-06-26T05:30:00Z",
    technician: "Chanya",
  },
  {
    nozzleId: "NZ-2881",
    type: "Needle Tip",
    size: "Ø1.5 mm",
    line: "Line M3",
    location: "Station 5",
    status: "cleaning",
    cycles: 215,
    maintenanceThreshold: 240,
    lastUsed: "2024-06-28T07:18:00Z",
    lastCleaned: "2024-06-30T02:05:00Z",
    technician: "Preecha",
  },
  {
    nozzleId: "NZ-5120",
    type: "Jet Spray",
    size: "Ø2.8 mm",
    line: "Line M1",
    location: "Station 1",
    status: "spare",
    cycles: 0,
    maintenanceThreshold: 220,
    lastUsed: "2024-06-20T05:15:00Z",
    lastCleaned: "2024-06-20T05:15:00Z",
    technician: "Warehouse",
  },
];

export const NOZZLE_UTILIZATION = [
  { week: "Week 1", avg_cycles: 160, avg_lifetime: 4.2 },
  { week: "Week 2", avg_cycles: 175, avg_lifetime: 4.0 },
  { week: "Week 3", avg_cycles: 182, avg_lifetime: 3.8 },
  { week: "Week 4", avg_cycles: 195, avg_lifetime: 3.6 },
];

export const NOZZLE_ALERTS = [
  {
    id: "noz-alert-1",
    message: "NZ-2881 nearing maintenance threshold. Schedule cleaning.",
    severity: "high",
    timestamp: "2024-06-30T06:15:00Z",
  },
  {
    id: "noz-alert-2",
    message: "Station 2 utilization trending upwards for third week.",
    severity: "medium",
    timestamp: "2024-06-29T21:45:00Z",
  },
  {
    id: "noz-alert-3",
    message: "Update spare nozzle register after receiving supplier batch.",
    severity: "info",
    timestamp: "2024-06-29T10:30:00Z",
  },
];

// Adhesive -------------------------------------------------------------------
export const ADHESIVE_RECORDS = [
  {
    id: "AD-240601",
    recordId: "AD-240601",
    operatorId: "OP-311",
    operatorName: "Mali",
    modelNo: "MFG2-AL-01",
    adhesiveType: "NHK-UV320",
    adhesiveCc: "5cc",
    batchNo: "UV320-2406A",
    withdrawQty: 12,
    lineNo: "T-42",
    freezerNo: 1,
    issueDatetime: "2024-06-30T02:10:00Z",
    expireDatetime: "2024-06-30T06:10:00Z",
    useDatetime: "2024-06-30T04:35:00Z",
    disposeDatetime: null,
    remark: "Used for prototype sealing",
    nozzles: [
      { slot: 1, lot: "N-201", nozzle: "NZ-4015" },
      { slot: 2, lot: "N-204", nozzle: "NZ-3021" },
    ],
  },
  {
    id: "AD-240602",
    recordId: "AD-240602",
    operatorId: "OP-245",
    operatorName: "Kawin",
    modelNo: "MFG2-BR-04",
    adhesiveType: "NHK-EP200",
    adhesiveCc: "10cc",
    batchNo: "EP200-2406B",
    withdrawQty: 10,
    lineNo: "T-45",
    freezerNo: 2,
    issueDatetime: "2024-06-30T01:30:00Z",
    expireDatetime: "2024-06-30T05:30:00Z",
    useDatetime: null,
    disposeDatetime: null,
    remark: "Waiting for assembly slot",
    nozzles: [{ slot: 1, lot: "N-220", nozzle: "NZ-2881" }],
  },
  {
    id: "AD-240603",
    recordId: "AD-240603",
    operatorId: "OP-118",
    operatorName: "Nicha",
    modelNo: "MFG2-AL-01",
    adhesiveType: "NHK-UV320",
    adhesiveCc: "5cc",
    batchNo: "UV320-2406A",
    withdrawQty: 8,
    lineNo: "T-42",
    freezerNo: 1,
    issueDatetime: "2024-06-29T23:45:00Z",
    expireDatetime: "2024-06-30T03:45:00Z",
    useDatetime: "2024-06-30T02:20:00Z",
    disposeDatetime: "2024-06-30T02:55:00Z",
    remark: "Batch completed successfully",
    nozzles: [
      { slot: 1, lot: "N-198", nozzle: "NZ-4015" },
      { slot: 2, lot: "N-200", nozzle: "NZ-3021" },
      { slot: 3, lot: "N-205", nozzle: "NZ-5120" },
    ],
  },
  {
    id: "AD-240604",
    recordId: "AD-240604",
    operatorId: "OP-099",
    operatorName: "Ekk",
    modelNo: "MFG2-CR-07",
    adhesiveType: "NHK-EP200",
    adhesiveCc: "10cc",
    batchNo: "EP200-2406C",
    withdrawQty: 6,
    lineNo: "T-44",
    freezerNo: 3,
    issueDatetime: "2024-06-29T21:10:00Z",
    expireDatetime: "2024-06-30T01:10:00Z",
    useDatetime: null,
    disposeDatetime: null,
    remark: "Reserve for late shift",
    nozzles: [],
  },
];

// Internal change ------------------------------------------------------------
export const INTERNAL_CHANGE_SUMMARY = {
  total: 18,
  statusCounts: {
    draft: 2,
    in_progress: 6,
    review: 3,
    completed: 5,
    rejected: 2,
  },
  stepCounts: {
    "qa_review": 4,
    "manager_approval": 3,
    "implementation": 5,
    "follow_up": 2,
  },
};

export const INTERNAL_CHANGE_REQUESTS = [
  {
    id: "IC-240610",
    docNo: "IC-240610",
    requesterName: "Chalisa P.",
    customerName: "Toyota",
    status: "in_progress",
    followupStatus: "qa_review",
    monitorRequired: true,
  },
  {
    id: "IC-240611",
    docNo: "IC-240611",
    requesterName: "Natdanai S.",
    customerName: "Honda",
    status: "review",
    followupStatus: "manager_approval",
    monitorRequired: true,
  },
  {
    id: "IC-240612",
    docNo: "IC-240612",
    requesterName: "Araya T.",
    customerName: "Mazda",
    status: "completed",
    followupStatus: "implementation",
    monitorRequired: false,
  },
  {
    id: "IC-240613",
    docNo: "IC-240613",
    requesterName: "Pinyo W.",
    customerName: "Nissan",
    status: "rejected",
    followupStatus: "qa_review",
    monitorRequired: false,
  },
  {
    id: "IC-240614",
    docNo: "IC-240614",
    requesterName: "Sasithorn K.",
    customerName: "Mitsubishi",
    status: "completed",
    followupStatus: null,
    monitorRequired: false,
  },
  {
    id: "IC-240615",
    docNo: "IC-240615",
    requesterName: "Pawat L.",
    customerName: "Toyota",
    status: "in_progress",
    followupStatus: "implementation",
    monitorRequired: true,
  },
];

// Measurement ----------------------------------------------------------------
export const MEASUREMENT_REQUESTS = [
  {
    id: "QA-REQ-3101",
    requestNo: "MR-3101",
    partName: "Steering Bracket",
    requesterName: "Somchai T.",
    line: "Line A",
    status: "qa_in_progress",
    createdAt: "2024-06-30T01:15:00Z",
    updatedAt: "2024-06-30T03:20:00Z",
  },
  {
    id: "QA-REQ-3102",
    requestNo: "MR-3102",
    partName: "Door Trim Clip",
    requesterName: "Nicha R.",
    line: "Line B",
    status: "submitted",
    createdAt: "2024-06-29T22:05:00Z",
    updatedAt: "2024-06-29T22:05:00Z",
  },
  {
    id: "QA-REQ-3103",
    requestNo: "MR-3103",
    partName: "HVAC Housing",
    requesterName: "Wasan K.",
    line: "Line C",
    status: "qa_completed",
    createdAt: "2024-06-29T08:42:00Z",
    updatedAt: "2024-06-29T11:30:00Z",
  },
  {
    id: "QA-REQ-3104",
    requestNo: "MR-3104",
    partName: "Seat Frame",
    requesterName: "Supatra L.",
    line: "Line D",
    status: "manager_approved",
    createdAt: "2024-06-28T05:18:00Z",
    updatedAt: "2024-06-28T09:02:00Z",
  },
  {
    id: "QA-REQ-3105",
    requestNo: "MR-3105",
    partName: "Rear Panel",
    requesterName: "Arnon P.",
    line: "Line B",
    status: "manager_rejected",
    createdAt: "2024-06-27T04:12:00Z",
    updatedAt: "2024-06-27T06:20:00Z",
  },
];

export const MEASUREMENT_SUMMARY = {
  total: 12,
  pending: 3,
  receive: 2,
  return: 2,
  closed: 5,
  submitted: 3,
  qa_in_progress: 2,
  qa_completed: 4,
  manager_approved: 2,
  manager_rejected: 1,
};

export const MEASUREMENT_STATUS_META = {
  pending: { label: "Pending", fg: "#b45309", bg: "rgba(180, 83, 9, 0.14)" },
  receive: { label: "Receive", fg: "#1d4ed8", bg: "rgba(29, 78, 216, 0.14)" },
  return: { label: "Return", fg: "#7c3aed", bg: "rgba(124, 58, 237, 0.16)" },
  closed: { label: "Closed", fg: "#047857", bg: "rgba(4, 120, 87, 0.14)" },
  submitted: { label: "Submitted", fg: "#2563eb", bg: "rgba(37, 99, 235, 0.12)" },
  qa_in_progress: { label: "QA In Progress", fg: "#7c3aed", bg: "rgba(124, 58, 237, 0.16)" },
  qa_completed: { label: "QA Completed", fg: "#16a34a", bg: "rgba(22, 163, 74, 0.16)" },
  manager_approved: { label: "Approved", fg: "#0f766e", bg: "rgba(15, 118, 110, 0.16)" },
  manager_rejected: { label: "Rejected", fg: "#b91c1c", bg: "rgba(185, 28, 28, 0.16)" },
};

export const MEASUREMENT_STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "pending", label: MEASUREMENT_STATUS_META.pending.label },
  { value: "receive", label: MEASUREMENT_STATUS_META.receive.label },
  { value: "return", label: MEASUREMENT_STATUS_META.return.label },
  { value: "closed", label: MEASUREMENT_STATUS_META.closed.label },
  { value: "submitted", label: MEASUREMENT_STATUS_META.submitted.label },
  { value: "qa_in_progress", label: MEASUREMENT_STATUS_META.qa_in_progress.label },
  { value: "qa_completed", label: MEASUREMENT_STATUS_META.qa_completed.label },
  { value: "manager_approved", label: MEASUREMENT_STATUS_META.manager_approved.label },
  { value: "manager_rejected", label: MEASUREMENT_STATUS_META.manager_rejected.label },
];
