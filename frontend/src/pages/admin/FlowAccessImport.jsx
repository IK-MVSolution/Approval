import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  AlertDescription,
  AlertIcon,
  Badge,
  Box,
  Button,
  Divider,
  Flex,
  FormControl,
  FormHelperText,
  FormLabel,
  Heading,
  HStack,
  Image,
  Input,
  SimpleGrid,
  Select,
  Text,
  VStack,
} from "@chakra-ui/react";
import { FiHome } from "react-icons/fi";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import * as XLSX from "xlsx";
import { fetchFlowCatalog, importFlowMatrix } from "../../api/access";
import { getAuthItem } from "../../utils/authStorage";

export default function FlowAccessImport() {
  const navigate = useNavigate();
  const [flows, setFlows] = useState([]);
  const [flowKey, setFlowKey] = useState("");
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const canRun = Boolean(flowKey && file && !loading);
  const roleLabel = useMemo(() => {
    if (typeof window === "undefined") return "GUEST";
    const raw = getAuthItem("role") || "";
    const normalized = raw.trim().replace(/_/g, " ");
    return (normalized || "guest").toUpperCase();
  }, []);

  useEffect(() => {
    fetchFlowCatalog()
      .then((items) => {
        setFlows(items);
        if (items.length > 0) {
          setFlowKey(items[0].key);
        }
      })
      .catch((err) => {
        setError(err?.message || "Cannot load flow catalog");
      });
  }, []);

  const selectedFlow = useMemo(() => flows.find((f) => f.key === flowKey), [flows, flowKey]);

  const runImport = async (dryRun) => {
    if (!flowKey) {
      setError("Please select flow");
      return;
    }
    if (!file) {
      setError("Please choose Excel file (.xlsx)");
      return;
    }

    setLoading(true);
    setError("");
    setResult(null);
    try {
      const payload = await importFlowMatrix(flowKey, file, {
        dryRun,
        replace: false,
      });
      setResult(payload);
    } catch (err) {
      setError(err?.message || "Import failed");
    } finally {
      setLoading(false);
    }
  };

  const downloadTemplate = () => {
    const worksheet = XLSX.utils.aoa_to_sheet([
      ["**User ที่มีรายชื่อใช้งานอยู่มากกว่า 1 Flow รบกวนใส่แถบสีเหลืองที่ชื่อให้ด้วยค่ะ"],
      [],
      ["No.", "Employee ID", "Full Name", "Section", "Position", "Role in System", "Responsibility", "E-mail"],
      ["Example", "11111", "A", "MFG1", "Officer", "Requester", "Submit Request Form", "a@nhk.com"],
      ["Example", "22222", "B", "QA", "QA Chief", "Approver", "Approve in QA Chief Level", "b@nhk.com"],
    ]);

    worksheet["!cols"] = [
      { wch: 8 },
      { wch: 14 },
      { wch: 28 },
      { wch: 18 },
      { wch: 24 },
      { wch: 18 },
      { wch: 36 },
      { wch: 30 },
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "User List");

    const safeKey = (flowKey || "flow").replace(/[^a-z0-9_-]/gi, "_");
    XLSX.writeFile(workbook, `flow-access-template-${safeKey}.xlsx`);
    setError("");
  };

  return (
    <Box bg="#FAFBFC" minH="100vh" pb={10} fontFamily="Poppins, sans-serif">
      <Flex
        align="center"
        justify="space-between"
        px={{ base: 4, md: 10 }}
        py={3}
        bg="white"
        position="sticky"
        top="0"
        zIndex={20}
        boxShadow="0 4px 10px rgba(0,0,0,0.06)"
        borderBottom="3px solid #1E293B"
      >
        <Flex align="center" flex="1">
          <Image src="/nhk_logo.png" alt="NHK Logo" h={{ base: "38px", md: "50px" }} />
        </Flex>
        <Heading color="#1E293B" fontWeight="600" fontSize={{ base: "lg", md: "xl" }} textAlign="center">
          Access Import
        </Heading>
        <Flex flex="1" justify="flex-end">
          <HStack spacing={3}>
            <Badge bg="gray.100" color="gray.700" borderRadius="full" px={4} py={1}>
              ROLE: {roleLabel}
            </Badge>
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

      <Box px={{ base: 4, md: 6 }} py={10} w="96%" maxW="1500px" mx="auto">
        <Flex
          justify="space-between"
          align={{ base: "stretch", md: "center" }}
          direction={{ base: "column", md: "row" }}
          gap={4}
          mb={6}
        >
          <Box>
            <Heading size="lg" mb={1}>
              Access Import
            </Heading>
            <Text color="gray.600">
              Upload your Excel file for the selected flow.
            </Text>
          </Box>
        </Flex>

        <Box
          bg="white"
          borderWidth="1px"
          borderColor="gray.200"
          borderRadius="lg"
          p={{ base: 4, md: 6 }}
          boxShadow="sm"
        >
          <VStack spacing={6} align="stretch">
            <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
              <FormControl isDisabled={loading || flows.length === 0}>
                <FormLabel fontWeight="600">Flow</FormLabel>
                <Select
                  value={flowKey}
                  onChange={(e) => setFlowKey(e.target.value)}
                  isDisabled={loading || flows.length === 0}
                  borderRadius="md"
                >
                  {flows.map((flow) => (
                    <option key={flow.key} value={flow.key}>
                      {flow.title} ({flow.key})
                    </option>
                  ))}
                </Select>
                {selectedFlow?.path ? (
                  <FormHelperText>Route: {selectedFlow.path}</FormHelperText>
                ) : (
                  <FormHelperText>Choose a flow to import access rules.</FormHelperText>
                )}
              </FormControl>

              <FormControl isDisabled={loading}>
                <FormLabel fontWeight="600">Excel file (.xlsx)</FormLabel>
                <Input
                  type="file"
                  accept=".xlsx"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  p={1}
                  borderRadius="md"
                />
                {file ? (
                  <Flex align="center" justify="space-between" gap={3} mt={2}>
                    <Text fontSize="sm" color="gray.600" noOfLines={1} title={file.name}>
                      Selected: <Box as="span" fontWeight="600" color="gray.800">{file.name}</Box>
                    </Text>
                    <Button size="sm" variant="ghost" onClick={() => setFile(null)} isDisabled={loading}>
                      Clear
                    </Button>
                  </Flex>
                ) : (
                  <FormHelperText>Only `.xlsx` is supported.</FormHelperText>
                )}
              </FormControl>
            </SimpleGrid>

            <Divider />

            <Alert status="info" borderRadius="md" alignItems="flex-start">
              <AlertIcon mt={1} />
              <AlertDescription fontSize="sm">
                <Text fontWeight="700" mb={1}>
                  Upload mode
                </Text>
                <Box as="span">
                  - ระบบจะ <b>เพิ่ม/อัปเดตเฉพาะรายชื่อในไฟล์ของ flow ที่เลือก</b> เท่านั้น
                </Box>
                <br />
                - รองรับคอลัมน์ <code>Section</code> เพิ่มเติมจาก template เดิม
              </AlertDescription>
            </Alert>

            <Flex gap={3} wrap="wrap" align="center">
              <Button variant="outline" onClick={downloadTemplate} borderRadius="md">
                Download Template
              </Button>

              <Button
                colorScheme="blue"
                onClick={() => void runImport(true)}
                isLoading={loading}
                isDisabled={!canRun}
                borderRadius="md"
              >
                Dry Run
              </Button>

              <Button
                colorScheme="green"
                onClick={() => void runImport(false)}
                isLoading={loading}
                isDisabled={!canRun}
                borderRadius="md"
              >
                Apply Import
              </Button>

              <Box flex="1" />

              <Button
                as={RouterLink}
                to="/admin/flow-access-user-new"
                colorScheme="blue"
                variant="solid"
                borderRadius="md"
              >
                Manage User Profile
              </Button>
            </Flex>

            {error ? (
              <Alert status="error" borderRadius="md" alignItems="flex-start">
                <AlertIcon />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            {result ? (
              <Alert status="success" borderRadius="md" alignItems="flex-start">
                <AlertIcon mt={1} />
                <Box w="full">
                  <Text fontWeight="800" mb={2}>
                    {result.dryRun ? "Preview result" : "Import success"}
                  </Text>

                  <SimpleGrid columns={{ base: 1, md: 3 }} spacing={3} mb={3}>
                    <Box bg="gray.50" borderWidth="1px" borderColor="gray.100" borderRadius="md" p={3}>
                      <Text fontSize="sm" color="gray.600">
                        Flow
                      </Text>
                      <Text fontWeight="700">{result.flowKey}</Text>
                    </Box>
                    <Box bg="gray.50" borderWidth="1px" borderColor="gray.100" borderRadius="md" p={3}>
                      <Text fontSize="sm" color="gray.600">
                        Rows
                      </Text>
                      <Text fontWeight="700">{result.summary?.parsedRows ?? 0}</Text>
                    </Box>
                    <Box bg="gray.50" borderWidth="1px" borderColor="gray.100" borderRadius="md" p={3}>
                      <Text fontSize="sm" color="gray.600">
                        Users (created/updated)
                      </Text>
                      <Text fontWeight="700">
                        {result.summary?.createdUsers ?? 0} / {result.summary?.updatedUsers ?? 0}
                      </Text>
                    </Box>
                  </SimpleGrid>

                  <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3} mb={result.summary?.errors?.length ? 3 : 0}>
                    <Box bg="gray.50" borderWidth="1px" borderColor="gray.100" borderRadius="md" p={3}>
                      <Text fontSize="sm" color="gray.600">
                        Rules (created)
                      </Text>
                      <Text fontWeight="700">{result.summary?.createdRules ?? 0}</Text>
                    </Box>
                    <Box bg="gray.50" borderWidth="1px" borderColor="gray.100" borderRadius="md" p={3}>
                      <Text fontSize="sm" color="gray.600">
                        Rules (updated)
                      </Text>
                      <Text fontWeight="700">{result.summary?.updatedRules ?? 0}</Text>
                    </Box>
                  </SimpleGrid>

                  {(result.summary?.errors || []).length > 0 ? (
                    <Box
                      mt={1}
                      borderWidth="1px"
                      borderColor="orange.200"
                      bg="orange.50"
                      borderRadius="md"
                      p={3}
                    >
                      <Text fontSize="sm" fontWeight="800" mb={2} color="orange.800">
                        Row errors ({(result.summary.errors || []).length} shown up to 20)
                      </Text>
                      <VStack align="stretch" spacing={1}>
                        {(result.summary.errors || []).slice(0, 20).map((item) => (
                          <Text key={item} fontSize="sm" color="orange.800">
                            - {item}
                          </Text>
                        ))}
                      </VStack>
                    </Box>
                  ) : null}
                </Box>
              </Alert>
            ) : null}
          </VStack>
        </Box>
      </Box>
    </Box>
  );
}
