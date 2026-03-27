import {
  Badge,
  Box,
  Button,
  Flex,
  Heading,
  Image,
  Input,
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
import React, { useEffect, useMemo, useState } from "react";
import { FiArrowLeft, FiHome } from "react-icons/fi";
import { useNavigate, useSearchParams } from "react-router-dom";
import { http } from "../../../api/http";
import { getAuthItem } from "../../../utils/authStorage";

type MaterialItem = {
  requestId: number;
  itemNo: number;
  material: string;
  partNo: string;
  lotNo?: string;
  inputQty?: number;
  requestedQty: number;
};

type MaterialDocument = {
  id: number;
  docNo: string;
  material: string;
  partNo: string;
  requestedQty: number;
  remark?: string;
  status: string;
  statusLabel?: string;
  currentStep?: string;
  remainingQty?: number;
  issuedQty?: number;
  lineNo?: string;
  section?: string;
  updatedAt?: string;
  createdAt?: string;
  items?: MaterialItem[];
};

type IssueItemForm = {
  lotNo?: string;
  issuedQty?: string;
};

type FormState = Record<
  number,
  {
    storeId?: string;
    storeName?: string;
    issueItems?: Record<number, IssueItemForm>;
  }
>;

const formatDateTime = (iso?: string) => {
  if (!iso) return "-";
  try {
    const d = new Date(iso);
    return d.toLocaleString("th-TH", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "-";
  }
};

const statusColor: Record<string, string> = {
  requested: "blue",
  store_preparing: "purple",
  store_issued: "cyan",
  return_flow: "green",
  transfer_flow: "purple",
  returned: "green",
  depleted: "gray",
  completed: "gray",
};

const isIssueQueueDocument = (doc: MaterialDocument) => ["requested", "store_preparing"].includes(doc.status || "");

const isReturnReceiveDocument = (doc: MaterialDocument) =>
  doc.status === "return_flow" && doc.currentStep === "return_initiated";

const isTransferReceiveDocument = (doc: MaterialDocument) =>
  doc.status === "transfer_flow" && doc.currentStep === "transfer_initiated";

const getQueueTaskLabel = (doc: MaterialDocument) => {
  if (isIssueQueueDocument(doc)) return "Material Issue";
  if (isReturnReceiveDocument(doc)) return "Receive Return";
  if (isTransferReceiveDocument(doc)) return "Receive Transfer";
  return doc.statusLabel || doc.status || "-";
};

const ProgramWithdrawStoreQueue = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [documents, setDocuments] = useState<MaterialDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formState, setFormState] = useState<FormState>({});
  const [busyDocId, setBusyDocId] = useState<number | null>(null);
  const toast = useToast();

  const roleLabel = useMemo(() => {
    if (typeof window === "undefined") return "GUEST";
    const raw = getAuthItem("role") || "";
    const normalized = raw.trim().replace(/_/g, " ");
    return (normalized || "guest").toUpperCase();
  }, []);

  const fetchDocuments = async () => {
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
    void fetchDocuments();
  }, []);

  const queue = useMemo(
    () =>
      documents.filter((doc) => {
        if (isIssueQueueDocument(doc)) return true;
        if (isReturnReceiveDocument(doc)) return true;
        if (isTransferReceiveDocument(doc)) return true;
        return false;
      }),
    [documents]
  );

  const selectedDocId = useMemo(() => {
    const raw = searchParams.get("docId");
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  }, [searchParams]);

  const selectedDoc = useMemo(() => {
    if (selectedDocId == null) return null;
    return queue.find((doc) => doc.id === selectedDocId) || null;
  }, [queue, selectedDocId]);

  const updateDocField = (docId: number, field: "storeId" | "storeName", value: string) => {
    setFormState((prev) => ({
      ...prev,
      [docId]: {
        ...prev[docId],
        [field]: value,
      },
    }));
  };

  const updateIssueItemField = (
    docId: number,
    requestId: number,
    field: keyof IssueItemForm,
    value: string
  ) => {
    setFormState((prev) => ({
      ...prev,
      [docId]: {
        ...prev[docId],
        issueItems: {
          ...(prev[docId]?.issueItems || {}),
          [requestId]: {
            ...(prev[docId]?.issueItems?.[requestId] || {}),
            [field]: value,
          },
        },
      },
    }));
  };

  const getIssueItemValue = (docId: number, item: MaterialItem, field: keyof IssueItemForm) => {
    const stateValue = formState[docId]?.issueItems?.[item.requestId]?.[field];
    if (typeof stateValue === "string") return stateValue;
    if (field === "lotNo") return item.lotNo || "";
    if (field === "issuedQty") return item.inputQty != null ? String(item.inputQty) : "";
    return "";
  };

  const validateStoreUser = (doc: MaterialDocument) => {
    const storeId = (formState[doc.id]?.storeId || "").trim();
    const storeName = (formState[doc.id]?.storeName || "").trim();
    if (!storeId || !storeName) {
      toast({
        status: "warning",
        title: "กรุณากรอก Store ID และ Store name",
      });
      return null;
    }
    return { storeId, storeName };
  };

  const submitIssue = async (doc: MaterialDocument) => {
    const storeUser = validateStoreUser(doc);
    if (!storeUser) return;

    const items = doc.items || [];
    if (items.length === 0) {
      toast({
        status: "warning",
        title: "ไม่พบรายการย่อยสำหรับเอกสารนี้",
      });
      return;
    }

    const issueItems: { requestId: number; lotNo: string; issuedQty: number }[] = [];
    for (const item of items) {
      const lotNo = getIssueItemValue(doc.id, item, "lotNo").trim();
      const qtyRaw = getIssueItemValue(doc.id, item, "issuedQty").trim();
      const issuedQty = Number(qtyRaw);

      if (!lotNo) {
        toast({
          status: "warning",
          title: `กรุณากรอก Material lot no. สำหรับ item #${item.itemNo}`,
        });
        return;
      }
      if (!qtyRaw || Number.isNaN(issuedQty) || issuedQty <= 0) {
        toast({
          status: "warning",
          title: `กรุณากรอก Issue Qty สำหรับ item #${item.itemNo}`,
        });
        return;
      }
      issueItems.push({
        requestId: item.requestId,
        lotNo,
        issuedQty,
      });
    }

    setBusyDocId(doc.id);
    try {
      await http.patch(`/material/document/${doc.id}/progress`, {
        action: "store_issue",
        actorRole: "store",
        actorName: storeUser.storeName,
        actorId: storeUser.storeId,
        issueItems,
      });
      toast({
        status: "success",
        title: "บันทึก Material issue form แล้ว",
      });
      await fetchDocuments();
      setSearchParams({});
    } catch (err: any) {
      toast({
        status: "error",
        title: "ไม่สามารถบันทึก Material issue ได้",
        description: err?.response?.data?.message || err?.message,
      });
    } finally {
      setBusyDocId(null);
    }
  };

  const submitStoreReceive = async (
    doc: MaterialDocument,
    action: "store_return_done" | "store_transfer_done"
  ) => {
    const storeUser = validateStoreUser(doc);
    if (!storeUser) return;

    setBusyDocId(doc.id);
    try {
      await http.patch(`/material/document/${doc.id}/progress`, {
        action,
        actorRole: "store",
        actorName: storeUser.storeName,
        actorId: storeUser.storeId,
      });
      toast({
        status: "success",
        title: "ยืนยันรับเข้าคลังเรียบร้อยแล้ว",
      });
      await fetchDocuments();
      setSearchParams({});
    } catch (err: any) {
      toast({
        status: "error",
        title: "ไม่สามารถยืนยันรับเข้าคลังได้",
        description: err?.response?.data?.message || err?.message,
      });
    } finally {
      setBusyDocId(null);
    }
  };

  const openWorksheet = (docId: number) => {
    setSearchParams({ docId: String(docId) });
  };

  const closeWorksheet = () => {
    setSearchParams({});
  };

  const renderDocumentCard = (doc: MaterialDocument) => {
    const isIssueFlow = isIssueQueueDocument(doc);
    const isReturnReceive = isReturnReceiveDocument(doc);
    const isTransferReceive = isTransferReceiveDocument(doc);

    return (
      <Box bg="white" borderRadius="lg" border="1px solid #E2E8F0" p={5}>
        <Stack direction={{ base: "column", md: "row" }} justify="space-between" spacing={4} mb={4}>
          <Button
            alignSelf="flex-start"
            variant="outline"
            leftIcon={<FiArrowLeft />}
            onClick={closeWorksheet}
          >
            Back to queue
          </Button>
          <Stack direction="row" spacing={2} alignSelf="flex-start">
            {doc.remark ? (
              <Badge alignSelf="flex-start" colorScheme="blue" textTransform="none" px={3} py={1}>
                {doc.remark}
              </Badge>
            ) : null}
            <Badge alignSelf="flex-start" colorScheme="purple" textTransform="none" px={3} py={1}>
              {getQueueTaskLabel(doc)}
            </Badge>
          </Stack>
        </Stack>

        <Flex
          justify="space-between"
          align={{ base: "start", md: "center" }}
          gap={3}
          mb={4}
          flexDir={{ base: "column", md: "row" }}
        >
          <Box>
            <Text fontSize="sm" color="gray.500" mb={1}>
              Worksheet
            </Text>
            <Flex align="center" gap={3} wrap="wrap">
              <Text fontWeight="bold" fontSize="lg">
                {doc.docNo}
              </Text>
              <Badge colorScheme={statusColor[doc.status] || "gray"} textTransform="none">
                {doc.statusLabel || doc.status}
              </Badge>
            </Flex>
            <Text fontSize="sm" color="gray.600" mt={1}>
              Line: {doc.lineNo || "-"} | Section: {doc.section || "-"} | Updated:{" "}
              {formatDateTime(doc.updatedAt || doc.createdAt)}
            </Text>
          </Box>
          <Text fontSize="sm" color="gray.500">
            Total items: {doc.items?.length || 0}
          </Text>
        </Flex>

        <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3} mb={4}>
          <Box>
            <Text fontSize="sm" fontWeight={600} mb={1}>
              Store ID <Text as="span" color="red.500">*</Text>
            </Text>
            <Input
              value={formState[doc.id]?.storeId || ""}
              onChange={(e) => updateDocField(doc.id, "storeId", e.target.value)}
              placeholder="Store ID"
            />
          </Box>
          <Box>
            <Text fontSize="sm" fontWeight={600} mb={1}>
              Store name <Text as="span" color="red.500">*</Text>
            </Text>
            <Input
              value={formState[doc.id]?.storeName || ""}
              onChange={(e) => updateDocField(doc.id, "storeName", e.target.value)}
              placeholder="Store name"
            />
          </Box>
        </SimpleGrid>

        {isIssueFlow && (
          <>
            <Box overflowX="auto">
              <Table size="sm" variant="simple">
                <Thead>
                  <Tr>
                    <Th>Item</Th>
                    <Th>Material / Part no.</Th>
                    <Th isNumeric>Request Qty (pcs)</Th>
                    <Th>Material lot no. <Text as="span" color="red.500">*</Text></Th>
                    <Th isNumeric>Issue Qty (pcs) <Text as="span" color="red.500">*</Text></Th>
                  </Tr>
                </Thead>
                <Tbody>
                  {(doc.items || []).map((item) => (
                    <Tr key={item.requestId}>
                      <Td>#{item.itemNo}</Td>
                      <Td>
                        <Text>{item.material}</Text>
                        <Text fontSize="xs" color="gray.500">
                          {item.partNo}
                        </Text>
                      </Td>
                      <Td isNumeric>{item.requestedQty}</Td>
                      <Td minW="220px">
                        <Input
                          size="sm"
                          value={getIssueItemValue(doc.id, item, "lotNo")}
                          onChange={(e) =>
                            updateIssueItemField(doc.id, item.requestId, "lotNo", e.target.value)
                          }
                          placeholder="Scan / input lot no."
                        />
                      </Td>
                      <Td minW="160px">
                        <Input
                          size="sm"
                          type="number"
                          min="0"
                          step="1"
                          value={getIssueItemValue(doc.id, item, "issuedQty")}
                          onChange={(e) =>
                            updateIssueItemField(doc.id, item.requestId, "issuedQty", e.target.value)
                          }
                          placeholder="Issue qty"
                        />
                      </Td>
                    </Tr>
                  ))}
                </Tbody>
              </Table>
            </Box>

            <Button
              mt={4}
              colorScheme="purple"
              onClick={() => submitIssue(doc)}
              isLoading={busyDocId === doc.id}
            >
              Submit issue form
            </Button>
          </>
        )}

        {isReturnReceive && (
          <Button
            colorScheme="green"
            onClick={() => submitStoreReceive(doc, "store_return_done")}
            isLoading={busyDocId === doc.id}
          >
            Store received
          </Button>
        )}

        {isTransferReceive && (
          <Button
            colorScheme="purple"
            onClick={() => submitStoreReceive(doc, "store_transfer_done")}
            isLoading={busyDocId === doc.id}
          >
            Store received transfer
          </Button>
        )}
      </Box>
    );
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
          <Heading size="lg" color="purple.700">
            {selectedDoc ? `Material Worksheet: ${selectedDoc.docNo}` : "Material Issue & Store Receive Queue"}
          </Heading>
          <Button size="sm" onClick={() => void fetchDocuments()} isLoading={loading}>
            Refresh
          </Button>
        </Stack>

        {error && (
          <Box mb={4} color="red.600">
            {error}
          </Box>
        )}

        {loading ? (
          <Box py={16} textAlign="center">
            <Spinner size="xl" color="purple.500" />
          </Box>
        ) : queue.length === 0 ? (
          <Text color="gray.500">ไม่มีรายการที่ต้องจัดการ</Text>
        ) : selectedDoc ? (
          renderDocumentCard(selectedDoc)
        ) : (
          <Box bg="white" borderRadius="lg" border="1px solid #E2E8F0" p={5}>
            <Flex
              justify="space-between"
              align={{ base: "start", md: "center" }}
              gap={3}
              mb={4}
              flexDir={{ base: "column", md: "row" }}
            >
              <Text fontWeight="semibold" color="gray.700">
                รายการใบงานที่ Store ต้องดำเนินการ
              </Text>
              <Text fontSize="sm" color="gray.500">
                Pending documents: {queue.length}
              </Text>
            </Flex>

            <Box overflowX="auto">
              <Table size="sm" variant="simple">
                <Thead>
                  <Tr>
                    <Th>Doc No.</Th>
                    <Th>Task</Th>
                    <Th>Remark</Th>
                    <Th>Line</Th>
                    <Th>Section</Th>
                    <Th isNumeric>Total Items</Th>
                    <Th>Status</Th>
                    <Th>Updated</Th>
                    <Th textAlign="right">Open</Th>
                  </Tr>
                </Thead>
                <Tbody>
                  {queue.map((doc) => (
                    <Tr key={doc.id}>
                      <Td fontWeight="semibold">{doc.docNo}</Td>
                      <Td>{getQueueTaskLabel(doc)}</Td>
                      <Td>{doc.remark || "-"}</Td>
                      <Td>{doc.lineNo || "-"}</Td>
                      <Td>{doc.section || "-"}</Td>
                      <Td isNumeric>{doc.items?.length || 0}</Td>
                      <Td>
                        <Badge colorScheme={statusColor[doc.status] || "gray"} textTransform="none">
                          {doc.statusLabel || doc.status}
                        </Badge>
                      </Td>
                      <Td>{formatDateTime(doc.updatedAt || doc.createdAt)}</Td>
                      <Td textAlign="right">
                        <Button size="sm" colorScheme="purple" variant="outline" onClick={() => openWorksheet(doc.id)}>
                          Open worksheet
                        </Button>
                      </Td>
                    </Tr>
                  ))}
                </Tbody>
              </Table>
            </Box>
          </Box>
        )}
      </Box>
    </Box>
  );
};

export default ProgramWithdrawStoreQueue;
