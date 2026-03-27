export const PART1_ATTACHMENT_SECTION_KEY = "part1_attached_plan";
export const PART32_ATTACHMENT_SECTION_KEY = "part32_jnhk";
export const PART4_LEGACY_ATTACHMENT_SECTION_KEY = "part4_legacy";

const normalizeAttachmentText = (attachment = {}) =>
  `${attachment?.fileName || ""} ${attachment?.filePath || ""}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");

export const inferAttachmentSectionKey = (attachment = {}) => {
  const text = normalizeAttachmentText(attachment);
  if (!text) return "";

  if (text.includes("part32") || text.includes("part3") && text.includes("2") || text.includes("gpcn") || text.includes("jnhk")) {
    return PART32_ATTACHMENT_SECTION_KEY;
  }
  if (text.includes("traceability") || (text.includes("lead") && text.includes("lot"))) {
    return "part4_traceability";
  }
  if (text.includes("documentsupdated") || text.includes("documentupdated") || text.includes("docupdated")) {
    return "part4_documents_updated";
  }
  if (text.includes("customerapproval")) {
    return "part4_customer_approval";
  }
  if (text.includes("monitoringresult") || text.includes("monitorresult")) {
    return "part4_monitoring_result";
  }
  if (text.includes("followup") || text.includes("audit")) {
    return "part4_followup_audit";
  }
  if (text.includes("part4")) {
    return PART4_LEGACY_ATTACHMENT_SECTION_KEY;
  }
  if (text.includes("part1")) {
    return PART1_ATTACHMENT_SECTION_KEY;
  }
  return "";
};

export const resolveAttachmentSectionKey = (attachment = {}, attachmentSectionMap = {}) => {
  const explicitSectionKey = attachment?.sectionKey || attachmentSectionMap[attachment?.filePath || ""] || "";
  return explicitSectionKey || inferAttachmentSectionKey(attachment);
};

