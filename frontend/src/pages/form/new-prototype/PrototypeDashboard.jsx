import React, { useCallback, useEffect, useMemo, useState } from "react";
import "../../../styles/formhome.css";
import {
  Box,
  Button,
  Flex,
  Heading,
  HStack,
  Input,
  Select,
  Spinner,
  Stack,
  Table,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tag,
  Tr,
  useToast,
} from "@chakra-ui/react";
import { Link, Link as RouterLink } from "react-router-dom";
import nhkLogo from "../../../assets/login-illustration.png";
import NotificationBell from "../../../components/NotificationBell";
import { getAuthItem } from "../../../utils/authStorage";
import { quickCardsByFlow } from "../../dashboard/dashboardConstants";
import SectionErrorBoundary from "../../dashboard/components/SectionErrorBoundary";
import prototypeApi from "../../../api/prototype";
import { normalizeStatus, statusLabel, statusTagColor } from "../../../api/prototypeFlowModel";

const CUSTOMER_OPTIONS = ["Seagate", "WDC"];
const QUALIFICATION_TYPE_OPTIONS = ["New Program", "New Line", "Conversion Line", "Prototype"];

const DEFAULT_FILTERS = {
  status: "all",
  customer: "all",
  lineNo: "",
  model: "",
  qualificationType: "all",
};

/** When requester submitted / updated that approval stage (server action timestamp). */
const formatStageStamp = (value) => {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toLocaleString("en-GB", {
    day: "numeric",
    month: "numeric",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Bangkok",
  });
};

const stageUpdatedAt = (doc, stageKey) => doc?.stageUpdates?.[stageKey]?.updatedAt || null;

const contains = (source, keyword) =>
  String(source || "").toLowerCase().includes(String(keyword || "").trim().toLowerCase());

const PrototypeDashboard = ({ embedded = false }) => {
  const toast = useToast();
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [draftFilters, setDraftFilters] = useState(() => ({ ...DEFAULT_FILTERS }));
  const [appliedFilters, setAppliedFilters] = useState(() => ({ ...DEFAULT_FILTERS }));
  const [selectedId, setSelectedId] = useState(null);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await prototypeApi.listDocuments();
      setDocuments(res.documents || []);
    } catch (error) {
      console.error(error);
      toast({
        title: "Unable to load dashboard data",
        description: error?.message ?? "Please try again.",
        status: "error",
        duration: 4000,
        isClosable: true,
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const summary = useMemo(() => {
    const counts = {
      pending: 0,
      early: 0,
      conditional: 0,
      done: 0,
    };
    documents.forEach((doc) => {
      const status = normalizeStatus(doc.status);
      if (status === "pending") counts.pending += 1;
      if (status === "early") counts.early += 1;
      if (status === "conditional") counts.conditional += 1;
      if (status === "done") counts.done += 1;
    });
    return counts;
  }, [documents]);

  const filteredDocuments = useMemo(() => {
    return documents.filter((doc) => {
      const status = normalizeStatus(doc.status);
      if (appliedFilters.status !== "all" && status !== appliedFilters.status) return false;
      if (
        appliedFilters.customer !== "all" &&
        String(doc.customerName || "").trim().toLowerCase() !==
          String(appliedFilters.customer || "").trim().toLowerCase()
      ) {
        return false;
      }
      if (
        appliedFilters.qualificationType !== "all" &&
        String(doc.ppiNo || "").trim().toLowerCase() !==
          String(appliedFilters.qualificationType || "").trim().toLowerCase()
      ) {
        return false;
      }
      if (appliedFilters.lineNo && !contains(doc.lineNo, appliedFilters.lineNo)) return false;
      if (appliedFilters.model && !contains(doc.programName, appliedFilters.model)) return false;
      return true;
    });
  }, [documents, appliedFilters]);

  useEffect(() => {
    if (filteredDocuments.length === 0) {
      setSelectedId(null);
      return;
    }
    const found = filteredDocuments.some((doc) => doc.id === selectedId);
    if (!found) setSelectedId(filteredDocuments[0].id);
  }, [filteredDocuments, selectedId]);

  const handleFilterChange = (field) => (event) => {
    const value = event.target.value;
    setDraftFilters((prev) => ({ ...prev, [field]: value }));
  };

  const handleSearch = () => {
    setAppliedFilters({
      ...draftFilters,
      lineNo: draftFilters.lineNo.trim(),
      model: draftFilters.model.trim(),
    });
  };

  const handleReset = () => {
    setDraftFilters({ ...DEFAULT_FILTERS });
    setAppliedFilters({ ...DEFAULT_FILTERS });
  };

  const cards = [
    { label: "Pending", value: summary.pending },
    { label: "Early approved", value: summary.early },
    { label: "Conditional approved", value: summary.conditional },
    { label: "Full approved", value: summary.done },
  ];

  const cellBorder = "1px solid #D1D5DB";
  const pageProps = embedded
    ? { bg: "transparent", minH: "auto", px: 0, py: 0 }
    : { bg: "#F3F4F6", minH: "100vh", px: { base: 3, md: 6 }, py: 6 };
  const contentMaxW = "1280px";

  return (
    <Box id="prototype-dashboard-section" {...pageProps}>
      <Box maxW={contentMaxW} mx="auto">
        <HStack justify="space-between" align={{ base: "flex-start", lg: "center" }} mb={4} flexWrap="wrap" spacing={3}>
          <Box>
            <Heading size="lg" color="gray.800">
              Prototype Dashboard
            </Heading>
            <Text color="gray.600">Monitor request status and open document details</Text>
          </Box>
          <HStack spacing={3} justify="flex-end">
            <Tag colorScheme="gray" size="lg" variant="subtle">
              Total {documents.length}
            </Tag>
            <Button
              variant="outline"
              borderColor="gray.400"
              onClick={loadDocuments}
              isLoading={loading}
              loadingText="Refreshing"
            >
              Refresh
            </Button>
          </HStack>
        </HStack>

        <Box
          display="grid"
          gridTemplateColumns={{
            base: "repeat(1, minmax(0, 1fr))",
            md: "repeat(2, minmax(0, 1fr))",
            xl: "repeat(4, minmax(0, 1fr))",
          }}
          gap={4}
          mb={5}
        >
          {cards.map((item) => (
            <Box
              key={item.label}
              bg="white"
              border="1px solid #E5E7EB"
              borderRadius="10px"
              px={4}
              py={4}
              boxShadow="sm"
            >
              <Text fontSize="sm" color="gray.600">
                {item.label}
              </Text>
              <Text mt={1} fontSize="2xl" lineHeight={1.1} fontWeight="bold" color="gray.800">
                {item.value}
              </Text>
            </Box>
          ))}
        </Box>

        <Box bg="white" border="1px solid #E5E7EB" borderRadius="10px" px={4} py={4} mb={4} boxShadow="sm">
          <Flex gap={3} align={{ base: "stretch", lg: "flex-end" }} flexWrap="wrap">
          <Stack spacing={1}>
            <Text fontSize="sm" color="gray.600">
              Status
            </Text>
            <Select
              size="sm"
              value={draftFilters.status}
              onChange={handleFilterChange("status")}
              bg="white"
              border={cellBorder}
              minW="140px"
            >
              <option value="all">All</option>
              <option value="pending">Pending</option>
              <option value="early">Early approved</option>
              <option value="conditional">Conditional approved</option>
              <option value="done">Full approved</option>
              <option value="draft">Draft</option>
            </Select>
          </Stack>

          <Stack spacing={1}>
            <Text fontSize="sm" color="gray.600">
              Customer
            </Text>
            <Select
              size="sm"
              value={draftFilters.customer}
              onChange={handleFilterChange("customer")}
              bg="white"
              border={cellBorder}
              minW="130px"
            >
              <option value="all">All</option>
              {CUSTOMER_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </Select>
          </Stack>

          <Stack spacing={1}>
            <Text fontSize="sm" color="gray.600">
              Line no.
            </Text>
            <Input
              size="sm"
              value={draftFilters.lineNo}
              onChange={handleFilterChange("lineNo")}
              bg="white"
              border={cellBorder}
              minW="110px"
              onKeyDown={(event) => {
                if (event.key === "Enter") handleSearch();
              }}
            />
          </Stack>

          <Stack spacing={1}>
            <Text fontSize="sm" color="gray.600">
              Model
            </Text>
            <Input
              size="sm"
              value={draftFilters.model}
              onChange={handleFilterChange("model")}
              bg="white"
              border={cellBorder}
              minW="165px"
              onKeyDown={(event) => {
                if (event.key === "Enter") handleSearch();
              }}
            />
          </Stack>

          <Stack spacing={1}>
            <Text fontSize="sm" color="gray.600">
              Qualification type
            </Text>
            <Select
              size="sm"
              value={draftFilters.qualificationType}
              onChange={handleFilterChange("qualificationType")}
              bg="white"
              border={cellBorder}
              minW="195px"
            >
              <option value="all">All</option>
              {QUALIFICATION_TYPE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </Select>
          </Stack>

            <HStack ml={{ base: 0, lg: "auto" }} alignSelf={{ base: "flex-start", lg: "flex-end" }}>
              <Button size="sm" onClick={handleSearch} colorScheme="blue">
                Search
              </Button>
              <Button size="sm" onClick={handleReset} variant="outline">
                Reset
              </Button>
            </HStack>
          </Flex>
          <Text mt={3} fontSize="sm" color="gray.500">
            Select a row in the table below to preview document detail.
          </Text>
        </Box>

        {loading ? (
          <Flex align="center" justify="center" minH="180px">
            <Spinner size="lg" />
          </Flex>
        ) : (
          <Box bg="white" border="1px solid #E5E7EB" borderRadius="10px" overflowX="auto" boxShadow="sm">
            <Table variant="unstyled" size="sm">
              <Thead bg="#F9FAFB">
                <Tr>
                  <Th border={cellBorder} textAlign="center" py={2} color="gray.600">
                    Document no.
                  </Th>
                  <Th border={cellBorder} textAlign="center" py={2} color="gray.600">
                    Customer
                  </Th>
                  <Th border={cellBorder} textAlign="center" py={2} color="gray.600">
                    Line no.
                  </Th>
                  <Th border={cellBorder} textAlign="center" py={2} color="gray.600">
                    Model
                  </Th>
                  <Th border={cellBorder} textAlign="center" py={2} color="gray.600">
                    Qualification type
                  </Th>
                  <Th border={cellBorder} textAlign="center" py={2} color="gray.600">
                    Qualification detail
                  </Th>
                  <Th border={cellBorder} textAlign="center" py={2} color="gray.600">
                    Status
                  </Th>
                  <Th border={cellBorder} textAlign="center" py={2} color="gray.600" maxW="120px" whiteSpace="normal">
                    <Text>Early approve</Text>
                    <Text fontSize="10px" fontWeight="normal" color="gray.500">
                      Last update
                    </Text>
                  </Th>
                  <Th border={cellBorder} textAlign="center" py={2} color="gray.600" maxW="120px" whiteSpace="normal">
                    <Text>Conditional approve</Text>
                    <Text fontSize="10px" fontWeight="normal" color="gray.500">
                      Last update
                    </Text>
                  </Th>
                  <Th border={cellBorder} textAlign="center" py={2} color="gray.600" maxW="120px" whiteSpace="normal">
                    <Text>Full approve</Text>
                    <Text fontSize="10px" fontWeight="normal" color="gray.500">
                      Last update
                    </Text>
                  </Th>
                  <Th border={cellBorder} textAlign="center" py={2} color="gray.600">
                    Detail
                  </Th>
                </Tr>
              </Thead>
              <Tbody>
                {filteredDocuments.length === 0 ? (
                  <Tr>
                    <Td border={cellBorder} py={3} textAlign="center" colSpan={11}>
                      No data
                    </Td>
                  </Tr>
                ) : (
                  filteredDocuments.map((doc) => (
                    <Tr
                      key={doc.id}
                      bg={doc.id === selectedId ? "#EFF6FF" : "transparent"}
                      onClick={() => setSelectedId(doc.id)}
                      cursor="pointer"
                    >
                      <Td border={cellBorder} py={2} textAlign="center" whiteSpace="nowrap">
                        {doc.docNo || "-"}
                      </Td>
                      <Td border={cellBorder} py={2} textAlign="center">
                        {doc.customerName || "-"}
                      </Td>
                      <Td border={cellBorder} py={2} textAlign="center">
                        {doc.lineNo || "-"}
                      </Td>
                      <Td border={cellBorder} py={2} textAlign="center">
                        {doc.programName || "-"}
                      </Td>
                      <Td border={cellBorder} py={2} textAlign="center">
                        {doc.ppiNo || "-"}
                      </Td>
                      <Td border={cellBorder} py={2} textAlign="center">
                        {doc.detail || "-"}
                      </Td>
                      <Td border={cellBorder} py={2} textAlign="center">
                        <Tag size="sm" colorScheme={statusTagColor(doc.status)} variant="subtle">
                          {statusLabel(doc.status)}
                        </Tag>
                      </Td>
                      <Td border={cellBorder} py={2} textAlign="center" fontSize="xs" whiteSpace="nowrap">
                        {formatStageStamp(stageUpdatedAt(doc, "early"))}
                      </Td>
                      <Td border={cellBorder} py={2} textAlign="center" fontSize="xs" whiteSpace="nowrap">
                        {formatStageStamp(stageUpdatedAt(doc, "conditional"))}
                      </Td>
                      <Td border={cellBorder} py={2} textAlign="center" fontSize="xs" whiteSpace="nowrap">
                        {formatStageStamp(stageUpdatedAt(doc, "done"))}
                      </Td>
                      <Td border={cellBorder} py={2} textAlign="center">
                        <Button
                          as={RouterLink}
                          to={`/forms/new-prototype/${doc.id}`}
                          size="xs"
                          bg="white"
                          border="1px solid #111"
                          _hover={{ bg: "#f0f0f0" }}
                        >
                          Detail
                        </Button>
                      </Td>
                    </Tr>
                  ))
                )}
              </Tbody>
            </Table>
          </Box>
        )}

      </Box>
    </Box>
  );
};

export const PrototypePortal = () => {
  const userEmail = useMemo(() => {
    const storedUser = getAuthItem("user");
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        if (parsed?.email) return parsed.email;
      } catch {
        // ignore parse issues
      }
    }
    return getAuthItem("email") || getAuthItem("userEmail") || "";
  }, []);

  const displayName = useMemo(() => {
    const explicitName = getAuthItem("name");
    if (explicitName) return explicitName;
    const storedUser = getAuthItem("user");
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        if (parsed?.name) return parsed.name;
      } catch {
        // ignore parse issues
      }
    }
    return userEmail ? userEmail.split("@")[0] : "ผู้ใช้งาน";
  }, [userEmail]);

  const quickCards = useMemo(
    () =>
      (quickCardsByFlow.prototype || []).filter((card) => card.title !== "Prototype Dashboard"),
    []
  );

  return (
    <div className="formhome-container">
      <header className="formhome-header">
        <div className="header-left">
          <img src={nhkLogo} alt="NHK Logo" className="nhk-logo" />
          <h1>NEW PROTOTYPE FLOW PORTAL</h1>
        </div>
        <div className="header-buttons">
          <div className="welcome-bubble">
            <div className="welcome-text">
              <p className="welcome-title">สวัสดีครับ</p>
              <p className="welcome-name">{displayName || "เพื่อน NHK"}</p>
            </div>
          </div>
          <NotificationBell userEmail={userEmail} />
          <Link className="dashboard-btn" to="/home">
            Back to Home
          </Link>
        </div>
      </header>

      <div className="form-grid" style={{ marginBottom: "28px" }}>
        {quickCards.map((card) => (
          <div key={card.title} className="form-card">
            <div className="stat-icon">
              {card.iconImage ? (
                <img src={card.iconImage} alt="" />
              ) : (
                <span role="img" aria-hidden="true">
                  {card.icon}
                </span>
              )}
            </div>
            <h3>{card.title}</h3>
            <p>{card.description}</p>
            {typeof card.path === "string" && card.path.trim() ? (
              <Link className="open-btn" to={card.path}>
                {card.cta}
              </Link>
            ) : (
              <button
                className="open-btn"
                type="button"
                onClick={() => {
                  if (!card.scrollToId) return;
                  window.setTimeout(() => {
                    const target = document.getElementById(card.scrollToId);
                    target?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }, 50);
                }}
              >
                {card.cta}
              </button>
            )}
          </div>
        ))}
      </div>

      <SectionErrorBoundary sectionName="Prototype Dashboard">
        <PrototypeDashboard embedded />
      </SectionErrorBoundary>
    </div>
  );
};

export default PrototypeDashboard;
