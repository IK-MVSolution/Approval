import React, { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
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
  Image,
  Input,
  Radio,
  RadioGroup,
  Select,
  SimpleGrid,
  Spinner,
  Stack,
  Table,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Textarea,
  Tr,
  useToast,
} from "@chakra-ui/react";
import { http } from "../../../api/http";
import { FiArrowLeft, FiHome } from "react-icons/fi";
import {
  emailMatchesAssignment,
  getImportPartRoleLabel,
  getPrimaryImportPartRole,
  getRelatedManagerTokens,
  getStoredImportPartRoleTokens,
  getStoredImportPartUser,
} from "../../../utils/importPartRoles";

const IMPORT_PART_ACTION_TIMEOUT_MS = 120000;

const showValue = (value) =>
  value === undefined || value === null || value === "" ? "-" : value;

const formatStampDate = (value) => {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString("th-TH", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const toPositionLabel = (role, fallback = "-") => {
  const normalized = String(role || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
  switch (normalized) {
    case "chief":
      return "Section Chief";
    case "manager":
      return "Section Manager";
    case "related_manager":
      return "Related Section Manager";
    case "qa":
    case "qa_staff":
      return "QA Staff";
    case "qa_head":
    case "qa_section_manager":
      return "QA Chief";
    case "qa_mgr":
    case "qa_manager":
      return "QA Manager";
    default:
      return fallback;
  }
};

const statusBadgeColor = (status) => {
  switch (status) {
    case "pending":
      return "orange";
    case "chief_review":
      return "orange";
    case "manager_review":
      return "yellow";
    case "section_approved":
      return "cyan";
    case "acknowledging":
      return "cyan";
    case "qa_reviewed":
      return "purple";
    case "qa_approved":
      return "green";
    case "qa_rejected":
      return "red";
    case "qa_head_review":
      return "purple";
    case "qa_mgr_review":
      return "blue";
    case "completed":
      return "green";
    case "rejected":
      return "red";
    default:
      return "gray";
  }
};

const displayStatusLabel = (status, currentStep) => {
  const normalizedStatus = String(status || "").toLowerCase();
  const normalizedStep = String(currentStep || "").toLowerCase();
  if (
    ["qa_head_review", "qa_reviewed", "acknowledging"].includes(normalizedStatus) ||
    ["qa_staff_review", "qa_chief_review"].includes(normalizedStep)
  ) {
    return "Reviewing";
  }
  if (normalizedStatus === "completed") return "QA approved";
  if (["rejected", "qa_rejected"].includes(normalizedStatus)) return "Reject";
  return showValue(status);
};

const normalizeReviewView = (value) => {
  const normalized = String(value || "").trim().toLowerCase();
  if (normalized === "qa_manager") return "qa_mgr";
  if (normalized === "qa_head") return "qa_chief";
  return normalized;
};

const QAReviewForm = () => {
  const { id } = useParams();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [document, setDocument] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [roleTokens, setRoleTokens] = useState([]);
  const [userName, setUserName] = useState("");
  const [userEmail, setUserEmail] = useState("");

  const [chiefComment, setChiefComment] = useState("");
  const [qaHeadResult, setQaHeadResult] = useState("Pass");
  const [qaHeadRemark, setQaHeadRemark] = useState("");
  const [qaReviewerName, setQaReviewerName] = useState("");
  const [qaChiefEmail, setQaChiefEmail] = useState("");
  const [qaMgrEmail, setQaMgrEmail] = useState("");
  const [flowOptions, setFlowOptions] = useState({
    qaChiefCandidates: [],
    qaManagerCandidates: [],
  });

  const [managerComment, setManagerComment] = useState("");
  const [qaMgrDecision, setQaMgrDecision] = useState("approve");
  const [qaMgrComment, setQaMgrComment] = useState("");

  const roleTokenSet = useMemo(() => new Set(roleTokens), [roleTokens]);
  const primaryRole = useMemo(() => getPrimaryImportPartRole(roleTokens), [roleTokens]);
  const relatedManagerTokens = useMemo(() => getRelatedManagerTokens(roleTokens), [roleTokens]);
  const requestedView = useMemo(
    () => normalizeReviewView(new URLSearchParams(location.search).get("view")),
    [location.search]
  );

  const isChief = roleTokenSet.has("chief");
  const isManager = roleTokenSet.has("manager");
  const isRelatedManager = relatedManagerTokens.length > 0;
  const isQAStaff = roleTokenSet.has("qa") || roleTokenSet.has("qa_staff");
  const isQAChief = roleTokenSet.has("qa_head") || roleTokenSet.has("qa_section_manager");
  const isQAManager = roleTokenSet.has("qa_mgr") || roleTokenSet.has("qa_manager");
  const isAdmin = roleTokenSet.has("admin");
  const relatedAckMode =
    requestedView === "related_ack" ||
    (!requestedView && isRelatedManager && !isManager && !isChief && !isQAStaff && !isQAChief && !isQAManager);

  useEffect(() => {
    const storedUser = getStoredImportPartUser();
    setRoleTokens(getStoredImportPartRoleTokens());
    setUserEmail(storedUser?.email || "");
    setUserName(storedUser?.name || "");
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadOptions = async () => {
      try {
        const response = await http.get("/import-part/options");
        if (cancelled || !response || typeof response !== "object") return;
        setFlowOptions({
          qaChiefCandidates: Array.isArray(response.qaChiefCandidates) ? response.qaChiefCandidates : [],
          qaManagerCandidates: Array.isArray(response.qaManagerCandidates) ? response.qaManagerCandidates : [],
        });
      } catch (error) {
        console.error("Failed to load import-part options", error);
      }
    };
    loadOptions();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    const loadDocument = async () => {
      setLoading(true);
      try {
        const data = await http.get(`/import-part/${id}`);
        if (!cancelled) {
          setDocument(data);
          setChiefComment("");
          setQaHeadResult(data?.qaHeadResult || "Pass");
          setQaHeadRemark(data?.qaHeadRemark || "");
          setQaReviewerName(data?.qaReviewerName || "");
          setQaChiefEmail(data?.qaChiefEmail || "");
          setQaMgrEmail(data?.qaMgrEmail || "");
          setManagerComment("");
          setQaMgrComment(data?.qaMgrComment || "");
          setQaMgrDecision(data?.qaMgrResult === "Unapproved" ? "reject" : "approve");
        }
      } catch (error) {
        console.error("Failed to load import-part document", error);
        toast({
          title: "ไม่สามารถโหลดข้อมูลได้",
          description:
            error?.response?.data?.message ||
            error?.message ||
            "Request failed with status 500",
          status: "error",
        });
        navigate(-1);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadDocument();

    return () => {
      cancelled = true;
    };
  }, [id, navigate, toast]);

  const relatedSections = useMemo(() => {
    if (!document?.relatedSections) return [];
    try {
      if (Array.isArray(document.relatedSections)) {
        return document.relatedSections;
      }
      const parsed = JSON.parse(document.relatedSections);
      if (Array.isArray(parsed)) return parsed;
      if (parsed && typeof parsed === "object") return Object.keys(parsed).filter((key) => parsed[key]);
      return [];
    } catch {
      return [];
    }
  }, [document]);

  const documentItems = useMemo(() => {
    if (Array.isArray(document?.items) && document.items.length > 0) {
      return document.items;
    }
    if (!document) return [];

    const fallback = {
      id: "legacy-item",
      sequenceNo: 1,
      partName: document.partName,
      brandMaker: document.brandMaker,
      modelType: document.modelType,
      partDetail: document.partDetail,
      photo: document.photo,
      hasMsdsOrLab: document.hasMsdsOrLab,
      msdsFile: document.msdsFile,
      labFile: document.labFile,
    };
    const hasFallback = [
      fallback.partName,
      fallback.brandMaker,
      fallback.modelType,
      fallback.partDetail,
      fallback.photo,
      fallback.msdsFile,
      fallback.labFile,
    ].some(Boolean);
    return hasFallback ? [fallback] : [];
  }, [document]);

  const latestChiefAction = useMemo(() => {
    if (!document?.actions) return null;
    return [...document.actions].reverse().find((item) => item.action === "chief_forward");
  }, [document]);

  const latestManagerAction = useMemo(() => {
    if (!document?.actions) return null;
    return [...document.actions].reverse().find((item) => item.action === "manager_forward");
  }, [document]);

  const latestRelatedAckAction = useMemo(() => {
    if (!document?.actions) return null;
    return [...document.actions].reverse().find((item) => item.action === "related_acknowledge");
  }, [document]);

  const relatedAckEntries = useMemo(() => {
    if (!Array.isArray(document?.relatedAckEntries)) return [];
    return document.relatedAckEntries;
  }, [document]);

  const hasRelatedAckAssignment = useMemo(() => {
    const normalizedUserEmail = String(userEmail || "").trim().toLowerCase();
    if (!normalizedUserEmail || relatedAckEntries.length === 0) return false;
    return relatedAckEntries.some((entry) => {
      const entryEmail = String(entry?.recipientEmail || "").trim().toLowerCase();
      const status = String(entry?.status || "pending").trim().toLowerCase();
      return entryEmail === normalizedUserEmail && status !== "acknowledged";
    });
  }, [relatedAckEntries, userEmail]);

  const latestQAStaffAction = useMemo(() => {
    if (!document?.actions) return null;
    return [...document.actions]
      .reverse()
      .find((item) => item.action === "qa_staff_review" || item.action === "qa_head_review");
  }, [document]);

  const latestQAChiefAction = useMemo(() => {
    if (!document?.actions) return null;
    return [...document.actions].reverse().find((item) => item.action === "qa_chief_approve");
  }, [document]);

  const latestQAMgrAction = useMemo(() => {
    if (!document?.actions) return null;
    if (document.actions.length === 0) return null;
    return [...document.actions]
      .reverse()
      .find((item) => item.action === "qa_mgr_approve" || item.action === "qa_mgr_reject");
  }, [document]);

  const handleChiefForward = async () => {
    if (!document) return;
    const step = document.currentStep || document.current_step || "";
    if (!(step === "chief_review" || document.status === "chief_review")) {
      toast({
        title: "เอกสารไม่ได้อยู่ในขั้นหัวหน้า",
        description: "ไม่สามารถส่งต่อได้ในสถานะปัจจุบัน",
        status: "warning",
      });
      return;
    }
    setSubmitting(true);
    try {
      await http.patch(
        `/import-part/${document.id}/status`,
        {
          action: "chief_forward",
          actorRole: isAdmin ? "admin" : "chief",
          actorName: userName || (isAdmin ? "Admin" : "Chief"),
          actorEmail: userEmail || undefined,
          note: chiefComment.trim() || (isAdmin ? "Approved by Admin on behalf" : undefined),
        },
        { timeoutMs: IMPORT_PART_ACTION_TIMEOUT_MS }
      );
      toast({
        title: "Approval เรียบร้อย",
        status: "success",
      });
      navigate(reviewListPath);
    } catch (error) {
      console.error("Chief update failed", error);
      toast({
        title: "ไม่สามารถส่งต่อได้",
        description:
          error?.response?.data?.message ||
          error?.response?.data?.error ||
          error?.message ||
          "Request failed with status 500",
        status: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleManagerForward = async () => {
    if (!document) return;
    const step = document.currentStep || document.current_step || "";
    if (!(step === "manager_review" || document.status === "manager_review")) {
      toast({
        title: "เอกสารไม่ได้อยู่ในขั้นผู้จัดการ",
        description: "ไม่สามารถส่งต่อได้ในสถานะปัจจุบัน",
        status: "warning",
      });
      return;
    }
    setSubmitting(true);
    try {
      await http.patch(
        `/import-part/${document.id}/status`,
        {
          action: "manager_forward",
          actorRole: isAdmin ? "admin" : "manager",
          actorName: userName || (isAdmin ? "Admin" : "Manager"),
          actorEmail: userEmail || undefined,
          note: managerComment.trim() || (isAdmin ? "Approved by Admin on behalf" : undefined),
        },
        { timeoutMs: IMPORT_PART_ACTION_TIMEOUT_MS }
      );
      toast({
        title: "ส่งต่อให้ Related section manager เรียบร้อย",
        status: "success",
      });
      navigate(reviewListPath);
    } catch (error) {
      console.error("Manager update failed", error);
      toast({
        title: "ไม่สามารถส่งต่อได้",
        description:
          error?.response?.data?.message ||
          error?.response?.data?.error ||
          error?.message ||
          "Request failed with status 500",
        status: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRelatedAcknowledge = async () => {
    if (!document) return;
    setSubmitting(true);
    try {
      await http.patch(
        `/import-part/${document.id}/status`,
        {
          action: "related_acknowledge",
          actorRole: isAdmin ? "admin" : relatedManagerTokens[0] || "related_manager",
          actorName: userName || (isAdmin ? "Admin" : "Related manager"),
          actorEmail: isAdmin ? "" : (userEmail || undefined),
          ackVia: "web",
          note: isAdmin ? "Acknowledged by Admin on behalf" : "Acknowledge",
        },
        { timeoutMs: IMPORT_PART_ACTION_TIMEOUT_MS }
      );
      toast({
        title: "รับทราบคำขอเรียบร้อย",
        status: "success",
      });
      navigate(reviewListPath);
    } catch (error) {
      console.error("Related acknowledge failed", error);
      toast({
        title: "ไม่สามารถรับทราบคำขอได้",
        description:
          error?.response?.data?.message ||
          error?.response?.data?.error ||
          error?.message ||
          "Request failed with status 500",
        status: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleQAStaffSubmit = async () => {
    if (!document) return;
    if (!qaReviewerName.trim()) {
      toast({
        title: "กรุณาระบุ Review by",
        status: "warning",
      });
      return;
    }
    if (qaHeadResult === "Fail" && !qaHeadRemark.trim()) {
      toast({
        title: "กรุณาระบุ Remark เมื่อผลประเมิน NOT PASS",
        status: "warning",
      });
      return;
    }
    if ((flowOptions.qaChiefCandidates || []).length > 0 && !qaChiefEmail) {
      toast({
        title: "กรุณาเลือก QA Chief",
        status: "warning",
      });
      return;
    }
    if ((flowOptions.qaManagerCandidates || []).length > 0 && !qaMgrEmail) {
      toast({
        title: "กรุณาเลือก QA Manager",
        status: "warning",
      });
      return;
    }

    const selectedQaChief = (flowOptions.qaChiefCandidates || []).find((item) => item.email === qaChiefEmail);
    const selectedQaMgr = (flowOptions.qaManagerCandidates || []).find((item) => item.email === qaMgrEmail);

    setSubmitting(true);
    try {
      await http.patch(
        `/import-part/${document.id}/status`,
        {
          action: "qa_staff_review",
          actorRole: isAdmin ? "admin" : "qa_staff",
          actorName: userName || (isAdmin ? "Admin" : "QA Staff"),
          actorEmail: userEmail || undefined,
          qa_head_result: qaHeadResult,
          qa_head_remark: qaHeadRemark,
          qa_reviewer_name: qaReviewerName || userName || "QA Staff",
          qa_reviewer_email: userEmail || undefined,
          qa_chief_name: selectedQaChief?.name || document.qaChiefName || undefined,
          qa_chief_email: qaChiefEmail || document.qaChiefEmail || undefined,
          qa_mgr_name: selectedQaMgr?.name || document.qaMgrName || undefined,
          qa_mgr_email: qaMgrEmail || document.qaMgrEmail || undefined,
          note: qaHeadRemark || undefined,
        },
        { timeoutMs: IMPORT_PART_ACTION_TIMEOUT_MS }
      );

      toast({
        title: "บันทึกผล QA Review แล้ว",
        status: "success",
      });
      navigate(reviewListPath);
    } catch (error) {
      console.error("QA staff review failed", error);
      toast({
        title: "ไม่สามารถบันทึกผลได้",
        description:
          error?.response?.data?.message ||
          error?.response?.data?.error ||
          error?.message ||
          "Request failed with status 500",
        status: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleQAChiefApprove = async () => {
    if (!document) return;
    setSubmitting(true);
    try {
      await http.patch(
        `/import-part/${document.id}/status`,
        {
          action: "qa_chief_approve",
          actorRole: isAdmin ? "admin" : "qa_head",
          actorName: userName || (isAdmin ? "Admin" : "QA Chief"),
          actorEmail: userEmail || undefined,
          note: isAdmin ? "Approved by Admin on behalf" : "QA Chief approved",
        },
        { timeoutMs: IMPORT_PART_ACTION_TIMEOUT_MS }
      );
      toast({
        title: "QA Chief อนุมัติแล้ว",
        status: "success",
      });
      navigate(reviewListPath);
    } catch (error) {
      console.error("QA chief approve failed", error);
      toast({
        title: "ไม่สามารถบันทึกผลได้",
        description:
          error?.response?.data?.message ||
          error?.response?.data?.error ||
          error?.message ||
          "Request failed with status 500",
        status: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleQAManagerSubmit = async (nextDecision) => {
    if (!document) return;
    const decision = nextDecision || qaMgrDecision;
    if (decision === "reject" && !qaMgrComment.trim()) {
      toast({
        title: "กรุณาระบุเหตุผลเมื่อ Reject",
        status: "warning",
      });
      return;
    }

    const action = decision === "approve" ? "qa_mgr_approve" : "qa_mgr_reject";

    setSubmitting(true);
    try {
      await http.patch(
        `/import-part/${document.id}/status`,
        {
          action,
          actorRole: isAdmin ? "admin" : "qa_mgr",
          actorName: userName || (isAdmin ? "Admin" : "QA Manager"),
          actorEmail: userEmail || undefined,
          qa_mgr_comment: qaMgrComment,
          note: qaMgrComment || (isAdmin ? "Decided by Admin on behalf" : undefined),
        },
        { timeoutMs: IMPORT_PART_ACTION_TIMEOUT_MS }
      );

      toast({
        title: decision === "approve" ? "อนุมัติเรียบร้อย" : "บันทึกการ Reject แล้ว",
        status: "success",
      });
      navigate(reviewListPath);
    } catch (error) {
      console.error("QA manager update failed", error);
      toast({
        title: "ไม่สามารถบันทึกผลได้",
        description:
          error?.response?.data?.message ||
          error?.response?.data?.error ||
          error?.message ||
          "Request failed with status 500",
        status: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (!(isChief || isManager || isRelatedManager || isQAStaff || isQAChief || isQAManager || isAdmin)) {
    return (
      <Box maxW="960px" mx="auto" mt={10} px={6}>
        <Heading size="md" mb={4}>
          ไม่มีสิทธิ์เข้าถึงหน้า QA Review
        </Heading>
        <Text color="gray.600">
          โปรดติดต่อผู้ดูแลระบบหากคิดว่าคุณควรเห็นข้อมูลในหน้านี้
        </Text>
      </Box>
    );
  }

  if (loading) {
    return (
      <Flex align="center" justify="center" minH="60vh">
        <Spinner size="xl" />
      </Flex>
    );
  }

  if (!document) {
    return (
      <Box maxW="960px" mx="auto" mt={10} px={6}>
        <Heading size="md" mb={4}>
          ไม่พบเอกสาร
        </Heading>
        <Text color="gray.600">
          เอกสารที่คุณต้องการอาจถูกลบหรือไม่สามารถเข้าถึงได้
        </Text>
        <Button mt={6} onClick={() => navigate(-1)}>
          กลับ
        </Button>
      </Box>
    );
  }

  if (relatedAckMode && !hasRelatedAckAssignment && !isAdmin) {
    return (
      <Box maxW="960px" mx="auto" mt={10} px={6}>
        <Heading size="md" mb={4}>
          ไม่มีสิทธิ์เข้าถึงเอกสารนี้
        </Heading>
        <Text color="gray.600">
          เอกสารนี้ไม่ได้มอบหมาย Related Section Acknowledge ให้กับบัญชีของคุณ หรือคุณได้ดำเนินการครบแล้ว
        </Text>
        <Button mt={6} onClick={() => navigate(reviewListPath)}>
          กลับไปรายการ
        </Button>
      </Box>
    );
  }

  const currentStep = document.currentStep || document.current_step || "";
  const chiefPending = currentStep === "chief_review" || document.status === "chief_review";
  const managerPending = currentStep === "manager_review" || document.status === "manager_review";
  const relatedAckPending = currentStep === "related_ack_review";
  const normalizedUserEmail = String(userEmail || "").trim().toLowerCase();
  const chiefAssignedToMe = emailMatchesAssignment(document.chiefEmail, normalizedUserEmail);
  const managerAssignedToMe = emailMatchesAssignment(document.managerEmail, normalizedUserEmail);
  const qaChiefAssignedToMe = emailMatchesAssignment(document.qaChiefEmail, normalizedUserEmail);
  const qaMgrAssignedToMe = emailMatchesAssignment(document.qaMgrEmail, normalizedUserEmail);
  const relatedAckWindowOpen = !["completed", "rejected", "qa_rejected"].includes(
    String(document.status || "").toLowerCase()
  );
  const relatedAckSummary = relatedAckEntries.reduce(
    (acc, entry) => {
      const status = String(entry?.status || "pending").toLowerCase();
      if (status === "acknowledged") {
        acc.acknowledged += 1;
      } else {
        acc.pending += 1;
      }
      return acc;
    },
    { total: relatedAckEntries.length, acknowledged: 0, pending: 0 }
  );
  const allRelatedAckCompleted =
    relatedAckSummary.total === 0 || relatedAckSummary.pending === 0;
  const myPendingAckCount = relatedAckEntries.filter((entry) => {
    const entryEmail = String(entry?.recipientEmail || "").trim().toLowerCase();
    const status = String(entry?.status || "pending").toLowerCase();
    return normalizedUserEmail && entryEmail === normalizedUserEmail && status !== "acknowledged";
  }).length;
  const canAcknowledgeRelated =
    relatedAckWindowOpen && relatedAckEntries.length > 0 && (myPendingAckCount > 0 || isAdmin);
  const adminCanAckRelated =
    isAdmin && relatedAckWindowOpen && relatedAckEntries.length > 0 && relatedAckSummary.pending > 0;
  const showRelatedAckReport = relatedSections.length > 0 || relatedAckEntries.length > 0;
  const qaStaffPending =
    allRelatedAckCompleted &&
    (currentStep === "qa_staff_review" || document.status === "qa_head_review");
  const qaChiefPending = currentStep === "qa_chief_review";
  const qaMgrPending = currentStep === "qa_mgr_review" || document.status === "qa_mgr_review";
  const requesterStampDate = document.submitAt || document.createdAt;
  const chiefStampDate = document.chiefApprovedAt || latestChiefAction?.createdAt;
  const managerStampDate = document.managerApprovedAt || latestManagerAction?.createdAt;
  const qaStaffStampDate = document.qaReceiveAt || latestQAStaffAction?.createdAt;
  const qaChiefStampDate = document.qaChiefApprovedAt || latestQAChiefAction?.createdAt;
  const qaMgrStampDate = document.qaMgrDecidedAt || latestQAMgrAction?.createdAt;
  const chiefStamped = Boolean(chiefStampDate);
  const managerStamped = Boolean(managerStampDate);
  const qaChiefStamped = Boolean(qaChiefStampDate);
  const qaMgrStamped = Boolean(qaMgrStampDate);
  const roleLabel = getImportPartRoleLabel(primaryRole || "user");
  const cardProps = {
    bg: "white",
    p: { base: 5, md: 6 },
    borderRadius: "xl",
    boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
    borderWidth: "1px",
    borderColor: "gray.200",
    mb: 6,
  };
  const reviewListPath = `/qa-review${location.search || ""}`;

  return (
    <Box bg="gray.50" minH="100vh" pb={10}>
      <Flex
        align="center"
        justify="space-between"
        px={{ base: 4, md: 6, xl: 8 }}
        py={4}
        bg="white"
        position="sticky"
        top={0}
        zIndex={20}
        borderBottom="1px solid"
        borderColor="gray.200"
        boxShadow="0 1px 3px rgba(0,0,0,0.04)"
      >
        <Flex align="center" flex="1">
          <Image src="/nhk_logo.png" alt="NHK Logo" h={{ base: "34px", md: "40px" }} />
        </Flex>
        <Box textAlign="center" px={4}>
          <Text fontSize="xs" letterSpacing="0.1em" textTransform="uppercase" color="gray.500" fontWeight="600">
            QA Review Console
          </Text>
          <Heading color="gray.800" fontWeight="600" fontSize={{ base: "md", md: "lg" }} mt={0.5}>
            Import Part Workflow - {showValue(document.docNo)}
          </Heading>
        </Box>
        <Flex flex="1" justify="flex-end">
          <HStack spacing={3}>
            <Badge bg="gray.100" color="gray.700" borderRadius="md" px={3} py={1.5} fontWeight="500">
              {roleLabel}
            </Badge>
            <Button size="sm" variant="outline" leftIcon={<FiHome />} onClick={() => navigate("/forms/import-cleanroom")}>
              Dashboard
            </Button>
          </HStack>
        </Flex>
      </Flex>

      <Box w="100%" maxW="1600px" mx="auto" mt={6} px={{ base: 4, md: 6, xl: 8 }}>
        <Flex justify="space-between" align="center" gap={3} flexWrap="wrap" mb={4}>
          <Text color="gray.600">
            สถานะปัจจุบัน:{" "}
            <Badge colorScheme={statusBadgeColor(document.status)}>
              {displayStatusLabel(document.status, currentStep)}
            </Badge>
          </Text>
          <Button variant="outline" leftIcon={<FiArrowLeft />} onClick={() => navigate(reviewListPath)}>
            กลับไปรายการ
          </Button>
        </Flex>

      <Box {...cardProps}>
        <Heading size="sm" mb={4}>
          ข้อมูลการขออนุมัติ
        </Heading>
        <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
          <Text>
            <strong>Document no.</strong>: {showValue(document.docNo)}
          </Text>
          <Text>
            <strong>Issue date</strong>: {showValue(document.issueDate)}
          </Text>
          <Text>
            <strong>Import date</strong>: {showValue(document.importDate)}
          </Text>
          <Text>
            <strong>Requester</strong>: {showValue(document.requesterName)}
          </Text>
          <Text>
            <strong>Email</strong>: {showValue(document.requesterEmail)}
          </Text>
          <Text>
            <strong>Request type</strong>: {showValue(document.requestType)}
          </Text>
          <Text>
            <strong>Customer</strong>: {showValue(document.customer)}
          </Text>
          <Text>
            <strong>Requester section</strong>: {showValue(document.requesterSection)}
          </Text>
          <Text>
            <strong>Chief</strong>: {showValue(document.chiefName)}
          </Text>
          <Text>
            <strong>Manager</strong>: {showValue(document.managerName)}
          </Text>
          {document.referDocNo && (
            <Text>
              <strong>Reference document</strong>: {document.referDocNo}
            </Text>
          )}
        </SimpleGrid>

        <Divider my={5} />

        <Text mb={2}>
          <strong>Reason</strong>: {showValue(document.reason)}
        </Text>
        <Text mb={2}>
          <strong>Location</strong>: {showValue(document.location)}
        </Text>
        <Text mb={2}>
          <strong>Need inform customer</strong>: {showValue(document.needInformCustomer)}
        </Text>
        <Text mb={2}>
          <strong>MSDS / Lab available</strong>: {showValue(document.hasMsdsOrLab)}
        </Text>
        <Text mb={2}>
          <strong>Related sections</strong>:{" "}
          {relatedSections.length > 0 ? relatedSections.join(", ") : "-"}
        </Text>
        <Text mb={2}>
          <strong>Requester comment</strong>: {showValue(document.comment)}
        </Text>

        <Divider my={5} />
        <Heading size="xs" mb={3}>
          Items ({documentItems.length})
        </Heading>
        {documentItems.length === 0 ? (
          <Text color="gray.500">ไม่มีข้อมูลรายการชิ้นงาน</Text>
        ) : (
          <Stack spacing={4}>
            {documentItems.map((item, index) => (
              <Box key={item.id || `item-${index + 1}`} p={4} borderRadius="lg" border="1px solid #E2E8F0">
                <Text fontWeight="semibold" mb={2}>
                  Item #{item.sequenceNo || index + 1}
                </Text>
                <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3}>
                  <Text>
                    <strong>Part / Material name</strong>: {showValue(item.partName)}
                  </Text>
                  <Text>
                    <strong>Brand / Maker</strong>: {showValue(item.brandMaker)}
                  </Text>
                  <Text>
                    <strong>Model type</strong>: {showValue(item.modelType)}
                  </Text>
                  <Text>
                    <strong>MSDS / Lab available</strong>: {showValue(item.hasMsdsOrLab)}
                  </Text>
                </SimpleGrid>
                <Text mt={2}>
                  <strong>Detail</strong>: {showValue(item.partDetail)}
                </Text>
                <HStack spacing={2} mt={3} flexWrap="wrap">
                  {item.msdsFile && <Badge colorScheme="green">MSDS attached</Badge>}
                  {item.labFile && <Badge colorScheme="green">Lab attached</Badge>}
                </HStack>
                {item.photo && (
                  <Image
                    src={item.photo}
                    alt={`Item ${item.sequenceNo || index + 1} photo`}
                    mt={3}
                    maxH="220px"
                    borderRadius="md"
                    border="1px solid #E2E8F0"
                  />
                )}
              </Box>
            ))}
          </Stack>
        )}
      </Box>

      <Box {...cardProps}>
        <Heading size="sm" mb={4}>
          Approval Stamp Trail
        </Heading>
        <SimpleGrid columns={{ base: 1, md: 3 }} spacing={6}>
          <StampPreview
            label="Requester Stamp"
            name={document.requesterName || "-"}
            position={document.requesterSection ? `Requester (${document.requesterSection})` : "Requester"}
            date={formatStampDate(requesterStampDate)}
            isPending={!requesterStampDate}
          />
          <StampPreview
            label="Chief Stamp"
            name={latestChiefAction?.actorName || document.chiefName || "-"}
            position={toPositionLabel(latestChiefAction?.actorRole, "Section Chief")}
            date={formatStampDate(chiefStampDate)}
            isPending={!chiefStampDate}
          />
          <StampPreview
            label="Manager Stamp"
            name={latestManagerAction?.actorName || document.managerName || "-"}
            position={toPositionLabel(latestManagerAction?.actorRole, "Section Manager")}
            date={formatStampDate(managerStampDate)}
            isPending={!managerStampDate}
          />
        </SimpleGrid>
      </Box>

      <Box {...cardProps}>
        <Heading size="sm" mb={2}>
          ขั้นตอนหัวหน้า
        </Heading>
        <Text color="gray.600" mb={3}>
          สถานะการอนุมัติ:{" "}
          <Badge colorScheme={chiefPending ? "orange" : chiefStamped ? "green" : "gray"}>
            {chiefPending ? "รอดำเนินการ" : chiefStamped ? "เสร็จสิ้น" : "ยังไม่ Stamp"}
          </Badge>
        </Text>
        {latestChiefAction && (
          <Text fontSize="sm" color="gray.600" mb={3}>
            อัปเดตล่าสุดโดย {latestChiefAction.actorName || "หัวหน้า"}
            {latestChiefAction.note ? ` - ${latestChiefAction.note}` : ""}
          </Text>
        )}
        {((isChief && chiefAssignedToMe) || isAdmin) && chiefPending ? (
          <>
            <Text fontWeight="semibold" mb={2}>
              หมายเหตุ (ไม่บังคับ)
            </Text>
            <Textarea
              value={chiefComment}
              onChange={(event) => setChiefComment(event.target.value)}
              placeholder="ระบุคำอธิบายเพิ่มเติมก่อนส่งต่อ (ถ้ามี)"
            />
            <Text mt={4} color="gray.600">
              เมื่อกดส่งต่อ ระบบจะ Stamp ชื่อ, ตำแหน่ง และวันที่ให้อัตโนมัติ
            </Text>
            <Button
              mt={8}
              colorScheme="green"
              onClick={handleChiefForward}
              isLoading={submitting}
            >
              Approval
            </Button>
          </>
        ) : (
          <Text color="gray.500">
            {chiefPending
              ? chiefAssignedToMe || isAdmin
                ? "รอหัวหน้าดำเนินการส่งต่อ"
                : "รอหัวหน้าที่ถูกเลือกในฟอร์มดำเนินการ"
              : chiefStamped
                ? "หัวหน้าได้ Stamp และส่งต่อแล้ว"
                : "ยังไม่มีข้อมูล Stamp ของหัวหน้า"}
          </Text>
        )}
      </Box>

      <Box {...cardProps}>
        <Heading size="sm" mb={2}>
          ขั้นตอนผู้จัดการ
        </Heading>
        <Text color="gray.600" mb={3}>
          สถานะการอนุมัติ:{" "}
          <Badge colorScheme={managerPending ? "yellow" : managerStamped ? "green" : "gray"}>
            {managerPending ? "รอดำเนินการ" : managerStamped ? "เสร็จสิ้น" : "ยังไม่ Stamp"}
          </Badge>
        </Text>
        {latestManagerAction && (
          <Text fontSize="sm" color="gray.600" mb={3}>
            อัปเดตล่าสุดโดย {latestManagerAction.actorName || "Manager"}
            {latestManagerAction.note ? ` - ${latestManagerAction.note}` : ""}
          </Text>
        )}
        {((isManager && managerAssignedToMe) || isAdmin) && managerPending ? (
          <>
            <Text fontWeight="semibold" mb={2}>
              หมายเหตุ (ไม่บังคับ)
            </Text>
            <Textarea
              value={managerComment}
              onChange={(event) => setManagerComment(event.target.value)}
              placeholder="ระบุคำอธิบายเพิ่มเติมก่อนส่งต่อ (ถ้ามี)"
            />
            <Text mt={4} color="gray.600">
              เมื่อกดส่งต่อ ระบบจะ Stamp ชื่อ, ตำแหน่ง และวันที่ให้อัตโนมัติ
            </Text>
            <Button
              mt={8}
              colorScheme="green"
              onClick={handleManagerForward}
              isLoading={submitting}
            >
              Approve
            </Button>
          </>
        ) : (
          <Text color="gray.500">
            {managerPending
              ? managerAssignedToMe || isAdmin
                ? "รอผู้จัดการดำเนินการส่งต่อ"
                : "รอผู้จัดการที่ถูกเลือกในฟอร์มดำเนินการ"
              : managerStamped
                ? "ผู้จัดการได้ Stamp และส่งต่อแล้ว"
                : chiefPending
                  ? "ต้องให้หัวหน้าดำเนินการก่อน"
                  : "ยังไม่มีข้อมูล Stamp ของผู้จัดการ"}
          </Text>
        )}
      </Box>

      {showRelatedAckReport && (
        <Box {...cardProps}>
          <Heading size="sm" mb={3}>
            Related Section Acknowledge Report
          </Heading>
          <HStack spacing={3} mb={4} flexWrap="wrap">
            <Badge colorScheme="blue">Total: {relatedAckSummary.total}</Badge>
            <Badge colorScheme="green">Acknowledged: {relatedAckSummary.acknowledged}</Badge>
            <Badge colorScheme={relatedAckSummary.pending > 0 ? "orange" : "green"}>
              Pending: {relatedAckSummary.pending}
            </Badge>
          </HStack>
          {relatedAckEntries.length === 0 ? (
            <Text color="gray.500">ยังไม่พบรายชื่อผู้รับทราบจากแผนกที่เลือก</Text>
          ) : (
            <Box overflowX="auto">
              <Table size="sm" variant="simple">
                <Thead>
                  <Tr>
                    <Th>Section</Th>
                    <Th>Recipient</Th>
                    <Th>Email</Th>
                    <Th>Status</Th>
                    <Th>Acknowledged at</Th>
                  </Tr>
                </Thead>
                <Tbody>
                  {relatedAckEntries.map((entry) => {
                    const status = String(entry?.status || "pending").toLowerCase();
                    const isDone = status === "acknowledged";
                    return (
                      <Tr key={entry.id || `${entry.sectionCode}-${entry.recipientEmail}`}>
                        <Td>{showValue(entry.sectionCode)}</Td>
                        <Td>{showValue(entry.recipientName)}</Td>
                        <Td>{showValue(entry.recipientEmail)}</Td>
                        <Td>
                          <Badge colorScheme={isDone ? "green" : "orange"}>
                            {isDone ? "Acknowledged" : "Pending"}
                          </Badge>
                        </Td>
                        <Td>{formatStampDate(entry.acknowledgedAt)}</Td>
                      </Tr>
                    );
                  })}
                </Tbody>
              </Table>
            </Box>
          )}
        </Box>
      )}

      {(relatedAckMode || isAdmin) && (
        <Box {...cardProps}>
          <Heading size="sm" mb={3}>
            Related Section Acknowledge
          </Heading>
          <Text color="gray.600" mb={3}>
            สถานะการรับทราบ:{" "}
            <Badge
              colorScheme={
                relatedAckSummary.total > 0 && relatedAckSummary.pending === 0
                  ? "green"
                  : relatedAckSummary.pending > 0
                    ? "cyan"
                    : "gray"
              }
            >
              {relatedAckSummary.total > 0 && relatedAckSummary.pending === 0
                ? "รับทราบครบแล้ว"
                : relatedAckSummary.pending > 0
                  ? `รอรับทราบ (${relatedAckSummary.pending || 0} รายการ)`
                  : "ยังไม่เริ่ม"}
            </Badge>
          </Text>
          {latestRelatedAckAction && (
            <Text fontSize="sm" color="gray.600" mb={3}>
              อัปเดตล่าสุดโดย {latestRelatedAckAction.actorName || "Related manager"}
              {latestRelatedAckAction.note ? ` - ${latestRelatedAckAction.note}` : ""}
            </Text>
          )}
          {(canAcknowledgeRelated || adminCanAckRelated) ? (
            <Button colorScheme="cyan" onClick={handleRelatedAcknowledge} isLoading={submitting}>
              {isAdmin ? "รับทราบแทนทั้งหมด (Admin)" : "รับทราบคำขอ"}
            </Button>
          ) : (
            <Text color="gray.500">
              {relatedAckSummary.pending > 0
                ? "บัญชีนี้ไม่มีรายการรับทราบที่ค้างอยู่"
                : "ไม่มีรายการที่ต้องรับทราบเพิ่มเติม"}
            </Text>
          )}
        </Box>
      )}

      {(isQAStaff || isAdmin) && (
        <Box {...cardProps}>
          <Heading size="sm" mb={3}>
            ขั้นตอน QA Staff Review
          </Heading>
          <Text color="gray.600" mb={3}>
            สถานะการตรวจสอบ:{" "}
            <Badge colorScheme={qaStaffPending ? "purple" : document.qaHeadResult ? "green" : "gray"}>
              {qaStaffPending ? "Reviewing" : document.qaHeadResult ? document.qaHeadResult : "ยังไม่เริ่ม"}
            </Badge>
          </Text>
          {latestQAStaffAction && (
            <Text fontSize="sm" color="gray.600" mb={3}>
              อัปเดตล่าสุดโดย {latestQAStaffAction.actorName || "QA Staff"}
              {latestQAStaffAction.note ? ` - ${latestQAStaffAction.note}` : ""}
            </Text>
          )}
          {!qaStaffPending && (
            <>
              <Text mb={2}>
                <strong>Result:</strong> {showValue(document.qaHeadResult)}
              </Text>
              <Text mb={2}>
                <strong>Remark:</strong> {showValue(document.qaHeadRemark)}
              </Text>
              <Text mb={2}>
                <strong>Reviewer:</strong> {showValue(document.qaReviewerName)}
              </Text>
              <Text mb={2}>
                <strong>QA Chief:</strong> {showValue(document.qaChiefName || document.qaChiefEmail)}
              </Text>
              <Text mb={2}>
                <strong>QA Manager:</strong> {showValue(document.qaMgrName || document.qaMgrEmail)}
              </Text>
              <StampPreview
                label="QA Staff Stamp"
                name={latestQAStaffAction?.actorName || document.qaReviewerName || "-"}
                position={toPositionLabel(latestQAStaffAction?.actorRole, "QA Staff")}
                date={formatStampDate(qaStaffStampDate)}
                isPending={!qaStaffStampDate}
              />
            </>
          )}
          {qaStaffPending ? (
            <>
              <RadioGroup value={qaHeadResult} onChange={setQaHeadResult}>
                <Stack direction="row" spacing={4}>
                  <Radio value="Pass" colorScheme="green">
                    PASS
                  </Radio>
                  <Radio value="Fail" colorScheme="red">
                    NOT PASS
                  </Radio>
                </Stack>
              </RadioGroup>

              <Text mt={6} mb={2} fontWeight="semibold">
                Remark
              </Text>
              <Textarea
                value={qaHeadRemark}
                onChange={(event) => setQaHeadRemark(event.target.value)}
                placeholder="ถ้า NOT PASS ต้องระบุเหตุผล"
              />

              <SimpleGrid columns={{ base: 1, md: 3 }} spacing={4} mt={4}>
                <FormControl isRequired>
                  <FormLabel>Reviewer</FormLabel>
                  <Input
                    value={qaReviewerName}
                    onChange={(event) => setQaReviewerName(event.target.value)}
                    placeholder="Reviewer name"
                  />
                </FormControl>
                <FormControl isRequired={(flowOptions.qaChiefCandidates || []).length > 0}>
                  <FormLabel>QA Chief</FormLabel>
                  <Select
                    placeholder="Select QA chief"
                    value={qaChiefEmail}
                    onChange={(event) => setQaChiefEmail(event.target.value)}
                  >
                    {(flowOptions.qaChiefCandidates || []).map((item) => (
                      <option key={item.email} value={item.email}>
                        {item.name} ({item.email})
                      </option>
                    ))}
                  </Select>
                </FormControl>
                <FormControl isRequired={(flowOptions.qaManagerCandidates || []).length > 0}>
                  <FormLabel>QA Manager</FormLabel>
                  <Select
                    placeholder="Select QA manager"
                    value={qaMgrEmail}
                    onChange={(event) => setQaMgrEmail(event.target.value)}
                  >
                    {(flowOptions.qaManagerCandidates || []).map((item) => (
                      <option key={item.email} value={item.email}>
                        {item.name} ({item.email})
                      </option>
                    ))}
                  </Select>
                </FormControl>
              </SimpleGrid>

              <Button mt={8} colorScheme="green" onClick={handleQAStaffSubmit} isLoading={submitting}>
                Submit
              </Button>
            </>
          ) : (
            <Text color="gray.500">
              {managerPending || relatedAckPending
                ? "รอขั้นก่อนหน้าส่งต่อเอกสาร"
                : "ขั้นตอนนี้เสร็จสิ้นแล้ว"}
            </Text>
          )}
        </Box>
      )}

      {(isQAChief || isAdmin) && (
        <Box {...cardProps}>
          <Heading size="sm" mb={3}>
            ขั้นตอน QA Chief
          </Heading>
          <Text color="gray.600" mb={3}>
            สถานะการอนุมัติ:{" "}
            <Badge colorScheme={qaChiefPending ? "purple" : qaChiefStamped ? "green" : "gray"}>
              {qaChiefPending ? "รอดำเนินการ" : qaChiefStamped ? "อนุมัติแล้ว" : "ยังไม่เริ่ม"}
            </Badge>
          </Text>
          {latestQAChiefAction && (
            <Text fontSize="sm" color="gray.600" mb={3}>
              อัปเดตล่าสุดโดย {latestQAChiefAction.actorName || "QA Chief"}
              {latestQAChiefAction.note ? ` - ${latestQAChiefAction.note}` : ""}
            </Text>
          )}
          {(qaChiefPending && (qaChiefAssignedToMe || isAdmin)) ? (
            <>
              <Text mb={2}>
                <strong>Result:</strong> {showValue(document.qaHeadResult)}
              </Text>
              <Text mb={2}>
                <strong>Remark:</strong> {showValue(document.qaHeadRemark)}
              </Text>
              <Text mt={4} color="gray.600">
                เมื่อกดอนุมัติ ระบบจะ Stamp ชื่อ, ตำแหน่ง และวันที่ให้อัตโนมัติ
              </Text>
              <Button mt={8} colorScheme="green" onClick={handleQAChiefApprove} isLoading={submitting}>
                Approve
              </Button>
            </>
          ) : (
            <>
              <StampPreview
                label="QA Chief Stamp"
                name={latestQAChiefAction?.actorName || document.qaChiefName || "-"}
                position={toPositionLabel(latestQAChiefAction?.actorRole, "QA Chief")}
                date={formatStampDate(qaChiefStampDate)}
                isPending={!qaChiefStampDate}
              />
              {qaChiefPending && !qaChiefAssignedToMe && !isAdmin && (
                <Text color="gray.500" mt={3}>
                  รอ QA Chief ที่ถูกเลือกในฟอร์มดำเนินการ
                </Text>
              )}
            </>
          )}
        </Box>
      )}

      {(isQAManager || isAdmin) && (
        <Box {...cardProps}>
          <Heading size="sm" mb={3}>
            ขั้นตอน QA Manager
          </Heading>
          <Text color="gray.600" mb={3}>
            สถานะการอนุมัติ:{" "}
            <Badge colorScheme={qaMgrPending ? "blue" : qaMgrStamped ? "green" : "gray"}>
              {qaMgrPending ? "รอดำเนินการ" : document.qaMgrResult || (qaMgrStamped ? "อนุมัติแล้ว" : "ยังไม่เริ่ม")}
            </Badge>
          </Text>
          {latestQAMgrAction && (
            <Text fontSize="sm" color="gray.600" mb={3}>
              อัปเดตล่าสุดโดย {latestQAMgrAction.actorName || "QA Manager"}
              {latestQAMgrAction.note ? ` - ${latestQAMgrAction.note}` : ""}
            </Text>
          )}

          <Box mb={4}>
            <Text fontWeight="semibold" mb={2}>
              ผลจาก QA Review
            </Text>
            <Text>
              <strong>Result:</strong> {showValue(document.qaHeadResult)}
            </Text>
            <Text>
              <strong>Remark:</strong> {showValue(document.qaHeadRemark)}
            </Text>
            <Box mt={3}>
              <StampPreview
                label="QA Chief Stamp"
                name={latestQAChiefAction?.actorName || document.qaChiefName || "-"}
                position={toPositionLabel(latestQAChiefAction?.actorRole, "QA Chief")}
                date={formatStampDate(qaChiefStampDate)}
                isPending={!qaChiefStampDate}
              />
            </Box>
          </Box>

          {(qaMgrPending && (qaMgrAssignedToMe || isAdmin)) ? (
            <>
              <Text mt={6} mb={2} fontWeight="semibold">
                ความเห็น
              </Text>
              <Textarea
                value={qaMgrComment}
                onChange={(event) => setQaMgrComment(event.target.value)}
                placeholder="เหตุผลหรือหมายเหตุ"
              />
              <Text mt={4} color="gray.600">
                เมื่อกดยืนยัน ระบบจะ Stamp ชื่อ, ตำแหน่ง และวันที่ให้อัตโนมัติ
              </Text>

              <HStack mt={8} spacing={4}>
                <Button
                  colorScheme="green"
                  onClick={() => handleQAManagerSubmit("approve")}
                  isLoading={submitting}
                >
                  Approve
                </Button>
                <Button
                  colorScheme="red"
                  variant="outline"
                  onClick={() => handleQAManagerSubmit("reject")}
                  isLoading={submitting}
                >
                  Reject
                </Button>
              </HStack>
            </>
          ) : (
            <>
              <Text mb={2}>
                <strong>Decision:</strong> {showValue(document.qaMgrResult)}
              </Text>
              <Text mb={2}>
                <strong>Comment:</strong> {showValue(document.qaMgrComment)}
              </Text>
              <StampPreview
                label="QA Manager Stamp"
                name={latestQAMgrAction?.actorName || document.qaMgrName || "-"}
                position={toPositionLabel(latestQAMgrAction?.actorRole, "QA Manager")}
                date={formatStampDate(qaMgrStampDate)}
                isPending={!qaMgrStampDate}
              />
              <Text color="gray.500" mt={3}>
                {qaMgrPending && !qaMgrAssignedToMe && !isAdmin
                  ? "รอ QA Manager ที่ถูกเลือกในฟอร์มดำเนินการ"
                  : qaChiefPending
                  ? "รอ QA Chief อนุมัติก่อน"
                  : "ขั้นตอนนี้เสร็จสิ้นแล้ว"}
              </Text>
            </>
          )}
        </Box>
      )}

        <Button variant="ghost" onClick={() => navigate(-1)}>
          กลับหน้าก่อนหน้า
        </Button>
      </Box>
    </Box>
  );
};

const StampPreview = ({ label, name, position, date, isPending = false }) => (
  <Box border="1px dashed #CBD5E1" borderRadius="lg" bg="gray.50" p={4}>
    <Text fontWeight="semibold">{label}</Text>
    <Text mt={2}>
      <strong>Name:</strong> {showValue(name)}
    </Text>
    <Text>
      <strong>Position:</strong> {showValue(position)}
    </Text>
    <Text>
      <strong>Date:</strong> {showValue(date)}
    </Text>
    <Badge mt={3} colorScheme={isPending ? "yellow" : "green"}>
      {isPending ? "Pending stamp" : "Stamped"}
    </Badge>
  </Box>
);

export default QAReviewForm;
