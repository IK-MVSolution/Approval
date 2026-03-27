import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Badge,
  Box,
  Button,
  Heading,
  Spinner,
  Table,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tr,
  useToast,
} from "@chakra-ui/react";
import { http } from "../../../api/http";
import { FiArrowLeft } from "react-icons/fi";
import {
  emailMatchesAssignment,
  getRelatedManagerTokens,
  getStoredImportPartRoleTokens,
  getStoredImportPartUser,
} from "../../../utils/importPartRoles";

const ALLOWED_ROLES = new Set([
  "chief",
  "manager",
  "qa_head",
  "qa_mgr",
  "qa_manager",
  "qa",
  "qa_staff",
  "qa_section_manager",
  "admin",
]);

const REVIEW_HEADING = "Waiting for approval";

const VIEW_CONFIG = {
  chief: {
    title: REVIEW_HEADING,
    matchesRole: (tokenSet, isAdmin) => isAdmin || tokenSet.has("chief"),
  },
  manager: {
    title: REVIEW_HEADING,
    matchesRole: (tokenSet, isAdmin) => isAdmin || tokenSet.has("manager"),
  },
  related_ack: {
    title: REVIEW_HEADING,
    matchesRole: (tokenSet, isAdmin) => isAdmin || getRelatedManagerTokens(tokenSet).length > 0,
  },
  qa_staff: {
    title: REVIEW_HEADING,
    matchesRole: (tokenSet, isAdmin) => isAdmin || tokenSet.has("qa") || tokenSet.has("qa_staff"),
  },
  qa_chief: {
    title: REVIEW_HEADING,
    matchesRole: (tokenSet, isAdmin) => isAdmin || tokenSet.has("qa_head") || tokenSet.has("qa_section_manager"),
  },
  qa_mgr: {
    title: REVIEW_HEADING,
    matchesRole: (tokenSet, isAdmin) => isAdmin || tokenSet.has("qa_mgr") || tokenSet.has("qa_manager"),
  },
};

const normalizeView = (value) => {
  const normalized = String(value || "").trim().toLowerCase();
  if (normalized === "qa_manager") return "qa_mgr";
  if (normalized === "qa_head") return "qa_chief";
  return normalized;
};

const resolveDefaultView = (tokenSet, isAdmin) => {
  if (isAdmin) return "chief";
  return Object.keys(VIEW_CONFIG).find((key) => VIEW_CONFIG[key].matchesRole(tokenSet, isAdmin)) || "";
};

const QAReviewList = () => {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [roleTokens, setRoleTokens] = useState([]);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const tokenSet = useMemo(() => new Set(roleTokens), [roleTokens]);
  const isAdmin = tokenSet.has("admin");
  const requestedView = normalizeView(searchParams.get("view"));
  const effectiveView = requestedView || resolveDefaultView(tokenSet, isAdmin);

  useEffect(() => {
    const storedUser = getStoredImportPartUser();
    const tokens = getStoredImportPartRoleTokens();
    setRoleTokens(tokens);

    const load = async () => {
      setLoading(true);
      try {
        const response = await http.get("/import-part/all");
        const documents = Array.isArray(response?.documents)
          ? response.documents
          : Array.isArray(response)
            ? response
            : [];
        setRecords(filterByView(documents, effectiveView, tokens, storedUser?.email || ""));
      } catch (error) {
        console.error("Error fetching import-part documents", error);
        toast({
          title: "ไม่สามารถโหลดรายการได้",
          description:
            error?.response?.data?.message ||
            error?.message ||
            "Request failed with status 500",
          status: "error",
        });
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [effectiveView, toast]);

  const headingText = useMemo(() => {
    if (!effectiveView) {
      return REVIEW_HEADING;
    }
    return VIEW_CONFIG[effectiveView]?.title || REVIEW_HEADING;
  }, [effectiveView]);

  const hasAccess = useMemo(() => {
    if (!effectiveView) return false;
    if (!roleTokens.some((token) => ALLOWED_ROLES.has(token)) && getRelatedManagerTokens(tokenSet).length === 0) {
      return false;
    }
    return Boolean(VIEW_CONFIG[effectiveView]?.matchesRole(tokenSet, isAdmin));
  }, [effectiveView, isAdmin, roleTokens, tokenSet]);

  if (loading) {
    return (
      <Box textAlign="center" mt="50px">
        <Spinner size="xl" />
        <Heading size="md" mt={4}>
          กำลังโหลดรายการที่รอการตรวจสอบ...
        </Heading>
      </Box>
    );
  }

  if (!hasAccess) {
    return (
      <Box maxW="960px" mx="auto" mt={10} px={6}>
        <Heading size="md" mb={4}>
          หน้านี้เปิดให้เฉพาะผู้อนุมัติในขั้นตอน Import Part เท่านั้น
        </Heading>
        <Button onClick={() => navigate("/home")}>กลับหน้าแรก</Button>
      </Box>
    );
  }

  return (
    <Box p={8}>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={6} flexWrap="wrap" gap={3}>
        <Heading size="lg">
          {headingText} - {records.length} รายการ
        </Heading>
        <Button
          variant="outline"
          leftIcon={<FiArrowLeft />}
          onClick={() => navigate("/forms/import-cleanroom")}
        >
          Dashboard
        </Button>
      </Box>
      <Table variant="simple" colorScheme="teal">
        <Thead>
          <Tr>
            <Th>Document No.</Th>
            <Th>Part Name</Th>
            <Th>Location</Th>
            <Th>Requester</Th>
            <Th>Status</Th>
            <Th>Action</Th>
          </Tr>
        </Thead>
        <Tbody>
          {records.length === 0 ? (
            <Tr>
              <Td colSpan={6} textAlign="center">
                ไม่มีรายการรอการตรวจสอบ
              </Td>
            </Tr>
          ) : (
            records.map((doc) => (
              <Tr key={doc.id}>
                <Td>{doc.docNo}</Td>
                <Td>
                  <Text>{doc.partName || "-"}</Text>
                  {Number(doc.itemCount || 0) > 1 && (
                    <Text fontSize="xs" color="gray.500">
                      +{Number(doc.itemCount) - 1} more item(s)
                    </Text>
                  )}
                </Td>
                <Td>{doc.location || "-"}</Td>
                <Td>{doc.requesterName || "-"}</Td>
                <Td>
                  <Badge colorScheme={statusColor(doc.status)}>
                    {doc.status}
                  </Badge>
                </Td>
                <Td>
                  <Button
                    colorScheme="green"
                    size="sm"
                    onClick={() => navigate(`/qa-review/${doc.id}${effectiveView ? `?view=${effectiveView}` : ""}`)}
                  >
                    Review
                  </Button>
                </Td>
              </Tr>
            ))
          )}
        </Tbody>
      </Table>
    </Box>
  );
};

function filterByView(documents, view, roles, userEmail = "") {
  if (!Array.isArray(documents)) return [];
  if (!view) return [];
  const tokenSet = new Set(Array.isArray(roles) ? roles : Array.from(roles || []));
  const currentStep = (doc) => String(doc.currentStep || doc.current_step || "").toLowerCase();
  const currentStatus = (doc) => String(doc?.status || "").toLowerCase();
  const normalizedEmail = String(userEmail || "").toLowerCase().trim();
  const hasMyPendingRelatedAck = (doc) => {
    if (!normalizedEmail) return false;
    const entries = Array.isArray(doc?.relatedAckEntries) ? doc.relatedAckEntries : [];
    if (entries.length === 0) return false;
    return entries.some((entry) => {
      const entryEmail = String(entry?.recipientEmail || "").toLowerCase().trim();
      const status = String(entry?.status || "pending").toLowerCase();
      return entryEmail === normalizedEmail && status !== "acknowledged";
    });
  };
  const isAssigned = (assignedEmail) => emailMatchesAssignment(assignedEmail, normalizedEmail);

  return documents.filter((doc) => {
    const step = currentStep(doc);
    const status = currentStatus(doc);

    if (tokenSet.has("admin")) {
      switch (view) {
        case "chief":
          return step === "chief_review" && isAssigned(doc?.chiefEmail);
        case "manager":
          return step === "manager_review" && isAssigned(doc?.managerEmail);
        case "related_ack":
          return !["completed", "rejected", "qa_rejected"].includes(status) && Array.isArray(doc?.relatedAckEntries) && doc.relatedAckEntries.length > 0;
        case "qa_staff":
          return step === "qa_staff_review";
        case "qa_chief":
          return step === "qa_chief_review" && isAssigned(doc?.qaChiefEmail);
        case "qa_mgr":
          return step === "qa_mgr_review" && isAssigned(doc?.qaMgrEmail);
        default:
          return false;
      }
    }

    switch (view) {
      case "chief":
        return tokenSet.has("chief") && step === "chief_review" && isAssigned(doc?.chiefEmail);
      case "manager":
        return tokenSet.has("manager") && step === "manager_review" && isAssigned(doc?.managerEmail);
      case "related_ack":
        if (getRelatedManagerTokens(tokenSet).length === 0) return false;
        if (["completed", "rejected", "qa_rejected"].includes(status)) return false;
        if (!Array.isArray(doc?.relatedAckEntries) || doc.relatedAckEntries.length === 0) return false;
        return hasMyPendingRelatedAck(doc);
      case "qa_staff":
        return (tokenSet.has("qa") || tokenSet.has("qa_staff")) && step === "qa_staff_review";
      case "qa_chief":
        return (tokenSet.has("qa_head") || tokenSet.has("qa_section_manager")) && step === "qa_chief_review" && isAssigned(doc?.qaChiefEmail);
      case "qa_mgr":
        return (tokenSet.has("qa_mgr") || tokenSet.has("qa_manager")) && step === "qa_mgr_review" && isAssigned(doc?.qaMgrEmail);
      default:
        return false;
    }
  });
}

function statusColor(status) {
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
}

export default QAReviewList;
