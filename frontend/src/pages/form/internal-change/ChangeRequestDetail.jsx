import React, { useEffect, useMemo, useState } from "react";
import {
  Badge,
  Box,
  Button,
  Divider,
  Flex,
  FormControl,
  FormLabel,
  Heading,
  HStack,
  Icon,
  Input,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Switch,
  Table,
  Tbody,
  Td,
  Text,
  Textarea,
  Th,
  Thead,
  Tr,
  useToast,
} from "@chakra-ui/react";
import { FiArrowLeft, FiExternalLink } from "react-icons/fi";
import { useNavigate, useParams } from "react-router-dom";
import { internalChangeApi } from "../../../api/internalChange";
import { fetchMyFlowAccess } from "../../../api/access";
import { getAuthItem } from "../../../utils/authStorage";
import uploadApi from "../../../api/uploads";
import { getInternalChangeStatusLabel } from "./constants";

const InfoRow = ({ label, value }) => (
  <Box>
    <Text fontSize="sm" color="gray.500">
      {label}
    </Text>
    <Text fontWeight="medium">{value ?? "-"}</Text>
  </Box>
);

const CONTROL_RANK_OPTIONS = ["", "A", "B", "C"];
const CUSTOMER_STATUS_OPTIONS = ["pending", "approved", "rejected"];
const QA_CLOSEOUT_OPTIONS = ["pending", "in_followup", "completed"];
const EXEC_STATUS_OPTIONS = ["pending", "approved", "conditional", "rejected"];
const normalizeTextKey = (value) => String(value || "").trim().toLowerCase().replace(/\s+/g, "");
const isPcnCoordinatorResponsibility = (value) => {
  const key = normalizeTextKey(value);
  return key.includes("pcnadmin") || key.includes("pcncoordinator") || key.includes("part3.2") || key.includes("part32");
};

const ChangeRequestDetail = () => {
  const toast = useToast();
  const navigate = useNavigate();
  const { id } = useParams();

  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [stepConfig, setStepConfig] = useState([]);
  const [internalChangeResponsibility, setInternalChangeResponsibility] = useState("");
  const [updating, setUpdating] = useState(false);
  const [uploadingType, setUploadingType] = useState("");
  const userRole = useMemo(
    () => (getAuthItem("role") || "").toLowerCase().trim(),
    []
  );
  const userEmail = useMemo(
    () => getAuthItem("email") || "",
    []
  );
  const userName = useMemo(
    () => getAuthItem("name") || "",
    []
  );
  const canPendingBack = useMemo(
    () =>
      [
        "chief",
        "manager",
        "dgm",
        // legacy role
        "dom",
        "j_coordinator",
        "related_manager",
        "qa",
        "cqe",
        "cqe_chief",
        "cqe_manager",
        "fgm",
        "vp",
        "admin",
      ].includes(userRole),
    [userRole]
  );
  const canCancelRequest = useMemo(() => {
    if (!record) return false;
    return userEmail && (record.requesterEmail || "").toLowerCase() === userEmail.toLowerCase();
  }, [userRole, record, userEmail]);
  const [qaForm, setQaForm] = useState({
    jnhkApproval: "no_need",
    jnhkReference: "",
    jnhkSentAt: "",
    monitorRequired: false,
    monitoringPlanNote: "",
    customerApprovalRequired: false,
  });
  const [reviewForm, setReviewForm] = useState({
    qualityImpactResult: "",
    qualityImpactReason: "",
    informCustomerRequired: "no",
    informCustomerRemark: "",
    monitoringRequestRequired: "no",
    monitoringRequestDetail: "",
    followupAuditRequired: "no",
    followupAuditDetail: "",
  });
  const [cqeForm, setCqeForm] = useState({
    controlRank: "",
    execReviewRequired: false,
    execReviewStatus: "",
  });
  const [execForm, setExecForm] = useState({
    fgmComment: "",
    vpComment: "",
  });
  const [jnhkForm, setJnhkForm] = useState({
    jnhkResult: "",
    jnhkApprovedAt: "",
    jnhkComment: "",
    part32RequestFromRequester: "yes",
    part32InformToJnhkDate: "",
    part32JnhkInformDate: "",
    part32GpcnApprovedResult: "",
    part32JnhkRemark: "",
  });
  const [customerForm, setCustomerForm] = useState({
    customerApprovalStatus: "",
    customerApprovalReference: "",
    customerApprovalDate: "",
    customerApprovalComment: "",
  });
  const [qaCloseoutForm, setQaCloseoutForm] = useState({
    qaCloseoutStatus: "",
    qaCloseoutComment: "",
  });
  const [exporting, setExporting] = useState(false);
  const [phaseUpdating, setPhaseUpdating] = useState(false);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const response = await internalChangeApi.getById(Number(id));
        setRecord(response);
      } catch (error) {
        toast({
          title: "Unable to load request detail",
          description: error?.message ?? "Please try again.",
          status: "error",
        });
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [id, toast]);

  useEffect(() => {
    const fetchSteps = async () => {
      try {
        const response = await internalChangeApi.getSteps();
        setStepConfig(response.steps || []);
      } catch {
        // silent
      }
    };
    fetchSteps();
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

  useEffect(() => {
    if (!record) return;
    setQaForm({
      jnhkApproval: record.jnhkApproval || "no_need",
      jnhkReference: record.jnhkReference || "",
      jnhkSentAt: record.jnhkSentAt || "",
      monitorRequired: Boolean(record.monitorRequired),
      monitoringPlanNote: record.monitoringPlanNote || "",
      customerApprovalRequired: Boolean(record.customerApprovalRequired),
    });
    setReviewForm({
      qualityImpactResult: record.qualityImpactResult || "",
      qualityImpactReason: record.qualityImpactReason || "",
      informCustomerRequired: record.informCustomerRequired || "no",
      informCustomerRemark: record.informCustomerRemark || "",
      monitoringRequestRequired: record.monitoringRequestRequired || "no",
      monitoringRequestDetail: record.monitoringRequestDetail || "",
      followupAuditRequired: record.followupAuditRequired || "no",
      followupAuditDetail: record.followupAuditDetail || "",
    });
    setCqeForm({
      controlRank: record.controlRank || "",
      execReviewRequired: Boolean(record.execReviewRequired),
      execReviewStatus: record.execReviewStatus || "",
    });
    setExecForm({
      fgmComment: record.fgmComment || "",
      vpComment: record.vpComment || "",
    });
    setJnhkForm({
      jnhkResult: record.jnhkResult || "",
      jnhkApprovedAt: record.jnhkApprovedAt || "",
      jnhkComment: record.jnhkComment || "",
      part32RequestFromRequester: record.part32RequestFromRequester || "yes",
      part32InformToJnhkDate: record.part32JnhkInformDate || record.part32InformToJnhkDate || "",
      part32JnhkInformDate: record.part32JnhkInformDate || record.part32InformToJnhkDate || "",
      part32GpcnApprovedResult: record.part32GpcnApprovedResult || "",
      part32JnhkRemark: record.part32JnhkRemark || "",
    });
    setCustomerForm({
      customerApprovalStatus: record.customerApprovalStatus || "",
      customerApprovalReference: record.customerApprovalReference || "",
      customerApprovalDate: record.customerApprovalDate || "",
      customerApprovalComment: record.customerApprovalComment || "",
    });
    setQaCloseoutForm({
      qaCloseoutStatus: record.qaCloseoutStatus || "",
      qaCloseoutComment: record.qaCloseoutComment || "",
    });
  }, [record]);

  const handleUpdateFields = async (fields, successMessage = "Request updated") => {
    if (!record) return;
    setUpdating(true);
    try {
      const response = await internalChangeApi.update(record.id, {
        ...fields,
        updatedBy: userName || userRole || "approver",
        updatedByEmail: userEmail,
      });
      setRecord(response.item);
      toast({
        title: successMessage,
        status: "success",
      });
    } catch (error) {
      toast({
        title: "Unable to update request",
        description: error?.message ?? "Please try again.",
        status: "error",
      });
    } finally {
      setUpdating(false);
    }
  };

  const handleAttachmentUpload = async (event, fileType) => {
    const files = Array.from(event?.target?.files || []);
    if (!record || files.length === 0) return;
    setUploadingType(fileType);
    try {
      const uploads = await Promise.all(
        files.map(async (file) => {
          const { filePath, fileName } = await uploadApi.uploadFile(file, {
            maxWidth: 1600,
            maxHeight: 1600,
          });
          return {
            fileName: fileName || file.name,
            fileType,
            filePath,
          };
        })
      );
      await handleUpdateFields(
        { attachments: [...(record.attachments || []), ...uploads] },
        `${uploads.length} attachment${uploads.length > 1 ? "s" : ""} uploaded`
      );
    } finally {
      setUploadingType("");
      if (event?.target) {
        event.target.value = "";
      }
    }
  };

  const downloadAttachment = (attachment) => {
    if (!attachment?.filePath) return;
    const link = document.createElement("a");
    link.href = attachment.filePath;
    link.download = attachment.fileName || "attachment";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const workflowRoles = useMemo(() => {
    const roles = new Set();
    if (userRole) roles.add(userRole);
    if (isPcnCoordinatorResponsibility(internalChangeResponsibility)) {
      roles.add("pcn_coordinator");
    }
    return roles;
  }, [internalChangeResponsibility, userRole]);

  const isRole = (...roles) => roles.some((role) => workflowRoles.has(role));

  const handleExportPdf = async () => {
    if (!record) return;
    setExporting(true);
    try {
      const blob = await internalChangeApi.exportRequestPdf(record.id);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${record.docNo || `icr-${record.id}`}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      toast({
        title: "Unable to export PDF",
        description: error?.message ?? "Please try again.",
        status: "error",
      });
    } finally {
      setExporting(false);
    }
  };

  const implementedList =
    Array.isArray(record?.implementedProcesses) && record.implementedProcesses.length > 0
      ? record.implementedProcesses
      : [record?.detailOfChange].filter(Boolean);
  const routePlan =
    record?.routePlan && typeof record.routePlan === "object" ? record.routePlan : {};
  const attachments = Array.isArray(record?.attachments) ? record.attachments : [];
  const qaPanelVisible = isRole("qa", "cqe", "cqe_manager");
  const cqeStaffVisible = isRole("cqe", "cqe_manager");
  const cqePanelVisible = isRole("cqe_manager");
  const execFgmVisible = isRole("fgm");
  const execVpVisible = isRole("vp");
  const jnhkPanelVisible = isRole("jnhk");
  const pcnPanelVisible = isRole("pcn_coordinator");
  const customerPanelVisible = false;
  const qaCloseoutVisible = userRole === "qa" && record && record.currentStep === "qa_closeout";
  const timelineRows = useMemo(() => {
    if (!record) return [];
    const approvals = Array.isArray(record.approvals) ? record.approvals : [];
    const configs = stepConfig.length
      ? stepConfig
      : approvals.map((item) => ({
          stepKey: item.stepKey,
          label: item.stepLabel,
          role: item.assigneeRole,
        }));
    return configs.map((step) => {
      const approval = approvals.find((item) => item.stepKey === step.stepKey);
      return {
        key: step.stepKey,
        label: step.label,
        role: approval?.assigneeRole || step.role,
        status: approval?.status || "upcoming",
        comment: approval?.comment || "-",
        updated: approval?.actedAt || approval?.dueDate || "-",
      };
    });
  }, [record, stepConfig]);
  const hasActionPanel =
    canPendingBack ||
    canCancelRequest ||
    qaPanelVisible ||
    cqeStaffVisible ||
    cqePanelVisible ||
    execFgmVisible ||
    execVpVisible ||
    jnhkPanelVisible ||
    pcnPanelVisible ||
    customerPanelVisible ||
    qaCloseoutVisible;

  const phase = (record?.phase || "request").toLowerCase();
  const phaseStatus = (record?.phaseStatus || "").toLowerCase();
  const part1Completed = phase !== "request" || phaseStatus === "approved";
  const part2Shown = ["implement", "review", "closure", "completed"].includes(phase);
  const part2Completed = ["review", "closure", "completed"].includes(phase);
  const part3Shown = ["review", "closure", "completed"].includes(phase);
  const part3Completed = ["closure", "completed"].includes(phase);
  const part4Shown = ["closure", "completed"].includes(phase);
  const part4Completed = phase === "completed";

  const PartHeading = ({ title, completed }) => (
    <Flex align="center" gap={3} mb={4} flexWrap="wrap">
      <Heading size="md" color="nhk.blue" borderBottom="2px solid" borderColor="pink.300" pb={2}>
        {title}
      </Heading>
      {completed && (
        <Badge colorScheme="red" px={3} py={1} fontSize="sm">
          Completed
        </Badge>
      )}
    </Flex>
  );

  if (loading) {
    return (
      <Box maxW="1100px" mx="auto" py={10} px={6}>
        <Stack spacing={6}>
          <Skeleton height="28px" />
          <Skeleton height="160px" />
          <Skeleton height="320px" />
        </Stack>
      </Box>
    );
  }

  if (!record) {
    return (
      <Box maxW="1100px" mx="auto" py={10} px={6}>
        <Stack spacing={6} align="center">
          <Text>Request not found.</Text>
          <Button leftIcon={<Icon as={FiArrowLeft} />} onClick={() => navigate("/forms/internal-change")}>
            Back to list
          </Button>
        </Stack>
      </Box>
    );
  }

  const saveQaPanel = () =>
    handleUpdateFields(
      {
        jnhkApproval: qaForm.jnhkApproval,
      },
      "Review routing data saved"
    );

  const saveReviewPanel = () =>
    handleUpdateFields(
      {
        qualityImpactResult: reviewForm.qualityImpactResult,
        qualityImpactReason: reviewForm.qualityImpactReason,
        informCustomerRequired: reviewForm.informCustomerRequired,
        informCustomerRemark: reviewForm.informCustomerRemark,
        monitoringRequestRequired: reviewForm.monitoringRequestRequired,
        monitoringRequestDetail: reviewForm.monitoringRequestDetail,
        followupAuditRequired: reviewForm.followupAuditRequired,
        followupAuditDetail: reviewForm.followupAuditDetail,
      },
      "Part 3.1 review data saved"
    );

  const saveCqePanel = () =>
    handleUpdateFields(
      {
        controlRank: cqeForm.controlRank,
        execReviewRequired: cqeForm.execReviewRequired,
        execReviewStatus: cqeForm.execReviewStatus,
      },
      "CQE/DEV review data saved"
    );

  const saveExecPanel = (type) => {
    const payload =
      type === "fgm"
        ? {
            fgmComment: execForm.fgmComment,
            fgmSignedAt: new Date().toISOString(),
            execReviewStatus: "fgm_approved",
          }
        : {
            vpComment: execForm.vpComment,
            vpSignedAt: new Date().toISOString(),
            execReviewStatus: "vp_approved",
          };
    handleUpdateFields(payload, type === "fgm" ? "Factory GM review recorded" : "VP review recorded");
  };

  const saveJnhkPanel = () =>
    handleUpdateFields(
      {
        jnhkResult: jnhkForm.jnhkResult,
        jnhkApprovedAt: jnhkForm.jnhkApprovedAt || null,
        jnhkComment: jnhkForm.jnhkComment,
      },
      "JHNK decision saved"
    );

  const saveCustomerPanel = () =>
    handleUpdateFields(
      {
        customerApprovalStatus: customerForm.customerApprovalStatus,
        customerApprovalReference: customerForm.customerApprovalReference,
        customerApprovalDate: customerForm.customerApprovalDate || null,
        customerApprovalComment: customerForm.customerApprovalComment,
      },
      "Customer approval updated"
    );

  const saveQaCloseout = () =>
    handleUpdateFields(
      {
        qaCloseoutStatus: qaCloseoutForm.qaCloseoutStatus,
        qaCloseoutComment: qaCloseoutForm.qaCloseoutComment,
        qaCloseoutCompletedAt: new Date().toISOString(),
        qaCloseoutCompletedBy: userEmail,
      },
      "QA close-out noted"
    );

  const submitPendingBack = async () => {
    if (!record) return;
    const reason = window.prompt("Please provide reason for pending back:");
    if (!reason || !reason.trim()) return;
    setPhaseUpdating(true);
    try {
      const response = await internalChangeApi.pendingBack(record.id, reason.trim(), {
        actorRole: userRole,
        actorEmail: userEmail,
      });
      setRecord(response.item);
      toast({
        title: "Pending back submitted",
        status: "success",
      });
    } catch (error) {
      toast({
        title: "Unable to submit pending back",
        description: error?.message ?? "Please try again.",
        status: "error",
      });
    } finally {
      setPhaseUpdating(false);
    }
  };

  const submitCancelRequest = async () => {
    if (!record) return;
    const reason = window.prompt("Please provide cancellation reason:");
    if (!reason || !reason.trim()) return;
    setPhaseUpdating(true);
    try {
      const response = await internalChangeApi.cancelRequest(record.id, reason.trim(), {
        actorRole: userRole,
        actorEmail: userEmail,
      });
      setRecord(response.item);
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
      setPhaseUpdating(false);
    }
  };

  const submitJnhkFromPcn = async () => {
    if (!record) return;
    setPhaseUpdating(true);
    try {
      const response = await internalChangeApi.submitJnhk(record.id, {
        actorRole: userRole,
        actorEmail: userEmail,
      });
      setRecord(response.item);
      toast({
        title: "Submitted to JNHK",
        status: "success",
      });
    } catch (error) {
      toast({
        title: "Unable to submit JNHK",
        description: error?.message ?? "Please try again.",
        status: "error",
      });
    } finally {
      setPhaseUpdating(false);
    }
  };

  const saveJnhkResultFromPcn = async () => {
    if (!record) return;
    const hasText = (value) => String(value ?? "").trim().length > 0;
    const missingPart32 = [];
    if (!["yes", "no"].includes(jnhkForm.part32RequestFromRequester)) {
      missingPart32.push("Request from requester (Yes/No)");
    }
    if (!hasText(jnhkForm.part32JnhkInformDate)) {
      missingPart32.push("JNHK inform Date");
    }
    if (!["approved", "conditional", "rejected"].includes(jnhkForm.part32GpcnApprovedResult)) {
      missingPart32.push("JNHK G-PCN approved result");
    }
    if (["conditional", "rejected"].includes(jnhkForm.part32GpcnApprovedResult) && !hasText(jnhkForm.part32JnhkRemark)) {
      missingPart32.push("Optional instruction/remark from JNHK");
    }
    if (missingPart32.length > 0) {
      toast({
        title: "Missing required Part 3.2 fields",
        description: missingPart32.join(", "),
        status: "warning",
      });
      return;
    }
    if (!jnhkForm.jnhkResult) {
      toast({
        title: "Please select JNHK result",
        status: "warning",
      });
      return;
    }
    setPhaseUpdating(true);
    try {
      await handleUpdateFields(
        {
          jnhkResult: jnhkForm.jnhkResult,
          jnhkApprovedAt: jnhkForm.jnhkApprovedAt || null,
          jnhkComment: jnhkForm.jnhkComment || "",
          part32RequestFromRequester: jnhkForm.part32RequestFromRequester,
          part32InformToJnhkDate: jnhkForm.part32JnhkInformDate || null,
          part32JnhkInformDate: jnhkForm.part32JnhkInformDate || null,
          part32GpcnApprovedResult: jnhkForm.part32GpcnApprovedResult || "",
          part32JnhkRemark: jnhkForm.part32JnhkRemark || "",
        },
        "JNHK / Part 3.2 data updated"
      );
    } finally {
      setPhaseUpdating(false);
    }
  };

  return (
    <Box maxW="1100px" mx="auto" py={10} px={6}>
      <Stack spacing={6}>
        <Flex align="center" justify="space-between">
          <Button variant="ghost" leftIcon={<Icon as={FiArrowLeft} />} onClick={() => navigate(-1)}>
            Back
          </Button>
          <Stack direction={{ base: "column", md: "row" }} spacing={3}>
            {record && (
              <Button
                variant="outline"
                onClick={() => navigate(`/forms/internal-change/${record.id}/edit`)}
              >
                Open full customer form
              </Button>
            )}
            <Button
              variant="outline"
              leftIcon={<Icon as={FiExternalLink} />}
              onClick={() => navigate(`/forms/internal-change/new?copy=${record.id}`)}
            >
              Create new revision from this request
            </Button>
            <Button
              colorScheme="red"
              variant="outline"
              isLoading={exporting}
              onClick={handleExportPdf}
              isDisabled={record.status === "draft"}
            >
              Export PDF
            </Button>
          </Stack>
        </Flex>

        <Box bg="white" borderRadius="16px" boxShadow="sm" p={6}>
          <Flex justify="space-between" align={{ base: "flex-start", md: "center" }} mb={4}>
            <Box>
              <Heading size="lg" color="nhk.blue">
                Internal Change Request
              </Heading>
              <Text color="gray.500">Document No. {record.docNo || "-"}</Text>
            </Box>
            <Stack direction="row" spacing={3}>
              <Badge colorScheme={getStatusColor(record.status)} px={3} py={1}>
                {record.status || "-"}
              </Badge>
              <Badge colorScheme="blue" px={3} py={1}>
                Step: {record.currentStep || "-"}
              </Badge>
              <Badge colorScheme="purple" px={3} py={1}>
                Phase: {record.phase || "request"}
              </Badge>
              <Badge colorScheme={getStatusColor(record.phaseStatus || "")} px={3} py={1}>
                Phase status: {record.phaseStatus || "-"}
              </Badge>
            </Stack>
          </Flex>

          <Divider my={4} />

          <SimpleGrid columns={{ base: 1, md: 2 }} spacing={6}>
            <InfoRow label="Requester" value={record.requesterName} />
            <InfoRow label="Requester email" value={record.requesterEmail} />
            <InfoRow label="Department" value={record.requesterDepartment} />
            <InfoRow label="Issue date" value={record.issueDate} />
            <InfoRow label="Customer" value={record.customerName} />
            <InfoRow label="Model" value={record.modelName} />
            <InfoRow label="Part No." value={record.partNo} />
            <InfoRow label="Revision" value={record.revision} />
          </SimpleGrid>
        </Box>

        <Box bg="white" borderRadius="16px" boxShadow="sm" p={6}>
          <PartHeading title="Part 1 — Proposal of change request and impact assessment" completed={part1Completed} />
          <Stack spacing={3}>
            <InfoRow
              label="Control items"
              value={Array.isArray(record.controlItems) ? record.controlItems.join(", ") : record.controlItems}
            />
            <Box>
              <Text fontSize="sm" color="gray.500">
                Implemented processes
              </Text>
              <Stack spacing={1} mt={1}>
                {implementedList.length > 0 ? (
                  implementedList.map((line, idx) => (
                    <Badge key={`impl-${idx}`} colorScheme="gray" variant="subtle" alignSelf="flex-start">
                      {line}
                    </Badge>
                  ))
                ) : (
                  <Text>-</Text>
                )}
              </Stack>
            </Box>
            <InfoRow label="Detail of change" value={record.detailOfChange} />
            <InfoRow label="Reason of change" value={record.reasonOfChange} />
            <InfoRow label="Urgency" value={record.urgencyType || "-"} />
            <InfoRow label="Specific impact" value={record.specificImpact || "-"} />
            <InfoRow label="Change classification" value={record.changeClassification || "-"} />
            <InfoRow label="Trial before change" value={record.trialBeforeChange || "-"} />
            <InfoRow label="Trial plan date" value={record.trialPlanDate || "-"} />
            <InfoRow label="Expected permanent date" value={record.expectedPermanentDate || "-"} />
            <InfoRow label="Requester section checked by" value={record.requesterSectionCheckedBy || "-"} />
            <InfoRow label="Requester section checked date" value={record.requesterSectionCheckedAt || "-"} />
            <InfoRow label="Requester section remark" value={record.requesterSectionRemark || "-"} />
            <InfoRow label="Customer form version" value={record.customerFormVersion || "-"} />
            <InfoRow label="Customer PCN no." value={record.customerFormMeta?.pcnNo || "-"} />
            <InfoRow label="Customer status label" value={getInternalChangeStatusLabel(record)} />
          </Stack>
        </Box>

        {part2Shown && (
        <Box bg="white" borderRadius="16px" boxShadow="sm" p={6}>
          <PartHeading title="Part 2 — Implement request change" completed={part2Completed} />
          <SimpleGrid columns={{ base: 1, md: 2 }} spacing={6}>
            <InfoRow label="Site / Plant" value={record.siteName} />
            <InfoRow
              label="Impacted units"
              value={
                Array.isArray(record.impactedUnits) && record.impactedUnits.length > 0
                  ? record.impactedUnits.join(", ")
                  : "-"
              }
            />
            <InfoRow label="Apply to other sites" value={record.applyToOtherSites} />
            <InfoRow label="Need JNHK approval" value={record.jnhkApproval} />
            <InfoRow
              label="JNHK conditions"
              value={Array.isArray(record.jnhkConditions) && record.jnhkConditions.length > 0 ? record.jnhkConditions.join(", ") : "-"}
            />
            <InfoRow label="Plan effective date" value={record.planEffectiveDate} />
            <InfoRow label="Implemented date" value={record.implementedDate} />
            <InfoRow
              label="Ask for approval before change"
              value={record.askForApprovedBeforeChange ? "Yes" : "No"}
            />
            <InfoRow
              label="Implemented before approved"
              value={record.implementBeforeApproved ? "Yes" : "No"}
            />
            <InfoRow label="Reason before approved" value={record.reasonImplementBeforeApproved} />
            <InfoRow label="Customer contact name" value={routePlan.customerContact?.name || "-"} />
            <InfoRow label="Customer contact email" value={routePlan.customerContact?.email || "-"} />
            <InfoRow label="Customer contact department" value={routePlan.customerContact?.department || "-"} />
            <InfoRow
              label="Part 1 concerned sections"
              value={Array.isArray(record.part1ConcernedSections) ? record.part1ConcernedSections.join(", ") || "-" : "-"}
            />
          </SimpleGrid>
        </Box>
        )}

        {part3Shown && (
        <Box bg="white" borderRadius="16px" boxShadow="sm" p={6}>
          <PartHeading title="Part 3 — TNHK PCN review result and approval / Global PCN JNHK" completed={part3Completed} />
          <SimpleGrid columns={{ base: 1, md: 2 }} spacing={6}>
            <InfoRow label="Control rank" value={record.controlRank || "-"} />
            <InfoRow label="Phase" value={record.phase || "-"} />
            <InfoRow label="Phase status" value={record.phaseStatus || "-"} />
            <InfoRow label="Phase step" value={record.phaseStep || "-"} />
            <InfoRow label="Pending reason" value={record.pendingReason || "-"} />
            <InfoRow label="Cancel reason" value={record.cancelReason || "-"} />
            <InfoRow label="Quality impact result" value={record.qualityImpactResult || "-"} />
            <InfoRow label="Quality impact reason" value={record.qualityImpactReason || "-"} />
            <InfoRow label="Monitoring required" value={record.monitorRequired ? "Yes" : "No"} />
            <InfoRow label="Follow-up status" value={record.followupStatus || "-"} />
            <InfoRow label="Part 3.2 Request from requester (Yes/No)" value={record.part32RequestFromRequester || "-"} />
            <InfoRow label="Part 3.2 JNHK inform Date" value={record.part32JnhkInformDate || record.part32InformToJnhkDate || "-"} />
            <InfoRow label="Part 3.2 JNHK G-PCN approved result" value={record.part32GpcnApprovedResult || "-"} />
            <InfoRow label="Part 3.2 Optional instruction/remark from JNHK" value={record.part32JnhkRemark || "-"} />
            <InfoRow label="Part 1 review rows" value={`${Array.isArray(record.part1ReviewRows) ? record.part1ReviewRows.length : 0} rows`} />
            <InfoRow label="Part 2 review rows" value={`${Array.isArray(record.part2ReviewRows) ? record.part2ReviewRows.length : 0} rows`} />
            <InfoRow
              label="Part 3 sign-off"
              value={record.part3SignoffMatrix ? JSON.stringify(record.part3SignoffMatrix) : "-"}
            />
            <InfoRow
              label="Part 4 closure sign-off"
              value={record.part4ClosureSignoff ? JSON.stringify(record.part4ClosureSignoff) : "-"}
            />
          </SimpleGrid>
        </Box>
        )}

        {part4Shown && (
        <Box bg="white" borderRadius="16px" boxShadow="sm" p={6}>
          <PartHeading title="Part 4 — Result form and internal approval" completed={part4Completed} />
          <SimpleGrid columns={{ base: 1, md: 2 }} spacing={6}>
            <InfoRow label="4.1 Changes implement date for traceability + detail" value={record.closureTraceabilityDetail || "-"} />
            <InfoRow label="4.2 Documents updated + details" value={record.closureDocumentsUpdatedDetail || "-"} />
            <InfoRow label="4.3 Customer approval result (ref 3.1.2)" value={record.closureCustomerApprovalResult || "-"} />
            <InfoRow label="4.3 Customer approval details" value={record.closureCustomerApprovalDetail || "-"} />
            <InfoRow label="4.4 Monitoring data result after change (ref 3.1.3)" value={record.closureMonitoringResultRequired || "-"} />
            <InfoRow label="4.4 Monitoring data result details" value={record.closureMonitoringResultDetail || "-"} />
            <InfoRow label="4.5 Follow-up/audit result (ref 3.1.4)" value={record.closureFollowupAuditRequired || "-"} />
            <InfoRow label="4.5 Follow-up/audit details" value={record.closureFollowupAuditDetail || "-"} />
          </SimpleGrid>
        </Box>
        )}

        {hasActionPanel && (
          <Box bg="white" borderRadius="16px" boxShadow="sm" p={6}>
            <Heading size="md" mb={4} color="nhk.blue">
              3. Approval inputs
            </Heading>
            <Stack spacing={4}>
              <ActionCard title="Phase controls" subtitle="Support Pending back and cancellation loops.">
                <HStack spacing={3} flexWrap="wrap">
                  {canPendingBack && (
                    <Button colorScheme="orange" variant="outline" onClick={submitPendingBack} isLoading={phaseUpdating}>
                      Pending back to requester
                    </Button>
                  )}
                  {canCancelRequest && (
                    <Button colorScheme="red" variant="outline" onClick={submitCancelRequest} isLoading={phaseUpdating}>
                      Cancel request
                    </Button>
                  )}
                </HStack>
              </ActionCard>

              {pcnPanelVisible && (
                <ActionCard title="PCN coordinator (Part 3.2: Global PCN / JNHK)" subtitle="Submit to JNHK and record final result.">
                  <HStack spacing={3} mb={4} flexWrap="wrap">
                    <Button colorScheme="blue" onClick={submitJnhkFromPcn} isLoading={phaseUpdating}>
                      Submit to JNHK
                    </Button>
                  </HStack>
                  <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
                    <FormControl>
                      <FormLabel>3.2.1 Request from requester (Yes/No)</FormLabel>
                      <Select
                        value={jnhkForm.part32RequestFromRequester}
                        onChange={(event) =>
                          setJnhkForm((prev) => ({ ...prev, part32RequestFromRequester: event.target.value }))
                        }
                      >
                        <option value="yes">Yes</option>
                        <option value="no">No</option>
                      </Select>
                    </FormControl>
                    <FormControl>
                      <FormLabel>3.2.2 JNHK inform Date</FormLabel>
                      <Input
                        type="date"
                        value={jnhkForm.part32JnhkInformDate || ""}
                        onChange={(event) =>
                          setJnhkForm((prev) => ({ ...prev, part32JnhkInformDate: event.target.value }))
                        }
                      />
                    </FormControl>
                    <FormControl>
                      <FormLabel>3.2.3 JNHK G-PCN approved result</FormLabel>
                      <Select
                        placeholder="Select"
                        value={jnhkForm.part32GpcnApprovedResult}
                        onChange={(event) =>
                          setJnhkForm((prev) => ({ ...prev, part32GpcnApprovedResult: event.target.value }))
                        }
                      >
                        <option value="approved">approved</option>
                        <option value="conditional">conditional</option>
                        <option value="rejected">rejected</option>
                      </Select>
                    </FormControl>
                    <FormControl>
                      <FormLabel>JNHK result</FormLabel>
                      <Select
                        placeholder="Select"
                        value={jnhkForm.jnhkResult}
                        onChange={(event) =>
                          setJnhkForm((prev) => ({ ...prev, jnhkResult: event.target.value }))
                        }
                      >
                        <option value="approved">approved</option>
                        <option value="conditional">conditional</option>
                        <option value="rejected">rejected</option>
                      </Select>
                    </FormControl>
                    <FormControl>
                      <FormLabel>Result date</FormLabel>
                      <Input
                        type="date"
                        value={jnhkForm.jnhkApprovedAt || ""}
                        onChange={(event) =>
                          setJnhkForm((prev) => ({ ...prev, jnhkApprovedAt: event.target.value }))
                        }
                      />
                    </FormControl>
                  </SimpleGrid>
                  <FormControl mt={4}>
                    <FormLabel>Comment</FormLabel>
                    <Textarea
                      rows={3}
                      value={jnhkForm.jnhkComment}
                      onChange={(event) =>
                        setJnhkForm((prev) => ({ ...prev, jnhkComment: event.target.value }))
                      }
                    />
                  </FormControl>
                  <FormControl mt={4}>
                    <FormLabel>Optional instruction/remark from JNHK</FormLabel>
                    <Textarea
                      rows={2}
                      value={jnhkForm.part32JnhkRemark}
                      onChange={(event) =>
                        setJnhkForm((prev) => ({ ...prev, part32JnhkRemark: event.target.value }))
                      }
                    />
                  </FormControl>
                  <Button mt={4} colorScheme="blue" onClick={saveJnhkResultFromPcn} isLoading={phaseUpdating}>
                    Save JNHK result
                  </Button>
                </ActionCard>
              )}

              {qaPanelVisible && (
                <ActionCard title="Review routing / notification flags" subtitle="Manage JNHK, monitoring, and customer-approval settings for Part 3.">
                  <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
                    <FormControl>
                      <FormLabel>Need JNHK approval?</FormLabel>
                      <Select
                        value={qaForm.jnhkApproval}
                        onChange={(event) =>
                          setQaForm((prev) => ({ ...prev, jnhkApproval: event.target.value }))
                        }
                      >
                        <option value="need">Need</option>
                        <option value="no_need">No need</option>
                      </Select>
                    </FormControl>
                  </SimpleGrid>
                  <Button mt={4} colorScheme="red" onClick={saveQaPanel} isLoading={updating}>
                    Save review routing
                  </Button>
                </ActionCard>
              )}

              {cqeStaffVisible && (
                <ActionCard title="CQE / DEV staff (Part 3.1)" subtitle="Customer parity fields: quality impact, customer inform, monitoring, and audit request.">
                  <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
                    <FormControl>
                      <FormLabel>3.1.1 Quality impact result</FormLabel>
                      <Select
                        placeholder="Select"
                        value={reviewForm.qualityImpactResult}
                        onChange={(event) =>
                          setReviewForm((prev) => ({ ...prev, qualityImpactResult: event.target.value }))
                        }
                      >
                        <option value="pass">Pass</option>
                        <option value="not_pass">Not Pass</option>
                        <option value="pending">Pending</option>
                      </Select>
                    </FormControl>
                    <FormControl>
                      <FormLabel>3.1.2 Inform change to customer</FormLabel>
                      <Select
                        value={reviewForm.informCustomerRequired}
                        onChange={(event) =>
                          setReviewForm((prev) => ({ ...prev, informCustomerRequired: event.target.value }))
                        }
                      >
                        <option value="yes">Yes</option>
                        <option value="no">No</option>
                      </Select>
                    </FormControl>
                    <FormControl>
                      <FormLabel>3.1.3 Request monitoring data</FormLabel>
                      <Select
                        value={reviewForm.monitoringRequestRequired}
                        onChange={(event) =>
                          setReviewForm((prev) => ({ ...prev, monitoringRequestRequired: event.target.value }))
                        }
                      >
                        <option value="yes">Yes</option>
                        <option value="no">No</option>
                      </Select>
                    </FormControl>
                    <FormControl>
                      <FormLabel>3.1.4 Request follow-up/audit</FormLabel>
                      <Select
                        value={reviewForm.followupAuditRequired}
                        onChange={(event) =>
                          setReviewForm((prev) => ({ ...prev, followupAuditRequired: event.target.value }))
                        }
                      >
                        <option value="yes">Yes</option>
                        <option value="no">No</option>
                      </Select>
                    </FormControl>
                  </SimpleGrid>
                  <FormControl mt={4}>
                    <FormLabel>Quality impact reason / remark</FormLabel>
                    <Textarea
                      rows={2}
                      value={reviewForm.qualityImpactReason}
                      onChange={(event) =>
                        setReviewForm((prev) => ({ ...prev, qualityImpactReason: event.target.value }))
                      }
                    />
                  </FormControl>
                  <FormControl mt={4}>
                    <FormLabel>Inform customer remark</FormLabel>
                    <Textarea
                      rows={2}
                      value={reviewForm.informCustomerRemark}
                      onChange={(event) =>
                        setReviewForm((prev) => ({ ...prev, informCustomerRemark: event.target.value }))
                      }
                    />
                  </FormControl>
                  <FormControl mt={4}>
                    <FormLabel>Monitoring request detail</FormLabel>
                    <Textarea
                      rows={2}
                      value={reviewForm.monitoringRequestDetail}
                      onChange={(event) =>
                        setReviewForm((prev) => ({ ...prev, monitoringRequestDetail: event.target.value }))
                      }
                    />
                  </FormControl>
                  <FormControl mt={4}>
                    <FormLabel>Follow-up/audit request detail</FormLabel>
                    <Textarea
                      rows={2}
                      value={reviewForm.followupAuditDetail}
                      onChange={(event) =>
                        setReviewForm((prev) => ({ ...prev, followupAuditDetail: event.target.value }))
                      }
                    />
                  </FormControl>
                  <Button mt={4} colorScheme="red" onClick={saveReviewPanel} isLoading={updating}>
                    Save Part 3.1 review
                  </Button>
                </ActionCard>
              )}

              {cqePanelVisible && (
                <ActionCard
                  title="CQE/DEV manager"
                  subtitle="Define control rank and executive routing requirements."
                >
                  <SimpleGrid columns={{ base: 1, md: 3 }} spacing={4}>
                    <FormControl>
                      <FormLabel>Control rank</FormLabel>
                      <Select
                        value={cqeForm.controlRank}
                        onChange={(event) =>
                          setCqeForm((prev) => ({ ...prev, controlRank: event.target.value }))
                        }
                      >
                        {CONTROL_RANK_OPTIONS.map((option) => (
                          <option key={option || "none"} value={option}>
                            {option ? `Rank ${option}` : "Not set"}
                          </option>
                        ))}
                      </Select>
                    </FormControl>
                    <FormControl display="flex" alignItems="center">
                      <Switch
                        mr={3}
                        isChecked={cqeForm.execReviewRequired}
                        onChange={(event) =>
                          setCqeForm((prev) => ({ ...prev, execReviewRequired: event.target.checked }))
                        }
                      />
                      <FormLabel mb="0">Exec approval required</FormLabel>
                    </FormControl>
                    <FormControl>
                      <FormLabel>Executive review status</FormLabel>
                      <Select
                        value={cqeForm.execReviewStatus}
                        onChange={(event) =>
                          setCqeForm((prev) => ({ ...prev, execReviewStatus: event.target.value }))
                        }
                      >
                        <option value="">Not set</option>
                        {EXEC_STATUS_OPTIONS.map((status) => (
                          <option key={status} value={status}>
                            {status}
                          </option>
                        ))}
                      </Select>
                    </FormControl>
                  </SimpleGrid>
                  <Button mt={4} colorScheme="red" onClick={saveCqePanel} isLoading={updating}>
                    Save CQE/DEV data
                  </Button>
                </ActionCard>
              )}

              {execFgmVisible && (
                <ActionCard title="Factory GM" subtitle="Review and sign for control rank A/B changes.">
                  <FormControl>
                    <FormLabel>Comment / conditions</FormLabel>
                    <Textarea
                      rows={3}
                      value={execForm.fgmComment}
                      onChange={(event) =>
                        setExecForm((prev) => ({ ...prev, fgmComment: event.target.value }))
                      }
                      placeholder="Add remarks for VP / QA."
                    />
                  </FormControl>
                  <Button mt={4} colorScheme="red" onClick={() => saveExecPanel("fgm")} isLoading={updating}>
                    Save GM approval
                  </Button>
                </ActionCard>
              )}

              {execVpVisible && (
                <ActionCard title="VP review" subtitle="Provide final executive sign-off.">
                  <FormControl>
                    <FormLabel>Comment</FormLabel>
                    <Textarea
                      rows={3}
                      value={execForm.vpComment}
                      onChange={(event) =>
                        setExecForm((prev) => ({ ...prev, vpComment: event.target.value }))
                      }
                      placeholder="Conditions / remarks"
                    />
                  </FormControl>
                  <Button mt={4} colorScheme="red" onClick={() => saveExecPanel("vp")} isLoading={updating}>
                    Save VP approval
                  </Button>
                </ActionCard>
              )}

              {jnhkPanelVisible && (
                <ActionCard title="JHNK liaison" subtitle="Record result from JHNK and attach evidence.">
                  <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
                    <FormControl>
                      <FormLabel>Result</FormLabel>
                      <Select
                        placeholder="Select"
                        value={jnhkForm.jnhkResult}
                        onChange={(event) =>
                          setJnhkForm((prev) => ({ ...prev, jnhkResult: event.target.value }))
                        }
                      >
                        {EXEC_STATUS_OPTIONS.map((status) => (
                          <option key={status} value={status}>
                            {status}
                          </option>
                        ))}
                      </Select>
                    </FormControl>
                    <FormControl>
                      <FormLabel>Approval date</FormLabel>
                      <Input
                        type="date"
                        value={jnhkForm.jnhkApprovedAt || ""}
                        onChange={(event) =>
                          setJnhkForm((prev) => ({ ...prev, jnhkApprovedAt: event.target.value }))
                        }
                      />
                    </FormControl>
                  </SimpleGrid>
                  <FormControl mt={4}>
                    <FormLabel>Comments</FormLabel>
                    <Textarea
                      rows={3}
                      value={jnhkForm.jnhkComment}
                      onChange={(event) =>
                        setJnhkForm((prev) => ({ ...prev, jnhkComment: event.target.value }))
                      }
                    />
                  </FormControl>
                  <FormControl mt={4}>
                    <FormLabel>Attach approval file</FormLabel>
                    <Input
                      type="file"
                      onChange={(event) => handleAttachmentUpload(event, "jnhk_approval")}
                      isDisabled={uploadingType === "jnhk_approval"}
                    />
                  </FormControl>
                  <Button mt={4} colorScheme="red" onClick={saveJnhkPanel} isLoading={updating}>
                    Save JHNK data
                  </Button>
                </ActionCard>
              )}

              {customerPanelVisible && (
                <ActionCard title="Customer approval" subtitle="Record customer acknowledgement.">
                  <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
                    <FormControl>
                      <FormLabel>Status</FormLabel>
                      <Select
                        value={customerForm.customerApprovalStatus}
                        onChange={(event) =>
                          setCustomerForm((prev) => ({
                            ...prev,
                            customerApprovalStatus: event.target.value,
                          }))
                        }
                      >
                        <option value="">Not set</option>
                        {CUSTOMER_STATUS_OPTIONS.map((status) => (
                          <option key={status} value={status}>
                            {status}
                          </option>
                        ))}
                      </Select>
                    </FormControl>
                    <FormControl>
                      <FormLabel>Reference number</FormLabel>
                      <Input
                        value={customerForm.customerApprovalReference}
                        onChange={(event) =>
                          setCustomerForm((prev) => ({
                            ...prev,
                            customerApprovalReference: event.target.value,
                          }))
                        }
                      />
                    </FormControl>
                    <FormControl>
                      <FormLabel>Approval date</FormLabel>
                      <Input
                        type="date"
                        value={customerForm.customerApprovalDate || ""}
                        onChange={(event) =>
                          setCustomerForm((prev) => ({
                            ...prev,
                            customerApprovalDate: event.target.value,
                          }))
                        }
                      />
                    </FormControl>
                  </SimpleGrid>
                  <FormControl mt={4}>
                    <FormLabel>Comment</FormLabel>
                    <Textarea
                      rows={3}
                      value={customerForm.customerApprovalComment}
                      onChange={(event) =>
                        setCustomerForm((prev) => ({
                          ...prev,
                          customerApprovalComment: event.target.value,
                        }))
                      }
                    />
                  </FormControl>
                  <FormControl mt={4}>
                    <FormLabel>Attach customer approval</FormLabel>
                    <Input
                      type="file"
                      onChange={(event) => handleAttachmentUpload(event, "customer_approval")}
                      isDisabled={uploadingType === "customer_approval"}
                    />
                  </FormControl>
                  <Button mt={4} colorScheme="red" onClick={saveCustomerPanel} isLoading={updating}>
                    Save customer approval
                  </Button>
                </ActionCard>
              )}

              {qaCloseoutVisible && (
                <ActionCard title="QA close-out" subtitle="Confirm completion and archive evidence.">
                  <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
                    <FormControl>
                      <FormLabel>Status</FormLabel>
                      <Select
                        value={qaCloseoutForm.qaCloseoutStatus}
                        onChange={(event) =>
                          setQaCloseoutForm((prev) => ({
                            ...prev,
                            qaCloseoutStatus: event.target.value,
                          }))
                        }
                      >
                        <option value="">Not set</option>
                        {QA_CLOSEOUT_OPTIONS.map((status) => (
                          <option key={status} value={status}>
                            {status}
                          </option>
                        ))}
                      </Select>
                    </FormControl>
                  </SimpleGrid>
                  <FormControl mt={4}>
                    <FormLabel>Comment</FormLabel>
                    <Textarea
                      rows={3}
                      value={qaCloseoutForm.qaCloseoutComment}
                      onChange={(event) =>
                        setQaCloseoutForm((prev) => ({
                          ...prev,
                          qaCloseoutComment: event.target.value,
                        }))
                      }
                    />
                  </FormControl>
                  <Button mt={4} colorScheme="red" onClick={saveQaCloseout} isLoading={updating}>
                    Save close-out log
                  </Button>
                </ActionCard>
              )}
            </Stack>
          </Box>
        )}

        <Box bg="white" borderRadius="16px" boxShadow="sm" p={6}>
          <Heading size="md" mb={4} color="nhk.blue">
            4. Related documents
          </Heading>
          <Table variant="simple">
            <Thead bg="gray.50">
              <Tr>
                <Th>Document name</Th>
                <Th>Document No.</Th>
                <Th>Responsible</Th>
                <Th>Due date</Th>
              </Tr>
            </Thead>
            <Tbody>
              {Array.isArray(record.relatedDocuments) && record.relatedDocuments.length > 0 ? (
                record.relatedDocuments.map((doc) => (
                  <Tr key={doc.id || `${doc.documentName}-${doc.documentNumber}`}>
                    <Td>{doc.documentName || "-"}</Td>
                    <Td>{doc.documentNumber || "-"}</Td>
                    <Td>{doc.responsible || "-"}</Td>
                    <Td>{doc.dueDate || "-"}</Td>
                  </Tr>
                ))
              ) : (
                <Tr>
                  <Td colSpan={4} textAlign="center" py={6} color="gray.500">
                    No related documents recorded.
                  </Td>
                </Tr>
              )}
            </Tbody>
          </Table>
        </Box>

        <Box bg="white" borderRadius="16px" boxShadow="sm" p={6}>
          <Heading size="md" mb={4} color="nhk.blue">
            5. Attachments
          </Heading>
          <Table variant="simple">
            <Thead bg="gray.50">
              <Tr>
                <Th>Name</Th>
                <Th>Type</Th>
                <Th textAlign="right">Actions</Th>
              </Tr>
            </Thead>
            <Tbody>
              {attachments.length > 0 ? (
                attachments.map((file) => (
                  <Tr key={`${file.id || file.fileName}-${file.filePath}`}>
                    <Td>{file.fileName || "-"}</Td>
                    <Td textTransform="capitalize">{file.fileType || "-"}</Td>
                    <Td textAlign="right">
                      <Button size="sm" variant="ghost" onClick={() => downloadAttachment(file)}>
                        Download
                      </Button>
                    </Td>
                  </Tr>
                ))
              ) : (
                <Tr>
                  <Td colSpan={3} textAlign="center" color="gray.500" py={6}>
                    No attachments available.
                  </Td>
                </Tr>
              )}
            </Tbody>
          </Table>
        </Box>

        {Array.isArray(record.approvals) && record.approvals.length > 0 && (
          <Box bg="white" borderRadius="16px" boxShadow="sm" p={6}>
            <Heading size="md" mb={4} color="nhk.blue">
              6. Approval timeline
            </Heading>
            <Table variant="simple">
              <Thead bg="gray.50">
                <Tr>
                  <Th>Step</Th>
                  <Th>Role</Th>
                  <Th>Status</Th>
                  <Th>Comment</Th>
                  <Th>Updated</Th>
                </Tr>
              </Thead>
              <Tbody>
                {timelineRows.map((row) => (
                  <Tr key={row.key}>
                    <Td>{row.label}</Td>
                    <Td>{row.role || "-"}</Td>
                    <Td>
                      <Badge colorScheme={getStatusColor(row.status)}>{row.status}</Badge>
                    </Td>
                    <Td>{row.comment}</Td>
                    <Td>
                      {row.updated
                        ? new Date(row.updated).toLocaleString(undefined, {
                            timeZone: "Asia/Bangkok",
                          })
                        : "-"}
                    </Td>
                  </Tr>
                ))}
              </Tbody>
            </Table>
          </Box>
        )}

        {Array.isArray(record.followups) && record.followups.length > 0 && (
          <Box bg="white" borderRadius="16px" boxShadow="sm" p={6}>
            <Heading size="md" mb={4} color="nhk.blue">
              7. Follow-up items
            </Heading>
            <Table variant="simple">
              <Thead bg="gray.50">
                <Tr>
                  <Th>Type</Th>
                  <Th>Responsible</Th>
                  <Th>Due date</Th>
                  <Th>Status</Th>
                  <Th>Result</Th>
                  <Th>Comment</Th>
                  <Th>Updated</Th>
                </Tr>
              </Thead>
              <Tbody>
                {record.followups.map((item) => (
                  <Tr key={item.id}>
                    <Td textTransform="capitalize">{item.itemType}</Td>
                    <Td>{item.responsible || "-"}</Td>
                    <Td>{item.dueDate || "-"}</Td>
                    <Td>
                      <Badge colorScheme={getStatusColor(item.status)}>{item.status}</Badge>
                    </Td>
                    <Td>{item.result || "-"}</Td>
                    <Td>{item.comment || "-"}</Td>
                    <Td>
                      {item.updatedAt
                        ? new Date(item.updatedAt).toLocaleString(undefined, {
                            timeZone: "Asia/Bangkok",
                          })
                        : "-"}
                    </Td>
                  </Tr>
                ))}
              </Tbody>
            </Table>
          </Box>
        )}

        <Box bg="white" borderRadius="16px" boxShadow="sm" p={6}>
          <Heading size="md" mb={4} color="nhk.blue">
            8. System information
          </Heading>
          <SimpleGrid columns={{ base: 1, md: 3 }} spacing={6}>
            <InfoRow
              label="Created at"
              value={
                record.createdAt
                  ? new Date(record.createdAt).toLocaleString(undefined, {
                      timeZone: "Asia/Bangkok",
                    })
                  : "-"
              }
            />
            <InfoRow
              label="Updated at"
              value={
                record.updatedAt
                  ? new Date(record.updatedAt).toLocaleString(undefined, {
                      timeZone: "Asia/Bangkok",
                    })
                  : "-"
              }
            />
            <InfoRow
              label="Parent request"
              value={record.parentRequestId ? `#${record.parentRequestId}` : "-"}
            />
          </SimpleGrid>
        </Box>
      </Stack>
    </Box>
  );
};

const ActionCard = ({ title, subtitle, children }) => (
  <Box border="1px solid" borderColor="gray.100" borderRadius="12px" p={4}>
    <Text fontWeight="semibold" mb={1}>
      {title}
    </Text>
    {subtitle && (
      <Text fontSize="sm" color="gray.500" mb={3}>
        {subtitle}
      </Text>
    )}
    {children}
  </Box>
);

function getStatusColor(status) {
  switch ((status || "").toLowerCase()) {
    case "completed":
    case "approved":
      return "green";
    case "rejected":
    case "overdue":
      return "red";
    case "hold":
      return "orange";
    case "pending":
    case "submitted":
    case "in_review":
      return "purple";
    default:
      return "gray";
  }
}

export default ChangeRequestDetail;
