import {
  Alert,
  AlertIcon,
  Badge,
  Box,
  Button,
  Center,
  Divider,
  Flex,
  Heading,
  HStack,
  Image,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Table,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tr,
  VStack,
} from "@chakra-ui/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FiHome } from "react-icons/fi";
import { useNavigate } from "react-router-dom";
import { http } from "../../../api/http";
import { getAuthItem } from "../../../utils/authStorage";

type MaterialAction = {
  id: number;
  action: string;
  actorRole?: string;
  actorName?: string;
  note?: string;
  quantity?: number;
  createdAt?: string;
};

type MaterialDocumentRecord = {
  id: number;
  docNo: string;
  material: string;
  partNo: string;
  requestedQty: number;
  issuedQty?: number;
  receivedQty?: number;
  remainingQty?: number;
  status: string;
  statusLabel?: string;
  sourceDocumentId?: number | null;
  sourceDocNo?: string | null;
  sourceItemNo?: number | null;
  sourceTransferKind?: string | null;
  lineNo?: string;
  section?: string;
  updatedAt?: string;
  createdAt?: string;
  generatedDocuments?: Array<{
    id: number;
    docNo: string;
    status: string;
    statusLabel?: string;
    sourceTransferKind?: string | null;
    createdAt?: string;
  }>;
  actions?: MaterialAction[];
};

type MaterialRequestRecord = {
  id: number;
  material: string;
  partNo: string;
  qty: number;
  budgetNo: string;
  lineNo: string;
  section: string;
  remark: string;
  created_at: string;
};

type MaterialReturnRecord = {
  id: number;
  material: string;
  partNo: string;
  qtyReturn: number;
  lineNo: string;
  reason: string;
  created_at: string;
};

type MaterialTransferRecord = {
  id: number;
  material: string;
  partNo: string;
  qtyTransfer: number;
  fromLine: string;
  toLine: string;
  created_at: string;
};

type MaterialFlowResponse = {
  documents: MaterialDocumentRecord[];
  requests: MaterialRequestRecord[];
  returns: MaterialReturnRecord[];
  transfers: MaterialTransferRecord[];
};

const emptyResponse: MaterialFlowResponse = {
  documents: [],
  requests: [],
  returns: [],
  transfers: [],
};

const statusColor: Record<string, string> = {
  requested: "blue",
  store_preparing: "purple",
  store_issued: "cyan",
  awaiting_decision: "yellow",
  return_flow: "green",
  transfer_flow: "purple",
  returned: "green",
  depleted: "gray",
  completed: "gray",
};

const ProgramWithdrawReport = () => {
  const navigate = useNavigate();
  const [data, setData] = useState<MaterialFlowResponse>(emptyResponse);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const roleLabel = useMemo(() => {
    if (typeof window === "undefined") return "GUEST";
    const raw = getAuthItem("role") || "";
    const normalized = raw.trim().replace(/_/g, " ");
    return (normalized || "guest").toUpperCase();
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await http.get<MaterialFlowResponse>("/material/all");
      setData(response ?? emptyResponse);
      setLastUpdated(new Date().toLocaleString(undefined, { timeZone: "Asia/Bangkok" }));
    } catch (err: any) {
      const message =
        err?.response?.data?.error ??
        err?.message ??
        "ไม่สามารถโหลดข้อมูล material flow ได้";
      setError(message);
      setData(emptyResponse);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const summary = useMemo(
    () => ({
      documents: data.documents.length,
      requests: data.requests.length,
      returns: data.returns.length,
      transfers: data.transfers.length,
    }),
    [data]
  );

  const formatDateTime = (value?: string) => {
    if (!value) return "-";
    try {
      return new Date(value).toLocaleString(undefined, { timeZone: "Asia/Bangkok" });
    } catch {
      return value;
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
        <VStack align="stretch" spacing={4}>
          <Heading size="lg" color="blue.700">
            รายงาน Program Withdraw Material
          </Heading>
          <Text color="gray.600">
            ภาพรวมการเบิก คืน และโอนวัสดุ พร้อมรายละเอียดเอกสารและประวัติการดำเนินการ
          </Text>

          <HStack
            justify="space-between"
            align={{ base: "stretch", md: "center" }}
            flexDir={{ base: "column", sm: "row" }}
            gap={3}
          >
            <HStack spacing={4}>
              <Text fontWeight="semibold" color="purple.600">
                เอกสารทั้งหมด: {summary.documents}
              </Text>
              <Text fontWeight="semibold" color="blue.600">
                Request: {summary.requests}
              </Text>
              <Text fontWeight="semibold" color="green.600">
                Return: {summary.returns}
              </Text>
              <Text fontWeight="semibold" color="orange.600">
                Transfer: {summary.transfers}
              </Text>
            </HStack>
            <HStack spacing={3}>
              <Text fontSize="sm" color="gray.500">
                อัปเดตล่าสุด: {lastUpdated ?? "-"}
              </Text>
              <Button size="sm" colorScheme="blue" onClick={() => void fetchData()} isLoading={loading}>
                Refresh
              </Button>
            </HStack>
          </HStack>

          {error && (
            <Alert status="error">
              <AlertIcon />
              {error}
            </Alert>
          )}

          {loading ? (
            <Center py={20}>
              <Spinner size="xl" color="blue.500" />
            </Center>
          ) : (
            <Tabs colorScheme="blue" isFitted variant="enclosed">
              <TabList>
                <Tab>Documents</Tab>
                <Tab>Request</Tab>
                <Tab>Return</Tab>
                <Tab>Transfer</Tab>
              </TabList>

              <TabPanels>
                <TabPanel px={{ base: 0, md: 4 }}>
                  {data.documents.length === 0 ? (
                    <Text color="gray.500">ยังไม่มีเอกสารในระบบ</Text>
                  ) : (
                    <Table size="sm" variant="striped">
                    <Thead>
                      <Tr>
                        <Th>Doc No.</Th>
                        <Th>Material</Th>
                        <Th isNumeric>Requested</Th>
                        <Th isNumeric>Issued</Th>
                        <Th isNumeric>Received</Th>
                        <Th isNumeric>Remaining</Th>
                        <Th>Status</Th>
                        <Th>Updated</Th>
                        <Th>ล่าสุด</Th>
                      </Tr>
                    </Thead>
                    <Tbody>
                      {data.documents.map((doc) => (
                        <Tr key={doc.id}>
                          <Td fontWeight="medium">{doc.docNo}</Td>
                          <Td>
                            <Text>{doc.material}</Text>
                            <Text fontSize="sm" color="gray.500">
                              Part: {doc.partNo} | Line: {doc.lineNo || "-"} | Section: {doc.section || "-"}
                            </Text>
                            {doc.sourceDocNo && (
                              <Text fontSize="xs" color="purple.700">
                                From: {doc.sourceDocNo}
                                {doc.sourceItemNo ? ` (item #${doc.sourceItemNo})` : ""}
                                {doc.sourceTransferKind ? ` | ${doc.sourceTransferKind}` : ""}
                              </Text>
                            )}
                            {doc.generatedDocuments && doc.generatedDocuments.length > 0 && (
                              <Text fontSize="xs" color="blue.700">
                                Generated:{" "}
                                {doc.generatedDocuments
                                  .map((child) => `${child.docNo}${child.sourceTransferKind ? ` (${child.sourceTransferKind})` : ""}`)
                                  .join(", ")}
                              </Text>
                            )}
                          </Td>
                          <Td isNumeric>{doc.requestedQty ?? "-"}</Td>
                          <Td isNumeric>{doc.issuedQty ?? "-"}</Td>
                          <Td isNumeric>{doc.receivedQty ?? "-"}</Td>
                          <Td isNumeric>{doc.remainingQty ?? "-"}</Td>
                          <Td>
                            <Badge colorScheme={statusColor[doc.status] || "gray"} textTransform="none">
                              {doc.statusLabel || doc.status}
                            </Badge>
                          </Td>
                          <Td>{formatDateTime(doc.updatedAt || doc.createdAt)}</Td>
                          <Td>
                            {doc.actions && doc.actions.length ? (
                              <Stack spacing={2}>
                                {doc.actions
                                  .slice()
                                  .sort((a, b) => {
                                    const at = a.createdAt ? new Date(a.createdAt).getTime() : 0;
                                    const bt = b.createdAt ? new Date(b.createdAt).getTime() : 0;
                                    return bt - at;
                                  })
                                  .slice(0, 2)
                                  .map((action) => (
                                    <Box key={action.id}>
                                      <Badge textTransform="none">{action.action}</Badge>
                                      <Text fontSize="xs" color="gray.500">
                                        {formatDateTime(action.createdAt)}
                                      </Text>
                                      <Text fontSize="xs" color="gray.600">
                                        โดย {action.actorName || "-"} ({action.actorRole || "-"})
                                      </Text>
                                      {action.note && (
                                        <Text fontSize="xs" color="gray.600">
                                          หมายเหตุ: {action.note}
                                        </Text>
                                      )}
                                      {action.quantity !== undefined && (
                                        <Text fontSize="xs" color="gray.600">
                                          Qty: {action.quantity}
                                        </Text>
                                      )}
                                      <Divider mt={2} />
                                    </Box>
                                  ))}
                                {doc.actions.length > 2 && (
                                  <Text fontSize="xs" color="gray.500">
                                    ...ดูรายละเอียดทั้งหมดที่ Document List
                                  </Text>
                                )}
                              </Stack>
                            ) : (
                              <Text fontSize="sm" color="gray.500">
                                ยังไม่มีการดำเนินการ
                              </Text>
                            )}
                          </Td>
                        </Tr>
                      ))}
                    </Tbody>
                  </Table>
                )}
              </TabPanel>

              <TabPanel px={{ base: 0, md: 4 }}>
                {data.requests.length === 0 ? (
                  <Text color="gray.500">ยังไม่มีรายการเบิกวัสดุ</Text>
                ) : (
                  <Table size="sm" variant="striped">
                    <Thead>
                      <Tr>
                        <Th>ID</Th>
                        <Th>Material</Th>
                        <Th>Part No.</Th>
                        <Th isNumeric>Qty</Th>
                        <Th>Budget</Th>
                        <Th>Line</Th>
                        <Th>Section</Th>
                        <Th>Remark</Th>
                        <Th>Created</Th>
                      </Tr>
                    </Thead>
                    <Tbody>
                      {data.requests.map((item) => (
                        <Tr key={`req-${item.id}`}>
                          <Td>{item.id}</Td>
                          <Td>{item.material}</Td>
                          <Td>{item.partNo}</Td>
                          <Td isNumeric>{item.qty}</Td>
                          <Td>{item.budgetNo}</Td>
                          <Td>{item.lineNo}</Td>
                          <Td>{item.section}</Td>
                          <Td maxW="220px" whiteSpace="normal">
                            {item.remark || "-"}
                          </Td>
                          <Td>{item.created_at}</Td>
                        </Tr>
                      ))}
                    </Tbody>
                  </Table>
                )}
              </TabPanel>

              <TabPanel px={{ base: 0, md: 4 }}>
                {data.returns.length === 0 ? (
                  <Text color="gray.500">ยังไม่มีการคืนวัสดุ</Text>
                ) : (
                  <Table size="sm" variant="striped">
                    <Thead>
                      <Tr>
                        <Th>ID</Th>
                        <Th>Material</Th>
                        <Th>Part No.</Th>
                        <Th isNumeric>Qty Return</Th>
                        <Th>Line</Th>
                        <Th>Reason</Th>
                        <Th>Created</Th>
                      </Tr>
                    </Thead>
                    <Tbody>
                      {data.returns.map((item) => (
                        <Tr key={`ret-${item.id}`}>
                          <Td>{item.id}</Td>
                          <Td>{item.material}</Td>
                          <Td>{item.partNo}</Td>
                          <Td isNumeric>{item.qtyReturn}</Td>
                          <Td>{item.lineNo}</Td>
                          <Td>{item.reason}</Td>
                          <Td>{item.created_at}</Td>
                        </Tr>
                      ))}
                    </Tbody>
                  </Table>
                )}
              </TabPanel>

              <TabPanel px={{ base: 0, md: 4 }}>
                {data.transfers.length === 0 ? (
                  <Text color="gray.500">ยังไม่มีการโอนวัสดุ</Text>
                ) : (
                  <Table size="sm" variant="striped">
                    <Thead>
                      <Tr>
                        <Th>ID</Th>
                        <Th>Material</Th>
                        <Th>Part No.</Th>
                        <Th isNumeric>Qty Transfer</Th>
                        <Th>From Line</Th>
                        <Th>To Line</Th>
                        <Th>Created</Th>
                      </Tr>
                    </Thead>
                    <Tbody>
                      {data.transfers.map((item) => (
                        <Tr key={`trans-${item.id}`}>
                          <Td>{item.id}</Td>
                          <Td>{item.material}</Td>
                          <Td>{item.partNo}</Td>
                          <Td isNumeric>{item.qtyTransfer}</Td>
                          <Td>{item.fromLine}</Td>
                          <Td>{item.toLine}</Td>
                          <Td>{item.created_at}</Td>
                        </Tr>
                      ))}
                    </Tbody>
                  </Table>
                )}
              </TabPanel>
            </TabPanels>
          </Tabs>
        )}
        </VStack>
      </Box>
    </Box>
  );
};

export default ProgramWithdrawReport;
