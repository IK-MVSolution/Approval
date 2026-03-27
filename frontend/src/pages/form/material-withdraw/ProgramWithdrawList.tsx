import {
  Badge,
  Box,
  Button,
  Flex,
  Heading,
  HStack,
  Icon,
  IconButton,
  Image,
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
  Tr,
  useToast,
} from "@chakra-ui/react";
import { useEffect, useMemo, useState } from "react";
import { FaSyncAlt } from "react-icons/fa";
import { FiHome, FiTrash2 } from "react-icons/fi";
import { useNavigate } from "react-router-dom";
import { http } from "../../../api/http";
import { getAuthItem } from "../../../utils/authStorage";

type ItemSummary = {
  requestId: number;
  itemNo: number;
  material: string;
  partNo: string;
  lotNo?: string;
  inputQty?: number;
  lineNo?: string;
  section?: string;
  requestedQty: number;
  returnedQty: number;
  transferredQty: number;
  remainingQty: number;
  availableTransferQty: number;
  status: string;
};

type MaterialDocument = {
  id: number;
  docNo: string;
  status: string;
  statusLabel?: string;
  sourceDocumentId?: number | null;
  sourceDocNo?: string | null;
  sourceItemNo?: number | null;
  sourceTransferKind?: string | null;
  createdAt?: string;
  updatedAt?: string;
  generatedDocuments?: Array<{
    id: number;
    docNo: string;
    status: string;
    statusLabel?: string;
    sourceTransferKind?: string | null;
    createdAt?: string;
  }>;
  items?: ItemSummary[];
};

const statusColor: Record<string, string> = {
  pending: "blue",
  using: "teal",
  returned: "green",
  depleted: "gray",
};

const itemStatusColor: Record<string, string> = {
  pending: "blue",
  using: "teal",
  pending_return: "orange",
  returned: "green",
  depleted: "red",
};

const statusFilterOrder = ["pending", "using", "returned", "depleted"] as const;

const getDocumentDisplayStatus = (doc: MaterialDocument) => {
  const normalized = String(doc.status || "").toLowerCase();
  if (normalized === "depleted") return { key: "depleted", label: "Depleted" };
  if (["returned", "completed"].includes(normalized)) return { key: "returned", label: "Returned" };
  if (["store_issued", "return_flow", "transfer_flow"].includes(normalized)) return { key: "using", label: "Using" };
  return { key: "pending", label: "Pending" };
};

const getItemDisplayStatus = (doc: MaterialDocument, item: ItemSummary) => {
  const docStatus = String(doc.status || "").toLowerCase();
  const rawStatus = String(item.status || "").toLowerCase();

  if (rawStatus === "depleted" || docStatus === "depleted") {
    return { key: "depleted", label: "depleted" };
  }

  if (rawStatus === "closed") {
    return { key: "returned", label: "returned" };
  }

  if (docStatus === "returned" || docStatus === "completed") {
    return { key: "returned", label: "returned" };
  }

  if (rawStatus === "returned_partial" || rawStatus === "transferred_partial") {
    return { key: "returned", label: "returned" };
  }

  if (docStatus === "store_issued" || Number(item.inputQty || 0) > 0) {
    return { key: "using", label: "using" };
  }

  return { key: "pending", label: "pending" };
};

const DISPLAY_STATUS_ORDER = ["pending", "using", "returned", "depleted"] as const;

const getDocumentHeaderStatuses = (doc: MaterialDocument) => {
  const items = doc.items || [];
  if (items.length === 0) {
    return [getDocumentDisplayStatus(doc)];
  }

  const statuses = new Map<string, string>();
  items.forEach((item) => {
    const display = getItemDisplayStatus(doc, item);
    statuses.set(display.key, display.label);
  });

  return Array.from(statuses.entries())
    .sort(
      (a, b) =>
        DISPLAY_STATUS_ORDER.indexOf(a[0] as (typeof DISPLAY_STATUS_ORDER)[number]) -
        DISPLAY_STATUS_ORDER.indexOf(b[0] as (typeof DISPLAY_STATUS_ORDER)[number])
    )
    .map(([key, label]) => ({ key, label }));
};

const ProgramWithdrawList = () => {
  const [documents, setDocuments] = useState<MaterialDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [deletingDocId, setDeletingDocId] = useState<number | null>(null);
  const [deletingItemId, setDeletingItemId] = useState<number | null>(null);
  const [depletingItemId, setDepletingItemId] = useState<number | null>(null);

  const navigate = useNavigate();
  const toast = useToast();

  const storedUser = useMemo(() => {
    const raw = getAuthItem("user");
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }, []);

  const roleKey = useMemo(() => {
    const raw = storedUser?.role || getAuthItem("role") || "";
    return String(raw || "guest").toLowerCase().trim().replace(/\s+/g, "_");
  }, [storedUser]);

  const roleLabel = useMemo(() => {
    return (roleKey || "guest").replace(/_/g, " ").toUpperCase();
  }, [roleKey]);

  const actorName = useMemo(
    () => storedUser?.name || getAuthItem("name") || getAuthItem("username") || "Admin",
    [storedUser]
  );

  const actorEmail = useMemo(
    () => storedUser?.email || getAuthItem("email") || getAuthItem("userEmail") || undefined,
    [storedUser]
  );

  const operatorId = useMemo(
    () =>
      storedUser?.employee_id ||
      storedUser?.employeeId ||
      getAuthItem("employee_id") ||
      getAuthItem("employeeId") ||
      undefined,
    [storedUser]
  );

  const isAdmin = roleKey === "admin";
  const canDepleteItems = ["admin", "operator", "line_leader", "requester", "store"].includes(roleKey);

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await http.get<{ documents?: MaterialDocument[] }>("/material/all");
      setDocuments(response?.documents ?? []);
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.message || "ไม่สามารถโหลดข้อมูลได้");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchData();
  }, []);

  const filteredDocuments = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return documents.filter((doc) => {
      const headerStatuses = getDocumentHeaderStatuses(doc);
      const statusMatch = statusFilter === "all" || headerStatuses.some((status) => status.key === statusFilter);
      const textMatch =
        term.length === 0 ||
        doc.docNo.toLowerCase().includes(term) ||
        (doc.items || []).some((item) =>
          [item.material, item.partNo, item.lineNo, item.section]
            .filter(Boolean)
            .some((value) => String(value).toLowerCase().includes(term))
        );
      return statusMatch && textMatch;
    });
  }, [documents, statusFilter, searchTerm]);

  const statusFilterOptions = useMemo(() => {
    const availableStatuses = new Set(
      documents.flatMap((doc) => getDocumentHeaderStatuses(doc).map((status) => status.key))
    );
    return statusFilterOrder
      .filter((status) => availableStatuses.has(status))
      .map((status) => ({
        value: status,
        label: getDocumentDisplayStatus({ status } as MaterialDocument).label,
      }));
  }, [documents]);

  const formatDateTime = (value?: string) => {
    if (!value) return "-";
    try {
      return new Date(value).toLocaleString(undefined, { timeZone: "Asia/Bangkok" });
    } catch {
      return value;
    }
  };

  const openForm = (docNo: string) => {
    toast({ status: "info", title: `เลือก ${docNo}` });
    navigate(`/form/return?docNo=${encodeURIComponent(docNo)}`);
  };

  const handleDeleteDocument = async (doc: MaterialDocument) => {
    if (!isAdmin) return;
    const confirmed = window.confirm(
      `Delete document "${doc.docNo}" from system?\nThis will also remove transfer-generated child documents.`
    );
    if (!confirmed) return;

    setDeletingDocId(doc.id);
    try {
      const response = await http.post<{
        message?: string;
        deletedDocuments?: string[];
      }>(`/material/document/${doc.id}/delete`, {
        actorRole: roleKey,
        actorName,
        actorEmail,
      });
      toast({
        status: "success",
        title: response?.message || "Document deleted",
        description:
          response?.deletedDocuments && response.deletedDocuments.length > 1
            ? `Removed ${response.deletedDocuments.length} linked documents`
            : undefined,
      });
      await fetchData();
    } catch (err: any) {
      toast({
        status: "error",
        title: "Delete failed",
        description: err?.response?.data?.error || err?.response?.data?.message || err?.message,
      });
    } finally {
      setDeletingDocId(null);
    }
  };

  const handleDeleteItem = async (doc: MaterialDocument, item: ItemSummary) => {
    if (!isAdmin) return;
    const isLastItem = (doc.items?.length || 0) <= 1;
    const confirmed = window.confirm(
      isLastItem
        ? `Delete item #${item.itemNo} from "${doc.docNo}"?\nThis is the last item, so the whole document will be removed.`
        : `Delete item #${item.itemNo} from "${doc.docNo}"?\nTransfer-generated child documents for this item will also be removed.`
    );
    if (!confirmed) return;

    setDeletingItemId(item.requestId);
    try {
      const response = await http.post<{
        message?: string;
        documentDeleted?: boolean;
        deletedDocuments?: string[];
      }>(`/material/document/${doc.id}/request/${item.requestId}/delete`, {
        actorRole: roleKey,
        actorName,
        actorEmail,
      });
      toast({
        status: "success",
        title: response?.message || "Item deleted",
        description:
          response?.deletedDocuments && response.deletedDocuments.length > 0
            ? `Removed linked docs: ${response.deletedDocuments.join(", ")}`
            : undefined,
      });
      await fetchData();
    } catch (err: any) {
      toast({
        status: "error",
        title: "Delete failed",
        description: err?.response?.data?.error || err?.response?.data?.message || err?.message,
      });
    } finally {
      setDeletingItemId(null);
    }
  };

  const handleDepleteItem = async (doc: MaterialDocument, item: ItemSummary) => {
    if (!canDepleteItems) return;
    const confirmed = window.confirm(
      `Mark item #${item.itemNo} in "${doc.docNo}" as depleted?\nThis will consume the remaining quantity for this item only.`
    );
    if (!confirmed) return;

    setDepletingItemId(item.requestId);
    try {
      const response = await http.post<{
        message?: string;
      }>("/material/deplete", {
        docNo: doc.docNo,
        requestId: item.requestId,
        operatorId,
        actionBy: actorName,
        actionEmail: actorEmail,
        actionRole: roleKey,
      });
      toast({
        status: "success",
        title: response?.message || `Item #${item.itemNo} marked depleted`,
      });
      await fetchData();
    } catch (err: any) {
      toast({
        status: "error",
        title: "Depleted failed",
        description: err?.response?.data?.error || err?.response?.data?.message || err?.message,
      });
    } finally {
      setDepletingItemId(null);
    }
  };

  return (
    <Box bg="#FAFBFC" minH="100vh" pb={10} fontFamily="Poppins, sans-serif">
      <Flex
        align="center"
        justify="space-between"
        px={10}
        py={3}
        bg="white"
        position="sticky"
        top="0"
        zIndex={20}
        boxShadow="0 4px 10px rgba(0,0,0,0.06)"
        borderBottom="3px solid #1E293B"
      >
        <Image src="/nhk_logo.png" alt="NHK Logo" h="50px" />
        <Heading color="#1E293B" fontWeight="600" fontSize="xl">
          Material Withdraw Flow
        </Heading>
        <Flex align="center" gap={3}>
          <Badge bg="gray.100" color="gray.700" borderRadius="full" px={3}>
            ROLE: {roleLabel}
          </Badge>
          <Button size="sm" variant="outline" onClick={() => navigate("/forms/material-withdraw/menu")}>
            Menu
          </Button>
          <Button size="sm" leftIcon={<FiHome />} onClick={() => navigate("/home")}>
            Home
          </Button>
        </Flex>
      </Flex>

      <Box mt={8} px={{ base: 4, md: 8 }}>
        <Stack direction={{ base: "column", md: "row" }} justify="space-between" spacing={4} mb={6}>
          <Heading size="lg" color="blue.700">
            Material Withdraw Document
          </Heading>
          <Button size="sm" leftIcon={<Icon as={FaSyncAlt} />} onClick={() => void fetchData()} isLoading={loading}>
            Refresh
          </Button>
        </Stack>

        <Stack direction={{ base: "column", md: "row" }} spacing={3} mb={5}>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} maxW={{ md: "220px" }}>
            <option value="all">สถานะทั้งหมด</option>
            {statusFilterOptions.map((status) => (
              <option key={status.value} value={status.value}>
                {status.label}
              </option>
            ))}
          </Select>
          <Input
            placeholder="ค้นหา Doc No / Material / Part / Line"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </Stack>

        {error && <Box mb={6} color="red.600">{error}</Box>}

        {loading ? (
          <Box py={16} textAlign="center">
            <Spinner size="xl" color="blue.500" />
          </Box>
        ) : filteredDocuments.length === 0 ? (
          <Text color="gray.500">ไม่พบข้อมูล</Text>
        ) : (
          <Stack spacing={4}>
            {filteredDocuments.map((doc) => {
              const headerStatuses = getDocumentHeaderStatuses(doc);
              return (
              <Box key={doc.id} bg="white" borderRadius="lg" border="1px solid #E2E8F0" p={4}>
                <Flex justify="space-between" align={{ base: "start", md: "center" }} gap={3} mb={3} flexDir={{ base: "column", md: "row" }}>
                  <HStack spacing={3}>
                    <Text fontWeight="bold">{doc.docNo}</Text>
                    <HStack spacing={2}>
                      {headerStatuses.map((status) => (
                        <Badge key={`${doc.id}-${status.key}`} colorScheme={itemStatusColor[status.key] || statusColor[status.key] || "gray"}>
                          {status.label}
                        </Badge>
                      ))}
                    </HStack>
                  </HStack>
                  <HStack spacing={2}>
                    <Button size="xs" colorScheme="green" variant="outline" onClick={() => openForm(doc.docNo)}>
                      Return & Transfer
                    </Button>
                    {isAdmin ? (
                      <Button
                        size="xs"
                        colorScheme="red"
                        variant="outline"
                        leftIcon={<FiTrash2 />}
                        onClick={() => void handleDeleteDocument(doc)}
                        isLoading={deletingDocId === doc.id}
                        isDisabled={deletingItemId !== null}
                      >
                        Delete Document
                      </Button>
                    ) : null}
                  </HStack>
                </Flex>
                <Text fontSize="xs" color="gray.500" mb={3}>
                  Updated: {formatDateTime(doc.updatedAt || doc.createdAt)}
                </Text>
                {(doc.sourceDocNo || (doc.generatedDocuments && doc.generatedDocuments.length > 0)) && (
                  <Box mb={3}>
                    {doc.sourceDocNo && (
                      <Text fontSize="xs" color="purple.700">
                        Generated from: {doc.sourceDocNo}
                        {doc.sourceItemNo ? ` (item #${doc.sourceItemNo})` : ""}
                        {doc.sourceTransferKind ? ` | ${doc.sourceTransferKind}` : ""}
                      </Text>
                    )}
                    {doc.generatedDocuments && doc.generatedDocuments.length > 0 && (
                      <Text fontSize="xs" color="blue.700">
                        Generated docs:{" "}
                        {doc.generatedDocuments
                          .map((child) => `${child.docNo}${child.sourceTransferKind ? ` (${child.sourceTransferKind})` : ""}`)
                          .join(", ")}
                      </Text>
                    )}
                  </Box>
                )}

                <Table size="sm" variant="simple">
                  <Thead>
                    <Tr>
                      <Th>Item</Th>
                      <Th>Part Name / Number</Th>
                      <Th>Lot</Th>
                      <Th isNumeric>Issue</Th>
                      <Th isNumeric>Request</Th>
                      <Th isNumeric>Return</Th>
                      <Th isNumeric>Transfer</Th>
                      <Th>Status</Th>
                      {canDepleteItems || isAdmin ? <Th textAlign="right">Action</Th> : null}
                    </Tr>
                  </Thead>
                  <Tbody>
                    {(doc.items || []).map((item) => {
                      const displayStatus = getItemDisplayStatus(doc, item);
                      const docStatus = String(doc.status || "").toLowerCase();
                      const canDepleteItem =
                        canDepleteItems &&
                        displayStatus.key === "using" &&
                        Number(item.inputQty || 0) > 0 &&
                        !["depleted", "closed"].includes(String(item.status || "").toLowerCase()) &&
                        (Number(item.remainingQty || 0) > 0 || docStatus === "store_issued");

                      return (
                        <Tr key={item.requestId}>
                          <Td>#{item.itemNo}</Td>
                          <Td>
                            <Text>{item.material}</Text>
                            <Text fontSize="xs" color="gray.500">
                              {item.partNo} | Line: {item.lineNo || "-"} | Section: {item.section || "-"}
                            </Text>
                          </Td>
                          <Td>{item.lotNo || "-"}</Td>
                          <Td isNumeric>{item.inputQty ?? "-"}</Td>
                          <Td isNumeric>{item.requestedQty}</Td>
                          <Td isNumeric>{item.returnedQty}</Td>
                          <Td isNumeric>{item.transferredQty}</Td>
                          <Td>
                            <Badge colorScheme={itemStatusColor[displayStatus.key] || "gray"} textTransform="none">
                              {displayStatus.label}
                            </Badge>
                          </Td>
                          {canDepleteItems || isAdmin ? (
                            <Td textAlign="right">
                              <HStack spacing={2} justify="flex-end">
                                {canDepleteItem ? (
                                  <Button
                                    size="xs"
                                    colorScheme="orange"
                                    variant="outline"
                                    onClick={() => void handleDepleteItem(doc, item)}
                                    isLoading={depletingItemId === item.requestId}
                                    isDisabled={deletingDocId !== null || deletingItemId !== null}
                                  >
                                    Depleted
                                  </Button>
                                ) : null}
                                {isAdmin ? (
                                  <IconButton
                                    size="xs"
                                    colorScheme="red"
                                    variant="ghost"
                                    aria-label={`Delete item #${item.itemNo}`}
                                    icon={<FiTrash2 />}
                                    onClick={() => void handleDeleteItem(doc, item)}
                                    isLoading={deletingItemId === item.requestId}
                                    isDisabled={deletingDocId !== null || depletingItemId !== null}
                                    title="Delete item"
                                  />
                                ) : null}
                              </HStack>
                            </Td>
                          ) : null}
                        </Tr>
                      );
                    })}
                  </Tbody>
                </Table>
              </Box>
            )})}
          </Stack>
        )}
      </Box>
    </Box>
  );
};

export default ProgramWithdrawList;
