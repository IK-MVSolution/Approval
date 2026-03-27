import {
  Alert,
  AlertDescription,
  AlertIcon,
  Badge,
  Box,
  Button,
  Flex,
  FormLabel,
  Heading,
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
import React, { useEffect, useMemo, useState } from "react";
import { FiHome } from "react-icons/fi";
import { useLocation, useNavigate } from "react-router-dom";
import { http } from "../../../api/http";
import { getAuthItem } from "../../../utils/authStorage";
import {
  getMaterialBudgetType,
  MATERIAL_BUDGET_TYPE_OPTIONS,
  MATERIAL_TRANSFER_REMARK_OPTIONS,
  MATERIAL_WITHDRAW_REASON_OPTIONS,
} from "./materialWithdrawOptions";

type ItemSummary = {
  requestId: number;
  itemNo: number;
  material: string;
  partNo: string;
  lotNo?: string;
  inputQty?: number;
  lineNo?: string;
  requestedQty: number;
  returnedQty: number;
  transferredQty: number;
  remainingQty: number;
  availableTransferQty: number;
  status: string;
};

type DocumentAction = {
  id: number;
  action: string;
  actorRole?: string;
  actorName?: string;
  note?: string;
  quantity?: number;
  createdAt?: string;
};

type GeneratedDocSummary = {
  id: number;
  docNo: string;
  status: string;
  statusLabel?: string;
};

type DocumentRecord = {
  id: number;
  docNo: string;
  status: string;
  statusLabel?: string;
  lineNo?: string;
  section?: string;
  remark?: string;
  requesterName?: string;
  sourceDocNo?: string | null;
  sourceTransferKind?: string | null;
  generatedDocuments?: GeneratedDocSummary[];
  actions?: DocumentAction[];
  items?: ItemSummary[];
};

type TransferResponse = {
  message?: string;
  document?: DocumentRecord;
  generatedDocument?: DocumentRecord;
};

const REMARK_OPTIONS = MATERIAL_TRANSFER_REMARK_OPTIONS;
const TRANSFER_KIND_MASS = "Transfer to Mass production";
const TRANSFER_KIND_SETUP = "Transfer to setup";
type RemarkOption = (typeof REMARK_OPTIONS)[number];
const SETUP_TRANSFER_PREFILL_KEY = "materialSetupTransferPrefill";

type SetupTransferPrefill = {
  header: {
    requesterId: string;
    requesterName: string;
    section: string;
    withdrawReason: string;
    budgetType: string;
    lineNo: string;
    model: string;
    remark: string;
  };
  items: Array<{
    partName: string;
    partNumber: string;
    lotNumber: string;
    requestQty: string;
  }>;
  sourceDocNo: string;
  sourceItemNo: number;
  sourceTransferKind: typeof TRANSFER_KIND_SETUP;
};

const extractDocumentCreateMeta = (document: DocumentRecord | null) => {
  const result = {
    requesterId: "",
    withdrawReason: "",
    model: "",
  };
  const createAction = (document?.actions || []).find((action) => String(action.action || "").startsWith("request_create"));
  if (!createAction?.note) return result;

  const requesterIdMatch = createAction.note.match(/Requester ID:\s*([^|]+)/i);
  const withdrawReasonMatch = createAction.note.match(/Reason:\s*([^|]+)/i);
  const modelMatch = createAction.note.match(/Model:\s*([^|]+)/i);

  return {
    requesterId: requesterIdMatch?.[1]?.trim() || "",
    withdrawReason: withdrawReasonMatch?.[1]?.trim() || "",
    model: modelMatch?.[1]?.trim() || "",
  };
};

export default function ReturnForm() {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const [docNo, setDocNo] = useState("");
  const [document, setDocument] = useState<DocumentRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [operatorId, setOperatorId] = useState("");
  const [operatorName, setOperatorName] = useState("");

  const [qtyMap, setQtyMap] = useState<Record<number, string>>({});
  const [remarkMap, setRemarkMap] = useState<Record<number, RemarkOption>>({});
  const [noteMap, setNoteMap] = useState<Record<number, string>>({});
  const [toLineMap, setToLineMap] = useState<Record<number, string>>({});
  const [newWithdrawReasonMap, setNewWithdrawReasonMap] = useState<Record<number, string>>({});
  const [newBudgetTypeMap, setNewBudgetTypeMap] = useState<Record<number, string>>({});

  const [latestGeneratedDoc, setLatestGeneratedDoc] = useState<GeneratedDocSummary | null>(null);

  const roleLabel = useMemo(() => {
    if (typeof window === "undefined") return "GUEST";
    const raw = getAuthItem("role") || "";
    const normalized = raw.trim().replace(/_/g, " ");
    return (normalized || "guest").toUpperCase();
  }, []);

  const currentDateTime = useMemo(
    () => new Date().toLocaleString(undefined, { timeZone: "Asia/Bangkok" }),
    []
  );

  const isDocumentClosed = ["depleted", "returned", "completed"].includes((document?.status || "").toLowerCase());

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const docNoParam = params.get("docNo")?.trim();
    if (docNoParam) {
      setDocNo(docNoParam);
    } else {
      try {
        const cached = localStorage.getItem("latestMaterialDoc");
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed?.docNo) {
            setDocNo(parsed.docNo);
          }
        }
      } catch {
        // ignore cache parsing
      }
    }

    try {
      const generated = localStorage.getItem("latestGeneratedTransferDoc");
      if (generated) {
        const parsed = JSON.parse(generated);
        if (parsed?.docNo) {
          setLatestGeneratedDoc({
            id: parsed.id,
            docNo: parsed.docNo,
            status: parsed.status,
            statusLabel: parsed.statusLabel,
          });
        }
      }
    } catch {
      // ignore cache parsing
    }
  }, [location.search]);

  const validateOperator = () => {
    if (!operatorId.trim() || !operatorName.trim()) {
      toast({ status: "warning", title: "กรุณากรอก Return operator ID และ Return operator name" });
      return false;
    }
    return true;
  };

  const loadDocument = async () => {
    if (!docNo.trim()) {
      toast({ status: "warning", title: "กรุณากรอก Doc No." });
      return;
    }
    setLoading(true);
    try {
      const response = await http.get<{ documents?: DocumentRecord[] }>("/material/all");
      const found = (response.documents || []).find((row) => row.docNo === docNo.trim());
      if (!found) {
        setDocument(null);
        toast({ status: "warning", title: "ไม่พบเอกสารนี้" });
        return;
      }
      setDocument(found);
    } catch (error: any) {
      toast({ status: "error", title: "โหลดข้อมูลไม่สำเร็จ", description: error?.message });
    } finally {
      setLoading(false);
    }
  };

  const getRowRemark = (requestId: number): RemarkOption => remarkMap[requestId] || "Return";
  const actionableItems = useMemo(
    () =>
      (document?.items || []).filter(
        (item) => !["closed", "depleted"].includes(String(item.status || "").toLowerCase()) && Number(item.remainingQty || 0) > 0
      ),
    [document]
  );

  const ensureRemarkMatch = (requestId: number, expected: RemarkOption) => {
    const current = getRowRemark(requestId);
    if (current !== expected) {
      toast({
        status: "warning",
        title: `Remark ต้องเป็น \"${expected}\" ก่อนกดปุ่มนี้`,
      });
      return false;
    }
    return true;
  };

  const submitReturn = async (item: ItemSummary) => {
    if (!document || isDocumentClosed) return;
    if (!validateOperator()) return;
    if (!ensureRemarkMatch(item.requestId, "Return")) return;

    const qty = Number(qtyMap[item.requestId] || 0);
    if (qty <= 0) {
      toast({ status: "warning", title: "กรุณากรอกจำนวนคืนให้มากกว่า 0" });
      return;
    }
    if (qty > item.remainingQty) {
      toast({ status: "warning", title: "จำนวนคืนเกินคงเหลือ", description: `คงเหลือสูงสุด ${item.remainingQty}` });
      return;
    }

    setBusyKey(`return-${item.requestId}`);
    try {
      await http.post("/material/return", {
        docNo: document.docNo,
        requestId: item.requestId,
        qtyReturn: qty,
        reason: "Return",
        note: noteMap[item.requestId] || undefined,
        operatorId: operatorId.trim(),
        actionBy: operatorName.trim(),
        actionEmail: getAuthItem("email") || undefined,
        actionRole: "requester",
      });

      toast({ status: "success", title: `บันทึก Return item #${item.itemNo} แล้ว` });
      setQtyMap((prev) => ({ ...prev, [item.requestId]: "" }));
      await loadDocument();
    } catch (error: any) {
      toast({
        status: "error",
        title: "ไม่สามารถบันทึก Return ได้",
        description: error?.response?.data?.message || error?.message,
      });
    } finally {
      setBusyKey(null);
    }
  };

  const submitTransfer = async (item: ItemSummary, transferKind: typeof TRANSFER_KIND_MASS | typeof TRANSFER_KIND_SETUP) => {
    if (!document || isDocumentClosed) return;
    if (!validateOperator()) return;
    if (!ensureRemarkMatch(item.requestId, transferKind)) return;

    const isSetupTransfer = transferKind === TRANSFER_KIND_SETUP;
    const qty = Number(qtyMap[item.requestId] || 0);
    if (qty <= 0) {
      toast({ status: "warning", title: "กรุณากรอกจำนวนโอนให้มากกว่า 0" });
      return;
    }
    if (item.remainingQty <= 0) {
      toast({ status: "warning", title: "ไม่มีจำนวนคงเหลือสำหรับโอน" });
      return;
    }
    if (!isSetupTransfer && qty > item.remainingQty) {
      toast({ status: "warning", title: "จำนวนโอนเกิน issued คงเหลือ", description: `โอนได้สูงสุด ${item.remainingQty}` });
      return;
    }

    setBusyKey(`transfer-${item.requestId}`);
    try {
      const setupWithdrawReason = isSetupTransfer ? (newWithdrawReasonMap[item.requestId] || "").trim() : "";
      const setupBudgetType = isSetupTransfer ? (newBudgetTypeMap[item.requestId] || "").trim() : "";
      const toLine = (toLineMap[item.requestId] || "").trim();

      if (isSetupTransfer) {
        if (!toLine) {
          toast({ status: "warning", title: "กรุณากรอก To line สำหรับ Setup transfer" });
          return;
        }
        if (!setupWithdrawReason) {
          toast({ status: "warning", title: "กรุณาเลือก New withdraw reason สำหรับ Setup transfer" });
          return;
        }
        if (!setupBudgetType) {
          toast({ status: "warning", title: "กรุณาเลือก New budget type สำหรับ Setup transfer" });
          return;
        }
      }

      const response = await http.post<TransferResponse>("/material/transfer", {
        docNo: document.docNo,
        requestId: item.requestId,
        qtyTransfer: qty,
        fromLine: item.lineNo,
        toLine: toLine || undefined,
        note: noteMap[item.requestId] || undefined,
        transferKind,
        newWithdrawReason: setupWithdrawReason || undefined,
        newBudgetType: setupBudgetType || undefined,
        operatorId: operatorId.trim(),
        actionBy: operatorName.trim(),
        actionEmail: getAuthItem("email") || undefined,
        actionRole: "requester",
      });

      if (isSetupTransfer) {
        const documentMeta = extractDocumentCreateMeta(document);
        const prefill: SetupTransferPrefill = {
          header: {
            requesterId: documentMeta.requesterId,
            requesterName: document.requesterName || operatorName.trim(),
            section: document.section || "",
            withdrawReason: setupWithdrawReason,
            budgetType: setupBudgetType || getMaterialBudgetType(setupWithdrawReason),
            lineNo: toLine || item.lineNo || document.lineNo || "",
            model: documentMeta.model,
            remark: "Transfer",
          },
          items: [
            {
              partName: item.material,
              partNumber: item.partNo,
              lotNumber: item.lotNo || "",
              requestQty: String(qty),
            },
          ],
          sourceDocNo: document.docNo,
          sourceItemNo: item.itemNo,
          sourceTransferKind: TRANSFER_KIND_SETUP,
        };

        try {
          localStorage.setItem(SETUP_TRANSFER_PREFILL_KEY, JSON.stringify(prefill));
          localStorage.removeItem("latestMaterialDoc");
          localStorage.removeItem("latestGeneratedTransferDoc");
        } catch {
          // ignore cache issues
        }
        setLatestGeneratedDoc(null);

        toast({
          status: "success",
          title: response?.message || `บันทึก ${transferKind} item #${item.itemNo} แล้ว`,
        });
        navigate("/form/request?mode=setup-transfer");
        return;
      }

      const generatedDocNo = response?.generatedDocument?.docNo;
      if (response?.generatedDocument?.docNo) {
        try {
          localStorage.setItem("latestGeneratedTransferDoc", JSON.stringify(response.generatedDocument));
        } catch {
          // ignore cache issues
        }
        setLatestGeneratedDoc({
          id: response.generatedDocument.id,
          docNo: response.generatedDocument.docNo,
          status: response.generatedDocument.status,
          statusLabel: response.generatedDocument.statusLabel,
        });
      } else {
        try {
          localStorage.removeItem("latestGeneratedTransferDoc");
        } catch {
          // ignore cache issues
        }
        setLatestGeneratedDoc(null);
      }

      toast({
        status: "success",
        title: response?.message || `บันทึก ${transferKind} item #${item.itemNo} แล้ว`,
        description: generatedDocNo ? `Gen new Withdraw: ${generatedDocNo}` : undefined,
      });

      setQtyMap((prev) => ({ ...prev, [item.requestId]: "" }));
      await loadDocument();
    } catch (error: any) {
      toast({
        status: "error",
        title: "ไม่สามารถบันทึก Transfer ได้",
        description: error?.response?.data?.message || error?.message,
      });
    } finally {
      setBusyKey(null);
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
        <Heading size="md" mb={6} color="green.600">
          Return & Transfer
        </Heading>

        {latestGeneratedDoc && (
          <Alert status="info" mb={4} rounded="md">
            <AlertIcon />
            <AlertDescription>
              <Text fontWeight="bold">Latest Generated REQ: {latestGeneratedDoc.docNo}</Text>
              <Text fontSize="sm">Status: {latestGeneratedDoc.statusLabel || latestGeneratedDoc.status}</Text>
            </AlertDescription>
          </Alert>
        )}

        <Flex gap={3} mb={4} flexDir={{ base: "column", md: "row" }}>
          <Box flex="1">
            <FormLabel>Doc No. <Text as="span" color="red.500">*</Text></FormLabel>
            <Input value={docNo} onChange={(e) => setDocNo(e.target.value)} placeholder="เช่น REQ-2602-0001" />
          </Box>
          <Button mt={{ base: 0, md: 8 }} colorScheme="green" onClick={loadDocument} isLoading={loading}>
            โหลดรายการ
          </Button>
        </Flex>

        <Box bg="white" borderRadius="lg" border="1px solid #E2E8F0" p={4} mb={4}>
          <Flex gap={4} flexDir={{ base: "column", md: "row" }}>
            <Box flex="1">
              <FormLabel>Return date & time</FormLabel>
              <Input value={currentDateTime} isReadOnly bg="gray.50" />
            </Box>
            <Box flex="1">
              <FormLabel>Return operator ID <Text as="span" color="red.500">*</Text></FormLabel>
              <Input value={operatorId} onChange={(e) => setOperatorId(e.target.value)} />
            </Box>
            <Box flex="1">
              <FormLabel>Return operator name <Text as="span" color="red.500">*</Text></FormLabel>
              <Input value={operatorName} onChange={(e) => setOperatorName(e.target.value)} />
            </Box>
          </Flex>
        </Box>

        {loading ? (
          <Box py={10} textAlign="center">
            <Spinner color="green.500" />
          </Box>
        ) : !document ? (
          <Text color="gray.500">ยังไม่ได้เลือกเอกสาร</Text>
        ) : (
          <>
            <Box bg="white" borderRadius="lg" border="1px solid #E2E8F0" p={4} mb={4}>
              <Flex justify="space-between" align={{ base: "start", md: "center" }} gap={3} flexDir={{ base: "column", md: "row" }}>
                <Box>
                  <Text fontWeight="bold">Doc: {document.docNo}</Text>
                  <Text fontSize="sm" color="gray.600">Status: {document.statusLabel || document.status}</Text>
                  {document.sourceDocNo && (
                    <Text fontSize="xs" color="purple.700">
                      From: {document.sourceDocNo}
                      {document.sourceTransferKind ? ` | ${document.sourceTransferKind}` : ""}
                    </Text>
                  )}
                  {document.generatedDocuments && document.generatedDocuments.length > 0 && (
                    <Text fontSize="xs" color="blue.700">
                      Generated docs: {document.generatedDocuments.map((d) => d.docNo).join(", ")}
                    </Text>
                  )}
                </Box>
              </Flex>
            </Box>

            <Box bg="white" borderRadius="lg" border="1px solid #E2E8F0" p={4} overflowX="auto">
              {actionableItems.length === 0 ? (
                <Text color="gray.500">ไม่มีรายการคงเหลือที่ต้อง Return หรือ Transfer แล้ว</Text>
              ) : (
                <Table size="sm" variant="simple">
                  <Thead>
                    <Tr>
                      <Th>Item</Th>
                      <Th>Part Name / Number</Th>
                      <Th>Lot</Th>
                      <Th isNumeric>Requested</Th>
                      <Th isNumeric>Issued</Th>
                      <Th isNumeric>Return Qty <Text as="span" color="red.500">*</Text></Th>
                      <Th>Remark</Th>
                      <Th>To Line</Th>
                      <Th>Note</Th>
                      <Th>Action</Th>
                    </Tr>
                  </Thead>
                  <Tbody>
                    {actionableItems.map((item) => {
                      const rowBusy = busyKey === `return-${item.requestId}` || busyKey === `transfer-${item.requestId}`;
                      const rowDisabled = isDocumentClosed || ["depleted", "closed"].includes(item.status);
                      return (
                        <Tr key={item.requestId}>
                          <Td>#{item.itemNo}</Td>
                          <Td>
                            <Text>{item.material}</Text>
                            <Text fontSize="xs" color="gray.500">
                              {item.partNo} | Line: {item.lineNo || "-"}
                            </Text>
                          </Td>
                          <Td>{item.lotNo || "-"}</Td>
                          <Td isNumeric>{item.requestedQty}</Td>
                          <Td isNumeric>{item.inputQty ?? item.requestedQty}</Td>
                          <Td>
                            <Input
                              size="sm"
                              type="number"
                              min="0"
                              value={qtyMap[item.requestId] || ""}
                              onChange={(e) => setQtyMap((prev) => ({ ...prev, [item.requestId]: e.target.value }))}
                              isDisabled={rowDisabled}
                            />
                          </Td>
                          <Td minW="220px">
                            <Select
                              size="sm"
                              value={getRowRemark(item.requestId)}
                              onChange={(e) => setRemarkMap((prev) => ({ ...prev, [item.requestId]: e.target.value as RemarkOption }))}
                              isDisabled={rowDisabled}
                            >
                              {REMARK_OPTIONS.map((option) => (
                                <option key={option} value={option}>
                                  {option}
                                </option>
                              ))}
                            </Select>
                          </Td>
                          <Td minW="240px">
                            <Stack spacing={2}>
                              <Box>
                                {getRowRemark(item.requestId) === TRANSFER_KIND_SETUP && (
                                  <Text fontSize="xs" fontWeight="semibold" mb={1}>
                                    To line <Text as="span" color="red.500">*</Text>
                                  </Text>
                                )}
                                <Input
                                  size="sm"
                                  value={toLineMap[item.requestId] || ""}
                                  onChange={(e) => setToLineMap((prev) => ({ ...prev, [item.requestId]: e.target.value }))}
                                  isDisabled={rowDisabled}
                                  placeholder="To line (for transfer)"
                                />
                              </Box>
                              {getRowRemark(item.requestId) === TRANSFER_KIND_SETUP && (
                                <>
                                  <Box>
                                    <Text fontSize="xs" fontWeight="semibold" mb={1}>
                                      New withdraw reason <Text as="span" color="red.500">*</Text>
                                    </Text>
                                    <Select
                                      size="sm"
                                      placeholder="New withdraw reason"
                                      value={newWithdrawReasonMap[item.requestId] || ""}
                                      onChange={(e) => {
                                        const nextReason = e.target.value;
                                        setNewWithdrawReasonMap((prev) => ({
                                          ...prev,
                                          [item.requestId]: nextReason,
                                        }));
                                        setNewBudgetTypeMap((prev) => ({
                                          ...prev,
                                          [item.requestId]: getMaterialBudgetType(nextReason),
                                        }));
                                      }}
                                      isDisabled={rowDisabled}
                                    >
                                      {MATERIAL_WITHDRAW_REASON_OPTIONS.map((option) => (
                                        <option key={option} value={option}>
                                          {option}
                                        </option>
                                      ))}
                                    </Select>
                                  </Box>
                                  <Box>
                                    <Text fontSize="xs" fontWeight="semibold" mb={1}>
                                      New budget type <Text as="span" color="red.500">*</Text>
                                    </Text>
                                    <Select
                                      size="sm"
                                      placeholder="New budget type"
                                      value={newBudgetTypeMap[item.requestId] || ""}
                                      onChange={(e) =>
                                        setNewBudgetTypeMap((prev) => ({
                                          ...prev,
                                          [item.requestId]: e.target.value,
                                        }))
                                      }
                                      isDisabled={rowDisabled}
                                    >
                                      {MATERIAL_BUDGET_TYPE_OPTIONS.map((option) => (
                                        <option key={option} value={option}>
                                          {option}
                                        </option>
                                      ))}
                                    </Select>
                                  </Box>
                                </>
                              )}
                            </Stack>
                          </Td>
                          <Td>
                            <Input
                              size="sm"
                              value={noteMap[item.requestId] || ""}
                              onChange={(e) => setNoteMap((prev) => ({ ...prev, [item.requestId]: e.target.value }))}
                              isDisabled={rowDisabled}
                            />
                          </Td>
                          <Td>
                            <Flex gap={2} flexDir="column" minW="150px">
                              <Button
                                size="xs"
                                colorScheme="green"
                                onClick={() => submitReturn(item)}
                                isLoading={rowBusy}
                                isDisabled={rowDisabled || item.remainingQty <= 0}
                              >
                                Return
                              </Button>
                              <Button
                                size="xs"
                                colorScheme="purple"
                                onClick={() => submitTransfer(item, TRANSFER_KIND_MASS)}
                                isLoading={rowBusy}
                                isDisabled={rowDisabled || item.remainingQty <= 0}
                              >
                                Transfer Mass
                              </Button>
                              <Button
                                size="xs"
                                variant="outline"
                                colorScheme="purple"
                                onClick={() => submitTransfer(item, TRANSFER_KIND_SETUP)}
                                isLoading={rowBusy}
                                isDisabled={rowDisabled || item.remainingQty <= 0}
                              >
                                Transfer Setup
                              </Button>
                            </Flex>
                          </Td>
                        </Tr>
                      );
                    })}
                  </Tbody>
                </Table>
              )}
            </Box>
          </>
        )}
      </Box>
    </Box>
  );
}
