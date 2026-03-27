import {
  Badge,
  Box,
  Button,
  Flex,
  Heading,
  Image,
  Input,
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
  useToast,
} from "@chakra-ui/react";
import { useEffect, useMemo, useState } from "react";
import { FiHome } from "react-icons/fi";
import { useNavigate } from "react-router-dom";
import { http } from "../../../api/http";
import { getAuthItem } from "../../../utils/authStorage";

type MaterialDocument = {
  id: number;
  docNo: string;
  material: string;
  partNo: string;
  requestedQty: number;
  status: string;
  currentStep?: string;
  issuedQty?: number;
  receivedQty?: number;
  remainingQty?: number;
  lineNo?: string;
  section?: string;
  updatedAt?: string;
};

type FormState = Record<
  number,
  {
    receiveQty?: string;
    receiveNote?: string;
    requesterNote?: string;
    returnNote?: string;
    transferNote?: string;
  }
>;

const statusColor: Record<string, string> = {
  store_issued: "blue",
  tp_received: "orange",
  awaiting_decision: "yellow",
  return_flow: "green",
  transfer_flow: "purple",
  completed: "gray",
};

const ProgramWithdrawTPQueue = () => {
  const navigate = useNavigate();
  const [documents, setDocuments] = useState<MaterialDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formState, setFormState] = useState<FormState>({});
  const toast = useToast();
  const roleLabel = useMemo(() => {
    if (typeof window === "undefined") return "GUEST";
    const raw = getAuthItem("role") || "";
    const normalized = raw.trim().replace(/_/g, " ");
    return (normalized || "guest").toUpperCase();
  }, []);

  const actorName =
    getAuthItem("name") ||
    getAuthItem("username") ||
    getAuthItem("email") ||
    "TP User";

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
        const status = doc.status || "";
        if (["store_issued", "tp_received", "awaiting_decision"].includes(status)) {
          return true;
        }
        if (status === "return_flow" && doc.currentStep === "return_initiated") {
          return true;
        }
        if (status === "transfer_flow" && doc.currentStep === "transfer_initiated") {
          return true;
        }
        return false;
      }),
    [documents]
  );

  const updateFormState = (id: number, field: keyof FormState[number], value: string) => {
    setFormState((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        [field]: value,
      },
    }));
  };

  const handleAction = async (
    doc: MaterialDocument,
    action: "tp_receive" | "requester_receive" | "tp_return_send" | "tp_transfer_send"
  ) => {
    try {
      const payload: any = {
        action,
        actorRole: "tp_line",
        actorName,
      };

      if (action === "tp_receive") {
        const qtyRaw = formState[doc.id]?.receiveQty || "";
        const qty = parseFloat(qtyRaw);
        if (!qtyRaw || Number.isNaN(qty) || qty <= 0) {
          toast({
            status: "warning",
            title: "กรุณากรอกจำนวนที่ TP รับจริง",
          });
          return;
        }
        payload.receivedQty = qty;
        payload.note = formState[doc.id]?.receiveNote;
      } else if (action === "requester_receive") {
        payload.note = formState[doc.id]?.requesterNote;
      } else if (action === "tp_return_send") {
        payload.note = formState[doc.id]?.returnNote;
      } else if (action === "tp_transfer_send") {
        payload.note = formState[doc.id]?.transferNote;
      }

      await http.patch(`/material/document/${doc.id}/progress`, payload);
      toast({
        status: "success",
        title: "อัปเดตสถานะเรียบร้อยแล้ว",
      });
      void fetchDocuments();
    } catch (err: any) {
      toast({
        status: "error",
        title: "ไม่สามารถอัปเดตสถานะได้",
        description: err?.response?.data?.message || err?.message,
      });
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
          <Heading size="lg" color="orange.700">
            TP Queue - งานที่ต้องดำเนินการ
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
            <Spinner size="xl" color="orange.500" />
          </Box>
        ) : queue.length === 0 ? (
          <Text color="gray.500">ไม่มีรายการที่ต้องจัดการ</Text>
        ) : (
          <Box overflowX="auto">
            <Table size="sm" variant="striped">
              <Thead>
                <Tr>
                  <Th>Doc No.</Th>
                  <Th>Material</Th>
                  <Th>Requested</Th>
                  <Th>Status</Th>
                  <Th>Actions</Th>
                </Tr>
              </Thead>
              <Tbody>
                {queue.map((doc) => {
                  const state = formState[doc.id] || {};
                  return (
                    <Tr key={doc.id}>
                      <Td fontWeight="semibold">{doc.docNo}</Td>
                      <Td>
                        <Text>{doc.material}</Text>
                        <Text fontSize="sm" color="gray.500">
                          Part: {doc.partNo}
                        </Text>
                        <Text fontSize="sm" color="gray.500">
                          Issued Qty: {doc.issuedQty ?? "-"} | Line: {doc.lineNo || "-"}
                        </Text>
                      </Td>
                      <Td isNumeric>{doc.requestedQty ?? "-"}</Td>
                      <Td>
                        <Badge colorScheme={statusColor[doc.status] || "gray"} textTransform="none">
                          {doc.status}
                        </Badge>
                      </Td>
                      <Td>
                        <Stack spacing={3}>
                          {doc.status === "store_issued" && (
                            <Box>
                              <Input
                                size="sm"
                                type="number"
                                placeholder="จำนวนที่ TP รับจริง"
                                value={state.receiveQty || ""}
                                onChange={(e) => updateFormState(doc.id, "receiveQty", e.target.value)}
                                mb={2}
                              />
                              <Textarea
                                size="sm"
                                placeholder="หมายเหตุ (ถ้ามี)"
                                value={state.receiveNote || ""}
                                onChange={(e) => updateFormState(doc.id, "receiveNote", e.target.value)}
                              />
                              <Button
                                mt={2}
                                size="sm"
                                colorScheme="orange"
                                onClick={() => handleAction(doc, "tp_receive")}
                              >
                                ✅ รับวัสดุเข้า TP
                              </Button>
                            </Box>
                          )}
                          {doc.status === "tp_received" && (
                            <Box>
                              <Textarea
                                size="sm"
                                placeholder="แจ้งผู้ร้องขอ / หมายเหตุ"
                                value={state.requesterNote || ""}
                                onChange={(e) => updateFormState(doc.id, "requesterNote", e.target.value)}
                              />
                              <Button
                                mt={2}
                                size="sm"
                                colorScheme="green"
                                onClick={() => handleAction(doc, "requester_receive")}
                              >
                                📦 ส่งต่อให้ requester
                              </Button>
                            </Box>
                          )}
                          {doc.status === "awaiting_decision" && (
                            <Text fontSize="sm" color="blue.600">
                              แจ้ง requester แล้ว รอการยืนยัน/คืน/โอน
                            </Text>
                          )}
                          {doc.status === "return_flow" && doc.currentStep === "return_initiated" && (
                            <Box>
                              <Textarea
                                size="sm"
                                placeholder="หมายเหตุถึง Store (ถ้ามี)"
                                value={state.returnNote || ""}
                                onChange={(e) => updateFormState(doc.id, "returnNote", e.target.value)}
                              />
                              <Button
                                mt={2}
                                size="sm"
                                colorScheme="green"
                                onClick={() => handleAction(doc, "tp_return_send")}
                              >
                                ♻️ ส่งวัสดุคืนให้ Store
                              </Button>
                            </Box>
                          )}
                          {doc.status === "transfer_flow" && doc.currentStep === "transfer_initiated" && (
                            <Box>
                              <Textarea
                                size="sm"
                                placeholder="หมายเหตุถึง Store (ถ้ามี)"
                                value={state.transferNote || ""}
                                onChange={(e) => updateFormState(doc.id, "transferNote", e.target.value)}
                              />
                              <Button
                                mt={2}
                                size="sm"
                                colorScheme="purple"
                                onClick={() => handleAction(doc, "tp_transfer_send")}
                              >
                                🚚 ส่งวัสดุโอนให้ Store
                              </Button>
                            </Box>
                          )}
                        </Stack>
                      </Td>
                    </Tr>
                  );
                })}
              </Tbody>
            </Table>
          </Box>
        )}
      </Box>
    </Box>
  );
};

export default ProgramWithdrawTPQueue;
