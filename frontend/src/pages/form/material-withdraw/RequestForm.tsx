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
  HStack,
  Image,
  Input,
  Select,
  SimpleGrid,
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
import { FiHome } from "react-icons/fi";
import { useLocation, useNavigate } from "react-router-dom";
import { http } from "../../../api/http";
import { getAuthItem } from "../../../utils/authStorage";
import {
  getMaterialBudgetType,
  MATERIAL_MODEL_OPTIONS,
  MATERIAL_PART_NAME_OPTIONS,
  MATERIAL_REMARK_OPTIONS,
  MATERIAL_SECTION_OPTIONS,
  MATERIAL_WITHDRAW_REASON_OPTIONS,
} from "./materialWithdrawOptions";

type RequestItem = {
  partName: string;
  partNumber: string;
  lotNumber: string;
  requestQty: string;
};

type RequestHeader = {
  requesterId: string;
  requesterName: string;
  section: string;
  withdrawReason: string;
  budgetType: string;
  lineNo: string;
  model: string;
  remark: string;
};

type CreatedDoc = {
  id: number;
  docNo: string;
  items?: Array<{
    requestId: number;
    itemNo: number;
    material: string;
    partNo: string;
    lotNo?: string;
    requestedQty: number;
    inputQty?: number;
  }>;
};

type SetupTransferPrefill = {
  header?: Partial<RequestHeader>;
  items?: Array<Partial<RequestItem>>;
  sourceDocNo?: string;
  sourceItemNo?: number;
  sourceTransferKind?: string;
};

const SETUP_TRANSFER_PREFILL_KEY = "materialSetupTransferPrefill";

const emptyItem = (): RequestItem => ({
  partName: "",
  partNumber: "",
  lotNumber: "",
  requestQty: "",
});

const emptyHeader = (): RequestHeader => ({
  requesterId: "",
  requesterName: "",
  section: "",
  withdrawReason: "",
  budgetType: "",
  lineNo: "",
  model: "",
  remark: "New request",
});

export default function RequestForm() {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [header, setHeader] = useState<RequestHeader>(emptyHeader);
  const [items, setItems] = useState<RequestItem[]>([emptyItem()]);
  const [createdDoc, setCreatedDoc] = useState<CreatedDoc | null>(null);
  const [setupTransferPrefill, setSetupTransferPrefill] = useState<SetupTransferPrefill | null>(null);
  const [submitting, setSubmitting] = useState(false);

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

  useEffect(() => {
    try {
      const cached = localStorage.getItem("latestMaterialDoc");
      if (cached) {
        setCreatedDoc(JSON.parse(cached));
      }
    } catch {
      // ignore malformed cache
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get("mode") !== "setup-transfer") return;

    try {
      const cached = localStorage.getItem(SETUP_TRANSFER_PREFILL_KEY);
      if (!cached) return;
      const parsed = JSON.parse(cached) as SetupTransferPrefill;
      const prefilledHeader = parsed.header || {};
      const prefilledItems = Array.isArray(parsed.items) ? parsed.items : [];

      setHeader({
        ...emptyHeader(),
        ...prefilledHeader,
        budgetType: getMaterialBudgetType(prefilledHeader.withdrawReason || "") || prefilledHeader.budgetType || "",
        remark: "Transfer",
      });
      setItems(
        prefilledItems.length > 0
          ? prefilledItems.map((item) => ({
              partName: item.partName || "",
              partNumber: item.partNumber || "",
              lotNumber: item.lotNumber || "",
              requestQty: item.requestQty || "",
            }))
          : [emptyItem()]
      );
      setSetupTransferPrefill(parsed);
    } catch {
      // ignore malformed cache
    }
  }, [location.search]);

  const updateHeader = (key: keyof RequestHeader, value: string) => {
    setHeader((prev) => {
      if (key === "withdrawReason") {
        return {
          ...prev,
          withdrawReason: value,
          budgetType: getMaterialBudgetType(value),
        };
      }
      return { ...prev, [key]: value };
    });
  };

  const updateItem = (index: number, key: keyof RequestItem, value: string) => {
    setItems((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [key]: value };
      return next;
    });
  };

  const addRow = () => setItems((prev) => [...prev, emptyItem()]);

  const removeRow = (index: number) => {
    setItems((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((_, idx) => idx !== index);
    });
  };

  const clearDoc = () => {
    setCreatedDoc(null);
    localStorage.removeItem("latestMaterialDoc");
  };

  const handleSubmit = async () => {
    const trimmedHeader = {
      requesterId: header.requesterId.trim(),
      requesterName: header.requesterName.trim(),
      section: header.section.trim(),
      withdrawReason: header.withdrawReason.trim(),
      budgetType: header.budgetType.trim(),
      lineNo: header.lineNo.trim(),
      model: header.model.trim(),
      remark: header.remark.trim(),
    };

    if (
      !trimmedHeader.requesterId ||
      !trimmedHeader.requesterName ||
      !trimmedHeader.section ||
      !trimmedHeader.withdrawReason ||
      !trimmedHeader.budgetType ||
      !trimmedHeader.lineNo ||
      !trimmedHeader.model ||
      !trimmedHeader.remark
    ) {
      toast({
        status: "warning",
        title: "กรุณากรอกข้อมูลส่วนหัวฟอร์มให้ครบ",
      });
      return;
    }

    const normalizedItems = items
      .map((row) => ({
        partName: row.partName.trim(),
        partNumber: row.partNumber.trim(),
        lotNumber: row.lotNumber.trim(),
        requestQty: Number(row.requestQty),
      }))
      .filter((row) => row.partName && row.partNumber && row.requestQty > 0);

    if (!normalizedItems.length) {
      toast({
        status: "warning",
        title: "กรุณากรอกรายการอย่างน้อย 1 รายการ",
        description: "ต้องมี Material part no., Material part name และ Request Qty มากกว่า 0",
      });
      return;
    }

    const hasInvalidQty = normalizedItems.some((row) => !Number.isFinite(row.requestQty) || row.requestQty <= 0);
    if (hasInvalidQty) {
      toast({
        status: "warning",
        title: "Request Qty ต้องเป็นตัวเลขมากกว่า 0",
      });
      return;
    }

    setSubmitting(true);
    try {
      const response = await http.post<{ document?: CreatedDoc }>("/material/request", {
        items: normalizedItems.map((item) => ({
          partName: item.partName,
          partNumber: item.partNumber,
          lotNumber: item.lotNumber,
          qty: item.requestQty,
          budgetNo: trimmedHeader.budgetType,
          lineNo: trimmedHeader.lineNo,
          section: trimmedHeader.section,
          remark: trimmedHeader.remark,
        })),
        requesterId: trimmedHeader.requesterId,
        requesterName: trimmedHeader.requesterName,
        requesterEmail: getAuthItem("email") || undefined,
        withdrawReason: trimmedHeader.withdrawReason,
        model: trimmedHeader.model,
        remark: trimmedHeader.remark,
        sourceDocNo: setupTransferPrefill?.sourceDocNo,
        sourceItemNo: setupTransferPrefill?.sourceItemNo,
        sourceTransferKind: setupTransferPrefill?.sourceTransferKind,
        actionBy: trimmedHeader.requesterName,
        actionRole: "requester",
      });

      if (response?.document) {
        setCreatedDoc(response.document);
        localStorage.setItem("latestMaterialDoc", JSON.stringify(response.document));
      }

      toast({
        status: "success",
        title: "ส่งคำขอสำเร็จ (Status = Pending)",
        description: response?.document ? `Doc No: ${response.document.docNo}` : undefined,
      });

      setSetupTransferPrefill(null);
      localStorage.removeItem(SETUP_TRANSFER_PREFILL_KEY);
      setHeader(emptyHeader());
      setItems([emptyItem()]);
    } catch (error: any) {
      toast({
        status: "error",
        title: "ไม่สามารถส่งคำขอได้",
        description: error?.response?.data?.message || error?.message || "เกิดข้อผิดพลาดในระบบ",
      });
    } finally {
      setSubmitting(false);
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
        <Heading size="md" mb={6} color="blue.600">
          Material Withdraw Form (Requester)
        </Heading>

        {createdDoc && (
          <Alert status="info" mb={6} rounded="md">
            <AlertIcon />
            <AlertDescription>
              <Text fontWeight="bold">Doc No: {createdDoc.docNo}</Text>
              <Text fontSize="sm">รูปแบบเอกสารใหม่: REQ-YYMM-XXXX (สร้างอัตโนมัติหลัง Submit)</Text>
              <Button mt={2} size="xs" variant="link" colorScheme="blue" onClick={clearDoc}>
                ล้าง Doc ที่แสดง
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {setupTransferPrefill?.sourceDocNo && (
          <Alert status="info" mb={6} rounded="md">
            <AlertIcon />
            <AlertDescription>
              <Text fontWeight="bold">
                Setup transfer from {setupTransferPrefill.sourceDocNo}
                {setupTransferPrefill.sourceItemNo ? ` | Item #${setupTransferPrefill.sourceItemNo}` : ""}
              </Text>
              <Text fontSize="sm">ระบบเติมข้อมูลให้แล้ว สามารถตรวจสอบและกด Submit เพื่อสร้างใบเบิกใหม่ได้เลย</Text>
            </AlertDescription>
          </Alert>
        )}

        <Box bg="white" borderRadius="lg" border="1px solid #E2E8F0" p={4} mb={4}>
          <SimpleGrid columns={{ base: 1, md: 2, lg: 3 }} spacing={4}>
            <Box>
              <FormLabel>Withdraw date & time</FormLabel>
              <Input value={currentDateTime} isReadOnly bg="gray.50" />
            </Box>
            <Box>
              <FormLabel>Requester ID <Text as="span" color="red.500">*</Text></FormLabel>
              <Input value={header.requesterId} onChange={(e) => updateHeader("requesterId", e.target.value)} />
            </Box>
            <Box>
              <FormLabel>Requester name <Text as="span" color="red.500">*</Text></FormLabel>
              <Input value={header.requesterName} onChange={(e) => updateHeader("requesterName", e.target.value)} />
            </Box>
            <Box>
              <FormLabel>Section <Text as="span" color="red.500">*</Text></FormLabel>
              <Select placeholder="Select section" value={header.section} onChange={(e) => updateHeader("section", e.target.value)}>
                {MATERIAL_SECTION_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            </Box>
            <Box>
              <FormLabel>Withdraw reason <Text as="span" color="red.500">*</Text></FormLabel>
              <Select
                placeholder="Select reason"
                value={header.withdrawReason}
                onChange={(e) => updateHeader("withdrawReason", e.target.value)}
              >
                {MATERIAL_WITHDRAW_REASON_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            </Box>
            <Box>
              <FormLabel>Budget type (Auto) <Text as="span" color="red.500">*</Text></FormLabel>
              <Input value={header.budgetType} isReadOnly bg="gray.50" placeholder="001 / 002" />
            </Box>
            <Box>
              <FormLabel>Line no. <Text as="span" color="red.500">*</Text></FormLabel>
              <Input value={header.lineNo} onChange={(e) => updateHeader("lineNo", e.target.value)} />
            </Box>
            <Box>
              <FormLabel>Model <Text as="span" color="red.500">*</Text></FormLabel>
              <Select placeholder="Select model" value={header.model} onChange={(e) => updateHeader("model", e.target.value)}>
                {MATERIAL_MODEL_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            </Box>
            <Box>
              <FormLabel>Remark <Text as="span" color="red.500">*</Text></FormLabel>
              <Select value={header.remark} onChange={(e) => updateHeader("remark", e.target.value)}>
                {MATERIAL_REMARK_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            </Box>
          </SimpleGrid>

          <HStack mt={4} spacing={3} align="start">
            <FormLabel m={0}>Document no.</FormLabel>
            <Text fontSize="sm" color="gray.600">Auto gen after submit (example: REQ-2602-0001)</Text>
          </HStack>
        </Box>

        <Box bg="white" borderRadius="lg" border="1px solid #E2E8F0" p={4} overflowX="auto">
          <Table size="sm" variant="simple">
            <Thead>
              <Tr>
                <Th>Item</Th>
                <Th>Material part no. <Text as="span" color="red.500">*</Text></Th>
                <Th>Material part name <Text as="span" color="red.500">*</Text></Th>
                <Th isNumeric>Request Qty (pcs) <Text as="span" color="red.500">*</Text></Th>
                <Th>Material lot no. (optional)</Th>
                <Th></Th>
              </Tr>
            </Thead>
            <Tbody>
              {items.map((row, index) => (
                <Tr key={index}>
                  <Td>{index + 1}</Td>
                  <Td>
                    <Input size="sm" value={row.partNumber} onChange={(e) => updateItem(index, "partNumber", e.target.value)} />
                  </Td>
                  <Td>
                    <Select
                      size="sm"
                      placeholder="Select part name"
                      value={row.partName}
                      onChange={(e) => updateItem(index, "partName", e.target.value)}
                    >
                      {MATERIAL_PART_NAME_OPTIONS.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </Select>
                  </Td>
                  <Td>
                    <Input
                      size="sm"
                      type="number"
                      min="0"
                      step="1"
                      value={row.requestQty}
                      onChange={(e) => updateItem(index, "requestQty", e.target.value)}
                    />
                  </Td>
                  <Td>
                    <Input size="sm" value={row.lotNumber} onChange={(e) => updateItem(index, "lotNumber", e.target.value)} />
                  </Td>
                  <Td>
                    <Button size="xs" variant="ghost" colorScheme="red" onClick={() => removeRow(index)}>
                      ลบ
                    </Button>
                  </Td>
                </Tr>
              ))}
            </Tbody>
          </Table>

          <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3} mt={4}>
            <Button variant="outline" onClick={addRow}>
              + เพิ่มรายการ
            </Button>
            <Button colorScheme="blue" onClick={handleSubmit} isLoading={submitting}>
              Submit
            </Button>
          </SimpleGrid>

          <HStack mt={3} spacing={2} align="start">
            <FormLabel m={0}>Tip:</FormLabel>
            <Text fontSize="sm" color="gray.600">
              Material lot no. สามารถปล่อยว่างได้ และให้ Store กรอกตอน Material issue form
            </Text>
          </HStack>
        </Box>
      </Box>
    </Box>
  );
}
