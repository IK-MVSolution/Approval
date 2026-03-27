export const STAGE_SEQUENCE = ["early", "conditional", "done"] as const;

export const STAGE_META: Record<string, { label: string; color: string }> = {
  early: { label: "Early approve", color: "blue" },
  conditional: { label: "Conditional approve", color: "orange" },
  done: { label: "Full approve", color: "green" },
};

export const REQUESTER_STAGE_BY_STEP: Record<string, string> = {
  requester_early_update: "early",
  requester_conditional_update: "conditional",
  requester_done_update: "done",
};

export const CURRENT_STEP_LABEL: Record<string, string> = {
  draft: "Draft",
  pending: "Submitted - start Early approve",
  requester_early_update: "Your turn: Early approve",
  early_acknowledge: "Notification pending",
  requester_conditional_update: "Your turn: Conditional approve",
  conditional_acknowledge: "Notification pending",
  requester_done_update: "Your turn: Full approve",
  done_acknowledge: "Notification pending",
  completed: "Flow completed",
  rejected: "Rejected",
};

export const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  pending: "Pending",
  early: "Early approved",
  conditional: "Conditional approved",
  done: "Full approved",
  completed: "Completed",
  rejected: "Rejected",
};

export const STATUS_COLOR: Record<string, string> = {
  draft: "gray",
  pending: "yellow",
  early: "blue",
  conditional: "orange",
  done: "green",
  completed: "green",
  rejected: "red",
};

export const MANAGER_ACK_SECTION_BY_ROLE: Record<string, string> = {
  mfg1_manager: "MFG1",
  mfg2_manager: "MFG2",
  eng1_manager: "ENG1",
  eng2_manager: "ENG2",
  qa_manager: "QA",
  qa_section_manager: "QA",
  qa_mgr: "QA",
  qe_manager: "QE",
  dev_manager: "DEV",
  mca_manager: "MCA",
  pos_manager: "POS",
  she_manager: "SHE",
};

export const ADMIN_ACK_ROLES = new Set(["admin", "ifc_manager"]);

export const normalizeRole = (value: unknown) =>
  String(value || "").toLowerCase().trim().replace(/\s+/g, "_");

export const normalizeStatus = (value: unknown) => {
  const status = String(value || "").trim().toLowerCase();
  if (status === "completed") return "done";
  return status || "draft";
};

export const statusLabel = (value: unknown) => {
  const status = normalizeStatus(value);
  return STATUS_LABEL[status] || String(value || "-");
};

export const statusTagColor = (value: unknown) => {
  const status = normalizeStatus(value);
  return STATUS_COLOR[status] || "gray";
};

export const normalizeApproveDateForApi = (raw: unknown) => {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    const dd = m[1].padStart(2, "0");
    const mm = m[2].padStart(2, "0");
    return `${m[3]}-${mm}-${dd}`;
  }
  return s;
};

const todayYmdBangkok = () => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value;
  const m = parts.find((p) => p.type === "month")?.value?.padStart(2, "0");
  const d = parts.find((p) => p.type === "day")?.value?.padStart(2, "0");
  if (!y || !m || !d) return "";
  return `${y}-${m}-${d}`;
};

export const isApproveDateInFuture = (isoYmd: unknown) => {
  const raw = String(isoYmd || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const today = todayYmdBangkok();
  if (!today) return false;
  return raw > today;
};
