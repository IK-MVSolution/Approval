import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Badge,
  Box,
  Button,
  Flex,
  Heading,
  HStack,
  Icon,
  Image,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Select,
  Spinner,
  Stack,
  Table,
  Tbody,
  Td,
  Text,
  Textarea,
  Th,
  Thead,
  Tr,
  useDisclosure,
  useToast,
} from "@chakra-ui/react";
import { FiCheck, FiExternalLink, FiHome, FiPause, FiRefreshCw, FiX } from "react-icons/fi";
import { useNavigate } from "react-router-dom";
import internalChangeApi from "../../../api/internalChange";
import NotificationBell from "../../../components/NotificationBell";
import { getAuthItem } from "../../../utils/authStorage";

const NON_REJECTABLE_STEP_KEYS = new Set([
  "chief_review",
  "request_manager_review",
  "dom_review",
  "j_coordinator_review",
  "cqe_review",
  "cqe_chief_review",
  "cqe_manager_review",
]);

const ACKNOWLEDGE_ONLY_STEP_KEYS = new Set([
  "related_manager_review",
]);

const SUBMIT_ONLY_STEP_KEYS = new Set([
  "jnhk_liaison",
]);

const isAcknowledgeOnlyStep = (stepKey) => ACKNOWLEDGE_ONLY_STEP_KEYS.has(stepKey);
const isSubmitOnlyStep = (stepKey) => SUBMIT_ONLY_STEP_KEYS.has(stepKey);

const ApproverInbox = () => {
  const toast = useToast();
  const navigate = useNavigate();
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [activeTask, setActiveTask] = useState(null);
  const [decision, setDecision] = useState(null);
  const [comment, setComment] = useState("");
  const [detailMap, setDetailMap] = useState({});
  const [modalLoading, setModalLoading] = useState(false);
  const [phaseFilter, setPhaseFilter] = useState("");
  const [phaseStatusFilter, setPhaseStatusFilter] = useState("");
  const modal = useDisclosure();

  const role = useMemo(() => {
    const rawRole = getAuthItem("role") || "";
    return rawRole.toLowerCase().trim().replace(/\s+/g, "_");
  }, []);
  const roleLabel = useMemo(() => {
    if (typeof window === "undefined") return "GUEST";
    const raw = getAuthItem("role") || "";
    const normalized = raw.trim().replace(/_/g, " ");
    return (normalized || "guest").toUpperCase();
  }, []);
  const email = useMemo(
    () => getAuthItem("email") || "",
    []
  );

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const response = await internalChangeApi.listTasks({
        // Some accounts may not have `role` stored in authStorage, but workflow approvals
        // are still assigned by email. So list by email even if role is empty.
        role: role || undefined,
        email: email || undefined,
        phase: phaseFilter || undefined,
        phaseStatus: phaseStatusFilter || undefined,
      });
      setTasks(response.items ?? []);
    } catch (error) {
      toast({
        title: "Unable to load pending approvals",
        description: error?.message ?? "Please try again.",
        status: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [role, email, toast, phaseFilter, phaseStatusFilter]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const openDecisionModal = async (task, nextDecision) => {
    setModalLoading(true);
    try {
      const detail = await internalChangeApi.getById(task.changeRequest.id);
      setDetailMap((prev) => ({ ...prev, [task.changeRequest.id]: detail }));
      setActiveTask(task);
      setDecision(nextDecision);
      setComment("");
      modal.onOpen();
    } catch (error) {
      toast({
        title: "Unable to load request detail",
        description: error?.message ?? "Please try again.",
        status: "error",
      });
    } finally {
      setModalLoading(false);
    }
  };

  const closeModal = () => {
    modal.onClose();
    setActiveTask(null);
    setDecision(null);
    setComment("");
  };

  const submitDecision = async () => {
    if (!activeTask || !decision) return;
    if (decision === "reject" && !comment.trim()) {
      toast({
        title: "Please provide a reason before rejecting",
        status: "warning",
      });
      return;
    }

    if (decision === "approve") {
      const detail = detailMap[activeTask.changeRequest.id];
      if (detail) {
        const requirementFn = STEP_REQUIREMENTS[activeTask.approval.stepKey];
        if (requirementFn) {
          const missing = requirementFn(detail);
          if (missing.length > 0) {
            toast({
              title: "Please complete required information",
              description: missing.join(", "),
              status: "warning",
            });
            return;
          }
        }
      }
    }

    setSubmitting(true);
    try {
      await internalChangeApi.decide(activeTask.approval.id, {
        decision,
        comment: comment.trim() || undefined,
        actorEmail: email,
        actorRole: activeTask.approval.assigneeRole || role,
      });
      const titles = {
        acknowledge: "Acknowledgement recorded",
        approve: "Approval recorded",
        reject: "Rejection recorded",
        hold: "Hold recorded – requester will be notified to add information",
      };
      toast({
        title: titles[decision] || "Decision saved",
        status: "success",
      });
      closeModal();
      loadTasks();
    } catch (error) {
      toast({
        title: "Unable to save decision",
        description: error?.message ?? "Please try again.",
        status: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const modalTitle =
    decision === "acknowledge"
      ? "Confirm acknowledgement"
      : decision === "approve"
        ? "Confirm approval"
        : decision === "hold"
          ? "Hold – request more information"
          : "Provide rejection reason";
  const modalPlaceholder =
    decision === "acknowledge"
      ? "Comment (optional)"
      : decision === "approve"
        ? "Add a note (optional)"
        : decision === "hold"
          ? "Describe what information is needed (optional)"
          : "Explain why the request is rejected";
  const modalSubmitLabel =
    decision === "acknowledge"
      ? "Acknowledge"
      : decision === "approve"
        ? "Approve"
        : decision === "hold"
          ? "Hold"
          : "Reject";
  const modalColorScheme =
    decision === "acknowledge" || decision === "approve"
      ? "green"
      : decision === "hold"
        ? "orange"
        : "red";

  return (
    <Box bg="#F3F5F8" minH="100vh" pb={10} fontFamily="Poppins, sans-serif">
      <Flex
        align="center"
        justify="space-between"
        px={{ base: 6, md: 10 }}
        py={3}
        bg="white"
        position="sticky"
        top="0"
        zIndex={20}
        boxShadow="sm"
        borderBottom="1px solid"
        borderColor="gray.200"
      >
        <Flex align="center" flex="1">
          <Image src="/nhk_logo.png" alt="NHK Logo" h="50px" />
        </Flex>
        <Heading color="#1E293B" fontWeight="600" fontSize="xl">
          Internal Change Approval
        </Heading>
        <Flex flex="1" justify="flex-end">
          <HStack spacing={3}>
            <Badge bg="#E2E8F0" color="#1E293B" borderRadius="md" px={3} py={1} fontWeight="600">
              ROLE: {roleLabel}
            </Badge>
            <NotificationBell userEmail={email} />
            <Button
              size="sm"
              leftIcon={<FiHome />}
              variant="outline"
              colorScheme="gray"
              borderRadius="md"
              onClick={() => navigate("/home")}
            >
              Home
            </Button>
          </HStack>
        </Flex>
      </Flex>

      <Box w="100%" mt={8} px={{ base: 4, md: 8 }}>
        <Box mb={6}>
          <Flex align="center" justify="space-between" mb={4}>
            <Box>
              <Text fontSize="lg" fontWeight="700" color="#1E293B" letterSpacing="0.2px">
                Approval Inbox
              </Text>
              <Text color="gray.600" mt={1} fontSize="sm">
                Review and act on Internal Change Requests that are waiting for your approval step.
              </Text>
            </Box>
            <Button
              size="sm"
              bg="#C91F28"
              color="white"
              _hover={{ bg: "#A61A21" }}
              flexShrink={0}
              ml={4}
              borderRadius="md"
              onClick={() => navigate("/forms/internal-change")}
            >
              Back to List
            </Button>
          </Flex>
          <Flex align="center" gap={3} flexWrap="wrap">
            <Select
              size="sm"
              value={phaseFilter}
              onChange={(event) => setPhaseFilter(event.target.value)}
              maxW="160px"
              bg="white"
              borderColor="gray.300"
            >
              <option value="">All phases</option>
              <option value="request">request</option>
              <option value="implement">implement</option>
              <option value="review">review</option>
              <option value="closure">closure</option>
            </Select>
            <Select
              size="sm"
              value={phaseStatusFilter}
              onChange={(event) => setPhaseStatusFilter(event.target.value)}
              maxW="180px"
              bg="white"
              borderColor="gray.300"
            >
              <option value="">All phase status</option>
              <option value="draft">draft</option>
              <option value="in_progress">in_progress</option>
              <option value="pending">pending</option>
              <option value="approved">approved</option>
              <option value="rejected">rejected</option>
              <option value="cancelled">cancelled</option>
            </Select>
            <Button
              size="sm"
              leftIcon={<Icon as={FiRefreshCw} />}
              variant="outline"
              borderColor="gray.300"
              onClick={loadTasks}
              isLoading={loading}
            >
              Refresh
            </Button>
          </Flex>
        </Box>

        <Box bg="white" borderRadius="12px" boxShadow="sm" overflow="hidden" border="1px solid" borderColor="gray.200">
          <Table variant="simple">
            <Thead bg="#F8FAFC">
              <Tr>
                <Th fontSize="11px" color="gray.600" textTransform="uppercase" letterSpacing="0.05em">Document No.</Th>
                <Th fontSize="11px" color="gray.600" textTransform="uppercase" letterSpacing="0.05em">Requester</Th>
                <Th fontSize="11px" color="gray.600" textTransform="uppercase" letterSpacing="0.05em">Customer</Th>
                <Th fontSize="11px" color="gray.600" textTransform="uppercase" letterSpacing="0.05em">Step</Th>
                <Th fontSize="11px" color="gray.600" textTransform="uppercase" letterSpacing="0.05em">Status</Th>
                <Th fontSize="11px" color="gray.600" textTransform="uppercase" letterSpacing="0.05em">Phase</Th>
                <Th fontSize="11px" color="gray.600" textTransform="uppercase" letterSpacing="0.05em" textAlign="center">Actions</Th>
              </Tr>
            </Thead>
            <Tbody bg="white">
              {tasks.length === 0 && !loading ? (
                <Tr>
                  <Td colSpan={7} textAlign="center" py={14} color="gray.500" fontSize="sm" bg="white">
                    No pending approvals for your role right now.
                  </Td>
                </Tr>
              ) : (
                tasks.map((task) => {
                  const acknowledgeOnly = isAcknowledgeOnlyStep(task.approval.stepKey);
                  const submitOnly = isSubmitOnlyStep(task.approval.stepKey);
                  return (
                    <Tr key={task.approval.id} _hover={{ bg: "#FAFCFF" }}>
                      <Td fontWeight="semibold">{task.changeRequest.docNo || "-"}</Td>
                      <Td>{task.changeRequest.requesterName || "-"}</Td>
                      <Td>{task.changeRequest.customerName || "-"}</Td>
                      <Td>{task.approval.stepLabel}</Td>
                      <Td>
                        <HStack spacing={1}>
                          <Badge colorScheme="purple">{task.changeRequest.status}</Badge>
                          {task.approval?.status === "hold" && (
                            <Badge colorScheme="orange">Hold</Badge>
                          )}
                        </HStack>
                      </Td>
                      <Td>
                        <HStack spacing={1}>
                          <Badge colorScheme="blue">{task.changeRequest.phase || "-"}</Badge>
                          <Badge colorScheme="gray">{task.changeRequest.phaseStatus || "-"}</Badge>
                        </HStack>
                      </Td>
                      <Td>
                        <Stack direction="row" spacing={2} justify="center" flexWrap="wrap">
                          <Button
                            size="sm"
                            variant="outline"
                            leftIcon={<Icon as={FiExternalLink} />}
                            onClick={() => navigate(`/forms/internal-change/${task.changeRequest.id}/edit`)}
                          >
                            Open
                          </Button>
                          {!submitOnly && (
                            <Button
                              size="sm"
                              colorScheme="green"
                              leftIcon={<Icon as={FiCheck} />}
                              onClick={() => openDecisionModal(task, acknowledgeOnly ? "acknowledge" : "approve")}
                            >
                              {acknowledgeOnly ? "Acknowledge" : "Approve"}
                            </Button>
                          )}
                          {!submitOnly && !acknowledgeOnly && (
                            <Button
                              size="sm"
                              colorScheme="orange"
                              variant="outline"
                              leftIcon={<Icon as={FiPause} />}
                              onClick={() => openDecisionModal(task, "hold")}
                            >
                              Hold
                            </Button>
                          )}
                          {!submitOnly && !acknowledgeOnly && !NON_REJECTABLE_STEP_KEYS.has(task.approval.stepKey) && (
                            <Button
                              size="sm"
                              colorScheme="red"
                              leftIcon={<Icon as={FiX} />}
                              variant="outline"
                              onClick={() => openDecisionModal(task, "reject")}
                            >
                              Reject
                            </Button>
                          )}
                        </Stack>
                      </Td>
                    </Tr>
                  );
                })
              )}
            </Tbody>
          </Table>
        </Box>
      </Box>

      <Modal isOpen={modal.isOpen} onClose={closeModal} isCentered size="lg">
        <ModalOverlay />
        <ModalContent>
          <ModalHeader>{modalTitle}</ModalHeader>
          <ModalCloseButton />
          <ModalBody>
            {modalLoading ? (
              <Flex justify="center" align="center" minH="160px">
                <Spinner />
              </Flex>
            ) : (
              <Stack spacing={4}>
                <Text>
                  Document{" "}
                  <Text as="span" fontWeight="semibold">
                    {activeTask?.changeRequest.docNo}
                  </Text>{" "}
                  • Step {activeTask?.approval.stepLabel}
                </Text>
                {decision === "approve" && activeTask && renderRequirementHints(activeTask, detailMap)}
                <Textarea
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  placeholder={modalPlaceholder}
                  rows={4}
                />
              </Stack>
            )}
          </ModalBody>
          <ModalFooter>
            <Button variant="ghost" mr={3} onClick={closeModal}>
              Cancel
            </Button>
            <Button
              colorScheme={modalColorScheme}
              onClick={submitDecision}
              isLoading={submitting}
            >
              {modalSubmitLabel}
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </Box>
  );
};

export default ApproverInbox;

const STEP_REQUIREMENTS = {};

STEP_REQUIREMENTS.qa_registration = (record) => {
  const missing = [];
  if (!record.docNo) missing.push("Document number");
  if (record.jnhkApproval === "need" && !record.jnhkReference) missing.push("JHNK reference");
  if (record.monitorRequired && !record.monitoringPlanNote) missing.push("Monitoring plan note");
  return missing;
};

STEP_REQUIREMENTS.request_manager_review = (record) => {
  const missing = [];
  return missing;
};

STEP_REQUIREMENTS.cqe_manager_review = (record) => {
  const missing = [];
  if (!record.controlRank) missing.push("Control rank selection");
  return missing;
};

STEP_REQUIREMENTS.exec_fgm_review = (record) => {
  const missing = [];
  if (!["A", "B"].includes((record.controlRank || "").toUpperCase())) {
    missing.push("Control rank A/B required");
  }
  return missing;
};

STEP_REQUIREMENTS.exec_vp_review = (record) => {
  const missing = [...STEP_REQUIREMENTS.exec_fgm_review(record)];
  if (!record.execReviewStatus) missing.push("Executive review status");
  return missing;
};

STEP_REQUIREMENTS.jnhk_liaison = (record) => {
  const missing = [];
  const requestFromRequester = String(record.part32RequestFromRequester || "").trim().toLowerCase();
  const jnhkApproval = String(record.jnhkApproval || "").trim().toLowerCase();
  const gpcnResult = String(record.part32GpcnApprovedResult || "").trim().toLowerCase();
  const jnhkInformDate = record.part32JnhkInformDate || record.part32InformToJnhkDate;
  if (!["yes", "no"].includes(requestFromRequester)) missing.push("Request from requester");
  if (requestFromRequester === "yes" && !jnhkInformDate) missing.push("JNHK inform Date");
  if (jnhkApproval === "need" && !jnhkInformDate) missing.push("JNHK inform Date");
  if (jnhkApproval === "need" && !["approved", "conditional", "rejected"].includes(gpcnResult)) {
    missing.push("JNHK G-PCN approved result");
  }
  if (["conditional", "rejected"].includes(gpcnResult) && !record.part32JnhkRemark) {
    missing.push("JNHK remark");
  }
  return missing;
};

STEP_REQUIREMENTS.customer_approval = (record) => {
  const missing = [];
  if (!record.customerApprovalStatus) missing.push("Customer approval status");
  if (!record.customerApprovalReference) missing.push("Customer approval reference");
  return missing;
};

STEP_REQUIREMENTS.qa_closeout = (record) => {
  const missing = [];
  const followups = Array.isArray(record.followups) ? record.followups : [];
  const incomplete = followups.filter(
    (item) => (item.status || "").toLowerCase() !== "completed"
  );
  if (incomplete.length > 0) {
    missing.push("Complete all follow-up items before QA close-out");
  }
  return missing;
};

const renderRequirementHints = (task, detailMap) => {
  const record = detailMap[task.changeRequest.id];
  if (!record) return null;
  const requirementFn = STEP_REQUIREMENTS[task.approval.stepKey];
  if (!requirementFn) return null;
  const missing = requirementFn(record);
  if (missing.length === 0) {
    return (
      <Text fontSize="sm" color="green.500">
        All required information has been provided for this step.
      </Text>
    );
  }
  return (
    <Box bg="yellow.50" border="1px solid" borderColor="yellow.100" borderRadius="12px" p={3}>
      <Text fontWeight="semibold" color="yellow.800" mb={1}>
        Pending information
      </Text>
      <Stack spacing={1}>
        {missing.map((item) => (
          <Text key={item} fontSize="sm" color="yellow.900">
            • {item}
          </Text>
        ))}
      </Stack>
      <Text fontSize="xs" color="yellow.700" mt={2}>
        Update the request detail before approving.
      </Text>
    </Box>
  );
};
