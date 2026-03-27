import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Badge,
  Box,
  Button,
  Flex,
  Grid,
  Heading,
  HStack,
  Icon,
  IconButton,
  Spinner,
  Stack,
  Text,
  useToast,
} from "@chakra-ui/react";
import {
  FiClock,
  FiRefreshCw,
  FiUser,
  FiBriefcase,
  FiFileText,
  FiShield,
  FiCheckSquare,
  FiClipboard,
  FiCheckCircle,
  FiMessageSquare,
  FiArrowLeft,
} from "react-icons/fi";
import { http } from "../../../api/http";
import { getAuthItem } from "../../../utils/authStorage";

const STATUS_FLOW = [
  { key: "submitted", label: "Submitted", icon: FiFileText },
  { key: "chief_review", label: "Chief review", icon: FiBriefcase },
  { key: "manager_review", label: "Manager review", icon: FiUser },
  { key: "related_ack_review", label: "Related ACK", icon: FiMessageSquare },
  // QA Staff = ตรวจ/ประเมินผล
  { key: "qa_staff_review", label: "QA Staff", icon: FiCheckSquare },
  // QA Chief = มุมมอง/การตรวจโดยหัวหน้า QA
  { key: "qa_chief_review", label: "QA Chief", icon: FiClipboard },
  // QA Manager = อนุมัติ/สรุปผลขั้นสุดท้ายก่อน Completed
  { key: "qa_mgr_review", label: "QA Manager", icon: FiCheckCircle },
  { key: "completed", label: "Completed", icon: FiShield },
];

const STATUS_BADGE = {
  pending: "orange",
  chief_review: "orange",
  manager_review: "yellow",
  section_approved: "cyan",
  acknowledging: "cyan",
  qa_reviewed: "purple",
  qa_head_review: "purple",
  qa_mgr_review: "blue",
  qa_approved: "green",
  qa_rejected: "red",
  completed: "green",
  rejected: "red",
};

const formatDate = (value) => {
  if (!value) return "-";
  try {
    return new Date(value).toLocaleString("en-US", {
      timeZone: "Asia/Bangkok",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return value;
  }
};

const ProgressTrack = ({ status, currentStep }) => {
  const statusIndex = (() => {
    const step = currentStep || status || "";
    const indexMap = {
      chief_review: 1,
      manager_review: 2,
      related_ack_review: 3,
      qa_staff_review: 4,
      qa_chief_review: 5,
      qa_mgr_review: 6,
      qa_head_review: 4,
      completed: 7,
      qa_approved: 7,
      rejected: 6,
      qa_rejected: 6,
    };
    if (step in indexMap) return indexMap[step];
    if (status in indexMap) return indexMap[status];
    if (status === "pending") return 1;
    if (status === "section_approved") return 3;
    if (status === "acknowledging") return 3;
    if (status === "qa_reviewed") return 5;
    return 0;
  })();

  const activeStatus = (() => {
    if (status === "qa_approved") return "completed";
    if (status === "qa_rejected") return "qa_rejected";
    if (status === "pending") return currentStep || "chief_review";
    if (status === "section_approved") return "related_ack_review";
    if (status === "acknowledging") return "qa_staff_review";
    if (status === "qa_reviewed") return currentStep || "qa_chief_review";
    return currentStep || status;
  })();

  return (
    <Stack spacing={4}>
      <HStack spacing={0} w="full" align="center" justify="space-between">
        {STATUS_FLOW.map((step, index) => {
          const isActive = index <= statusIndex;
          const isLast = index === STATUS_FLOW.length - 1;
          return (
            <Flex key={step.key} align="center" flex={isLast ? "none" : 1}>
              <Flex
                align="center"
                justify="center"
                w="42px"
                h="42px"
                borderRadius="full"
                bg={isActive ? "green.400" : "gray.200"}
                color={isActive ? "white" : "gray.500"}
                fontWeight="semibold"
                fontSize="sm"
                transition="all 0.2s ease"
              >
                {index + 1}
              </Flex>
              {!isLast && (
                <Box
                  flex="1"
                  h="4px"
                  bg={index < statusIndex ? "green.300" : "gray.200"}
                  mx={2}
                  borderRadius="full"
                  transition="background 0.2s ease"
                />
              )}
            </Flex>
          );
        })}
      </HStack>
      <HStack justify="space-between" w="full">
        {STATUS_FLOW.map((step, index) => {
          const IconComp = step.icon;
          const isLast = index === STATUS_FLOW.length - 1;
          const isActive = index <= statusIndex;
          return (
            <Flex key={step.key} align="center" flex={isLast ? "none" : 1}>
              <Stack spacing={1} align="center" w="42px">
                <IconComp size={18} color={isActive ? "#16a34a" : "#CBD5E1"} />
                <Text fontSize="xs" textAlign="center" color={isActive ? "gray.700" : "gray.400"}>
                  {step.label}
                </Text>
              </Stack>
              {!isLast && <Box flex="1" />}
            </Flex>
          );
        })}
      </HStack>
      <Text fontSize="xs" color="gray.500">
        Current stage: {activeStatus || "-"}
      </Text>
    </Stack>
  );
};

const ImportMyRequests = () => {
  const toast = useToast();
  const navigate = useNavigate();
  const [records, setRecords] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [userEmail, setUserEmail] = useState("");

  useEffect(() => {
    const storedEmail = getAuthItem("email") || "";
    setUserEmail(storedEmail.toLowerCase());
  }, []);

  const loadRecords = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await http.get("/import-part/all");
      setRecords(response?.documents ?? []);
    } catch (error) {
      toast({
        title: "Cannot load requests",
        description: error?.message || "Unexpected error",
        status: "error",
      });
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  const myRequests = useMemo(() => {
    if (!userEmail) return [];
    return records
      .filter((record) => (record.requesterEmail || "").toLowerCase() === userEmail)
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  }, [records, userEmail]);

  return (
    <Box bg="#f7f9fc" minH="100vh" py={10} px={{ base: 4, md: 10 }}>
      <Stack spacing={6} maxW="1200px" mx="auto">
        <Flex align="center" justify="space-between" wrap="wrap" gap={3}>
          <Stack spacing={1}>
            <Heading size="lg">My Cleanroom Requests</Heading>
            <Text color="gray.600">Track every submission and see which approval step it currently sits at.</Text>
          </Stack>
          <HStack spacing={3}>
            <Button
              variant="outline"
              leftIcon={<FiArrowLeft />}
              onClick={() => navigate("/forms/import-cleanroom")}
            >
              Dashboard
            </Button>
            <IconButton icon={<FiRefreshCw />} aria-label="Refresh" onClick={loadRecords} isLoading={isLoading} />
          </HStack>
        </Flex>

        {!userEmail ? (
          <Box bg="white" borderRadius="xl" p={6} shadow="md">
            <Text color="gray.600">
              We couldn't detect your account email. Please log out and sign in again to view your requests.
            </Text>
          </Box>
        ) : isLoading ? (
          <Flex justify="center" py={24}>
            <Spinner size="xl" />
          </Flex>
        ) : myRequests.length === 0 ? (
          <Box bg="white" borderRadius="xl" p={6} shadow="md">
            <Text color="gray.600">No submissions found for {userEmail}.</Text>
          </Box>
        ) : (
        <Grid templateColumns={{ base: "1fr", md: "repeat(2, 1fr)" }} gap={6}>
          {myRequests.map((record) => {
            const badgeColor = STATUS_BADGE[record.status] || "gray";
            return (
              <Box key={record.id} bg="white" borderRadius="2xl" p={6} shadow="md">
                  <Flex justify="space-between" align="center" mb={3} wrap="wrap" gap={3}>
                    <Stack spacing={0}>
                      <Text fontSize="sm" color="gray.500">
                        Document
                      </Text>
                      <Heading size="md">{record.docNo}</Heading>
                    </Stack>
                    <Badge colorScheme={badgeColor} borderRadius="full" px={3} py={1} textTransform="capitalize">
                      {record.status}
                    </Badge>
                  </Flex>
                  <HStack spacing={6} color="gray.600" fontSize="sm" mb={4} wrap="wrap">
                    <HStack spacing={2}>
                      <Icon as={FiUser} />
                      <Text>{record.requesterName || "-"}</Text>
                    </HStack>
                    <HStack spacing={2}>
                      <Icon as={FiClock} />
                      <Text>{formatDate(record.createdAt)}</Text>
                    </HStack>
                  </HStack>
                  <ProgressTrack status={record.status} currentStep={record.currentStep} />
                  <Stack spacing={1} mt={4} fontSize="sm" color="gray.600">
                    <Text>
                      <strong>Part:</strong> {record.partName || "-"}
                    </Text>
                    {Number(record.itemCount || 0) > 1 && (
                      <Text>
                        <strong>Items:</strong> {record.itemCount}
                      </Text>
                    )}
                    <Text>
                      <strong>Location:</strong> {record.location || "-"}
                    </Text>
                    {record.qaMgrComment && (
                      <Text>
                        <strong>QA manager note:</strong> {record.qaMgrComment}
                      </Text>
                    )}
                  </Stack>
                </Box>
              );
            })}
          </Grid>
        )}
      </Stack>
    </Box>
  );
};

export default ImportMyRequests;
