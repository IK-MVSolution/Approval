import { getAuthItem } from "./authStorage";

const normalizeToken = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

const normalizeSectionCode = (value) =>
  String(value || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");

const sectionManagerTokens = (sectionCode) => {
  const section = normalizeSectionCode(sectionCode);
  if (!section) return [];
  if (section === "PQS" || section === "POS") {
    return ["pqs_manager", "pos_manager"];
  }
  return [`${section.toLowerCase()}_manager`];
};

export const deriveImportPartRoleTokens = (user = {}) => {
  const tokens = new Set();
  const role = normalizeToken(user?.role);
  const systemRole = normalizeToken(user?.system_role || user?.systemRole);
  const department = normalizeSectionCode(user?.department || user?.section);
  const position = normalizeToken(user?.position);

  const effectiveRole = role || systemRole;
  const approvalEnabled = effectiveRole === "approver" || effectiveRole === "admin";

  if (effectiveRole) tokens.add(effectiveRole);

  if (position === "chief" && approvalEnabled) {
    tokens.add("chief");
  }

  const managerLike = position === "manager" || position.includes("general_manager");
  if (managerLike && approvalEnabled) {
    tokens.add("manager");
    sectionManagerTokens(department).forEach((token) => tokens.add(token));
  }

  if (["qa_head", "qa_chief", "qa_section_manager"].includes(position) && approvalEnabled) {
    tokens.add("qa_head");
    tokens.add("qa_chief");
    tokens.add("qa_section_manager");
  }

  if (["qa_mgr", "qa_manager"].includes(position) && approvalEnabled) {
    tokens.add("qa_mgr");
    tokens.add("qa_manager");
    tokens.add("manager");
    sectionManagerTokens(department || "QA").forEach((token) => tokens.add(token));
  }

  if (department === "QA") {
    if (position === "chief" && approvalEnabled) {
      tokens.add("qa_head");
      tokens.add("qa_chief");
      tokens.add("qa_section_manager");
    } else if (managerLike && approvalEnabled) {
      tokens.add("qa_mgr");
      tokens.add("qa_manager");
      sectionManagerTokens("QA").forEach((token) => tokens.add(token));
    } else {
      tokens.add("qa");
      tokens.add("qa_staff");
    }
  }

  return Array.from(tokens);
};

export const getStoredImportPartUser = () => {
  let parsedUser = null;
  const rawUser = getAuthItem("user");
  if (rawUser) {
    try {
      parsedUser = JSON.parse(rawUser);
    } catch {
      parsedUser = null;
    }
  }

  return {
    ...(parsedUser || {}),
    role: parsedUser?.role || getAuthItem("role") || "",
    email: parsedUser?.email || getAuthItem("email") || getAuthItem("userEmail") || "",
    name: parsedUser?.name || getAuthItem("name") || "",
  };
};

export const getStoredImportPartRoleTokens = () => deriveImportPartRoleTokens(getStoredImportPartUser());

export const getRelatedManagerTokens = (tokens = []) =>
  Array.from(tokens).filter(
    (token) =>
      token.endsWith("_manager") &&
      !["manager", "qa_mgr", "qa_manager", "qa_section_manager"].includes(token)
  );

const ROLE_PRIORITY = [
  "admin",
  "qa_mgr",
  "qa_manager",
  "qa_head",
  "qa_section_manager",
  "qa_staff",
  "qa",
  "manager",
  "chief",
  "requester",
  "approver",
];

export const getPrimaryImportPartRole = (tokens = []) => {
  const tokenSet = new Set(Array.from(tokens));
  for (const token of ROLE_PRIORITY) {
    if (tokenSet.has(token)) return token;
  }
  return Array.from(tokenSet)[0] || "";
};

export const getImportPartRoleLabel = (role) => {
  switch (normalizeToken(role)) {
    case "admin":
      return "ADMIN";
    case "chief":
      return "SECTION CHIEF";
    case "manager":
      return "SECTION MANAGER";
    case "qa":
    case "qa_staff":
      return "QA STAFF";
    case "qa_head":
    case "qa_chief":
    case "qa_section_manager":
      return "QA CHIEF";
    case "qa_mgr":
    case "qa_manager":
      return "QA MANAGER";
    default:
      return String(role || "USER").replace(/_/g, " ").toUpperCase();
  }
};

export const emailMatchesAssignment = (assignedEmail, userEmail) => {
  const assigned = String(assignedEmail || "").trim().toLowerCase();
  if (!assigned) return true;
  return assigned === String(userEmail || "").trim().toLowerCase();
};
