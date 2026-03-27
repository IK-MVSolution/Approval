import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Badge,
  Box,
  Button,
  Collapse,
  Flex,
  Heading,
  HStack,
  Image,
  Stack,
  Text,
  Textarea,
  useToast,
  IconButton,
} from "@chakra-ui/react";
import { ChevronDownIcon, ChevronUpIcon } from "@chakra-ui/icons";
import { FiHome, FiCheck, FiPause } from "react-icons/fi";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { internalChangeApi } from "../../../api/internalChange";
import { fetchMyFlowAccess } from "../../../api/access";
import { getAuthItem } from "../../../utils/authStorage";
import uploadApi from "../../../api/uploads";
import NotificationBell from "../../../components/NotificationBell";
import {
  DEFAULT_REVIEW_ROW,
  FLOW_PALETTE,
  emptyForm,
  emptyRoutePlan,
  emptyDocument,
  today,
} from "./constants";
import Part1Section from "./Part1Section";
import Part2Section from "./Part2Section";
import Part3Section from "./Part3Section";
import Part4Section from "./Part4Section";

const CQE_ROLE_DEPARTMENTS = new Set(["qe", "dev", "qa/qe", "qaqe"]);
const ATTACHMENT_FILE_TYPE_MAX_LENGTH = 50;
const INTERNAL_CHANGE_ROLE_EQUIVALENTS = {
  jnhk: ["jnhk", "pcn_coordinator"],
  pcn_coordinator: ["pcn_coordinator", "jnhk"],
};

const normalizeTextKey = (value) => String(value || "").trim().toLowerCase().replace(/\s+/g, "");
const normalizeRoleKey = (value) => String(value || "").trim().toLowerCase().replace(/\s+/g, "_");
const isPcnCoordinatorResponsibility = (value) => {
  const key = normalizeTextKey(value);
  return key.includes("pcnadmin") || key.includes("pcncoordinator") || key.includes("part3.2") || key.includes("part32");
};
const expandInternalChangeRoles = (roles) => {
  const expanded = new Set();
  for (const role of roles || []) {
    const normalized = normalizeRoleKey(role);
    if (!normalized) continue;
    expanded.add(normalized);
    (INTERNAL_CHANGE_ROLE_EQUIVALENTS[normalized] || [normalized]).forEach((value) => expanded.add(value));
  }
  return expanded;
};
const normalizeAttachmentFileType = (value) => {
  const normalized = String(value || "").trim().toLowerCase() || "application/octet-stream";
  return normalized.slice(0, ATTACHMENT_FILE_TYPE_MAX_LENGTH);
};
const normalizeAttachmentRecord = (item = {}) => ({
  ...item,
  fileName: item?.fileName || "",
  filePath: item?.filePath || "",
  fileType: normalizeAttachmentFileType(item?.fileType),
});
const parseStoredUser = () => {
  try {
    const raw = getAuthItem("user");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};
const pickFirstFilledText = (...values) => {
  for (const value of values) {
    const text = String(value || "").trim();
    if (text) return text;
  }
  return "";
};

const deriveInternalChangeRolesForUser = (user, fallbackRole = "") => {
  const roles = new Set();
  const baseRole = normalizeRoleKey(user?.role || fallbackRole);
  if (baseRole) roles.add(baseRole);

  const departmentKey = normalizeTextKey(user?.department);
  const positionKey = normalizeTextKey(user?.position);
  if (CQE_ROLE_DEPARTMENTS.has(departmentKey)) {
    if (positionKey.includes("chief")) roles.add("cqe_chief");
    if (positionKey.includes("manager")) roles.add("cqe_manager");
    if (positionKey.includes("staff") || positionKey.includes("coordinator")) roles.add("cqe");
  }

  return roles;
};

const RequesterForm = () => {
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { id: routeId } = useParams();
  const roleLabel = useMemo(() => {
    if (typeof window === "undefined") return "GUEST";
    const raw = getAuthItem("role") || "";
    const normalized = raw.trim().replace(/_/g, " ");
    return (normalized || "guest").toUpperCase();
  }, []);
  const actorRole = useMemo(
    () => (getAuthItem("role") || "").toLowerCase().trim().replace(/\s+/g, "_"),
    []
  );
  const actorName = useMemo(() => getAuthItem("name") || "", []);
  const actorEmail = useMemo(() => getAuthItem("email") || "", []);
  const actorUser = useMemo(() => parseStoredUser(), []);
  const isAdmin = actorRole === "admin";

  const [form, setForm] = useState(emptyForm);
  const canRequesterActions = useMemo(() => {
    const actorEmailNorm = (actorEmail || "").trim().toLowerCase();
    const formRequesterEmailNorm = (form.requesterEmail || "").trim().toLowerCase();
    // Allow editing only for the actual requester of this record (match by email).
    return actorEmailNorm && formRequesterEmailNorm && actorEmailNorm === formRequesterEmailNorm;
  }, [actorEmail, form.requesterEmail]);

  const [recordApprovals, setRecordApprovals] = useState([]);
  const [routeUsers, setRouteUsers] = useState([]);
  const [internalChangeResponsibility, setInternalChangeResponsibility] = useState("");
  const part4SignoffPersistedRef = useRef(JSON.stringify(emptyForm.part4ClosureSignoff || {}));
  const part4SignoffDraftRef = useRef(emptyForm.part4ClosureSignoff || {});
  const part4SignoffSaveTimerRef = useRef(null);
  const part4ApproverStepKeys = useMemo(() => new Set([
    "chief_review",
    "request_manager_review",
    "dom_review",
    "j_coordinator_review",
    "cqe_review",
    "cqe_chief_review",
    "cqe_manager_review",
  ]), []);
  const part3ApproverStepKeys = useMemo(() => new Set([
    "cqe_review",
    "cqe_chief_review",
    "cqe_manager_review",
    "exec_fgm_review",
    "exec_vp_review",
    "jnhk_liaison",
  ]), []);

  const actorWorkflowRoles = useMemo(() => {
    const roles = new Set();
    const baseRole = normalizeRoleKey(actorRole);
    if (baseRole) roles.add(baseRole);

    const emailNorm = (actorEmail || "").trim().toLowerCase();
    const actorUser = (Array.isArray(routeUsers) ? routeUsers : []).find(
      (user) => (user?.email || "").trim().toLowerCase() === emailNorm
    );
    deriveInternalChangeRolesForUser(actorUser, actorRole).forEach((role) => roles.add(role));
    if (isPcnCoordinatorResponsibility(internalChangeResponsibility)) {
      roles.add("pcn_coordinator");
    }
    return roles;
  }, [actorEmail, actorRole, internalChangeResponsibility, routeUsers]);
  const expandedActorWorkflowRoles = useMemo(
    () => expandInternalChangeRoles(actorWorkflowRoles),
    [actorWorkflowRoles]
  );
  const canEditRequesterAttachments = useMemo(
    () => isAdmin || canRequesterActions,
    [canRequesterActions, isAdmin]
  );
  const canEditWorkflowAttachments = useMemo(
    () => canEditRequesterAttachments || ["qa", "cqe", "cqe_manager", "jnhk"].some((role) => expandedActorWorkflowRoles.has(role)),
    [canEditRequesterAttachments, expandedActorWorkflowRoles]
  );

  const actionableApprovalForActor = useMemo(() => {
    const emailNorm = (actorEmail || "").trim().toLowerCase();
    if (!emailNorm) return null;
    const approvals = Array.isArray(recordApprovals) ? recordApprovals : [];
    const expandedActorWorkflowRoles = expandInternalChangeRoles(actorWorkflowRoles);

    const assignedMatching = approvals.filter((approval) => {
      const approvalEmail = (approval?.assigneeEmail || "").trim().toLowerCase();
      return approvalEmail && approvalEmail === emailNorm && (approval?.status === "pending" || approval?.status === "hold");
    });
    const unassignedRoleMatching = approvals.filter((approval) => {
      const approvalEmail = (approval?.assigneeEmail || "").trim().toLowerCase();
      const approvalRole = normalizeRoleKey(approval?.assigneeRole);
      if (approvalEmail) return false;
      if (!approvalRole) return false;
      if (!expandedActorWorkflowRoles.has(approvalRole)) return false;
      return approval?.status === "pending" || approval?.status === "hold";
    });
    const matching = [...assignedMatching, ...unassignedRoleMatching];
    const pending = matching.find((approval) => approval?.status === "pending");
    return pending || matching.find((approval) => approval?.status === "hold") || null;
  }, [actorEmail, actorWorkflowRoles, recordApprovals]);
  const isAcknowledgeOnlyAction = actionableApprovalForActor?.stepKey === "related_manager_review";
  const isSubmitOnlyAction = actionableApprovalForActor?.stepKey === "jnhk_liaison";
  const isPart4ApproverAction = useMemo(() => {
    const stepKey = String(actionableApprovalForActor?.stepKey || "").trim().toLowerCase();
    const phaseKey = String(form.phase || "").trim().toLowerCase();
    return phaseKey === "closure" && part4ApproverStepKeys.has(stepKey);
  }, [actionableApprovalForActor?.stepKey, form.phase, part4ApproverStepKeys]);

  const [approverDecisionLoading, setApproverDecisionLoading] = useState(false);
  const [approverDecisionComment, setApproverDecisionComment] = useState("");
  const shouldPersistApproverEdits =
    actionableApprovalForActor?.stepKey && actionableApprovalForActor.stepKey !== "related_manager_review";

  useEffect(() => {
    setApproverDecisionComment("");
  }, [actionableApprovalForActor?.id]);

  const decideAsApprover = async (decision) => {
    if (!editingId || !actionableApprovalForActor?.id) return;
    if (isSubmitOnlyAction && decision === "approve" && !validatePart32Required()) {
      return;
    }
    setApproverDecisionLoading(true);
    try {
      const stepKey = String(actionableApprovalForActor?.stepKey || "").trim().toLowerCase();
      if (shouldPersistApproverEdits) {
        if (isPart4ApproverAction && part4SignoffSaveTimerRef.current) {
          clearTimeout(part4SignoffSaveTimerRef.current);
          part4SignoffSaveTimerRef.current = null;
        }
        const saved = isPart4ApproverAction
          ? true
          : await saveDraft({ silentSuccess: true, errorTitle: "Unable to save form changes" });
        if (!saved) {
          return;
        }
      }
      await internalChangeApi.decide(actionableApprovalForActor.id, {
        decision,
        comment: isAcknowledgeOnlyAction ? approverDecisionComment.trim() || undefined : undefined,
        actorEmail,
        ...(isSubmitOnlyAction ? {
          part32RequestFromRequester: form.part32RequestFromRequester,
          part32InformToJnhkDate: form.part32JnhkInformDate || "",
          part32JnhkInformDate: form.part32JnhkInformDate || "",
          part32GpcnApprovedResult: form.part32GpcnApprovedResult,
          part32JnhkRemark: form.part32JnhkRemark || "",
        } : {}),
        ...(part3ApproverStepKeys.has(stepKey) ? { part3SignoffMatrix: form.part3SignoffMatrix } : {}),
        ...(isPart4ApproverAction ? { part4ClosureSignoff: part4SignoffDraftRef.current } : {}),
        // Backend validates actorRole vs approval.assigneeRole.
        // If authStorage role differs (e.g. user.role='requester' but assigned as 'chief'),
        // we pass the role expected by this approval step.
        actorRole: actionableApprovalForActor?.assigneeRole || actorRole,
      });
      const item = await internalChangeApi.getById(editingId);
      syncFromResponse(item);
      setApproverDecisionComment("");
      toast({
        title:
          decision === "acknowledge"
            ? "Acknowledgement recorded"
            : decision === "approve" && isSubmitOnlyAction
              ? "Part 3.2 submitted"
              : decision === "approve"
              ? "Approval recorded"
              : "Hold recorded",
        status: "success",
      });
    } catch (error) {
      toast({
        title: "Unable to save decision",
        description: formatApiErrorDescription(error),
        status: "error",
      });
    } finally {
      setApproverDecisionLoading(false);
    }
  };
  const [controlItems, setControlItems] = useState([]);
  const [jnhkConditions, setJnhkConditions] = useState([]);
  const [askBeforeChange, setAskBeforeChange] = useState(false);
  const [implementBeforeApproved, setImplementBeforeApproved] = useState(false);
  const [relatedDocuments, setRelatedDocuments] = useState([emptyDocument]);
  const [routePlan, setRoutePlan] = useState(emptyRoutePlan);
  const [impactedUnits, setImpactedUnits] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [loadingDocNo, setLoadingDocNo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [phaseSubmitting, setPhaseSubmitting] = useState(false);
  const [expandedParts, setExpandedParts] = useState({
    part1: true,
    part2: true,
    part3: true,
    part4: true,
  });
  const scrollRestoreRef = useRef(null);
  const printTriggeredRef = useRef(false);
  const part1Ref = useRef(null);
  const part2Ref = useRef(null);
  const part3Ref = useRef(null);
  const part4Ref = useRef(null);
  const activeFieldRef = useRef(null);
  const activeFieldKeyRef = useRef(null);
  const activeSelectionRef = useRef(null);
  const editingId = useMemo(() => {
    const raw = routeId;
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }, [routeId]);
  const printMode = searchParams.get("print");
  const isPrintMode = printMode === "current_part" || printMode === "full_form";
  const isFullFormPrintMode = printMode === "full_form";
  const shouldAutoPrint = searchParams.get("autoprint") === "1";

  const captureFocusRef = (fieldKey, event) => {
    if (!event?.target) return;
    const target = event.target;
    activeFieldKeyRef.current = fieldKey;
    const isDomNode = target && typeof target === "object" && typeof target.nodeType === "number";
    if (isDomNode && target.type !== "file") {
      activeFieldRef.current = target;
      if (typeof target.selectionStart === "number") {
        activeSelectionRef.current = { start: target.selectionStart, end: target.selectionEnd ?? target.selectionStart };
      } else {
        activeSelectionRef.current = null;
      }
    } else {
      // event.target may be a plain object (e.g. synthetic onChange({target:{value}})).
      // Avoid storing non-Node objects in activeFieldRef.current.
      activeFieldRef.current = null;
      activeSelectionRef.current = null;
    }
  };

  const formatApiErrorDescription = (error, fallback = "Please try again.") => {
    const missing = error?.response?.data?.missing;
    if (Array.isArray(missing) && missing.length > 0) {
      return missing.join(", ");
    }
    return error?.message ?? fallback;
  };

  useLayoutEffect(() => {
    if (scrollRestoreRef.current != null && typeof window !== "undefined") {
      const targetY = scrollRestoreRef.current;
      scrollRestoreRef.current = null;
      if (Math.abs(window.scrollY - targetY) > 4) {
        window.scrollTo({ top: targetY });
      }
    }

    if (typeof document === "undefined") return;
    let activeField = activeFieldRef.current;
    const isDomNode = (v) => v && typeof v === "object" && typeof v.nodeType === "number";
    if (!isDomNode(activeField) || !document.contains(activeField)) {
      const activeKey = activeFieldKeyRef.current;
      if (activeKey) {
        activeField = document.querySelector(`[data-field="${activeKey}"]`);
      }
    }
    if (!isDomNode(activeField) || !document.contains(activeField)) return;
    if (document.activeElement !== activeField) {
      try {
        activeField.focus({ preventScroll: true });
      } catch {
        activeField.focus();
      }
      const selection = activeSelectionRef.current;
      if (selection && typeof activeField.setSelectionRange === "function") {
        activeField.setSelectionRange(selection.start, selection.end);
      }
    }
  }, [form]);

  // Prefill requester info from logged-in user (localStorage) when creating new draft
  useEffect(() => {
    try {
      const storedName = getAuthItem("name") || "";
      const storedEmail = getAuthItem("email") || "";
      const storedDepartment = String(actorUser?.department || "").trim();
      const d = today();
      const withDefaultDate = (block, role) => ({
        ...((block || {})[role] || {}),
        date: (block || {})[role]?.date || d,
      });
      setForm((prev) => {
        const p1 = prev.customerFormMeta?.part1RequesterBlock || {};
        const p2 = prev.customerFormMeta?.part2RequesterBlock || {};
        return {
          ...prev,
          requesterName: prev.requesterName || storedName,
          requesterEmail: prev.requesterEmail || storedEmail,
          requesterDepartment: prev.requesterDepartment || storedDepartment,
          customerFormMeta: {
            ...(prev.customerFormMeta || {}),
            part1RequesterBlock: {
              ...p1,
              requesters: {
                ...(p1.requesters || {}),
                name: p1.requesters?.name || storedName,
                date: p1.requesters?.date || d,
              },
              chief: withDefaultDate(p1, "chief"),
              manager: withDefaultDate(p1, "manager"),
              dgm: withDefaultDate(p1, "dgm"),
              jCoordinator: withDefaultDate(p1, "jCoordinator"),
            },
            part2RequesterBlock: {
              ...p2,
              requesters: {
                ...(p2.requesters || {}),
                name: p2.requesters?.name || storedName,
                date: p2.requesters?.date || d,
              },
              chief: withDefaultDate(p2, "chief"),
              manager: withDefaultDate(p2, "manager"),
              dgm: withDefaultDate(p2, "dgm"),
              jCoordinator: withDefaultDate(p2, "jCoordinator"),
            },
          },
        };
      });
    } catch {
      // ignore if storage unavailable
    }
  }, [actorUser]);

  useEffect(() => {
    if (editingId) {
      // Editing existing request: do not generate new doc no
      return;
    }

    const fetchDocNo = async () => {
      setLoadingDocNo(true);
      try {
        const { doc_no } = await internalChangeApi.getNextDocNo();
        setForm((prev) => ({
          ...prev,
          docNo: doc_no,
          issueDate: today(),
        }));
      } catch (error) {
        toast({
          title: "Failed to load running number",
          description: error?.message ?? "Please try again.",
          status: "error",
        });
      } finally {
        setLoadingDocNo(false);
      }
    };

    fetchDocNo();
  }, [toast, editingId]);

  // When opening in edit mode (/forms/internal-change/:id/edit), load existing record into full customer form
  useEffect(() => {
    if (!editingId) return;
    const loadExisting = async () => {
      setLoadingDocNo(true);
      try {
        const item = await internalChangeApi.getById(editingId);
        syncFromResponse(item);
      } catch (error) {
        toast({
          title: "Unable to load request for editing",
          description: error?.message ?? "Please try again.",
          status: "error",
        });
        navigate("/forms/internal-change");
      } finally {
        setLoadingDocNo(false);
      }
    };
    loadExisting();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId]);

  useEffect(() => {
    const copyId = searchParams.get("copy");
    if (!copyId || !form.docNo) {
      return;
    }

    const copyExisting = async () => {
      try {
        const template = await internalChangeApi.getById(Number(copyId));
        const clone = {
          ...template,
          id: null,
          docNo: form.docNo,
          parentRequestId: template.id,
          revision: (template.revision ?? 0) + 1,
          status: "draft",
          currentStep: "draft",
        };
        syncFromResponse(clone);
      } catch (error) {
        toast({
          title: "Unable to copy existing request",
          description: error?.message ?? "Please try again.",
          status: "warning",
        });
      }
    };

    copyExisting();
  }, [form.docNo, searchParams, toast]);

  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    if (!isPrintMode) return undefined;
    document.body.classList.add("internal-change-print");
    return () => {
      document.body.classList.remove("internal-change-print");
    };
  }, [isPrintMode]);

  const syncFromResponse = (item) => {
    if (!item) return;
    const nextPart4ClosureSignoff =
      item.part4ClosureSignoff && typeof item.part4ClosureSignoff === "object"
        ? item.part4ClosureSignoff
        : {};
    part4SignoffPersistedRef.current = JSON.stringify(
      nextPart4ClosureSignoff
    );
    part4SignoffDraftRef.current = nextPart4ClosureSignoff;
    setForm((prev) => ({
      ...prev,
      id: item.id ?? prev.id,
      docNo: item.docNo ?? prev.docNo,
      revision: item.revision ?? prev.revision,
      parentRequestId: item.parentRequestId ?? prev.parentRequestId,
      requesterName: item.requesterName ?? prev.requesterName,
      requesterEmail: item.requesterEmail ?? prev.requesterEmail,
      requesterDepartment: item.requesterDepartment ?? prev.requesterDepartment,
      issueDate: item.issueDate ?? prev.issueDate,
      modelName: item.modelName ?? prev.modelName,
      customerName: item.customerName ?? prev.customerName,
      partNo: item.partNo ?? prev.partNo,
      implementedProcessesText: Array.isArray(item.implementedProcesses)
        ? item.implementedProcesses.join("\n")
        : prev.implementedProcessesText,
      detailOfChange: item.detailOfChange ?? prev.detailOfChange,
      reasonOfChange: item.reasonOfChange ?? prev.reasonOfChange,
      applyToOtherSites: item.applyToOtherSites ?? prev.applyToOtherSites,
      jnhkApproval: item.jnhkApproval ?? prev.jnhkApproval,
      reasonImplementBeforeApproved: item.reasonImplementBeforeApproved ?? prev.reasonImplementBeforeApproved,
      urgencyType: item.urgencyType ?? prev.urgencyType,
      specificImpact: item.specificImpact ?? prev.specificImpact,
      changeClassification: item.changeClassification ?? prev.changeClassification,
      trialBeforeChange: item.trialBeforeChange ?? prev.trialBeforeChange,
      trialPlanDate: item.trialPlanDate ?? prev.trialPlanDate,
      expectedPermanentDate: item.expectedPermanentDate ?? prev.expectedPermanentDate,
      requesterSectionRemark: item.requesterSectionRemark ?? prev.requesterSectionRemark,
      requesterSectionCheckedBy: item.requesterSectionCheckedBy ?? prev.requesterSectionCheckedBy,
      requesterSectionCheckedAt: item.requesterSectionCheckedAt ?? prev.requesterSectionCheckedAt,
      planEffectiveDate: item.planEffectiveDate ?? prev.planEffectiveDate,
      implementedDate: item.implementedDate ?? prev.implementedDate,
      monitorRequired: Boolean(item.monitorRequired),
      siteName: item.siteName ?? prev.siteName,
      controlRank: item.controlRank ?? prev.controlRank,
      customerApprovalRequired:
        typeof item.customerApprovalRequired === "boolean" ? item.customerApprovalRequired : prev.customerApprovalRequired,
      status: item.status ?? prev.status,
      currentStep: item.currentStep ?? prev.currentStep,
      phase: item.phase ?? prev.phase,
      phaseStatus: item.phaseStatus ?? prev.phaseStatus,
      phaseStep: item.phaseStep ?? prev.phaseStep,
      pendingReason: item.pendingReason ?? prev.pendingReason,
      cancelReason: item.cancelReason ?? prev.cancelReason,
      implementSubmittedAt: item.implementSubmittedAt ?? prev.implementSubmittedAt,
      closureSubmittedAt: item.closureSubmittedAt ?? prev.closureSubmittedAt,
      jnhkSubmittedAt: item.jnhkSubmittedAt ?? prev.jnhkSubmittedAt,
      jnhkResultDate: item.jnhkResultDate ?? prev.jnhkResultDate,
      informCustomerRequired: item.informCustomerRequired ?? prev.informCustomerRequired,
      informCustomerRemark: item.informCustomerRemark ?? prev.informCustomerRemark,
      monitoringRequestRequired: item.monitoringRequestRequired ?? prev.monitoringRequestRequired,
      monitoringRequestDetail: item.monitoringRequestDetail ?? prev.monitoringRequestDetail,
      followupAuditRequired: item.followupAuditRequired ?? prev.followupAuditRequired,
      followupAuditDetail: item.followupAuditDetail ?? prev.followupAuditDetail,
      part32RequestFromRequester: item.part32RequestFromRequester ?? prev.part32RequestFromRequester,
      part32InformToJnhkDate: item.part32JnhkInformDate ?? item.part32InformToJnhkDate ?? prev.part32InformToJnhkDate,
      part32JnhkInformDate: item.part32JnhkInformDate ?? item.part32InformToJnhkDate ?? prev.part32JnhkInformDate,
      part32GpcnApprovedResult: item.part32GpcnApprovedResult ?? prev.part32GpcnApprovedResult,
      part32JnhkRemark: item.part32JnhkRemark ?? prev.part32JnhkRemark,
      closureTraceabilityDetail: item.closureTraceabilityDetail ?? prev.closureTraceabilityDetail,
      closureDocumentsUpdatedDetail: item.closureDocumentsUpdatedDetail ?? prev.closureDocumentsUpdatedDetail,
      closureCustomerApprovalResult: item.closureCustomerApprovalResult ?? prev.closureCustomerApprovalResult,
      closureCustomerApprovalDetail: item.closureCustomerApprovalDetail ?? prev.closureCustomerApprovalDetail,
      closureMonitoringResultRequired: item.closureMonitoringResultRequired ?? prev.closureMonitoringResultRequired,
      closureMonitoringResultDetail: item.closureMonitoringResultDetail ?? prev.closureMonitoringResultDetail,
      closureFollowupAuditRequired: item.closureFollowupAuditRequired ?? prev.closureFollowupAuditRequired,
      closureFollowupAuditDetail: item.closureFollowupAuditDetail ?? prev.closureFollowupAuditDetail,
      customerFormVersion: item.customerFormVersion ?? prev.customerFormVersion,
      customerFormMeta:
        item.customerFormMeta && typeof item.customerFormMeta === "object"
          ? { ...prev.customerFormMeta, ...item.customerFormMeta }
          : prev.customerFormMeta,
      part1ConcernedSections: Array.isArray(item.part1ConcernedSections)
        ? item.part1ConcernedSections
        : prev.part1ConcernedSections,
      part1ReviewRows: Array.isArray(item.part1ReviewRows) && item.part1ReviewRows.length > 0
        ? item.part1ReviewRows
        : prev.part1ReviewRows,
      part2ReviewRows: Array.isArray(item.part2ReviewRows) && item.part2ReviewRows.length > 0
        ? item.part2ReviewRows
        : prev.part2ReviewRows,
      part3SignoffMatrix:
        item.part3SignoffMatrix && typeof item.part3SignoffMatrix === "object"
          ? (() => {
            const prevMatrix = prev.part3SignoffMatrix && typeof prev.part3SignoffMatrix === "object"
              ? prev.part3SignoffMatrix
              : {};
            const incomingMatrix = item.part3SignoffMatrix;
            const mergedMatrix = { ...prevMatrix, ...incomingMatrix };
            Object.keys(mergedMatrix).forEach((groupKey) => {
              const prevGroup = prevMatrix[groupKey];
              const incomingGroup = incomingMatrix[groupKey];
              if (
                prevGroup && typeof prevGroup === "object" && !Array.isArray(prevGroup)
                && incomingGroup && typeof incomingGroup === "object" && !Array.isArray(incomingGroup)
              ) {
                mergedMatrix[groupKey] = { ...prevGroup, ...incomingGroup };
              }
            });
            return mergedMatrix;
          })()
          : prev.part3SignoffMatrix,
      part4ClosureSignoff: nextPart4ClosureSignoff,
      updatedAt: item.updatedAt ?? prev.updatedAt,
      theme: item.theme ?? prev.theme,
      projectName: item.projectName ?? prev.projectName,
      periodStart: item.periodStart ?? prev.periodStart,
      periodEnd: item.periodEnd ?? prev.periodEnd,
      manHours: item.manHours ?? prev.manHours,
      cost: item.cost ?? prev.cost,
      purpose: item.purpose ?? prev.purpose,
      challenges: item.challenges ?? prev.challenges,
      internalEvaluation: item.internalEvaluation && typeof item.internalEvaluation === "object" ? item.internalEvaluation : prev.internalEvaluation,
      relatedDepartments: item.relatedDepartments ?? prev.relatedDepartments,
      specialNotes: item.specialNotes ?? prev.specialNotes,
    }));

    setControlItems(Array.isArray(item.controlItems) ? item.controlItems : []);
    setJnhkConditions(Array.isArray(item.jnhkConditions) ? item.jnhkConditions : []);
    setRecordApprovals(Array.isArray(item.approvals) ? item.approvals : []);
    setAskBeforeChange(Boolean(item.askForApprovedBeforeChange));
    setImplementBeforeApproved(Boolean(item.implementBeforeApproved));
    if (Array.isArray(item.relatedDocuments) && item.relatedDocuments.length > 0) {
      setRelatedDocuments(
        item.relatedDocuments.map((doc) => ({
          documentName: doc.documentName || "",
          documentNumber: doc.documentNumber || "",
          responsible: doc.responsible || "",
          dueDate: doc.dueDate || "",
        }))
      );
    } else {
      setRelatedDocuments([emptyDocument]);
    }

    setImpactedUnits(Array.isArray(item.impactedUnits) ? item.impactedUnits : []);
    setRoutePlan(() => {
      if (item.routePlan && typeof item.routePlan === "object") {
        return {
          ...emptyRoutePlan,
          ...item.routePlan,
          chief: { ...emptyRoutePlan.chief, ...(item.routePlan.chief || {}) },
          requestManager: { ...emptyRoutePlan.requestManager, ...(item.routePlan.requestManager || {}) },
          dgm: { ...emptyRoutePlan.dgm, ...((item.routePlan.dgm || item.routePlan.dom) || {}) },
          jCoordinator: { ...emptyRoutePlan.jCoordinator, ...(item.routePlan.jCoordinator || {}) },
          qaCoordinator: { ...emptyRoutePlan.qaCoordinator, ...(item.routePlan.qaCoordinator || {}) },
          customerContact: { ...emptyRoutePlan.customerContact, ...(item.routePlan.customerContact || {}) },
          relatedManagers: Array.isArray(item.routePlan.relatedManagers)
            ? item.routePlan.relatedManagers
            : emptyRoutePlan.relatedManagers,
        };
      }
      return emptyRoutePlan;
    });
    setAttachments(
      Array.isArray(item.attachments)
        ? item.attachments.map((attachment) => normalizeAttachmentRecord(attachment))
        : []
    );
  };

  const normalizeSectionList = (values) => {
    const seen = new Set();
    return (Array.isArray(values) ? values : [])
      .map((value) => String(value || "").trim())
      .filter((value) => {
        if (!value) return false;
        const key = value.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  };

  const getRelatedManagerSectionsFromPlan = (planLike) => normalizeSectionList(
    (Array.isArray(planLike?.relatedManagers) ? planLike.relatedManagers : [])
      .map((item) => item?.department)
  );

  const buildRelatedManagersFromSections = (sections, existingManagers = []) =>
    normalizeSectionList(sections).map((department) => {
      const existing = (Array.isArray(existingManagers) ? existingManagers : []).find(
        (mgr) => String(mgr?.department || "").trim().toLowerCase() === department.toLowerCase()
      ) || {};
      return {
        department,
        contactName: existing.contactName || "",
        contactEmail: existing.contactEmail || "",
      };
    });

  const phaseKey = (form.phase || "").toLowerCase();
  const phaseStatusKey = (form.phaseStatus || "").toLowerCase();
  const isInOrAfterPart2 =
    Boolean(form.implementSubmittedAt)
    || ["implement", "review", "closure", "completed"].includes(phaseKey)
    || (phaseKey === "request" && phaseStatusKey === "approved");
  const part2ConcernedSections = useMemo(
    () => normalizeSectionList(form.customerFormMeta?.part2ConcernedSections),
    [form.customerFormMeta?.part2ConcernedSections]
  );
  const part2ConcernedSectionsTouched = Boolean(form.customerFormMeta?.part2ConcernedSectionsTouched);
  const routePlanRelatedSections = useMemo(
    () => getRelatedManagerSectionsFromPlan(routePlan),
    [routePlan.relatedManagers]
  );
  const selectedRelatedSections = useMemo(
    () => (isInOrAfterPart2
      ? ((part2ConcernedSectionsTouched || part2ConcernedSections.length > 0)
        ? part2ConcernedSections
        : (routePlanRelatedSections.length > 0 ? routePlanRelatedSections : normalizeSectionList(impactedUnits)))
      : normalizeSectionList(impactedUnits)),
    [impactedUnits, isInOrAfterPart2, part2ConcernedSections, part2ConcernedSectionsTouched, routePlanRelatedSections]
  );
  const normalizedPart4ClosureSignoff = useMemo(() => {
    const current = form.part4ClosureSignoff && typeof form.part4ClosureSignoff === "object"
      ? form.part4ClosureSignoff
      : {};
    const requester = current.requester && typeof current.requester === "object"
      ? current.requester
      : {};
    const fallbackRequesterName = String(form.requesterName || actorName || "").trim();
    const fallbackRequesterEmail = String(form.requesterEmail || actorEmail || "").trim().toLowerCase();

    return {
      ...current,
      requester: {
        ...requester,
        name: String(requester.name || "").trim() || fallbackRequesterName,
        email: String(requester.email || "").trim() || fallbackRequesterEmail,
        issueDate: String(requester.issueDate || "").trim() || today(),
        comment: requester.comment || "",
      },
    };
  }, [actorEmail, actorName, form.part4ClosureSignoff, form.requesterEmail, form.requesterName]);

  const payload = useMemo(() => {
    const implementedProcesses = (form.implementedProcessesText || "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    const relatedManagersFromSections = buildRelatedManagersFromSections(
      selectedRelatedSections,
      routePlan.relatedManagers
    );

    const routePlanPayload = {
      ...routePlan,
      site: form.siteName,
      requesterSection: form.requesterDepartment,
      // Source of truth: Part 1 selections before implement, Part 2 selections afterward.
      relatedManagers: relatedManagersFromSections,
    };

    return {
      docNo: form.docNo,
      revision: form.revision,
      parentRequestId: form.parentRequestId,
      requesterName: form.requesterName,
      requesterEmail: form.requesterEmail,
      requesterDepartment: form.requesterDepartment,
      issueDate: form.issueDate,
      modelName: form.modelName,
      customerName: form.customerName,
      partNo: form.partNo,
      controlItems,
      implementedProcesses,
      detailOfChange: form.detailOfChange,
      reasonOfChange: form.reasonOfChange,
      applyToOtherSites: form.applyToOtherSites,
      jnhkApproval: form.jnhkApproval,
      jnhkConditions,
      askForApprovedBeforeChange: askBeforeChange,
      planEffectiveDate: form.planEffectiveDate,
      implementedDate: form.implementedDate,
      implementBeforeApproved,
      reasonImplementBeforeApproved: form.reasonImplementBeforeApproved,
      urgencyType: form.urgencyType,
      specificImpact: form.specificImpact,
      changeClassification: form.changeClassification,
      trialBeforeChange: form.trialBeforeChange,
      trialPlanDate: form.trialPlanDate,
      expectedPermanentDate: form.expectedPermanentDate,
      requesterSectionRemark: form.requesterSectionRemark,
      requesterSectionCheckedBy: form.requesterSectionCheckedBy,
      requesterSectionCheckedAt: form.requesterSectionCheckedAt,
      monitorRequired: form.monitorRequired,
      siteName: form.siteName,
      controlRank: form.controlRank,
      customerApprovalRequired: form.customerApprovalRequired,
      impactedUnits,
      routePlan: routePlanPayload,
      attachments: (Array.isArray(attachments) ? attachments : []).map((attachment) => normalizeAttachmentRecord(attachment)),
      relatedDocuments: relatedDocuments
        .filter((item) => Object.values(item).some((value) => value))
        .map((item) => ({
          documentName: item.documentName,
          documentNumber: item.documentNumber,
          responsible: item.responsible,
          dueDate: item.dueDate,
        })),
      status: form.status,
      currentStep: form.currentStep,
      phase: form.phase,
      phaseStatus: form.phaseStatus,
      phaseStep: form.phaseStep,
      pendingReason: form.pendingReason,
      cancelReason: form.cancelReason,
      implementSubmittedAt: form.implementSubmittedAt,
      closureSubmittedAt: form.closureSubmittedAt,
      jnhkSubmittedAt: form.jnhkSubmittedAt,
      jnhkResultDate: form.jnhkResultDate,
      informCustomerRequired: form.informCustomerRequired,
      informCustomerRemark: form.informCustomerRemark,
      monitoringRequestRequired: form.monitoringRequestRequired,
      monitoringRequestDetail: form.monitoringRequestDetail,
      followupAuditRequired: form.followupAuditRequired,
      followupAuditDetail: form.followupAuditDetail,
      part32RequestFromRequester: form.part32RequestFromRequester,
      part32InformToJnhkDate: form.part32JnhkInformDate,
      part32JnhkInformDate: form.part32JnhkInformDate,
      part32GpcnApprovedResult: form.part32GpcnApprovedResult,
      part32JnhkRemark: form.part32JnhkRemark,
      closureTraceabilityDetail: form.closureTraceabilityDetail,
      closureDocumentsUpdatedDetail: form.closureDocumentsUpdatedDetail,
      closureCustomerApprovalResult: form.closureCustomerApprovalResult,
      closureCustomerApprovalDetail: form.closureCustomerApprovalDetail,
      closureMonitoringResultRequired: form.closureMonitoringResultRequired,
      closureMonitoringResultDetail: form.closureMonitoringResultDetail,
      closureFollowupAuditRequired: form.closureFollowupAuditRequired,
      closureFollowupAuditDetail: form.closureFollowupAuditDetail,
      customerFormVersion: form.customerFormVersion,
      customerFormMeta: form.customerFormMeta,
      part1ConcernedSections: form.part1ConcernedSections,
      part1ReviewRows: form.part1ReviewRows,
      part2ReviewRows: form.part2ReviewRows,
      part3SignoffMatrix: form.part3SignoffMatrix,
      part4ClosureSignoff: normalizedPart4ClosureSignoff,
      theme: form.theme,
      projectName: form.projectName,
      periodStart: form.periodStart,
      periodEnd: form.periodEnd,
      manHours: form.manHours,
      cost: form.cost,
      purpose: form.purpose,
      challenges: form.challenges,
      internalEvaluation: form.internalEvaluation && typeof form.internalEvaluation === "object" ? form.internalEvaluation : {},
      relatedDepartments: form.relatedDepartments,
      specialNotes: form.specialNotes,
    };
  }, [
    askBeforeChange,
    attachments,
    controlItems,
    form,
    impactedUnits,
    isInOrAfterPart2,
    implementBeforeApproved,
    jnhkConditions,
    part2ConcernedSections,
    relatedDocuments,
    routePlan,
    routePlanRelatedSections,
    selectedRelatedSections,
    normalizedPart4ClosureSignoff,
  ]);

  const handleFieldChange = (field) => (event) => {
    const target = event?.target;
    const value = target?.value ?? event;
    if (typeof window !== "undefined") {
      scrollRestoreRef.current = window.scrollY;
    }
    captureFocusRef(field, event);
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const updateCustomerMeta = (key, value) => {
    setForm((prev) => ({
      ...prev,
      customerFormMeta: {
        ...(prev.customerFormMeta || {}),
        [key]: value,
      },
    }));
  };

  const updatePart3Review = (field, value) => {
    setForm((prev) => ({
      ...prev,
      customerFormMeta: {
        ...(prev.customerFormMeta || {}),
        part3Review: {
          ...(prev.customerFormMeta?.part3Review || {
            qualityImpact: "PASS",
            qualityImpactReason: "",
            qualityImpactRemark: "",
            informChangeToCustomerRemark: "",
            requestDataAfterChangeRemark: "",
            requestFollowUpAuditRemark: "",
          }),
          [field]: value,
        },
      },
    }));
  };

  const updatePart2RequesterBlock = (role, field, value) => {
    setForm((prev) => {
      const block = prev.customerFormMeta?.part2RequesterBlock || {
        requesters: { name: "", date: "", comments: "" },
        chief: { name: "", email: "", date: "", comments: "" },
        // legacy key
        checked: { name: "", date: "", comments: "" },
        manager: { name: "", date: "", comments: "" },
        dgm: { name: "", date: "", comments: "" },
        jCoordinator: { name: "", date: "", comments: "" },
      };
      const roleData = block[role] || { name: "", date: "", comments: "" };
      return {
        ...prev,
        customerFormMeta: {
          ...(prev.customerFormMeta || {}),
          part2RequesterBlock: {
            ...block,
            [role]: { ...roleData, [field]: value },
          },
        },
      };
    });
  };

  const updatePart1RequesterBlock = (role, field, value) => {
    setForm((prev) => {
      const block = prev.customerFormMeta?.part1RequesterBlock || {
        requesters: { name: "", date: "", comments: "" },
        chief: { name: "", email: "", date: "", comments: "" },
        // legacy key
        checked: { name: "", date: "", comments: "" },
        manager: { name: "", date: "", comments: "" },
        dgm: { name: "", date: "", comments: "" },
        jCoordinator: { name: "", date: "", comments: "" },
      };
      const roleData = block[role] || { name: "", date: "", comments: "" };
      return {
        ...prev,
        customerFormMeta: {
          ...(prev.customerFormMeta || {}),
          part1RequesterBlock: {
            ...block,
            [role]: { ...roleData, [field]: value },
          },
        },
      };
    });
  };

  const applySelectedApprover = (part, roleKey, userEmail) => {
    const candidates = routeUsersByRole?.[roleKey] || [];
    const user = candidates.find(
      (u) => (u.email || "").toLowerCase() === (userEmail || "").toLowerCase()
    );
    if (!user) return;

    const updateBlock = part === "part2" ? updatePart2RequesterBlock : updatePart1RequesterBlock;
    updateBlock(roleKey, "name", user.name || "");
    updateBlock(roleKey, "email", user.email || "");

    if (roleKey === "chief") {
      updateRoutePlanContact("chief", "name", user.name || "");
      updateRoutePlanContact("chief", "email", user.email || "");
      updateRoutePlanContact("chief", "department", user.department || "");

      // keep multi-assignees list in sync (index 0)
      setRoutePlan((prev) => {
        const list = Array.isArray(prev.chiefApprovers) ? [...prev.chiefApprovers] : [];
        while (list.length < 1) list.push({ name: "", email: "", department: "", date: "", comments: "" });
        list[0] = { ...(list[0] || {}), name: user.name || "", email: user.email || "", department: user.department || "" };
        return { ...prev, chiefApprovers: list };
      });
    } else if (roleKey === "manager") {
      updateRoutePlanContact("requestManager", "name", user.name || "");
      updateRoutePlanContact("requestManager", "email", user.email || "");
      updateRoutePlanContact("requestManager", "department", user.department || "");

      // keep multi-assignees list in sync (index 0)
      setRoutePlan((prev) => {
        const list = Array.isArray(prev.requestManagerApprovers) ? [...prev.requestManagerApprovers] : [];
        while (list.length < 1) list.push({ name: "", email: "", department: "", date: "", comments: "" });
        list[0] = { ...(list[0] || {}), name: user.name || "", email: user.email || "", department: user.department || "" };
        return { ...prev, requestManagerApprovers: list };
      });
    } else if (roleKey === "dgm") {
      updateRoutePlanContact("dgm", "name", user.name || "");
      updateRoutePlanContact("dgm", "email", user.email || "");
      updateRoutePlanContact("dgm", "department", user.department || "");
    } else if (roleKey === "jCoordinator") {
      updateRoutePlanContact("jCoordinator", "name", user.name || "");
      updateRoutePlanContact("jCoordinator", "email", user.email || "");
      updateRoutePlanContact("jCoordinator", "department", user.department || "");
    }
  };

  const updateReviewRow = (fieldKey, index, key, value) => {
    setForm((prev) => {
      const current = Array.isArray(prev[fieldKey]) ? [...prev[fieldKey]] : [];
      while (current.length <= index) current.push({ ...DEFAULT_REVIEW_ROW });
      current[index] = { ...(current[index] || {}), [key]: value };
      return { ...prev, [fieldKey]: current };
    });
  };

  const updateSignoffGroup = (fieldKey, groupKey, key, value) => {
    if (fieldKey === "part4ClosureSignoff") {
      const currentFieldValue =
        part4SignoffDraftRef.current && typeof part4SignoffDraftRef.current === "object"
          ? part4SignoffDraftRef.current
          : {};
      const nextFieldValue = {
        ...currentFieldValue,
        [groupKey]: {
          ...(currentFieldValue[groupKey] || {}),
          [key]: value,
        },
      };
      part4SignoffDraftRef.current = nextFieldValue;
      setForm((prev) => ({
        ...prev,
        [fieldKey]: {
          ...(prev[fieldKey] || {}),
          [groupKey]: {
            ...((prev[fieldKey] || {})[groupKey] || {}),
            [key]: value,
          },
        },
      }));
      return;
    }
    setForm((prev) => {
      const nextFieldValue = {
        ...(prev[fieldKey] || {}),
        [groupKey]: {
          ...((prev[fieldKey] || {})[groupKey] || {}),
          [key]: value,
        },
      };
      return {
        ...prev,
        [fieldKey]: nextFieldValue,
      };
    });
  };

  const persistPart4SignoffDraft = async (nextSignoff = null) => {
    if (!form.id || canRequesterActions || !isPart4ApproverAction) {
      return true;
    }
    const signoffPayload = nextSignoff && typeof nextSignoff === "object"
      ? nextSignoff
      : (
        part4SignoffDraftRef.current && typeof part4SignoffDraftRef.current === "object"
          ? part4SignoffDraftRef.current
          : (form.part4ClosureSignoff && typeof form.part4ClosureSignoff === "object" ? form.part4ClosureSignoff : {})
      );
    const nextSnapshot = JSON.stringify(signoffPayload);
    if (nextSnapshot === part4SignoffPersistedRef.current) {
      return true;
    }
    try {
      const response = await internalChangeApi.update(form.id, {
        part4ClosureSignoff: signoffPayload,
      });
      const persistedSignoff = response?.item?.part4ClosureSignoff && typeof response.item.part4ClosureSignoff === "object"
        ? response.item.part4ClosureSignoff
        : signoffPayload;
      part4SignoffPersistedRef.current = JSON.stringify(persistedSignoff);
      part4SignoffDraftRef.current = persistedSignoff;
      return true;
    } catch (error) {
      toast({
        title: "Unable to save approver comments",
        description: formatApiErrorDescription(error),
        status: "error",
      });
      return false;
    }
  };

  useEffect(() => {
    if (!form.id || canRequesterActions || !isPart4ApproverAction) {
      return undefined;
    }
    const currentSignoff = form.part4ClosureSignoff && typeof form.part4ClosureSignoff === "object"
      ? form.part4ClosureSignoff
      : {};
    const nextSnapshot = JSON.stringify(currentSignoff);
    if (nextSnapshot === part4SignoffPersistedRef.current) {
      return undefined;
    }
    if (part4SignoffSaveTimerRef.current) {
      clearTimeout(part4SignoffSaveTimerRef.current);
    }
    part4SignoffSaveTimerRef.current = setTimeout(() => {
      void persistPart4SignoffDraft(currentSignoff);
    }, 300);
    return () => {
      if (part4SignoffSaveTimerRef.current) {
        clearTimeout(part4SignoffSaveTimerRef.current);
        part4SignoffSaveTimerRef.current = null;
      }
    };
  }, [
    canRequesterActions,
    form.id,
    isPart4ApproverAction,
    form.part4ClosureSignoff,
  ]);

  useEffect(() => {
    part4SignoffDraftRef.current =
      form.part4ClosureSignoff && typeof form.part4ClosureSignoff === "object"
        ? form.part4ClosureSignoff
        : {};
  }, [form.part4ClosureSignoff]);

  const handleFormKeyDown = (event) => {
    if (event.key !== "Enter") return;
    const target = event.target;
    const tagName = target?.tagName?.toLowerCase();
    if (tagName === "textarea") return;
    if (tagName === "input" || tagName === "select") {
      event.preventDefault();
    }
  };

  useEffect(() => {
    let mounted = true;
    const loadRouteUsers = async () => {
      try {
        const response = await internalChangeApi.listRouteUsers();
        if (!mounted) return;
        setRouteUsers(Array.isArray(response.users) ? response.users : []);
      } catch {
        // silent (routing can still be typed manually)
      }
    };
    loadRouteUsers();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    const loadMyFlowAccess = async () => {
      try {
        const rows = await fetchMyFlowAccess();
        if (!mounted) return;
        const rule = (Array.isArray(rows) ? rows : []).find((item) => item?.flowKey === "internal-change");
        setInternalChangeResponsibility(rule?.responsibility || "");
      } catch {
        if (!mounted) return;
        setInternalChangeResponsibility("");
      }
    };
    loadMyFlowAccess();
    return () => {
      mounted = false;
    };
  }, []);

  const updateRoutePlanContact = (contactKey, field, value) => {
    setRoutePlan((prev) => ({
      ...prev,
      [contactKey]: {
        ...prev[contactKey],
        [field]: value,
      },
    }));
  };

  const handleRelatedSectionsChange = (values) => {
    const nextValues = normalizeSectionList(values);
    setForm((prev) => ({ ...prev, part1ConcernedSections: nextValues }));
    if (!isInOrAfterPart2) {
      setRoutePlan((prev) => ({
        ...prev,
        relatedManagers: buildRelatedManagersFromSections(nextValues, prev.relatedManagers),
      }));
    }
  };

  const handlePart2RelatedSectionsChange = (values) => {
    const nextValues = normalizeSectionList(values);
    updateCustomerMeta("part2ConcernedSections", nextValues);
    updateCustomerMeta("part2ConcernedSectionsTouched", true);
    setRoutePlan((prev) => ({
      ...prev,
      relatedManagers: buildRelatedManagersFromSections(nextValues, prev.relatedManagers),
    }));
  };

  const updateRelatedManager = (department, field, value) => {
    setRoutePlan((prev) => ({
      ...prev,
      relatedManagers: prev.relatedManagers.map((mgr) =>
        mgr.department === department ? { ...mgr, [field]: value } : mgr
      ),
    }));
  };

  const updateDocumentRow = (index, field, value) => {
    setRelatedDocuments((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
  };

  const addDocumentRow = () => {
    setRelatedDocuments((prev) => [...prev, emptyDocument]);
  };

  const removeDocumentRow = (index) => {
    setRelatedDocuments((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleAttachmentUpload = async (event, options = {}) => {
    const normalizedOptions = typeof options === "string"
      ? { sectionKey: options }
      : (options && typeof options === "object" ? options : {});
    const sectionKey = normalizedOptions.sectionKey || "";
    const canUpload = normalizedOptions.canUpload ?? canEditWorkflowAttachments;
    const files = Array.from(event?.target?.files || []);
    if (files.length === 0) return;
    if (!canUpload) {
      toast({
        title: "Unable to attach file",
        description: "Your current role cannot add attachments at this step.",
        status: "warning",
      });
      if (event?.target) {
        event.target.value = "";
      }
      return;
    }
    try {
      const uploads = await Promise.all(
        files.map(async (file) => {
          const { filePath, fileName, fileType } = await uploadApi.uploadFile(file, {
            maxWidth: 1600,
            maxHeight: 1600,
          });
          return normalizeAttachmentRecord({
            fileName: fileName || file.name,
            fileType: fileType || file.type || "application/octet-stream",
            filePath,
          });
        })
      );
      const nextAttachments = [...attachments, ...uploads].map((attachment) => normalizeAttachmentRecord(attachment));
      const currentCustomerFormMeta = form.customerFormMeta && typeof form.customerFormMeta === "object"
        ? form.customerFormMeta
        : {};
      const currentPart4AttachmentSections = currentCustomerFormMeta.part4AttachmentSections
        && typeof currentCustomerFormMeta.part4AttachmentSections === "object"
        ? currentCustomerFormMeta.part4AttachmentSections
        : {};
      const uploadedSectionEntries = sectionKey
        ? Object.fromEntries(
          uploads
            .filter((item) => item?.filePath)
            .map((item) => [item.filePath, sectionKey])
        )
        : {};
      const hasSectionEntries = Object.keys(uploadedSectionEntries).length > 0;
      const nextCustomerFormMeta = hasSectionEntries
        ? {
          ...currentCustomerFormMeta,
          part4AttachmentSections: {
            ...currentPart4AttachmentSections,
            ...uploadedSectionEntries,
          },
        }
        : currentCustomerFormMeta;
      setAttachments(nextAttachments);
      if (hasSectionEntries) {
        setForm((prev) => ({
          ...prev,
          customerFormMeta: {
            ...(prev.customerFormMeta && typeof prev.customerFormMeta === "object" ? prev.customerFormMeta : {}),
            part4AttachmentSections: {
              ...(
                prev.customerFormMeta?.part4AttachmentSections
                && typeof prev.customerFormMeta.part4AttachmentSections === "object"
                  ? prev.customerFormMeta.part4AttachmentSections
                  : {}
              ),
              ...uploadedSectionEntries,
            },
          },
        }));
      }
      if (form.id) {
        await internalChangeApi.update(form.id, {
          ...payload,
          attachments: nextAttachments,
          customerFormMeta: hasSectionEntries ? nextCustomerFormMeta : payload.customerFormMeta,
        });
      }
      toast({
        title: `${uploads.length} attachment${uploads.length > 1 ? "s" : ""} added`,
        status: "success",
      });
    } catch (error) {
      toast({
        title: "Unable to attach file",
        description: formatApiErrorDescription(error),
        status: "error",
      });
    } finally {
      if (event?.target) {
        event.target.value = "";
      }
    }
  };

  const removeAttachment = async (index) => {
    const nextAttachments = attachments
      .filter((_, idx) => idx !== index)
      .map((attachment) => normalizeAttachmentRecord(attachment));
    const removedAttachment = attachments[index];
    const removedFilePath = removedAttachment?.filePath || "";
    const currentCustomerFormMeta = form.customerFormMeta && typeof form.customerFormMeta === "object"
      ? form.customerFormMeta
      : {};
    const currentPart4AttachmentSections = currentCustomerFormMeta.part4AttachmentSections
      && typeof currentCustomerFormMeta.part4AttachmentSections === "object"
      ? currentCustomerFormMeta.part4AttachmentSections
      : {};
    const nextPart4AttachmentSections = { ...currentPart4AttachmentSections };
    let customerMetaChanged = false;
    if (removedFilePath && nextPart4AttachmentSections[removedFilePath]) {
      delete nextPart4AttachmentSections[removedFilePath];
      customerMetaChanged = true;
    }
    const nextCustomerFormMeta = customerMetaChanged
      ? {
        ...currentCustomerFormMeta,
        part4AttachmentSections: nextPart4AttachmentSections,
      }
      : currentCustomerFormMeta;

    setAttachments(nextAttachments);
    if (customerMetaChanged) {
      setForm((prev) => ({
        ...prev,
        customerFormMeta: {
          ...(prev.customerFormMeta && typeof prev.customerFormMeta === "object" ? prev.customerFormMeta : {}),
          part4AttachmentSections: nextPart4AttachmentSections,
        },
      }));
    }

    if (!form.id) return;

    try {
      await internalChangeApi.update(form.id, {
        ...payload,
        attachments: nextAttachments,
        customerFormMeta: customerMetaChanged ? nextCustomerFormMeta : payload.customerFormMeta,
      });
    } catch (error) {
      toast({
        title: "Unable to remove attachment",
        description: formatApiErrorDescription(error),
        status: "error",
      });
    }
  };

  const scrollToTop = () => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const scrollToPart = (ref) => {
    ref?.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  };

  const saveDraft = async (options = {}) => {
    const {
      silentSuccess = false,
      successTitle = "Draft saved",
      errorTitle = "Unable to save draft",
    } = options;
    setSaving(true);
    try {
      let item;
      if (form.id) {
        const response = await internalChangeApi.update(form.id, payload);
        item = response.item;
      } else {
        const response = await internalChangeApi.create(payload);
        item = response.item;
      }
      syncFromResponse(item);
      if (!silentSuccess) {
        toast({
          title: successTitle,
          status: "success",
        });
      }
      return item;
    } catch (error) {
      toast({
        title: errorTitle,
        description: formatApiErrorDescription(error),
        status: "error",
      });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const validateRouteContacts = () => true; // Section removed from customer form; routing may be set elsewhere

  const hasText = (value) => String(value ?? "").trim().length > 0;

  const normalizeKey = (value) =>
    String(value || "")
      .trim()
      .toLowerCase()
      // Accept variants like "MFG2", "MFG 2", "MFG-2", "MFG_2"
      .replace(/[\s#_-]+/g, "");
  const requesterDirectoryDepartment = useMemo(() => {
    const requesterEmail = (form.requesterEmail || "").trim().toLowerCase();
    if (!requesterEmail) return "";
    const matchedUser = (Array.isArray(routeUsers) ? routeUsers : []).find(
      (user) => (user?.email || "").trim().toLowerCase() === requesterEmail
    );
    return String(matchedUser?.department || "").trim();
  }, [form.requesterEmail, routeUsers]);
  const requesterProfileDepartment = useMemo(
    () => pickFirstFilledText(
      canRequesterActions ? actorUser?.department : "",
      requesterDirectoryDepartment
    ),
    [actorUser, canRequesterActions, requesterDirectoryDepartment]
  );
  useEffect(() => {
    if (!requesterProfileDepartment) return;
    setForm((prev) => {
      if (String(prev.requesterDepartment || "").trim()) {
        return prev;
      }
      return {
        ...prev,
        requesterDepartment: requesterProfileDepartment,
      };
    });
  }, [requesterProfileDepartment]);
  const requesterDeptKey = useMemo(() => {
    const fromRequesterProfile = normalizeKey(requesterProfileDepartment);
    if (fromRequesterProfile) return fromRequesterProfile;
    const fromRequester = normalizeKey(form.requesterDepartment);
    if (fromRequester) return fromRequester;
    const fromRoutePlan = normalizeKey(routePlan.requesterSection);
    if (fromRoutePlan) return fromRoutePlan;
    // Backward compatibility for old records where requesterDepartment was not persisted.
    const firstSelected = Array.isArray(form.part1ConcernedSections) ? form.part1ConcernedSections[0] : "";
    return normalizeKey(firstSelected);
  }, [form.part1ConcernedSections, form.requesterDepartment, requesterProfileDepartment, routePlan.requesterSection]);
  const routeUsersByRole = useMemo(() => {
    const users = Array.isArray(routeUsers) ? routeUsers : [];
    const matchesDept = (u) => {
      if (!requesterDeptKey) return true;
      const deptKey = normalizeKey(u.department);
      return deptKey && deptKey === requesterDeptKey;
    };
    const byPosition = (needle, strictDept = false) => {
      const eligible = users.filter((u) => String(u.position || "").toUpperCase().includes(needle));
      if (!requesterDeptKey) return eligible;
      const deptEligible = eligible.filter(matchesDept);
      if (strictDept) return deptEligible;
      if (deptEligible.length > 0) return deptEligible;
      // non-strict: fallback to other departments when no match
      return eligible;
    };

    return {
      // strict for Chief & Manager: must match requester section department
      chief: byPosition("CHIEF", true),
      manager: byPosition("MANAGER", true),
      // keep existing behavior for others (dept-first with fallback)
      dgm: (() => {
        const eligible = users.filter((u) => {
          const pos = String(u.position || "").toUpperCase();
          return pos.includes("DGM") || pos.includes("DEPUTY GENERAL MANAGER");
        });
        if (!requesterDeptKey) return eligible;
        const deptEligible = eligible.filter(matchesDept);
        return deptEligible.length > 0 ? deptEligible : eligible;
      })(),
      jCoordinator: byPosition("COORDINATOR", false),
    };
  }, [routeUsers, requesterDeptKey]);

  const routeUsersByDepartment = useMemo(() => {
    const users = Array.isArray(routeUsers) ? routeUsers : [];
    const groups = {};
    for (const u of users) {
      const key = normalizeKey(u.department);
      if (!key) continue;
      if (!groups[key]) groups[key] = [];
      groups[key].push(u);
    }
    // stable sort by name for each group
    for (const key of Object.keys(groups)) {
      groups[key].sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
    }
    return groups;
  }, [routeUsers]);

  const relatedAcknowledgeUsersByEmail = useMemo(
    () => new Map(
      (Array.isArray(routeUsers) ? routeUsers : [])
        .filter((user) => (user?.email || "").trim())
        .map((user) => [(user.email || "").trim().toLowerCase(), user])
    ),
    [routeUsers]
  );

  const formatRelatedAcknowledgeActedAt = (value) => {
    if (!value) return "";
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return "";
    return parsed.toLocaleString(undefined, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Bangkok",
    });
  };

  const normalizeRelatedAcknowledgeItem = (item = {}) => {
    const emailKey = (item.email || "").trim().toLowerCase();
    const matchedUser = relatedAcknowledgeUsersByEmail.get(emailKey);
    return {
      id: item.id,
      name: matchedUser?.name || item.name || item.email || "Related manager",
      department: matchedUser?.department || item.department || "",
      email: item.email || "",
      comment: String(item.comment || "").trim(),
      actedAt: item.actedAt || "",
      actedAtLabel: formatRelatedAcknowledgeActedAt(item.actedAt),
    };
  };

  const sortRelatedAcknowledgeItems = (items) => (
    items.slice().sort((left, right) => {
      const leftTime = left.actedAt ? new Date(left.actedAt).getTime() : 0;
      const rightTime = right.actedAt ? new Date(right.actedAt).getTime() : 0;
      return rightTime - leftTime;
    })
  );

  const relatedAcknowledgeComments = useMemo(() => {
    const approvals = Array.isArray(recordApprovals) ? recordApprovals : [];
    return sortRelatedAcknowledgeItems(
      approvals
        .filter((approval) => approval?.stepKey === "related_manager_review" && approval?.status === "approved")
        .map((approval) => normalizeRelatedAcknowledgeItem({
          id: approval.id,
          email: approval?.assigneeEmail || "",
          comment: approval?.comment || "",
          actedAt: approval?.actedAt || "",
        }))
    );
  }, [recordApprovals, relatedAcknowledgeUsersByEmail]);

  const part1RelatedAcknowledgeHistory = useMemo(() => {
    const items = Array.isArray(form?.customerFormMeta?.part1RelatedAcknowledgeHistory)
      ? form.customerFormMeta.part1RelatedAcknowledgeHistory
      : [];
    return sortRelatedAcknowledgeItems(
      items
        .filter((item) => item && typeof item === "object")
        .map((item) => normalizeRelatedAcknowledgeItem(item))
    );
  }, [form?.customerFormMeta?.part1RelatedAcknowledgeHistory, relatedAcknowledgeUsersByEmail]);

  const relatedAcknowledgeByPart = useMemo(() => {
    if (form?.implementSubmittedAt) {
      return {
        part1: part1RelatedAcknowledgeHistory,
        part2: relatedAcknowledgeComments,
      };
    }
    return {
      part1: part1RelatedAcknowledgeHistory.length > 0 ? part1RelatedAcknowledgeHistory : relatedAcknowledgeComments,
      part2: [],
    };
  }, [form?.implementSubmittedAt, part1RelatedAcknowledgeHistory, relatedAcknowledgeComments]);

  const getUsersForSection = (sectionKey) => {
    const key = normalizeKey(sectionKey);
    if (!key) return [];
    const direct = routeUsersByDepartment[key] || [];
    if (direct.length > 0) return direct;
    // fallback: try to match by prefix (e.g., MFG1 vs MFG#1 vs MFG 1)
    const users = Array.isArray(routeUsers) ? routeUsers : [];
    return users.filter((u) => normalizeKey(u.department).includes(key) || key.includes(normalizeKey(u.department)));
  };

  useEffect(() => {
    if (!form?.id) return;
    const phase = (form.phase || "").toLowerCase();
    const phaseStatus = (form.phaseStatus || "").toLowerCase();
    const inPart2 = phase === "implement" || (phase === "request" && phaseStatus === "approved");
    if (!inPart2) return;

    // Auto-carry approver selections from Part 1 to Part 2 (first time only)
    const p1 = form.customerFormMeta?.part1RequesterBlock || {};
    const p2 = form.customerFormMeta?.part2RequesterBlock || {};
    const roles = ["requesters", "chief", "manager", "dgm", "jCoordinator"];
    const shouldCopy = roles.some((r) => !hasText(p2?.[r]?.name) && hasText(p1?.[r]?.name));
    if (!shouldCopy) return;
    roles.forEach((r) => {
      if (!hasText(p2?.[r]?.name) && hasText(p1?.[r]?.name)) {
        updatePart2RequesterBlock(r, "name", p1?.[r]?.name || "");
        if (hasText(p1?.[r]?.email)) updatePart2RequesterBlock(r, "email", p1?.[r]?.email || "");
        if (hasText(p1?.[r]?.date) && !hasText(p2?.[r]?.date)) updatePart2RequesterBlock(r, "date", p1?.[r]?.date || "");
      }
    });
  }, [form.id, form.phase, form.phaseStatus]);

  useEffect(() => {
    if (!isInOrAfterPart2) return;
    if (part2ConcernedSectionsTouched) return;
    if (part2ConcernedSections.length > 0) return;

    const fallbackSections = routePlanRelatedSections.length > 0
      ? routePlanRelatedSections
      : normalizeSectionList(form.part1ConcernedSections);
    if (fallbackSections.length === 0) return;

    updateCustomerMeta("part2ConcernedSections", fallbackSections);
    setRoutePlan((prev) => ({
      ...prev,
      relatedManagers: buildRelatedManagersFromSections(fallbackSections, prev.relatedManagers),
    }));
  }, [
    form.part1ConcernedSections,
    isInOrAfterPart2,
    part2ConcernedSections.length,
    part2ConcernedSectionsTouched,
    routePlanRelatedSections,
  ]);

  const validatePart32Required = () => {
    const missing = [];
    if (!["yes", "no"].includes(form.part32RequestFromRequester)) {
      missing.push("Request from requester (Yes/No)");
    }
    if (form.part32RequestFromRequester === "yes" && !hasText(form.part32JnhkInformDate)) {
      missing.push("JNHK inform Date");
    }
    if (form.jnhkApproval === "need") {
      if (!hasText(form.part32JnhkInformDate)) {
        missing.push("JNHK inform Date");
      }
      if (!["approved", "conditional", "rejected"].includes(form.part32GpcnApprovedResult)) {
        missing.push("JNHK G-PCN approved result");
      }
      if (["conditional", "rejected"].includes(form.part32GpcnApprovedResult) && !hasText(form.part32JnhkRemark)) {
        missing.push("Optional instruction/remark from JNHK");
      }
    }
    if (missing.length > 0) {
      toast({
        title: "Missing required Part 3.2 fields",
        description: missing.join(", "),
        status: "warning",
      });
      setTimeout(() => scrollToPart(part3Ref), 100);
      return false;
    }
    return true;
  };

  const validatePart4Required = () => {
    const missing = [];
    const routingValue = String(form.part4ClosureSignoff?.cqeRouting?.reviewRequired || "").trim().toLowerCase();
    if (!hasText(normalizedPart4ClosureSignoff?.requester?.name)) {
      missing.push("Part 4 requester sign-off");
    }
    if (!hasText(form.closureTraceabilityDetail)) {
      missing.push("4.1 Changes implement date for traceability + detail");
    }
    if (!hasText(form.closureDocumentsUpdatedDetail)) {
      missing.push("4.2 Documents updated + details");
    }
    if (form.informCustomerRequired === "yes") {
      if (!["yes", "no"].includes(form.closureCustomerApprovalResult)) {
        missing.push("4.3 Customer approval result (ref 3.1.2)");
      }
      if (!hasText(form.closureCustomerApprovalDetail)) {
        missing.push("4.3 Customer approval details");
      }
    }
    if (form.monitoringRequestRequired === "yes") {
      if (!["yes", "no"].includes(form.closureMonitoringResultRequired)) {
        missing.push("4.4 Monitoring data result after change (ref 3.1.3)");
      }
      if (!hasText(form.closureMonitoringResultDetail)) {
        missing.push("4.4 Monitoring data result details");
      }
    }
    if (form.followupAuditRequired === "yes") {
      if (!["yes", "no"].includes(form.closureFollowupAuditRequired)) {
        missing.push("4.5 Follow-up/audit result (ref 3.1.4)");
      }
      if (!hasText(form.closureFollowupAuditDetail)) {
        missing.push("4.5 Follow-up/audit details");
      }
    }
    if (!["yes", "no"].includes(routingValue)) {
      missing.push("Need CQE/DEV approval?");
    }
    if (missing.length > 0) {
      toast({
        title: "Missing required Part 4 fields",
        description: missing.join(", "),
        status: "warning",
      });
      setTimeout(() => scrollToPart(part4Ref), 100);
      return false;
    }
    return true;
  };

  const submitRequest = async () => {
    const missingPart1 = [];
    if (!form.urgencyType) missingPart1.push("Urgency");
    if (!form.specificImpact) missingPart1.push("Specific impact");
    if (!form.changeClassification) missingPart1.push("Change classification");
    if (missingPart1.length > 0) {
      toast({
        title: "Missing required Part 1 fields",
        description: missingPart1.join(", "),
        status: "warning",
      });
      setActivePart(1);
      setStep(3);
      return;
    }
    if (!validateRouteContacts(["chief", "requestManager", "dgm", "jCoordinator"])) {
      return;
    }
    setSubmitting(true);
    try {
      // Persist current Part 1 values first and use the saved id for first-time submits.
      const savedItem = await saveDraft({
        silentSuccess: true,
        errorTitle: "Unable to save request before submit",
      });
      if (!savedItem) {
        return;
      }
      const requestId = savedItem.id ?? form.id;
      if (!requestId) {
        return;
      }
      const response = await internalChangeApi.submit(requestId);
      syncFromResponse(response.item);
      toast({
        title: "Request submitted",
        description: "The request has been sent to the next approval step.",
        status: "success",
      });
    } catch (error) {
      toast({
        title: "Unable to submit request",
        description: error?.message ?? "Please try again.",
        status: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const submitImplementPhase = async () => {
    if (!form.id) {
      toast({
        title: "Please save draft first",
        status: "warning",
      });
      return;
    }
    setPhaseSubmitting(true);
    try {
      // Persist latest edits (especially expectation date) before advancing phase
      const ok = await saveDraft();
      if (!ok) {
        setPhaseSubmitting(false);
        return;
      }
      if (!validateRouteContacts(["chief", "requestManager", "dgm", "jCoordinator"])) {
        setPhaseSubmitting(false);
        return;
      }
      const response = await internalChangeApi.submitImplementPhase(form.id, {
        actorRole,
        actorEmail,
      });
      syncFromResponse(response.item);
      toast({
        title: "Part 2 submitted",
        description: "Implement request change has been submitted.",
        status: "success",
      });
    } catch (error) {
      toast({
        title: "Unable to submit Part 2",
        description: error?.message ?? "Please try again.",
        status: "error",
      });
    } finally {
      setPhaseSubmitting(false);
    }
  };

  const submitReviewRouting = async () => {
    if (!form.id) {
      toast({
        title: "Please save draft first",
        status: "warning",
      });
      return;
    }
    if (!["need", "no_need"].includes(String(form.jnhkApproval || "").trim().toLowerCase())) {
      toast({
        title: "Please select Need JNHK approval",
        status: "warning",
      });
      setTimeout(() => scrollToPart(part3Ref), 100);
      return;
    }
    setPhaseSubmitting(true);
    try {
      const ok = await saveDraft({ silentSuccess: true, errorTitle: "Unable to save review routing" });
      if (!ok) {
        setPhaseSubmitting(false);
        return;
      }
      const response = await internalChangeApi.submitReviewRouting(form.id, {
        actorRole,
        actorEmail,
      });
      syncFromResponse(response.item);
      const nextStep = String(response.item?.currentStep || response.item?.phaseStep || "").trim().toLowerCase();
      const movedToPart4 =
        nextStep === "review_complete" || String(response.item?.phaseStatus || "").trim().toLowerCase() === "approved";
      toast({
        title: "Part 3 routing submitted",
        description: movedToPart4
          ? "Routing completed. The request is ready for Part 4."
          : "Routing completed. The request has moved to the next review step.",
        status: "success",
      });
    } catch (error) {
      toast({
        title: "Unable to submit Part 3 routing",
        description: error?.message ?? "Please try again.",
        status: "error",
      });
    } finally {
      setPhaseSubmitting(false);
    }
  };

  const submitClosurePhase = async () => {
    if (!form.id) {
      toast({
        title: "Please save draft first",
        status: "warning",
      });
      return;
    }
    setPhaseSubmitting(true);
    try {
      const ok = await saveDraft({ silentSuccess: true, errorTitle: "Unable to save Part 4 changes" });
      if (!ok) {
        setPhaseSubmitting(false);
        return;
      }
      if (!validatePart32Required()) {
        setPhaseSubmitting(false);
        return;
      }
      if (!validatePart4Required()) {
        setPhaseSubmitting(false);
        return;
      }
      const response = await internalChangeApi.submitClosurePhase(form.id, {
        actorRole,
        actorEmail,
      });
      syncFromResponse(response.item);
      toast({
        title: "Part 4 submitted",
        description: "Result form has been submitted.",
        status: "success",
      });
    } catch (error) {
      toast({
        title: "Unable to submit Part 4",
        description: formatApiErrorDescription(error),
        status: "error",
      });
    } finally {
      setPhaseSubmitting(false);
    }
  };

  const cancelPcnRequest = async () => {
    if (!form.id) {
      toast({
        title: "Please save draft first",
        status: "warning",
      });
      return;
    }
    const reason = window.prompt("Please provide reason for cancellation:");
    if (!reason || !reason.trim()) {
      return;
    }
    setPhaseSubmitting(true);
    try {
      const response = await internalChangeApi.cancelRequest(form.id, reason.trim(), {
        actorRole,
        actorEmail,
      });
      syncFromResponse(response.item);
      toast({
        title: "Request cancelled",
        status: "success",
      });
    } catch (error) {
      toast({
        title: "Unable to cancel request",
        description: error?.message ?? "Please try again.",
        status: "error",
      });
    } finally {
      setPhaseSubmitting(false);
    }
  };

  const part1Props = {
    form, setForm, routePlan, setRoutePlan,
    controlItems, setControlItems,
    jnhkConditions, setJnhkConditions,
    askBeforeChange, setAskBeforeChange,
    implementBeforeApproved, setImplementBeforeApproved,
    impactedUnits, setImpactedUnits,
    routeUsers, routeUsersByRole,
    attachments, handleAttachmentUpload, removeAttachment,
    canEditAttachments: canEditRequesterAttachments,
    captureFocusRef, handleFieldChange, updateCustomerMeta,
    updatePart1RequesterBlock, applySelectedApprover,
    handleRelatedSectionsChange,
    updateRoutePlanContact,
    canRequesterActions,
    actorEmail,
    relatedAcknowledgeComments: relatedAcknowledgeByPart.part1,
  };

  const part2Props = {
    form, setForm,
    routePlan, setRoutePlan,
    routeUsers, routeUsersByRole,
    canRequesterActions, phaseSubmitting,
    submitImplementPhase,
    handleAttachmentUpload,
    canEditAttachments: canEditRequesterAttachments,
    captureFocusRef, updateCustomerMeta,
    updatePart2RequesterBlock, applySelectedApprover,
    part2ConcernedSections,
    handlePart2RelatedSectionsChange,
    actorEmail,
    relatedAcknowledgeComments: relatedAcknowledgeByPart.part2,
  };

  const currentWorkflowStep = (form.currentStep || form.phaseStep || "").toLowerCase();
  const canSubmitPart1Request = !form.id || form.status === "draft";
  const showPart32 = useMemo(() => {
    const phase = (form.phase || "").toLowerCase();
    const phaseStatus = (form.phaseStatus || "").toLowerCase();
    const actorCanInitiatePart32 =
      isAdmin || actorWorkflowRoles.has("pcn_coordinator");
    const jnhkMatrix = form.part3SignoffMatrix?.jnhk || {};
    const part32HasStarted =
      !!form.jnhkSubmittedAt ||
      !!form.jnhkResultDate ||
      hasText(form.part32InformToJnhkDate) ||
      hasText(form.part32JnhkInformDate) ||
      hasText(form.part32GpcnApprovedResult) ||
      hasText(form.part32JnhkRemark) ||
      hasText(jnhkMatrix.pcnCoordinatorName) ||
      hasText(jnhkMatrix.pcnCoordinatorDate) ||
      hasText(jnhkMatrix.ppdMgr) ||
      hasText(jnhkMatrix.engMgr) ||
      hasText(jnhkMatrix.komaMfgMgr) ||
      hasText(jnhkMatrix.komaPeMgr) ||
      hasText(jnhkMatrix.cqeMgr) ||
      hasText(jnhkMatrix.qaDirectorSign) ||
      hasText(jnhkMatrix.qaDirectorDecision) ||
      hasText(jnhkMatrix.remark);

    if (phase === "closure" || phase === "completed") return true;
    if (phase === "review" && phaseStatus === "approved") return true;
    if (part32HasStarted) return true;
    if (currentWorkflowStep === "jnhk_liaison") return actorCanInitiatePart32;
    return [
      "customer_approval",
      "review_complete",
      "jnhk_submitted",
      "jnhk_result_recorded",
    ].includes(currentWorkflowStep);
  }, [
    actorWorkflowRoles,
    currentWorkflowStep,
    form.jnhkResultDate,
    form.jnhkSubmittedAt,
    form.part32GpcnApprovedResult,
    form.part32InformToJnhkDate,
    form.part32JnhkInformDate,
    form.part32JnhkRemark,
    form.part3SignoffMatrix,
    form.phase,
    form.phaseStatus,
    isAdmin,
  ]);

  const part3Props = {
    form, setForm,
    phaseSubmitting,
    canRequesterActions,
    captureFocusRef, handleFieldChange,
    updatePart3Review, updateSignoffGroup,
    cancelPcnRequest,
    attachments,
    removeAttachment,
    handleAttachmentUpload,
    canEditAttachments: canEditWorkflowAttachments,
    actorName,
    actorEmail,
    routeUsers,
    actionableApprovalStepKey: actionableApprovalForActor?.stepKey || "",
    showPart32,
  };

  const part4Props = {
    form,
    setForm,
    routePlan,
    routeUsers,
    routeUsersByRole,
    attachments,
    removeAttachment,
    canRequesterActions, phaseSubmitting,
    submitClosurePhase,
    handleFieldChange,
    captureFocusRef,
    handleAttachmentUpload,
    canEditAttachments: canEditRequesterAttachments,
    updateSignoffGroup,
    persistPart4SignoffDraft,
    recordApprovals,
    actorName,
    actorEmail,
    actionableApprovalStepKey: actionableApprovalForActor?.stepKey || "",
  };

  const resolvedCurrentPart = useMemo(() => {
    const phase = (form.phase || "request").toLowerCase();
    const phaseStatus = (form.phaseStatus || "draft").toLowerCase();
    const currentStep = currentWorkflowStep;

    if (phase === "completed") return "part4";
    if (phase === "cancelled") {
      if (
        form.closureSubmittedAt ||
        ["closure_submitted", "completed"].includes(currentStep)
      ) {
        return "part4";
      }
      if (
        form.jnhkSubmittedAt ||
        form.jnhkResultDate ||
        [
          "qa_registration",
          "cqe_review",
          "cqe_chief_review",
          "cqe_manager_review",
          "exec_fgm_review",
          "exec_vp_review",
          "requester_review_routing",
          "jnhk_liaison",
          "customer_approval",
          "review_complete",
          "jnhk_submitted",
          "jnhk_result_recorded",
        ].includes(currentStep)
      ) {
        return "part3";
      }
      if (
        form.implementSubmittedAt ||
        ["implement_submitted", "related_manager_review"].includes(currentStep)
      ) {
        return "part2";
      }
      return "part1";
    }
    if (!form.id || form.status === "draft") return "part1";
    if (phase === "request" && phaseStatus !== "approved") return "part1";
    if ((phase === "request" && phaseStatus === "approved") || phase === "implement") return "part2";
    if (phase === "review") return phaseStatus === "approved" ? "part4" : "part3";
    if (phase === "implement" && phaseStatus === "approved") return "part3";
    if (phase === "closure") return "part4";
    return "part1";
  }, [
    form.closureSubmittedAt,
    form.currentStep,
    form.id,
    form.implementSubmittedAt,
    form.jnhkResultDate,
    form.jnhkSubmittedAt,
    form.phase,
    form.phaseStatus,
    form.phaseStep,
    form.status,
    currentWorkflowStep,
  ]);

  /** Which part to show: one part at a time. Part 2 after Part 1 approved, Part 3 after Part 2 approved, Part 4 after Part 3 approved. */
  const currentPart = useMemo(() => {
    const phase = (form.phase || "request").toLowerCase();
    const phaseStatus = (form.phaseStatus || "draft").toLowerCase();
    if (phase === "cancelled" || phase === "completed") return "completed";
    if (!form.id || form.status === "draft") return "part1";
    if (phase === "request" && phaseStatus !== "approved") return "part1";
    if ((phase === "request" && phaseStatus === "approved") || phase === "implement") return "part2";
    if (phase === "review") return phaseStatus === "approved" ? "part4" : "part3";
    if (phase === "implement" && phaseStatus === "approved") return "part3";
    if (phase === "closure") return "part4";
    return "part1";
  }, [form.id, form.status, form.phase, form.phaseStatus]);

  const PART_ORDER = { part1: 1, part2: 2, part3: 3, part4: 4 };
  const unlockedOrder = useMemo(() => {
    if (isAdmin) return 999;
    if (currentPart === "part1") return 1;
    if (currentPart === "part2") return 2;
    if (currentPart === "part3") return 3;
    if (currentPart === "part4") return 4;
    return 1;
  }, [currentPart, isAdmin]);
  const showCompleted = !isPrintMode && !isAdmin && currentPart === "completed";
  const activePart = isPrintMode || currentPart === "completed" ? resolvedCurrentPart : currentPart;
  const activePartOrder = PART_ORDER[activePart] || 1;
  const isRequesterReviewRoutingStep =
    canRequesterActions && currentWorkflowStep === "requester_review_routing";
  const currentStepLabel = {
    part1: "Part 1 — Proposal of change request and impact assessment",
    part2: "Part 2 — Implement request change",
    part3: "Part 3 — TNHK PCN review result and approval / Global PCN JNHK",
    part4: "Part 4 — Result form and internal approval",
  }[activePart] || "Part 1 — Proposal of change request and impact assessment";
  const showPart1 = isPrintMode
    ? (isFullFormPrintMode ? activePartOrder >= 1 : resolvedCurrentPart === "part1")
    : isAdmin || (!showCompleted && unlockedOrder >= 1);
  const showPart2 = isPrintMode
    ? (isFullFormPrintMode ? activePartOrder >= 2 : resolvedCurrentPart === "part2")
    : isAdmin || (!showCompleted && unlockedOrder >= 2);
  const showPart3 = isPrintMode
    ? (isFullFormPrintMode ? activePartOrder >= 3 : resolvedCurrentPart === "part3")
    : isAdmin || (!showCompleted && unlockedOrder >= 3);
  const showPart4 = isPrintMode
    ? (isFullFormPrintMode ? activePartOrder >= 4 : resolvedCurrentPart === "part4")
    : isAdmin || (!showCompleted && unlockedOrder >= 4);
  const canExpandPart = (partId) => (PART_ORDER[partId] || 1) <= unlockedOrder;

  const togglePart = (partId) => {
    if (!canExpandPart(partId)) return;
    setExpandedParts((prev) => ({ ...prev, [partId]: !prev[partId] }));
  };

  useEffect(() => {
    if (!isPrintMode) {
      printTriggeredRef.current = false;
      return;
    }
    setExpandedParts({
      part1: showPart1,
      part2: showPart2,
      part3: showPart3,
      part4: showPart4,
    });
  }, [isPrintMode, showPart1, showPart2, showPart3, showPart4]);

  useEffect(() => {
    if (typeof document === "undefined" || !isPrintMode) return;
    const printLabel = isFullFormPrintMode
      ? `full-form-through-${resolvedCurrentPart.replace("part", "part-")}`
      : resolvedCurrentPart.replace("part", "part-");
    document.title = `${form.docNo || `icr-${editingId || "print"}`}-${printLabel}`;
  }, [editingId, form.docNo, isFullFormPrintMode, isPrintMode, resolvedCurrentPart]);

  const renderPartContent = (partId, content) => {
    if (isPrintMode) return content;
    return <Collapse in={expandedParts[partId]}>{content}</Collapse>;
  };

  useEffect(() => {
    if (!isPrintMode || !shouldAutoPrint || typeof window === "undefined") return undefined;
    if (loadingDocNo || !form.id || printTriggeredRef.current) return undefined;
    const timer = window.setTimeout(() => {
      printTriggeredRef.current = true;
      window.print();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [form.id, isPrintMode, loadingDocNo, shouldAutoPrint]);

  return (
    <Box
      data-print-root="internal-change"
      bg={FLOW_PALETTE.background}
      minH="100vh"
      pb={{ base: 10, md: 16 }}
      fontFamily="Poppins, sans-serif"
      onKeyDownCapture={handleFormKeyDown}
    >
      {!isPrintMode && (
        <Flex
          align="center"
          justify="space-between"
          px={{ base: 6, md: 10 }}
          py={3}
          bg="white"
          position="sticky"
          top="0"
          zIndex={20}
          borderBottom="1px solid"
          borderColor="gray.200"
        >
          <Flex align="center" flex="1">
            <Image src="/nhk_logo.png" alt="NHK Logo" h="50px" />
          </Flex>
          <Heading color="#1E293B" fontWeight="600" fontSize="xl">
            Internal Change Request
          </Heading>
          <Flex flex="1" justify="flex-end">
            <HStack spacing={3}>
              <Badge bg="gray.100" color="gray.700" borderRadius="full" px={4} py={1}>
                ROLE: {roleLabel}
              </Badge>
              <NotificationBell userEmail={actorEmail} />
              <Button
                size="sm"
                bg="orange.50"
                color="gray.800"
                borderRadius="full"
                _hover={{ bg: "orange.100" }}
                onClick={() => navigate("/forms/internal-change")}
              >
                Request list
              </Button>
              <Button
                size="sm"
                leftIcon={<FiHome />}
                bg="blue.50"
                color="gray.800"
                borderRadius="full"
                _hover={{ bg: "blue.100" }}
                onClick={() => navigate("/home")}
              >
                Home
              </Button>
            </HStack>
          </Flex>
        </Flex>
      )}

      <Box
        data-print-shell="internal-change"
        w="100%"
        px={{ base: 4, md: 8, xl: 12 }}
        py={{ base: 5, md: 7 }}
        pointerEvents={isPrintMode || isAdmin || canRequesterActions || actionableApprovalForActor?.id ? "auto" : "none"}
      >
        <Box
          data-print-card="internal-change"
          bg="white"
          border="1px solid"
          borderColor="gray.400"
          px={{ base: 4, md: 6, xl: 8 }}
          py={{ base: 4, md: 6 }}
        >
          <Stack spacing={8}>
            {!isPrintMode && (
              <Box bg="blue.50" p={4} borderRadius="lg" borderLeft="4px solid" borderColor="blue.600">
                <Text fontWeight="semibold" mb={2}>Current step</Text>
                {!showCompleted && (
                  <Text>{currentStepLabel}</Text>
                )}
                {!showCompleted && (
                  <HStack mt={2} spacing={2} flexWrap="wrap">
                    {["part1", "part2", "part3", "part4"].map((p) => {
                      const done = (PART_ORDER[p] || 1) < activePartOrder;
                      const active = p === activePart;
                      return (
                        <Badge key={p} colorScheme={active ? "blue" : done ? "green" : "gray"} variant={active ? "solid" : "subtle"}>
                          {p === "part1" ? "Part 1" : p === "part2" ? "Part 2" : p === "part3" ? "Part 3" : "Part 4"}
                          {done && " ✓"}
                        </Badge>
                      );
                    })}
                  </HStack>
                )}
              </Box>
            )}

            {showCompleted ? (
              <Box p={6} bg="gray.50" borderRadius="lg" textAlign="center">
                <Text fontWeight="semibold" color="gray.700">
                  {(form.phase || "").toLowerCase() === "cancelled" ? "คำขอนี้ถูกยกเลิกแล้ว" : "คำขอนี้ดำเนินการครบทุกขั้นตอนแล้ว"}
                </Text>
                <Button mt={4} variant="outline" onClick={() => navigate("/forms/internal-change")}>
                  กลับไปรายการคำขอ
                </Button>
              </Box>
            ) : (
              <>
                {showPart1 && (
                  <Box ref={part1Ref} scrollMarginTop="100px" data-print-part="part1">
                    {form.id && form.status !== "draft" && (form.phase || "").toLowerCase() === "request" && (
                      <Box mb={3} p={3} bg="orange.50" borderRadius="md" borderLeft="4px solid" borderColor="orange.500">
                        <Text fontSize="sm" color="orange.800">
                          Part 1 กำลังอยู่ในกระบวนการอนุมัติ — เมื่ออนุมัติครบแล้วจะแสดง Part 2
                        </Text>
                      </Box>
                    )}
                    <Flex align="center" justify="space-between" mb={4}>
                      <Heading
                        size="md"
                        color="nhk.blue"
                        borderBottom="2px solid"
                        borderColor="pink.300"
                        pb={2}
                      >
                        Part 1 — Proposal of change request and impact assessment
                      </Heading>
                      {!isPrintMode && (
                        <IconButton
                          aria-label={expandedParts.part1 ? "Collapse Part 1" : "Expand Part 1"}
                          size="sm"
                          variant="ghost"
                          icon={expandedParts.part1 ? <ChevronUpIcon /> : <ChevronDownIcon />}
                          onClick={() => togglePart("part1")}
                        />
                      )}
                    </Flex>
                    {renderPartContent("part1", <Part1Section {...part1Props} />)}
                  </Box>
                )}
                {showPart2 && (
                  <Box ref={part2Ref} scrollMarginTop="100px" data-print-part="part2">
                    <Flex align="center" justify="space-between" mb={4}>
                      <Heading size="md" color="nhk.blue" borderBottom="2px solid" borderColor="pink.300" pb={2}>
                        Part 2 — Implement request change
                      </Heading>
                      {!isPrintMode && (
                        <IconButton
                          aria-label={expandedParts.part2 ? "Collapse Part 2" : "Expand Part 2"}
                          size="sm"
                          variant="ghost"
                          icon={expandedParts.part2 ? <ChevronUpIcon /> : <ChevronDownIcon />}
                          isDisabled={!canExpandPart("part2")}
                          opacity={canExpandPart("part2") ? 1 : 0.35}
                          cursor={canExpandPart("part2") ? "pointer" : "not-allowed"}
                          onClick={() => togglePart("part2")}
                        />
                      )}
                    </Flex>
                    {renderPartContent("part2", <Part2Section {...part2Props} />)}
                  </Box>
                )}
                {showPart3 && (
                  <Box ref={part3Ref} scrollMarginTop="100px" data-print-part="part3">
                    <Flex align="center" justify="space-between" mb={4}>
                      <Heading size="md" color="nhk.blue" borderBottom="2px solid" borderColor="pink.300" pb={2}>
                        Part 3 — TNHK PCN review result and approval / Global PCN JNHK
                      </Heading>
                      {!isPrintMode && (
                        <IconButton
                          aria-label={expandedParts.part3 ? "Collapse Part 3" : "Expand Part 3"}
                          size="sm"
                          variant="ghost"
                          icon={expandedParts.part3 ? <ChevronUpIcon /> : <ChevronDownIcon />}
                          isDisabled={!canExpandPart("part3")}
                          opacity={canExpandPart("part3") ? 1 : 0.35}
                          cursor={canExpandPart("part3") ? "pointer" : "not-allowed"}
                          onClick={() => togglePart("part3")}
                        />
                      )}
                    </Flex>
                    {renderPartContent("part3", <Part3Section {...part3Props} />)}
                  </Box>
                )}
                {showPart4 && (
                  <Box ref={part4Ref} scrollMarginTop="100px" data-print-part="part4">
                    <Flex align="center" justify="space-between" mb={4}>
                      <Heading size="md" color="nhk.blue" borderBottom="2px solid" borderColor="pink.300" pb={2}>
                        Part 4 — Result form and internal approval
                      </Heading>
                      {!isPrintMode && (
                        <IconButton
                          aria-label={expandedParts.part4 ? "Collapse Part 4" : "Expand Part 4"}
                          size="sm"
                          variant="ghost"
                          icon={expandedParts.part4 ? <ChevronUpIcon /> : <ChevronDownIcon />}
                          isDisabled={!canExpandPart("part4")}
                          opacity={canExpandPart("part4") ? 1 : 0.35}
                          cursor={canExpandPart("part4") ? "pointer" : "not-allowed"}
                          onClick={() => togglePart("part4")}
                        />
                      )}
                    </Flex>
                    {renderPartContent("part4", <Part4Section {...part4Props} />)}
                  </Box>
                )}

                {!isPrintMode && (
                  <Flex direction={{ base: "column", md: "row" }} justify="flex-end" align={{ base: "stretch", md: "center" }} gap={4} pt={4} borderTop="1px solid" borderColor="gray.200">
                    {canRequesterActions && (
                      <Button variant="outline" onClick={saveDraft} isLoading={saving}>
                        Save draft
                      </Button>
                    )}
                    {canSubmitPart1Request && (
                      <Button colorScheme="blue" onClick={submitRequest} isLoading={submitting}>
                        Submit request (Part 1)
                      </Button>
                    )}
                    {isRequesterReviewRoutingStep && (
                      <Button colorScheme="green" onClick={submitReviewRouting} isLoading={phaseSubmitting}>
                        Submit Part 3 routing
                      </Button>
                    )}
                  </Flex>
                )}
              </>
            )}
          </Stack>
        </Box>
      </Box>
      {/* Approver actions for users opened from Approval Inbox */}
      {!isPrintMode && !canRequesterActions && actionableApprovalForActor?.id && (
        <Flex
          direction={{ base: "column", md: "row" }}
          justify="flex-end"
          align={{ base: "stretch", md: "flex-end" }}
          gap={3}
          mt={4}
          px={{ base: 4, md: 8, xl: 12 }}
        >
          {isAcknowledgeOnlyAction && (
            <Textarea
              value={approverDecisionComment}
              onChange={(event) => setApproverDecisionComment(event.target.value)}
              placeholder="Comment (optional)"
              rows={3}
              maxW={{ base: "100%", md: "420px" }}
              bg="white"
            />
          )}
          <Button
            colorScheme="green"
            leftIcon={<FiCheck />}
            onClick={() => void decideAsApprover(isAcknowledgeOnlyAction ? "acknowledge" : "approve")}
            isLoading={approverDecisionLoading}
          >
            {isAcknowledgeOnlyAction ? "Acknowledge" : isSubmitOnlyAction ? "Submit" : "Approve"}
          </Button>
          {!isAcknowledgeOnlyAction && !isSubmitOnlyAction && (
            <Button
              colorScheme="orange"
              variant="outline"
              leftIcon={<FiPause />}
              onClick={() => void decideAsApprover("hold")}
              isLoading={approverDecisionLoading}
            >
              Hold
            </Button>
          )}
        </Flex>
      )}
    </Box>
  );
};

export default RequesterForm;
