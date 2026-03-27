import React, { useEffect, useMemo, useState } from "react";
import {
  Badge,
  Box,
  Button,
  Flex,
  FormControl,
  FormLabel,
  Heading,
  HStack,
  Icon,
  Image,
  Input,
  InputGroup,
  InputLeftElement,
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
  Tr,
  useToast,
} from "@chakra-ui/react";
import { FiArrowRight, FiDownload, FiFilePlus, FiEye, FiHome, FiSearch } from "react-icons/fi";
import { useNavigate } from "react-router-dom";
import { internalChangeApi } from "../../../api/internalChange";
import NotificationBell from "../../../components/NotificationBell";
import { getAuthItem } from "../../../utils/authStorage";

const PRIVILEGED_ROLES = new Set(["admin", "qa", "qa_head", "qa_mgr", "manager", "chief"]);

const PHASE_TO_PART = {
  request: "PART1",
  implement: "PART2",
  review: "PART3",
  closure: "PART4",
};

const SUMMARY_COLUMNS = [
  { key: "pcn", title: "PCN No", minW: "180px" },
  {
    key: "status",
    title: "Status",
    hint: "On-Process PART2/3/4\nCancel date / Reason",
    minW: "220px",
  },
  { key: "issueDate", title: "Issue Date", minW: "130px" },
  { key: "model", title: "Model Name / version", minW: "200px" },
  { key: "process", title: "Implemented at Processes", minW: "180px" },
  {
    key: "keywords",
    title: "Description key words proposal of changes",
    minW: "260px",
  },
  {
    key: "implementedBeforeApproved",
    title: "Implemented before approved",
    hint: "Date / -",
    minW: "160px",
  },
  {
    key: "jnhkNeed",
    title: "Necessity of getting approval from JNHK",
    hint: "Yes / No",
    minW: "170px",
  },
  { key: "requester", title: "Requester Name", minW: "150px" },
  { key: "sections", title: "Sections", minW: "170px" },
  {
    key: "permanentImplement",
    title: "2.1 Need to permanent implement of change",
    hint: "Yes / No",
    minW: "180px",
  },
  {
    key: "qualityImpact",
    title: "3.1.1 Review of change for quality impact",
    hint: "PASS / NO PASS",
    minW: "180px",
  },
  {
    key: "informCustomer",
    title: "Inform change to customer",
    hint: "Yes / No",
    minW: "150px",
  },
  {
    key: "monitoringRequest",
    title: "Request data after change for monitoring",
    hint: "Yes / No",
    minW: "180px",
  },
  {
    key: "followupAudit",
    title: "Request follow up/audit actual implement change",
    hint: "Yes / No",
    minW: "180px",
  },
  {
    key: "tnhkStatus",
    title: "TNHK Final approval status",
    hint: "Approved / Conditionally Approved / Unapproved",
    minW: "180px",
  },
  { key: "tnhkSigner", title: "TNHK Final Name/Date", hint: "Name / Date", minW: "180px" },
  {
    key: "jnhkStatus",
    title: "JNHK approval status",
    hint: "Approved / Conditionally Approved / Unapproved",
    minW: "180px",
  },
  { key: "jnhkSigner", title: "JNHK approval Name and date", hint: "Name / Date", minW: "180px" },
];

const ChangeRequestList = () => {
  const toast = useToast();
  const navigate = useNavigate();

  const [items, setItems] = useState([]);
  const [filtered, setFiltered] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [filterRank, setFilterRank] = useState("");
  const [filterExec, setFilterExec] = useState("");
  const [filterJnhk, setFilterJnhk] = useState("");
  const [filterCustomer, setFilterCustomer] = useState("");
  const [filterMonitoring, setFilterMonitoring] = useState("");
  const [userRole] = useState((getAuthItem("role") || "").toLowerCase().trim().replace(/\s+/g, "_"));
  const roleLabel = useMemo(() => {
    if (typeof window === "undefined") return "GUEST";
    const raw = getAuthItem("role") || "";
    const normalized = raw.trim().replace(/_/g, " ");
    return (normalized || "guest").toUpperCase();
  }, []);
  const [userEmail] = useState((getAuthItem("email") || "").toLowerCase().trim());
  const canDelete = userRole === "admin";

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const response = await internalChangeApi.list();
        const scoped = scopeItems(response.items || [], userRole, userEmail);
        setItems(scoped);
        setFiltered(scoped);
      } catch (error) {
        toast({
          title: "Unable to load Internal Change Requests",
          description: error?.message ?? "Please try again.",
          status: "error",
        });
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [toast, userEmail, userRole]);

  useEffect(() => {
    const keyword = normalizeText(search).toLowerCase();
    const next = items.filter((item) => {
      const matchesKeyword =
        !keyword ||
        [
          item.docNo,
          getPcnNo(item),
          item.requesterName,
          item.customerName,
          item.modelName,
          getDescriptionKeywords(item),
          getStatusDisplay(item).label,
        ]
          .map((value) => normalizeText(value).toLowerCase())
          .some((value) => value.includes(keyword));

      if (!matchesKeyword) return false;

      const rank = normalizeText(item.controlRank).toUpperCase();
      if (filterRank) {
        if (filterRank === "none") {
          if (rank) return false;
        } else if (rank !== filterRank) {
          return false;
        }
      }

      if (filterExec) {
        const execStatus = normalizeText(item.execReviewStatus).toLowerCase() || "pending";
        if (filterExec === "none") {
          if (["a", "b"].includes(rank.toLowerCase())) return false;
        } else if (execStatus !== filterExec) {
          return false;
        }
      }

      if (filterJnhk) {
        const needsJnhk = normalizeText(item.jnhkApproval).toLowerCase() === "need";
        const jnhkResult = normalizeText(item.jnhkResult).toLowerCase();
        if (filterJnhk === "need") {
          if (!needsJnhk) return false;
        } else if (filterJnhk === "pending") {
          if (!needsJnhk || jnhkResult) return false;
        } else if (filterJnhk !== jnhkResult) {
          return false;
        }
      }

      if (filterCustomer) {
        const required = Boolean(item.customerApprovalRequired);
        const status = normalizeText(item.customerApprovalStatus).toLowerCase();
        if (filterCustomer === "required") {
          if (!required) return false;
        } else if (filterCustomer === "pending") {
          if (!required || (status && status !== "pending")) return false;
        } else if (status !== filterCustomer) {
          return false;
        }
      }

      if (filterMonitoring) {
        const followStatus = normalizeText(item.followupStatus).toLowerCase();
        if (filterMonitoring === "required") {
          if (!item.monitorRequired) return false;
        } else if (filterMonitoring === "overdue") {
          if (followStatus !== "overdue") return false;
        }
      }

      return true;
    });

    setFiltered(next);
  }, [items, search, filterRank, filterExec, filterJnhk, filterCustomer, filterMonitoring]);

  const openFullFormPrintView = (item) => {
    const url = `/forms/internal-change/${item.id}/edit?print=full_form&autoprint=1`;
    const printWindow = window.open(url, "_blank");
    if (!printWindow) {
      toast({
        title: "Unable to open print view",
        description: "Please allow pop-ups for this site and try again.",
        status: "error",
      });
    }
  };

  return (
    <Box bg="#F3F6FA" minH="100vh" pb={10} fontFamily="Poppins, sans-serif">
      <Flex
        align="center"
        justify="space-between"
        px={{ base: 6, md: 10 }}
        py={3}
        bg="white"
        position="sticky"
        top="0"
        zIndex={20}
        boxShadow="0 4px 10px rgba(0,0,0,0.06)"
        borderBottom="3px solid #1E293B"
      >
        <Flex align="center" flex="1">
          <Image src="/nhk_logo.png" alt="NHK Logo" h="50px" />
        </Flex>
        <Heading color="#1E293B" fontWeight="600" fontSize="xl">
          Internal Change Flow
        </Heading>
        <Flex flex="1" justify="flex-end">
          <HStack spacing={3}>
            <Badge bg="gray.100" color="gray.700" borderRadius="full" px={4} py={1}>
              ROLE: {roleLabel}
            </Badge>
            <NotificationBell userEmail={userEmail} />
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

      <Box w="100%" mt={8} px={{ base: 4, md: 8, xl: 10 }}>
        <Stack spacing={6}>
          <Flex justify="space-between" align={{ base: "flex-start", lg: "center" }} gap={4} flexDir={{ base: "column", lg: "row" }}>
            <Box>
              <Heading size="md" color="#1E293B">
                Summary Log
              </Heading>
            </Box>
            <Stack direction={{ base: "column", md: "row" }} spacing={3}>
              <Button
                leftIcon={<Icon as={FiArrowRight} />}
                variant="outline"
                bg="white"
                onClick={() => navigate("/forms/internal-change/tasks")}
              >
                Approval Inbox
              </Button>
              <Button colorScheme="red" leftIcon={<Icon as={FiFilePlus} />} onClick={() => navigate("/forms/internal-change/new")}>
                New Request
              </Button>
            </Stack>
          </Flex>

          <Box bg="white" borderRadius="20px" boxShadow="sm" border="1px solid #E2E8F0" p={{ base: 4, md: 5 }}>
            <Stack spacing={4}>
              <InputGroup>
                <InputLeftElement pointerEvents="none">
                  <Icon as={FiSearch} color="gray.400" />
                </InputLeftElement>
                <Input
                  placeholder="Search by PCN no., document no., model, requester, customer, or status"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  bg="#F8FAFC"
                  borderColor="#CBD5E1"
                />
              </InputGroup>

              <SimpleGrid columns={{ base: 1, md: 2, xl: 5 }} spacing={4}>
                <FormControl>
                  <FormLabel color="gray.700" fontWeight="600">
                    Control rank
                  </FormLabel>
                  <Select value={filterRank} onChange={(event) => setFilterRank(event.target.value)} bg="#F8FAFC">
                    <option value="">All</option>
                    <option value="A">Rank A</option>
                    <option value="B">Rank B</option>
                    <option value="C">Rank C</option>
                    <option value="none">Not set</option>
                  </Select>
                </FormControl>
                <FormControl>
                  <FormLabel color="gray.700" fontWeight="600">
                    Exec approval
                  </FormLabel>
                  <Select value={filterExec} onChange={(event) => setFilterExec(event.target.value)} bg="#F8FAFC">
                    <option value="">All</option>
                    <option value="pending">Awaiting</option>
                    <option value="fgm_approved">Factory GM approved</option>
                    <option value="vp_approved">VP approved</option>
                    <option value="conditional">Conditional</option>
                    <option value="rejected">Rejected</option>
                    <option value="none">Not required</option>
                  </Select>
                </FormControl>
                <FormControl>
                  <FormLabel color="gray.700" fontWeight="600">
                    JHNK
                  </FormLabel>
                  <Select value={filterJnhk} onChange={(event) => setFilterJnhk(event.target.value)} bg="#F8FAFC">
                    <option value="">All</option>
                    <option value="need">Need approval</option>
                    <option value="pending">Pending result</option>
                    <option value="approved">Approved</option>
                    <option value="rejected">Rejected</option>
                  </Select>
                </FormControl>
                <FormControl>
                  <FormLabel color="gray.700" fontWeight="600">
                    Customer approval
                  </FormLabel>
                  <Select value={filterCustomer} onChange={(event) => setFilterCustomer(event.target.value)} bg="#F8FAFC">
                    <option value="">All</option>
                    <option value="required">Required</option>
                    <option value="pending">Pending</option>
                    <option value="approved">Approved</option>
                    <option value="rejected">Rejected</option>
                  </Select>
                </FormControl>
                <FormControl>
                  <FormLabel color="gray.700" fontWeight="600">
                    Monitoring
                  </FormLabel>
                  <Select value={filterMonitoring} onChange={(event) => setFilterMonitoring(event.target.value)} bg="#F8FAFC">
                    <option value="">All</option>
                    <option value="required">Required</option>
                    <option value="overdue">Overdue</option>
                  </Select>
                </FormControl>
              </SimpleGrid>
            </Stack>
          </Box>

          <Box bg="white" borderRadius="20px" boxShadow="sm" border="1px solid #E2E8F0" overflow="hidden">
            <Box overflowX="auto" w="100%">
              <Table variant="unstyled" w="100%" minW="3200px">
                <Thead>
                  <Tr>
                    {SUMMARY_COLUMNS.map((column) => (
                      <SummaryHeaderCell key={column.key} title={column.title} hint={column.hint} minW={column.minW} />
                    ))}
                    <SummaryHeaderCell title="Actions" minW="170px" />
                  </Tr>
                </Thead>
                <Tbody>
                  {loading && (
                    <Tr>
                      <Td colSpan={SUMMARY_COLUMNS.length + 1} textAlign="center" py={10} borderBottom="1px solid #E2E8F0">
                        <Spinner />
                      </Td>
                    </Tr>
                  )}
                  {!loading && filtered.length === 0 && (
                    <Tr>
                      <Td
                        colSpan={SUMMARY_COLUMNS.length + 1}
                        textAlign="center"
                        py={10}
                        color="gray.500"
                        borderBottom="1px solid #E2E8F0"
                      >
                        No matching records found.
                      </Td>
                    </Tr>
                  )}
                  {!loading &&
                    filtered.map((item, index) => {
                      const statusDisplay = getStatusDisplay(item);
                      return (
                        <Tr key={item.id} bg={index % 2 === 0 ? "white" : "#FBFDFF"} _hover={{ bg: "#F8FAFC" }}>
                          <SummaryCell>
                            <Stack spacing={1}>
                              <Text fontWeight="600" color="#1E293B">
                                {getPcnNo(item)}
                              </Text>
                              <Text fontSize="xs" color="gray.500">
                                DOC: {normalizeText(item.docNo) || "-"}
                              </Text>
                            </Stack>
                          </SummaryCell>
                          <SummaryCell>
                            <Badge colorScheme={statusDisplay.scheme} variant="subtle" px={2.5} py={1} whiteSpace="pre-line">
                              {statusDisplay.label}
                            </Badge>
                          </SummaryCell>
                          <SummaryCell>
                            <Text fontSize="sm" color="#1E293B">
                              {formatDate(item.issueDate)}
                            </Text>
                          </SummaryCell>
                          <SummaryCell>
                            <Stack spacing={1}>
                              <Text fontSize="sm" color="#1E293B" whiteSpace="normal">
                                {normalizeText(item.modelName) || "-"}
                              </Text>
                              <Text fontSize="xs" color="gray.500">
                                {buildModelSubline(item)}
                              </Text>
                            </Stack>
                          </SummaryCell>
                          <SummaryCell>
                            <MultilineText value={buildProcessesText(item)} />
                          </SummaryCell>
                          <SummaryCell>
                            <MultilineText value={getDescriptionKeywords(item)} />
                          </SummaryCell>
                          <SummaryCell>
                            <Text fontSize="sm" color="#1E293B">
                              {getImplementedBeforeApproved(item)}
                            </Text>
                          </SummaryCell>
                          <SummaryCell>
                            <StateBadge label={toYesNoLabel(item.jnhkApproval)} />
                          </SummaryCell>
                          <SummaryCell>
                            <Text fontSize="sm" color="#1E293B">
                              {normalizeText(item.requesterName) || "-"}
                            </Text>
                          </SummaryCell>
                          <SummaryCell>
                            <Stack spacing={1}>
                              <Text fontSize="sm" color="#1E293B">
                                {getSectionsPrimary(item)}
                              </Text>
                              <Text fontSize="xs" color="gray.500" whiteSpace="normal">
                                {getSectionsSecondary(item)}
                              </Text>
                            </Stack>
                          </SummaryCell>
                          <SummaryCell>
                            <StateBadge label={getPermanentImplementLabel(item)} />
                          </SummaryCell>
                          <SummaryCell>
                            <StateBadge label={getQualityImpactLabel(item)} />
                          </SummaryCell>
                          <SummaryCell>
                            <StateBadge label={toYesNoLabel(item.informCustomerRequired)} />
                          </SummaryCell>
                          <SummaryCell>
                            <StateBadge label={toYesNoLabel(item.monitoringRequestRequired)} />
                          </SummaryCell>
                          <SummaryCell>
                            <StateBadge label={toYesNoLabel(item.followupAuditRequired)} />
                          </SummaryCell>
                          <SummaryCell>
                            <StateBadge label={getTnhkStatusLabel(item)} />
                          </SummaryCell>
                          <SummaryCell>
                            <MultilineText value={getTnhkSigner(item)} />
                          </SummaryCell>
                          <SummaryCell>
                            <StateBadge label={getJnhkStatusLabel(item)} />
                          </SummaryCell>
                          <SummaryCell>
                            <MultilineText value={getJnhkSigner(item)} />
                          </SummaryCell>
                          <SummaryCell>
                            <Stack direction="row" spacing={2} justify="center">
                              <Button
                                size="sm"
                                variant="outline"
                                leftIcon={<Icon as={FiEye} />}
                                onClick={() => navigate(`/forms/internal-change/${item.id}/edit`)}
                              >
                                Open / Edit
                              </Button>
                              <Button
                                size="sm"
                                colorScheme="red"
                                variant="outline"
                                leftIcon={<Icon as={FiDownload} />}
                                onClick={() => openFullFormPrintView(item)}
                              >
                                PDF
                              </Button>
                              {userRole === "requester" && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => navigate(`/forms/internal-change/new?copy=${item.id}`)}
                                >
                                  Copy
                                </Button>
                              )}
                              {canDelete && (
                                <Button
                                  size="sm"
                                  colorScheme="red"
                                  variant="outline"
                                  onClick={async () => {
                                    const confirmed = window.confirm(
                                      `Delete Internal Change Request ${item.docNo || ""}? This cannot be undone.`
                                    );
                                    if (!confirmed) return;
                                    try {
                                      await internalChangeApi.deleteRequest(item.id, {
                                        actorRole: userRole,
                                        actorEmail: userEmail,
                                      });
                                      toast({
                                        title: "Request deleted",
                                        status: "success",
                                      });
                                      const response = await internalChangeApi.list();
                                      const scoped = scopeItems(response.items || [], userRole, userEmail);
                                      setItems(scoped);
                                      setFiltered(scoped);
                                    } catch (error) {
                                      toast({
                                        title: "Unable to delete request",
                                        description: error?.message ?? "Please try again.",
                                        status: "error",
                                      });
                                    }
                                  }}
                                >
                                  Delete
                                </Button>
                              )}
                            </Stack>
                          </SummaryCell>
                        </Tr>
                      );
                    })}
                </Tbody>
              </Table>
            </Box>
          </Box>
        </Stack>
      </Box>
    </Box>
  );
};

export default ChangeRequestList;

function SummaryHeaderCell({ title, hint, minW }) {
  return (
    <Th
      minW={minW}
      px={3}
      py={3}
      bg="#E8EDF4"
      borderBottom="1px solid #CBD5E1"
      borderRight="1px solid #CBD5E1"
      color="#334155"
      textTransform="none"
      verticalAlign="top"
    >
      <Text fontSize="xs" fontWeight="700" lineHeight="1.35" whiteSpace="normal">
        {title}
      </Text>
      {hint ? (
        <Text mt={1} fontSize="10px" fontWeight="500" color="#64748B" lineHeight="1.3" whiteSpace="pre-line">
          {hint}
        </Text>
      ) : null}
    </Th>
  );
}

function SummaryCell({ children }) {
  return (
    <Td px={3} py={3} borderBottom="1px solid #E2E8F0" borderRight="1px solid #E2E8F0" verticalAlign="top">
      {children}
    </Td>
  );
}

function StateBadge({ label }) {
  const text = normalizeText(label) || "-";
  if (text === "-") {
    return (
      <Text fontSize="sm" color="gray.500">
        -
      </Text>
    );
  }
  return (
    <Badge colorScheme={getColorScheme(text)} variant="subtle" px={2.5} py={1} whiteSpace="normal">
      {text}
    </Badge>
  );
}

function MultilineText({ value }) {
  const text = normalizeText(value) || "-";
  return (
    <Text fontSize="sm" color={text === "-" ? "gray.500" : "#1E293B"} whiteSpace="pre-line">
      {text}
    </Text>
  );
}

function scopeItems(records, userRole, userEmail) {
  const sorted = [...records].sort((a, b) => {
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });
  const canViewAll = PRIVILEGED_ROLES.has(userRole);
  return canViewAll || !userEmail
    ? sorted
    : sorted.filter((item) => normalizeText(item.requesterEmail).toLowerCase() === userEmail);
}

function normalizeText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function humanize(value) {
  const text = normalizeText(value);
  if (!text) return "-";
  return text
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatDate(value) {
  const text = normalizeText(value);
  if (!text) return "-";
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return text;
  const year = parsed.getFullYear();
  const month = `${parsed.getMonth() + 1}`.padStart(2, "0");
  const day = `${parsed.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function firstFilled(...values) {
  for (const value of values) {
    const text = normalizeText(value);
    if (text) return text;
  }
  return "";
}

function getCustomerMeta(item) {
  return item?.customerFormMeta && typeof item.customerFormMeta === "object" ? item.customerFormMeta : {};
}

function getPart3Matrix(item) {
  return item?.part3SignoffMatrix && typeof item.part3SignoffMatrix === "object" ? item.part3SignoffMatrix : {};
}

function getPart3Review(item) {
  const meta = getCustomerMeta(item);
  return meta.part3Review && typeof meta.part3Review === "object" ? meta.part3Review : {};
}

function getPcnNo(item) {
  return firstFilled(getCustomerMeta(item).pcnNo, item?.docNo) || "-";
}

function buildModelSubline(item) {
  const parts = [];
  if (normalizeText(item?.partNo)) parts.push(`Part ${item.partNo}`);
  if (item?.revision || item?.revision === 0) parts.push(`Rev ${item.revision}`);
  if (normalizeText(item?.customerName)) parts.push(item.customerName);
  return parts.join(" / ") || "-";
}

function buildProcessesText(item) {
  if (Array.isArray(item?.implementedProcesses) && item.implementedProcesses.length > 0) {
    return item.implementedProcesses.join(", ");
  }
  return "-";
}

function getDescriptionKeywords(item) {
  const meta = getCustomerMeta(item);
  return firstFilled(meta.part1DescriptionKeywords, item?.detailOfChange) || "-";
}

function getPhasePart(item) {
  const currentPart = getCurrentPartKey(item);
  if (currentPart === "part1") return "PART1";
  if (currentPart === "part2") return "PART2";
  if (currentPart === "part3") return "PART3";
  if (currentPart === "part4") return "PART4";
  return "";
}

function getCurrentPartKey(item) {
  const phase = normalizeText(item?.phase).toLowerCase();
  const phaseStatus = normalizeText(item?.phaseStatus).toLowerCase();
  const currentStep = normalizeText(item?.currentStep || item?.phaseStep).toLowerCase();

  if (phase === "completed") return "part4";
  if (phase === "cancelled") {
    if (
      normalizeText(item?.closureSubmittedAt) ||
      ["closure_submitted", "completed"].includes(currentStep)
    ) {
      return "part4";
    }
    if (
      normalizeText(item?.jnhkSubmittedAt) ||
      normalizeText(item?.jnhkResult) ||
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
      normalizeText(item?.implementSubmittedAt) ||
      ["implement_submitted", "related_manager_review"].includes(currentStep)
    ) {
      return "part2";
    }
    return "part1";
  }
  if (phase === "request" && phaseStatus !== "approved") return "part1";
  if ((phase === "request" && phaseStatus === "approved") || phase === "implement") return "part2";
  if (phase === "review") return phaseStatus === "approved" ? "part4" : "part3";
  if (phase === "implement" && phaseStatus === "approved") return "part3";
  if (phase === "closure") return "part4";
  return "part1";
}

function getCurrentPartLabel(item) {
  return {
    part1: "Part 1",
    part2: "Part 2",
    part3: "Part 3",
    part4: "Part 4",
  }[getCurrentPartKey(item)] || "Part 1";
}

function getStatusDisplay(item) {
  const manualStatus = firstFilled(getCustomerMeta(item).statusLabel);
  if (manualStatus) {
    return { label: manualStatus, scheme: getColorScheme(manualStatus) };
  }

  const rawStatus = normalizeText(item?.status).toLowerCase();
  if (rawStatus === "cancelled") {
    const parts = [];
    const cancelDate = formatDate(item?.updatedAt || item?.createdAt);
    parts.push(cancelDate === "-" ? "Cancelled" : `Cancel date: ${cancelDate}`);
    if (normalizeText(item?.cancelReason)) parts.push(`Reason: ${normalizeText(item.cancelReason)}`);
    return { label: parts.join("\n"), scheme: "red" };
  }
  if (rawStatus === "rejected") {
    return { label: "Rejected", scheme: "red" };
  }
  if (rawStatus === "completed") {
    return { label: "Completed", scheme: "green" };
  }
  if (rawStatus === "draft") {
    return { label: "Draft", scheme: "gray" };
  }
  const phasePart = getPhasePart(item);
  if (phasePart) {
    return { label: `On-Process ${phasePart}`, scheme: "blue" };
  }
  return { label: humanize(item?.status), scheme: "gray" };
}

function getImplementedBeforeApproved(item) {
  if (!item?.implementBeforeApproved) return "-";
  const date = formatDate(item?.implementedDate);
  return date !== "-" ? date : "Yes";
}

function toYesNoLabel(value) {
  const normalized = normalizeText(value).toLowerCase();
  if (!normalized) return "-";
  if (["yes", "need", "required", "true"].includes(normalized)) return "Yes";
  if (["no", "no_need", "false"].includes(normalized)) return "No";
  return humanize(value);
}

function getSectionsPrimary(item) {
  return firstFilled(item?.routePlan?.requesterSection, item?.requesterDepartment) || "-";
}

function getSectionsSecondary(item) {
  const rawSections = [
    ...(Array.isArray(item?.part1ConcernedSections) ? item.part1ConcernedSections : []),
    ...(Array.isArray(item?.impactedUnits) ? item.impactedUnits : []),
  ]
    .map((value) => normalizeText(value))
    .filter(Boolean);
  const unique = Array.from(new Set(rawSections));
  const primary = getSectionsPrimary(item);
  const secondary = unique.filter((value) => value !== primary);
  return secondary.join(", ") || "-";
}

function getPermanentImplementLabel(item) {
  const meta = getCustomerMeta(item);
  const raw = normalizeText(meta.part2NeedPermanentImplement).toLowerCase();
  if (raw) return toYesNoLabel(raw);
  if (normalizeText(item?.changeClassification).toLowerCase() === "permanent") return "Yes";
  return "-";
}

function getQualityImpactLabel(item) {
  const raw = firstFilled(item?.qualityImpactResult, getPart3Review(item).qualityImpact);
  const normalized = raw.toLowerCase();
  if (!raw) return "-";
  if (normalized === "pass") return "PASS";
  if (["not pass", "not_pass", "no pass"].includes(normalized)) return "NO PASS";
  if (normalized === "pending") return "Pending";
  return raw;
}

function toApprovalLabel(value) {
  const normalized = normalizeText(value).toLowerCase();
  if (!normalized) return "-";
  if (["approved", "vp_approved"].includes(normalized)) return "Approved";
  if (normalized === "fgm_approved") return "FGM Approved";
  if (normalized === "conditional") return "Conditionally Approved";
  if (["rejected", "unapproved"].includes(normalized)) return "Unapproved";
  if (normalized === "hold") return "Hold";
  if (normalized === "pending") return "Pending";
  return humanize(value);
}

function formatNameDate(name, date) {
  const safeName = normalizeText(name);
  const safeDate = formatDate(date);
  if (safeName && safeDate !== "-") return `${safeName}\n${safeDate}`;
  if (safeName) return safeName;
  if (safeDate !== "-") return safeDate;
  return "-";
}

function getTnhkStatusLabel(item) {
  const matrix = getPart3Matrix(item);
  const vp = matrix.vp && typeof matrix.vp === "object" ? matrix.vp : {};
  const decision = firstFilled(vp.decision, item?.execReviewStatus);
  return toApprovalLabel(decision);
}

function getTnhkSigner(item) {
  const matrix = getPart3Matrix(item);
  const vp = matrix.vp && typeof matrix.vp === "object" ? matrix.vp : {};
  const fgm = matrix.fgm && typeof matrix.fgm === "object" ? matrix.fgm : {};
  const vpDisplay = formatNameDate(vp.name, vp.date || item?.vpSignedAt);
  if (vpDisplay !== "-") return vpDisplay;
  return formatNameDate(fgm.name, fgm.date || item?.fgmSignedAt);
}

function getJnhkStatusLabel(item) {
  const matrix = getPart3Matrix(item);
  const jnhk = matrix.jnhk && typeof matrix.jnhk === "object" ? matrix.jnhk : {};
  const raw = firstFilled(item?.part32GpcnApprovedResult, item?.jnhkResult, jnhk.qaDirectorDecision);
  if (raw) return toApprovalLabel(raw);
  if (normalizeText(item?.jnhkApproval).toLowerCase() === "no_need") return "No need";
  return "-";
}

function getJnhkSigner(item) {
  const matrix = getPart3Matrix(item);
  const jnhk = matrix.jnhk && typeof matrix.jnhk === "object" ? matrix.jnhk : {};
  const qaDirector = formatNameDate(jnhk.qaDirectorSign, item?.jnhkApprovedAt);
  if (qaDirector !== "-") return qaDirector;
  return formatNameDate(jnhk.pcnCoordinatorName, jnhk.pcnCoordinatorDate);
}

function getColorScheme(label) {
  const normalized = normalizeText(label).toLowerCase();
  if (!normalized || normalized === "-" || normalized === "no" || normalized === "no need") return "gray";
  if (
    normalized.includes("unapproved") ||
    normalized.includes("reject") ||
    normalized.includes("cancel") ||
    normalized === "no pass"
  ) {
    return "red";
  }
  if (normalized.includes("conditional") || normalized.includes("hold")) return "orange";
  if (normalized === "yes" || normalized.includes("approved") || normalized === "pass" || normalized.includes("completed")) {
    return "green";
  }
  if (normalized.includes("pending") || normalized.includes("on-process") || normalized.includes("fgm approved")) {
    return "blue";
  }
  return "purple";
}
