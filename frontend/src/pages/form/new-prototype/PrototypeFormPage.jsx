import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Badge,
  Box,
  Button,
  Flex,
  FormControl,
  FormHelperText,
  FormLabel,
  Grid,
  GridItem,
  Heading,
  HStack,
  Image,
  Input,
  Select,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Tag,
  Text,
  Textarea,
  useToast,
} from "@chakra-ui/react";
import { Link as RouterLink, useNavigate, useParams } from "react-router-dom";
import { FiHome } from "react-icons/fi";
import prototypeApi from "../../../api/prototype";
import {
  CURRENT_STEP_LABEL,
  REQUESTER_STAGE_BY_STEP,
  STAGE_META,
  STAGE_SEQUENCE,
  STATUS_COLOR,
  STATUS_LABEL,
  isApproveDateInFuture,
  normalizeApproveDateForApi,
  normalizeRole,
} from "../../../api/prototypeFlowModel";
import uploadApi from "../../../api/uploads";
import { getAuthItem } from "../../../utils/authStorage";

const today = () => new Date().toISOString().slice(0, 10);

const CUSTOMER_OPTIONS = ["Seagate", "WDC"];
const QUALIFICATION_TYPE_OPTIONS = ["New Program", "New Line", "Conversion Line", "Prototype"];


const CORPORATE_COLORS = {
  pageBg: "#F2F5F8",
  panelBg: "#FFFFFF",
  ink: "#1F2F46",
  muted: "#5B6B80",
  border: "#CAD4E0",
  borderStrong: "#A8B6C7",
  accent: "#1E4E8C",
};

const FIELD_CHROME = {
  bg: CORPORATE_COLORS.panelBg,
  borderWidth: "1px",
  borderColor: CORPORATE_COLORS.borderStrong,
  borderRadius: "8px",
  _hover: {
    borderColor: "#7A889A",
  },
  _focusVisible: {
    borderColor: CORPORATE_COLORS.accent,
    boxShadow: `0 0 0 1px ${CORPORATE_COLORS.accent}`,
  },
  _disabled: {
    bg: "#F8FAFC",
    borderColor: CORPORATE_COLORS.border,
    color: "#475569",
    opacity: 1,
  },
  _readOnly: {
    bg: "#F8FAFC",
    borderColor: CORPORATE_COLORS.border,
    color: CORPORATE_COLORS.ink,
  },
};

const FILE_FIELD_CHROME = {
  ...FIELD_CHROME,
  h: "auto",
  py: 1.5,
};

const SHIPMENT_INPUT_FORMAT = /^\d{2}\/\d{2}\/\d{4}$/;


const toShipmentInputValue = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/;
  const matched = raw.match(iso);
  if (matched) {
    return `${matched[3]}/${matched[2]}/${matched[1]}`;
  }
  return raw;
};

const toShipmentDatePickerValue = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const matched = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (matched) {
    return `${matched[3]}-${matched[2]}-${matched[1]}`;
  }
  return "";
};

const fromShipmentDatePickerValue = (value) => {
  const raw = String(value || "").trim();
  const matched = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (matched) {
    return `${matched[3]}/${matched[2]}/${matched[1]}`;
  }
  return raw;
};

const createEmptyForm = () => ({
  requestDate: today(),
  customer: "",
  lineNo: "",
  model: "",
  qualificationType: "",
  qualificationDetail: "",
  sampleLines: [{ sampleDetailsQty: "", shipmentDate: "" }],
});

const createEmptyStageInputs = () => ({
  early: { approveDate: "", comment: "" },
  conditional: { approveDate: "", comment: "" },
  done: { approveDate: "", comment: "" },
});

const createEmptyAttachmentState = () => ({
  fileName: "",
  filePath: "",
  fileType: "",
  isUploading: false,
  error: "",
});

const normalizeStageAttachment = (value) => {
  if (!value || typeof value !== "object") return createEmptyAttachmentState();
  const filePath = String(value.filePath || "").trim();
  if (!filePath) return createEmptyAttachmentState();
  return {
    fileName: String(value.fileName || "").trim(),
    filePath,
    fileType: String(value.fileType || "").trim(),
    isUploading: false,
    error: "",
  };
};

const createStageAttachmentsFromUpdates = (updates) => ({
  early: normalizeStageAttachment(updates?.early?.attachment),
  conditional: normalizeStageAttachment(updates?.conditional?.attachment),
  done: normalizeStageAttachment(updates?.done?.attachment),
});

const createEmptyStageAttachments = () => createStageAttachmentsFromUpdates();

const normalizeSampleLinesFromDocument = (document) => {
  const raw = document?.sampleShipmentLines;
  if (Array.isArray(raw) && raw.length > 0) {
    return raw.map((row) => ({
      sampleDetailsQty: String(row?.sampleDetailsQty || "").trim(),
      shipmentDate: toShipmentInputValue(row?.shipmentDate),
    }));
  }
  if (document?.partNo || document?.ecnOrSpcnNo) {
    return [
      {
        sampleDetailsQty: document?.partNo || "",
        shipmentDate: toShipmentInputValue(document?.ecnOrSpcnNo),
      },
    ];
  }
  return [{ sampleDetailsQty: "", shipmentDate: "" }];
};

const mapDocumentToForm = (document) => ({
  requestDate: document?.issueDate || today(),
  customer: document?.customerName || "",
  lineNo: document?.lineNo || "",
  model: document?.programName || "",
  qualificationType: document?.ppiNo || "",
  qualificationDetail: document?.detail || "",
  sampleLines: normalizeSampleLinesFromDocument(document),
});

const stageInputFor = (stageInputs, stage) => stageInputs?.[stage] || { approveDate: "", comment: "" };

const PrototypeFormPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const numericId = id ? Number(id) : null;

  const [document, setDocument] = useState(null);
  const [previewDocNo, setPreviewDocNo] = useState("");
  const [formData, setFormData] = useState(createEmptyForm);
  const [stageInputs, setStageInputs] = useState(createEmptyStageInputs);
  const [stageAttachments, setStageAttachments] = useState(createEmptyStageAttachments);

  const [loadingDoc, setLoadingDoc] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [stageUpdating, setStageUpdating] = useState(false);
  const [updatingStageKey, setUpdatingStageKey] = useState("");
  const [exporting, setExporting] = useState(false);

  const normalizedRole = useMemo(() => normalizeRole(getAuthItem("role")), []);
  const roleLabel = useMemo(() => {
    const raw = getAuthItem("role") || "";
    const normalized = raw.trim().replace(/_/g, " ");
    return (normalized || "guest").toUpperCase();
  }, []);
  const actorName = useMemo(() => getAuthItem("name") || "", []);
  const actorEmail = useMemo(() => getAuthItem("email") || "", []);
  const actorUserId = useMemo(() => {
    const value = getAuthItem("userId");
    return value ? Number(value) : undefined;
  }, []);

  const documentStatus = String(document?.status || "draft").toLowerCase();
  const currentStep = String(document?.currentStep || "draft").toLowerCase();
  const requesterStage = REQUESTER_STAGE_BY_STEP[currentStep] || "";
  const stageProgress = document?.stageProgress || null;

  const isCompleted =
    documentStatus === "done" || documentStatus === "completed" || documentStatus === "rejected";
  /** Matches backend PrototypeService.ADMIN_ROLES — can edit core fields even when not draft */
  const isPrototypeCoreAdmin =
    normalizedRole === "admin" || normalizedRole === "ifc_manager";
  const canActAsFlowOwner =
    normalizedRole === "requester" || normalizedRole === "admin" || normalizedRole === "ifc_manager";
  const requesterActorRole = normalizedRole;
  const canEditForm =
    documentStatus === "rejected"
      ? false
      : isPrototypeCoreAdmin ||
        (canActAsFlowOwner && documentStatus === "draft" && !isCompleted);

  const canSaveDraft = useMemo(() => {
    if (documentStatus === "rejected") return false;
    if (isPrototypeCoreAdmin) return true;
    if (!canActAsFlowOwner || isCompleted) return false;
    return documentStatus === "draft";
  }, [canActAsFlowOwner, documentStatus, isCompleted, isPrototypeCoreAdmin]);

  const canSubmit = Boolean(documentStatus === "draft" && canActAsFlowOwner && !isCompleted);
  const canUpdateRequesterStage = Boolean(document && requesterStage && canActAsFlowOwner && !isCompleted);
  const requesterStageIndex = STAGE_SEQUENCE.indexOf(requesterStage);
  const canEditStage = useCallback(
    (stageKey) => {
      if (!canUpdateRequesterStage) return false;
      if (stageKey === requesterStage) return true;
      const targetIndex = STAGE_SEQUENCE.indexOf(stageKey);
      if (targetIndex < 0 || requesterStageIndex < 0 || targetIndex >= requesterStageIndex) return false;
      const lastDecision = String(document?.stageUpdates?.[stageKey]?.decision || "").toLowerCase();
      return lastDecision === "skip";
    },
    [canUpdateRequesterStage, requesterStage, requesterStageIndex, document]
  );
  const canExport = Boolean(document?.id);

  useEffect(() => {
    if (numericId) return;
    prototypeApi
      .getNextDocNo()
      .then((res) => setPreviewDocNo(res.doc_no || ""))
      .catch(() => setPreviewDocNo("DEV-XX-0001"));
  }, [numericId]);

  useEffect(() => {
    if (!numericId) return;
    setLoadingDoc(true);
    prototypeApi
      .getDocument(numericId)
      .then((res) => {
        setDocument(res);
        setPreviewDocNo(res?.docNo || "");
        setFormData(mapDocumentToForm(res));

        const updates = res?.stageUpdates || {};
        setStageInputs((prev) => ({
          ...prev,
          early: {
            approveDate: normalizeApproveDateForApi(updates?.early?.approveDate || "") || "",
            comment: updates?.early?.comment || "",
          },
          conditional: {
            approveDate: normalizeApproveDateForApi(updates?.conditional?.approveDate || "") || "",
            comment: updates?.conditional?.comment || "",
          },
          done: {
            approveDate: normalizeApproveDateForApi(updates?.done?.approveDate || "") || "",
            comment: updates?.done?.comment || "",
          },
        }));
        setStageAttachments(createStageAttachmentsFromUpdates(updates));
      })
      .catch((error) => {
        console.error(error);
        toast({
          title: "Document not found",
          description: error?.message ?? "Unable to load prototype document",
          status: "error",
          duration: 4000,
          isClosable: true,
        });
      })
      .finally(() => setLoadingDoc(false));
  }, [numericId, toast]);

  const handleFieldChange = (field) => (event) => {
    if (!canEditForm && field !== "requestDate") return;
    const value = event.target.value;
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSampleLineChange = (index, field) => (event) => {
    if (!canEditForm) return;
    const rawValue = event.target.value;
    const value = field === "shipmentDate" ? fromShipmentDatePickerValue(rawValue) : rawValue;
    setFormData((prev) => {
      const lines = [...(prev.sampleLines || [])];
      lines[index] = { ...lines[index], [field]: value };
      return { ...prev, sampleLines: lines };
    });
  };

  const addSampleLine = () => {
    if (!canEditForm) return;
    setFormData((prev) => ({
      ...prev,
      sampleLines: [...(prev.sampleLines || []), { sampleDetailsQty: "", shipmentDate: "" }],
    }));
  };

  const removeSampleLine = (index) => () => {
    if (!canEditForm) return;
    setFormData((prev) => {
      const lines = [...(prev.sampleLines || [])];
      if (lines.length <= 1) return prev;
      lines.splice(index, 1);
      return { ...prev, sampleLines: lines };
    });
  };

  const handleStageInputChange = (stage, field) => (event) => {
    const value = event.target.value;
    setStageInputs((prev) => ({
      ...prev,
      [stage]: {
        ...prev[stage],
        [field]: value,
      },
    }));
  };

  const handleStageAttachmentChange = (stage) => async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setStageAttachments((prev) => ({
      ...prev,
      [stage]: {
        ...(prev?.[stage] || createEmptyAttachmentState()),
        fileName: file.name,
        isUploading: true,
        error: "",
      },
    }));

    try {
      const uploaded = await uploadApi.uploadFile(file, { maxWidth: 1600, maxHeight: 1600 });
      setStageAttachments((prev) => ({
        ...prev,
        [stage]: {
          fileName: uploaded?.fileName || file.name,
          filePath: uploaded?.filePath || "",
          fileType: uploaded?.fileType || file.type || "",
          isUploading: false,
          error: "",
        },
      }));
      toast({
        title: `${STAGE_META[stage]?.label || stage} attachment uploaded`,
        description: uploaded?.filePath || undefined,
        status: "success",
        duration: 2500,
        isClosable: true,
      });
    } catch (error) {
      console.error(error);
      setStageAttachments((prev) => ({
        ...prev,
        [stage]: {
          ...(prev?.[stage] || createEmptyAttachmentState()),
          isUploading: false,
          error: error?.message || "Upload failed",
        },
      }));
      toast({
        title: "Unable to upload attachment",
        description: error?.message ?? "Please try again.",
        status: "error",
        duration: 4000,
        isClosable: true,
      });
    } finally {
      if (event?.target) {
        event.target.value = "";
      }
    }
  };

  const handleClearStageAttachment = (stage) => () => {
    setStageAttachments((prev) => ({
      ...prev,
      [stage]: createEmptyAttachmentState(),
    }));
  };

  const validateRequiredFields = () => {
    const required = [
      ["customer", "Customer"],
      ["lineNo", "Line no."],
      ["model", "Model"],
      ["qualificationType", "Qualification type"],
      ["qualificationDetail", "Qualification detail"],
    ];

    const missing = required
      .filter(([key]) => !String(formData[key] || "").trim())
      .map(([, label]) => label);

    if (missing.length > 0) {
      toast({
        title: "Please fill required fields",
        description: missing.join(", "),
        status: "warning",
        duration: 4000,
        isClosable: true,
      });
      return false;
    }

    const lines = formData.sampleLines || [];
    if (!lines.length) {
      toast({
        title: "Sample / Shipment lines required",
        description: "Add at least one row with Sample details & Qty and Shipment date.",
        status: "warning",
        duration: 4000,
        isClosable: true,
      });
      return false;
    }

    for (let i = 0; i < lines.length; i += 1) {
      const row = lines[i];
      if (!String(row?.sampleDetailsQty || "").trim() || !String(row?.shipmentDate || "").trim()) {
        toast({
          title: "Incomplete sample / shipment row",
          description: `Row ${i + 1}: fill both Sample details & Qty and Shipment date.`,
          status: "warning",
          duration: 4000,
          isClosable: true,
        });
        return false;
      }
      if (!SHIPMENT_INPUT_FORMAT.test(String(row.shipmentDate || "").trim())) {
        toast({
          title: "Shipment Date format is invalid",
          description: `Row ${i + 1}: use dd/mm/yyyy format.`,
          status: "warning",
          duration: 3500,
          isClosable: true,
        });
        return false;
      }
    }
    return true;
  };


  const buildPayload = useCallback(() => {
    const lines = (formData.sampleLines || []).map((row) => ({
      sampleDetailsQty: String(row?.sampleDetailsQty || "").trim(),
      shipmentDate: String(row?.shipmentDate || "").trim(),
    }));
    const first = lines[0] || { sampleDetailsQty: "", shipmentDate: "" };
    return {
      issueDate: formData.requestDate || today(),
      customerName: formData.customer,
      lineNo: formData.lineNo,
      programName: formData.model,
      ppiNo: formData.qualificationType,
      detail: formData.qualificationDetail,
      sampleShipmentLines: lines,
      partNo: first.sampleDetailsQty,
      ecnOrSpcnNo: first.shipmentDate,
      actorRole: requesterActorRole,
      actorName,
      actorEmail,
      createdByName: actorName,
      createdById: actorUserId,
    };
  }, [formData, requesterActorRole, actorName, actorEmail, actorUserId]);

  const refreshDocumentState = (nextDocument) => {
    setDocument(nextDocument);
    setPreviewDocNo(nextDocument?.docNo || previewDocNo);
    setFormData(mapDocumentToForm(nextDocument));

    const updates = nextDocument?.stageUpdates || {};
    setStageInputs((prev) => ({
      ...prev,
      early: {
        approveDate:
          normalizeApproveDateForApi(updates?.early?.approveDate || "") || prev.early.approveDate,
        comment: updates?.early?.comment || prev.early.comment,
      },
      conditional: {
        approveDate:
          normalizeApproveDateForApi(updates?.conditional?.approveDate || "") ||
          prev.conditional.approveDate,
        comment: updates?.conditional?.comment || prev.conditional.comment,
      },
      done: {
        approveDate: normalizeApproveDateForApi(updates?.done?.approveDate || "") || prev.done.approveDate,
        comment: updates?.done?.comment || prev.done.comment,
      },
    }));
    setStageAttachments(createStageAttachmentsFromUpdates(updates));
  };

  const handleSaveDraft = async () => {
    if (!canSaveDraft) {
      toast({
        title: "No permission",
        description: "You cannot save this document in current status.",
        status: "warning",
        duration: 3000,
        isClosable: true,
      });
      return null;
    }

    setSaving(true);
    try {
      const payload = buildPayload();
      const targetId = document?.id || numericId;
      const response = targetId
        ? await prototypeApi.updateDocument(targetId, payload)
        : await prototypeApi.createDocument(payload);

      const nextDocument = response;
      refreshDocumentState(nextDocument);

      if (!numericId && nextDocument?.id) {
        navigate(`/forms/new-prototype/${nextDocument.id}`, { replace: true });
      }

      toast({
        title: "Draft saved",
        status: "success",
        duration: 2500,
        isClosable: true,
      });

      return nextDocument;
    } catch (error) {
      console.error(error);
      toast({
        title: "Unable to save draft",
        description: error?.message ?? "Please try again.",
        status: "error",
        duration: 4000,
        isClosable: true,
      });
      return null;
    } finally {
      setSaving(false);
    }
  };

  const ensureDocumentExists = async () => {
    if (document?.id) return document;
    return handleSaveDraft();
  };

  const handleSubmit = async () => {
    if (!canSubmit) {
      toast({
        title: "No permission",
        description: "Only requester or admin can submit draft.",
        status: "warning",
        duration: 3000,
        isClosable: true,
      });
      return;
    }

    if (!validateRequiredFields()) return;

    setSubmitting(true);
    try {
      const targetDocument = await ensureDocumentExists();
      const docId = targetDocument?.id;
      if (!docId) return;

      const response = await prototypeApi.submitDocument(docId, {
        actorRole: requesterActorRole,
        actorName,
        actorEmail,
      });
      const nextDocument = response;
      refreshDocumentState(nextDocument);

      toast({
        title: "Submitted (Pending stage)",
        status: "success",
        duration: 2500,
        isClosable: true,
      });
    } catch (error) {
      console.error(error);
      toast({
        title: "Unable to submit",
        description: error?.message ?? "Please try again.",
        status: "error",
        duration: 4000,
        isClosable: true,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleExport = async () => {
    if (!document?.id) {
      toast({
        title: "Save the document first",
        description: "Export is available after document is created.",
        status: "info",
        duration: 3000,
        isClosable: true,
      });
      return;
    }

    setExporting(true);
    try {
      const blob = await prototypeApi.exportDocument(document.id, "xlsx");
      const url = window.URL.createObjectURL(blob);
      const link = window.document.createElement("a");
      link.href = url;
      link.download = `${document.docNo || "prototype"}.xlsx`;
      window.document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast({
        title: "Export started",
        status: "success",
        duration: 2000,
        isClosable: true,
      });
    } catch (error) {
      console.error(error);
      toast({
        title: "Unable to export",
        description: error?.message ?? "Please try again.",
        status: "error",
        duration: 4000,
        isClosable: true,
      });
    } finally {
      setExporting(false);
    }
  };

  const handleRequesterStageUpdate = async (targetStage = requesterStage, decision = "approve") => {
    if (!document?.id) {
      toast({
        title: "No document loaded",
        status: "warning",
        duration: 3000,
        isClosable: true,
      });
      return;
    }

    if (!canUpdateRequesterStage || !requesterStage) {
      toast({
        title: "Document is not in requester update step",
        status: "warning",
        duration: 3000,
        isClosable: true,
      });
      return;
    }

    if (!canEditStage(targetStage)) {
      toast({
        title: "This stage is not editable now",
        description: "You can edit current stage or previously skipped stages only.",
        status: "info",
        duration: 3000,
        isClosable: true,
      });
      return;
    }

    if (targetStage === "done" && decision === "skip") {
      toast({
        title: "Full approve has no Skip",
        status: "info",
        duration: 3000,
        isClosable: true,
      });
      return;
    }

    const stageInput = stageInputFor(stageInputs, targetStage);
    const stageAttachment = stageAttachments?.[targetStage] || createEmptyAttachmentState();
    const normalizedApproveDate = normalizeApproveDateForApi(stageInput.approveDate);

    if (decision === "approve" && !String(normalizedApproveDate || "").trim()) {
      toast({
        title: "Approve date is required",
        description: `Please fill date of approve for ${STAGE_META[targetStage]?.label || targetStage}`,
        status: "warning",
        duration: 3000,
        isClosable: true,
      });
      return;
    }

    if (decision === "approve" && isApproveDateInFuture(normalizedApproveDate)) {
      toast({
        title: "Date of approve cannot be in the future",
        description: "Backdating is allowed; future dates are not (per customer rule).",
        status: "warning",
        duration: 4000,
        isClosable: true,
      });
      return;
    }

    if (decision === "reject" && !String(stageInput.comment || "").trim()) {
      toast({
        title: "Comment is required to reject",
        description: "Please enter a reason in the comment field.",
        status: "warning",
        duration: 3000,
        isClosable: true,
      });
      return;
    }

    setStageUpdating(true);
    setUpdatingStageKey(targetStage);
    try {
      const response = await prototypeApi.updateStage(document.id, {
        stage: targetStage,
        decision,
        approveDate: normalizedApproveDate || "",
        comment: stageInput.comment,
        attachment: stageAttachment.filePath
          ? {
              fileName: stageAttachment.fileName,
              fileType: stageAttachment.fileType,
              filePath: stageAttachment.filePath,
            }
          : undefined,
        actorRole: requesterActorRole,
        actorName,
        actorEmail,
      });

      const nextDocument = response;
      refreshDocumentState(nextDocument);

      const verb =
        decision === "reject" ? "Rejected" : decision === "skip" ? "Skipped (next stage)" : "Submitted";
      toast({
        title: `${STAGE_META[targetStage]?.label || targetStage} — ${verb}`,
        description: stageAttachment.filePath
          ? `Attachment linked: ${stageAttachment.fileName || stageAttachment.filePath}`
          : undefined,
        status: decision === "reject" ? "warning" : "success",
        duration: 2500,
        isClosable: true,
      });
    } catch (error) {
      console.error(error);
      toast({
        title: "Unable to update stage",
        description: error?.message ?? "Please try again.",
        status: "error",
        duration: 4000,
        isClosable: true,
      });
    } finally {
      setStageUpdating(false);
      setUpdatingStageKey("");
    }
  };

  if (loadingDoc) {
    return (
      <Box bg={CORPORATE_COLORS.pageBg} minH="100vh" pb={10} fontFamily="Poppins, sans-serif">
        <Flex
          align="center"
          justify="space-between"
          px={{ base: 4, md: 10 }}
          py={3}
          bg="rgba(255,255,255,0.96)"
          position="sticky"
          top="0"
          zIndex={20}
          backdropFilter="blur(10px)"
          borderBottom={`1px solid ${CORPORATE_COLORS.border}`}
        >
          <Image src="/nhk_logo.png" alt="NHK Logo" h={{ base: "38px", md: "50px" }} />
          <Heading color={CORPORATE_COLORS.ink} fontWeight="700" fontSize={{ base: "md", md: "xl" }} letterSpacing="-0.02em">
            New Prototype Flow
          </Heading>
          <Flex align="center" gap={3} flexWrap="wrap" justify="flex-end">
            <Badge bg="gray.100" color="gray.700" borderRadius="full" px={3}>
              ROLE: {roleLabel}
            </Badge>
            <Button
              as={RouterLink}
              to="/forms/new-prototype"
              variant="outline"
              size="sm"
              borderRadius="8px"
              borderColor={CORPORATE_COLORS.borderStrong}
              color={CORPORATE_COLORS.ink}
              _hover={{ bg: "white", borderColor: CORPORATE_COLORS.accent }}
            >
              Dashboard
            </Button>
            <Button size="sm" leftIcon={<FiHome />} onClick={() => navigate("/home")}>
              Home
            </Button>
          </Flex>
        </Flex>

        <Box maxW="960px" mx="auto" py={16} px={6}>
          <HStack justify="center" minH="40vh">
            <Spinner size="lg" />
          </HStack>
        </Box>
      </Box>
    );
  }

  const statusKey = String(document?.status || "draft").toLowerCase();
  const activeStageTabKey =
    requesterStage ||
    (statusKey === "completed"
      ? "done"
      : STAGE_SEQUENCE.includes(statusKey)
      ? statusKey
      : "early");
  const activeStageTabIndex = Math.max(STAGE_SEQUENCE.indexOf(activeStageTabKey), 0);
  const currentStepLabel =
    CURRENT_STEP_LABEL[String(document?.currentStep || "").toLowerCase()] || document?.currentStep || "—";

  return (
    <Box bg={CORPORATE_COLORS.pageBg} minH="100vh" pb={10} fontFamily="Poppins, sans-serif">
      <Flex
        align="center"
        justify="space-between"
        px={{ base: 4, md: 10 }}
        py={3}
        bg="rgba(255,255,255,0.96)"
        position="sticky"
        top="0"
        zIndex={20}
        backdropFilter="blur(10px)"
        borderBottom={`1px solid ${CORPORATE_COLORS.border}`}
      >
        <Image src="/nhk_logo.png" alt="NHK Logo" h={{ base: "38px", md: "50px" }} />
        <Heading color={CORPORATE_COLORS.ink} fontWeight="700" fontSize={{ base: "md", md: "xl" }} letterSpacing="-0.02em">
          New Prototype Flow
        </Heading>
        <Flex align="center" gap={3} flexWrap="wrap" justify="flex-end">
          <Badge bg="gray.100" color="gray.700" borderRadius="full" px={3}>
            ROLE: {roleLabel}
          </Badge>
          <Button
            as={RouterLink}
            to="/forms/new-prototype"
            variant="outline"
            size="sm"
            borderRadius="8px"
            borderColor={CORPORATE_COLORS.borderStrong}
            color={CORPORATE_COLORS.ink}
            _hover={{ bg: "white", borderColor: CORPORATE_COLORS.accent }}
          >
            Dashboard
          </Button>
          <Button size="sm" leftIcon={<FiHome />} onClick={() => navigate("/home")}>
            Home
          </Button>
        </Flex>
      </Flex>

      <Box maxW="1320px" mx="auto" py={8} px={6}>
        <HStack
          justify="space-between"
          align="center"
          mb={8}
          pb={5}
          flexWrap="wrap"
          spacing={3}
          borderBottom={`2px solid ${CORPORATE_COLORS.border}`}
        >
          <Box>
            <Text
              fontSize="xs"
              fontWeight="700"
              letterSpacing="0.12em"
              textTransform="uppercase"
              color={CORPORATE_COLORS.muted}
              mb={1}
            >
              Request Form
            </Text>
            <Heading size="lg" color={CORPORATE_COLORS.ink} letterSpacing="-0.03em">
              New Prototype
            </Heading>
          </Box>
          <HStack spacing={3}>
            <Tag colorScheme={STATUS_COLOR[statusKey] || "purple"}>
              {STATUS_LABEL[statusKey] || statusKey.toUpperCase()}
            </Tag>
          </HStack>
        </HStack>
        <Grid templateColumns="1fr" gap={6} alignItems="start">
          <GridItem>
            <Stack spacing={6}>
              <Box pb={4} borderBottom={`2px solid ${CORPORATE_COLORS.border}`}>
                <Flex justify="space-between" align={{ base: "stretch", xl: "center" }} gap={3} flexWrap="wrap">
                  <HStack spacing={2} flexWrap="wrap">
                    {document?.id ? (
                      <Button
                        as={RouterLink}
                        to={`/forms/new-prototype/review/${document.id}`}
                        variant="outline"
                        size="sm"
                        borderRadius="8px"
                        borderColor={CORPORATE_COLORS.borderStrong}
                        color={CORPORATE_COLORS.ink}
                        _hover={{ bg: "white", borderColor: CORPORATE_COLORS.accent }}
                      >
                        Review page
                      </Button>
                    ) : null}
                    <Button
                      onClick={handleExport}
                      isLoading={exporting}
                      isDisabled={!canExport}
                      variant="outline"
                      size="sm"
                      borderRadius="8px"
                      borderColor={CORPORATE_COLORS.borderStrong}
                      color={CORPORATE_COLORS.ink}
                      _hover={{ bg: "white", borderColor: CORPORATE_COLORS.accent }}
                    >
                      Export XLSX
                    </Button>
                  </HStack>

                  <HStack spacing={2} flexWrap="wrap">
                    <Button
                      onClick={handleSaveDraft}
                      isLoading={saving}
                      isDisabled={!canSaveDraft}
                      variant="outline"
                      size="sm"
                      borderRadius="8px"
                      borderColor={CORPORATE_COLORS.accent}
                      color={CORPORATE_COLORS.accent}
                      _hover={{ bg: "white", borderColor: "#163D6B" }}
                    >
                      Save draft
                    </Button>
                  </HStack>
                </Flex>
              </Box>

              <Box>
                <Heading size="md" mb={4} color={CORPORATE_COLORS.ink} letterSpacing="-0.02em">
                  New prototype form
                </Heading>

                <Grid templateColumns={{ base: "1fr", md: "repeat(2, 1fr)" }} gap={4}>
                  <GridItem colSpan={{ base: 1, md: 2 }}>
                    <FormControl>
                      <FormLabel>Document no.</FormLabel>
                      <Input value={document?.docNo || previewDocNo || "-"} isReadOnly {...FIELD_CHROME} />
                    </FormControl>
                  </GridItem>
                  <GridItem>
                    <FormControl isRequired>
                      <FormLabel>Request date</FormLabel>
                      <Input type="date" value={formData.requestDate} isReadOnly {...FIELD_CHROME} />
                    </FormControl>
                  </GridItem>
                  <GridItem>
                    <FormControl isRequired>
                      <FormLabel>Customer</FormLabel>
                      <Select
                        placeholder="Select customer"
                        value={formData.customer}
                        onChange={handleFieldChange("customer")}
                        isDisabled={!canEditForm}
                        {...FIELD_CHROME}
                      >
                        {CUSTOMER_OPTIONS.map((item) => (
                          <option key={item} value={item}>
                            {item}
                          </option>
                        ))}
                      </Select>
                    </FormControl>
                  </GridItem>

                  <GridItem>
                    <FormControl isRequired>
                      <FormLabel>Line no.</FormLabel>
                      <Input value={formData.lineNo} onChange={handleFieldChange("lineNo")} isDisabled={!canEditForm} {...FIELD_CHROME} />
                    </FormControl>
                  </GridItem>
                  <GridItem>
                    <FormControl isRequired>
                      <FormLabel>Model</FormLabel>
                      <Input value={formData.model} onChange={handleFieldChange("model")} isDisabled={!canEditForm} {...FIELD_CHROME} />
                    </FormControl>
                  </GridItem>

                  <GridItem>
                    <FormControl isRequired>
                      <FormLabel>Qualification type</FormLabel>
                      <Select
                        placeholder="Select qualification type"
                        value={formData.qualificationType}
                        onChange={handleFieldChange("qualificationType")}
                        isDisabled={!canEditForm}
                        {...FIELD_CHROME}
                      >
                        {QUALIFICATION_TYPE_OPTIONS.map((item) => (
                          <option key={item} value={item}>
                            {item}
                          </option>
                        ))}
                      </Select>
                    </FormControl>
                  </GridItem>
                  <GridItem>
                    <FormControl isRequired>
                      <FormLabel>Qualification detail</FormLabel>
                      <Input
                        value={formData.qualificationDetail}
                        onChange={handleFieldChange("qualificationDetail")}
                        isDisabled={!canEditForm}
                        {...FIELD_CHROME}
                      />
                    </FormControl>
                  </GridItem>

                  <GridItem colSpan={{ base: 1, md: 2 }}>
                    <Text fontWeight="semibold" fontSize="sm" color={CORPORATE_COLORS.ink} mb={3}>
                      Sample details & Qty / Shipment date
                    </Text>
                    <Stack spacing={4}>
                      {(formData.sampleLines || []).map((row, idx) => (
                        <HStack
                          key={`sample-line-${idx}`}
                          align="flex-start"
                          spacing={3}
                          flexWrap={{ base: "wrap", md: "nowrap" }}
                        >
                          <FormControl isRequired flex="1" minW={{ base: "100%", md: "200px" }}>
                            <FormLabel fontSize="sm">Sample details & Qty #{idx + 1}</FormLabel>
                            <Input
                              value={row.sampleDetailsQty || ""}
                              onChange={handleSampleLineChange(idx, "sampleDetailsQty")}
                              isDisabled={!canEditForm}
                              {...FIELD_CHROME}
                            />
                          </FormControl>
                          <FormControl isRequired flex="1" minW={{ base: "100%", md: "180px" }}>
                            <FormLabel fontSize="sm">Shipment date</FormLabel>
                            <Input
                              type="date"
                              value={toShipmentDatePickerValue(row.shipmentDate)}
                              onChange={handleSampleLineChange(idx, "shipmentDate")}
                              isDisabled={!canEditForm}
                              {...FIELD_CHROME}
                            />
                          </FormControl>
                          <Button
                            mt={{ base: 0, md: 8 }}
                            size="sm"
                            variant="ghost"
                            colorScheme="red"
                            isDisabled={!canEditForm || (formData.sampleLines || []).length <= 1}
                            onClick={removeSampleLine(idx)}
                          >
                            Remove
                          </Button>
                        </HStack>
                      ))}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={addSampleLine}
                        isDisabled={!canEditForm}
                        borderRadius="8px"
                        maxW="200px"
                      >
                        + Add line
                      </Button>
                    </Stack>
                  </GridItem>
                </Grid>

                {canSubmit ? (
                  <Box mt={5}>
                    <Button
                      onClick={handleSubmit}
                      isLoading={submitting}
                      isLoadingText="Submitting"
                      size="md"
                      width={{ base: "100%", md: "auto" }}
                      minW={{ md: "200px" }}
                      borderRadius="8px"
                      bg={CORPORATE_COLORS.accent}
                      color="white"
                      _hover={{ bg: "#163D6B" }}
                      _active={{ bg: "#16324F" }}
                    >
                      Submit form
                    </Button>
                  </Box>
                ) : null}

                <Box
                  mt={6}
                  p={3}
                  borderRadius="8px"
                  border={`1px solid ${CORPORATE_COLORS.border}`}
                  bg="white"
                >
                  <Grid templateColumns={{ base: "1fr", md: "repeat(3, 1fr)" }} gap={3}>
                    <Box pl={3} borderLeft={`4px solid ${CORPORATE_COLORS.accent}`}>
                      <Text fontSize="xs" color={CORPORATE_COLORS.muted} textTransform="uppercase" letterSpacing="0.08em">
                        Current status
                      </Text>
                      <Text fontWeight="semibold" fontSize="sm">
                        {STATUS_LABEL[statusKey] || statusKey.toUpperCase()}
                      </Text>
                    </Box>
                    <Box pl={3} borderLeft={`4px solid ${CORPORATE_COLORS.accent}`}>
                      <Text fontSize="xs" color={CORPORATE_COLORS.muted} textTransform="uppercase" letterSpacing="0.08em">
                        Current step
                      </Text>
                      <Text fontWeight="semibold" fontSize="sm">
                        {currentStepLabel}
                      </Text>
                      <Text fontSize="xs" color={CORPORATE_COLORS.muted} mt={0.5}>
                        ({document?.currentStep || "draft"})
                      </Text>
                    </Box>
                    <Box pl={3} borderLeft={`4px solid ${CORPORATE_COLORS.accent}`}>
                      <Text fontSize="xs" color={CORPORATE_COLORS.muted} textTransform="uppercase" letterSpacing="0.08em">
                        Editable now
                      </Text>
                      <Text fontWeight="semibold" fontSize="sm">
                        {canEditForm ? "Yes" : "No"}
                      </Text>
                    </Box>
                  </Grid>
                </Box>
              </Box>

              <Box pt={6} borderTop={`2px solid ${CORPORATE_COLORS.border}`}>
                <Heading size="md" mb={4} color={CORPORATE_COLORS.ink} letterSpacing="-0.02em">
                  Update approve each stage
                </Heading>

                <Tabs
                  key={`stage-tabs-${activeStageTabKey}`}
                  isLazy
                  variant="unstyled"
                  colorScheme="gray"
                  defaultIndex={activeStageTabIndex}
                >
                  <TabList
                    bg="#E8EDF3"
                    p={1.5}
                    borderRadius="12px"
                    gap={1.5}
                    border="none"
                    display="flex"
                    width="100%"
                    flexWrap="nowrap"
                    overflowX="auto"
                    overflowY="hidden"
                    sx={{
                      WebkitOverflowScrolling: "touch",
                      scrollbarWidth: "thin",
                      "& button": {
                        justifyContent: "center",
                      },
                    }}
                  >
                    {STAGE_SEQUENCE.map((stageKey) => (
                      <Tab
                        key={`stage-tab-${stageKey}`}
                        flex={{ base: "0 0 auto", md: "1" }}
                        minW={{ base: "158px", md: "0" }}
                        py={3.5}
                        px={5}
                        whiteSpace="nowrap"
                        textAlign="center"
                        fontSize="sm"
                        lineHeight="short"
                        fontWeight="600"
                        color={CORPORATE_COLORS.muted}
                        borderRadius="10px"
                        borderWidth="0"
                        transition="background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease"
                        _hover={{
                          color: CORPORATE_COLORS.ink,
                          bg: "rgba(255,255,255,0.55)",
                        }}
                        _selected={{
                          color: CORPORATE_COLORS.ink,
                          bg: "white",
                          boxShadow: "0 1px 4px rgba(31, 47, 70, 0.12)",
                        }}
                      >
                        {STAGE_META[stageKey]?.label || stageKey}
                      </Tab>
                    ))}
                  </TabList>

                  <TabPanels pt={4}>
                    {STAGE_SEQUENCE.map((stageKey) => {
                      const meta = STAGE_META[stageKey];
                      const value = stageInputFor(stageInputs, stageKey);
                      const stageUpdate = document?.stageUpdates?.[stageKey];
                      const attachmentState = stageAttachments?.[stageKey] || createEmptyAttachmentState();
                      const editable = canEditStage(stageKey);
                      const isCurrent = requesterStage === stageKey;
                      const stageTagColor =
                        stageKey === "done" ? "green" : stageKey === "conditional" ? "orange" : "blue";

                      return (
                        <TabPanel key={`stage-panel-${stageKey}`} px={0}>
                          <Box
                            border="1px solid"
                            borderColor={isCurrent ? CORPORATE_COLORS.accent : CORPORATE_COLORS.border}
                            borderRadius="8px"
                            p={4}
                            bg="white"
                            boxShadow={isCurrent ? `0 0 0 1px ${CORPORATE_COLORS.accent}` : "none"}
                          >
                            <HStack justify="space-between" mb={3} flexWrap="wrap" spacing={3}>
                              <HStack spacing={2}>
                                <Text fontWeight="semibold">{meta.label}</Text>
                                {requesterStage === stageKey ? (
                                  <Tag colorScheme="blue">Current input step</Tag>
                                ) : null}
                              </HStack>
                              <HStack spacing={2}>
                                <Tag colorScheme={meta.color}>{STATUS_LABEL[stageKey]}</Tag>
                                <Tag variant="subtle" colorScheme={editable ? "green" : "gray"}>
                                  {editable ? "Editable" : "Read only"}
                                </Tag>
                              </HStack>
                            </HStack>

                            <Grid templateColumns={{ base: "1fr", md: "repeat(2, 1fr)" }} gap={3}>
                              <FormControl>
                                <FormLabel>Date of approve</FormLabel>
                                <Input
                                  type="date"
                                  value={value.approveDate || ""}
                                  onChange={handleStageInputChange(stageKey, "approveDate")}
                                  isDisabled={!editable}
                                  {...FIELD_CHROME}
                                />
                              </FormControl>

                              <FormControl>
                                <FormLabel>Comment</FormLabel>
                                <Textarea
                                  rows={2}
                                  value={value.comment || ""}
                                  onChange={handleStageInputChange(stageKey, "comment")}
                                  isDisabled={!editable}
                                  placeholder="Optional"
                                  {...FIELD_CHROME}
                                />
                              </FormControl>

                              <GridItem colSpan={{ base: 1, md: 2 }}>
                                <FormControl>
                                  <FormLabel>File attachment</FormLabel>
                                  <Input
                                    type="file"
                                    onChange={handleStageAttachmentChange(stageKey)}
                                    isDisabled={!editable || attachmentState.isUploading}
                                    p={1}
                                    {...FILE_FIELD_CHROME}
                                  />
                                  {attachmentState.isUploading || attachmentState.error || attachmentState.filePath ? (
                                    <FormHelperText
                                      color={
                                        attachmentState.error
                                          ? "red.500"
                                          : attachmentState.filePath
                                          ? "green.600"
                                          : "gray.500"
                                      }
                                    >
                                      {attachmentState.isUploading
                                        ? `Uploading ${attachmentState.fileName || "file"}...`
                                        : attachmentState.error
                                        ? attachmentState.error
                                        : `Uploaded: ${attachmentState.fileName || attachmentState.filePath}`}
                                    </FormHelperText>
                                  ) : null}
                                  {attachmentState.filePath ? (
                                    <HStack mt={2} spacing={2} flexWrap="wrap">
                                      <Text fontSize="xs" color="gray.500">
                                        Path: {attachmentState.filePath}
                                      </Text>
                                      {editable ? (
                                        <Button size="xs" variant="ghost" onClick={handleClearStageAttachment(stageKey)}>
                                          Clear attachment
                                        </Button>
                                      ) : null}
                                    </HStack>
                                  ) : null}
                                </FormControl>
                              </GridItem>
                            </Grid>

                            <HStack justify="flex-end" mt={4} flexWrap="wrap" spacing={2}>
                                <Button
                                  size="sm"
                                  colorScheme={stageTagColor}
                                  onClick={() => handleRequesterStageUpdate(stageKey, "approve")}
                                  isLoading={stageUpdating && updatingStageKey === stageKey}
                                  isDisabled={!editable || attachmentState.isUploading}
                                  borderRadius="8px"
                                >
                                  Approve
                                </Button>
                                {stageKey === "early" || stageKey === "conditional" ? (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => handleRequesterStageUpdate(stageKey, "skip")}
                                    isLoading={stageUpdating && updatingStageKey === stageKey}
                                    isDisabled={!editable || attachmentState.isUploading}
                                    borderRadius="8px"
                                  >
                                    Skip
                                  </Button>
                                ) : null}
                                <Button
                                  size="sm"
                                  colorScheme="red"
                                  variant="outline"
                                  onClick={() => handleRequesterStageUpdate(stageKey, "reject")}
                                  isLoading={stageUpdating && updatingStageKey === stageKey}
                                  isDisabled={!editable || attachmentState.isUploading}
                                  borderRadius="8px"
                                >
                                  Reject
                                </Button>
                            </HStack>

                            {stageUpdate?.updatedAt ? (
                              <Text fontSize="sm" color="gray.600" mt={3}>
                                Last update:{" "}
                                {new Date(stageUpdate.updatedAt).toLocaleString(undefined, { timeZone: "Asia/Bangkok" })}
                                {stageUpdate?.updatedBy ? ` by ${stageUpdate.updatedBy}` : ""}
                                {stageUpdate?.decision
                                  ? ` — ${String(stageUpdate.decision).toLowerCase()}`
                                  : ""}
                              </Text>
                            ) : null}
                            {stageUpdate?.attachment?.filePath ? (
                              <Text fontSize="sm" color="gray.600" mt={1}>
                                Saved attachment: {stageUpdate.attachment.fileName || stageUpdate.attachment.filePath}
                              </Text>
                            ) : null}
                          </Box>
                        </TabPanel>
                      );
                    })}
                  </TabPanels>
                </Tabs>
              </Box>

            </Stack>
          </GridItem>
        </Grid>
      </Box>
    </Box>
  );
};

export default PrototypeFormPage;
