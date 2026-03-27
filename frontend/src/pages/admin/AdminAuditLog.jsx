import { useEffect, useMemo, useState } from "react";
import {
  Box,
  Button,
  Flex,
  Heading,
  Input,
  Select,
  Spinner,
  Table,
  Tbody,
  Td,
  Th,
  Thead,
  Tr,
  Text,
} from "@chakra-ui/react";
import { Link as RouterLink } from "react-router-dom";
import { http, API_BASE_URL } from "../../api/http";
import { getAuthToken } from "../../utils/authStorage";

const PAGE_SIZE = 25;

export default function AdminAuditLog() {
  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [modules, setModules] = useState([]);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({
    module: "",
    search: "",
    start: "",
    end: "",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const totalPages = useMemo(
    () => Math.max(1, Math.ceil(total / PAGE_SIZE)),
    [total]
  );

  const fetchLogs = async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        page_size: PAGE_SIZE.toString(),
      });
      if (filters.module) params.append("module", filters.module);
      if (filters.search) params.append("search", filters.search);
      if (filters.start) params.append("start", filters.start);
      if (filters.end) params.append("end", filters.end);

      const response = await http.get(
        `/admin/logs?${params.toString()}`
      );
      setLogs(response.items ?? []);
      setTotal(response.total ?? 0);
      if (Array.isArray(response.modules)) {
        setModules(response.modules);
      }
    } catch (err) {
      setError(
        err?.message ||
          "ไม่สามารถโหลดข้อมูล audit log ได้ กรุณาลองใหม่อีกครั้ง"
      );
      setLogs([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  const handleFilterSubmit = (event) => {
    event.preventDefault();
    setPage(1);
    void fetchLogs();
  };

  const handleExport = async () => {
    const params = new URLSearchParams();
    if (filters.module) params.append("module", filters.module);
    if (filters.search) params.append("search", filters.search);
    if (filters.start) params.append("start", filters.start);
    if (filters.end) params.append("end", filters.end);
    try {
      const token = getAuthToken();
      const response = await fetch(
        `${API_BASE_URL}/admin/logs/export?${params.toString()}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        }
      );
      if (!response.ok) {
        throw new Error("Cannot download export file");
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const disposition = response.headers.get("content-disposition") || "";
      const match = disposition.match(/filename="?([^";]+)"?/i);
      link.download = match ? match[1] : "audit-log.xlsx";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err?.message || "ไม่สามารถดาวน์โหลดไฟล์ได้");
    }
  };

  return (
    <Box px={8} py={10} maxW="1200px" mx="auto">
      <Flex
        justify="space-between"
        align={{ base: "stretch", md: "center" }}
        direction={{ base: "column", md: "row" }}
        gap={4}
        mb={6}
      >
        <Box>
          <Heading size="lg" mb={1}>
            System Audit Logs
          </Heading>
          <Text color="gray.600">
            ดูประวัติการทำรายการทั้งหมดในระบบและดาวน์โหลดข้อมูลเพื่อการตรวจสอบ
          </Text>
        </Box>
        <Flex gap={3} wrap="wrap">
          <Button as={RouterLink} to="/home" variant="outline" colorScheme="gray">
            กลับหน้า Home
          </Button>
          <Button colorScheme="green" variant="solid" onClick={handleExport}>
            Export Excel
          </Button>
        </Flex>
      </Flex>

      <Box
        as="form"
        onSubmit={handleFilterSubmit}
        bg="white"
        borderRadius="lg"
        boxShadow="md"
        p={5}
        mb={6}
      >
        <Flex wrap="wrap" gap={4}>
          <Box minW="200px" flex="1 1 200px">
            <Text fontSize="sm" mb={1} color="gray.600">
              Module
            </Text>
            <Select
              value={filters.module}
              onChange={(e) => setFilters((prev) => ({ ...prev, module: e.target.value }))}
            >
              <option value="">All modules</option>
              {modules.map((module) => (
                <option key={module} value={module}>
                  {module}
                </option>
              ))}
            </Select>
          </Box>

          <Box minW="200px" flex="2 1 260px">
            <Text fontSize="sm" mb={1} color="gray.600">
              Keyword
            </Text>
            <Input
              placeholder="Search actor, reference, action..."
              value={filters.search}
              onChange={(e) => setFilters((prev) => ({ ...prev, search: e.target.value }))}
            />
          </Box>

          <Box minW="160px">
            <Text fontSize="sm" mb={1} color="gray.600">
              Start date
            </Text>
            <Input
              type="date"
              value={filters.start}
              onChange={(e) => setFilters((prev) => ({ ...prev, start: e.target.value }))}
            />
          </Box>

          <Box minW="160px">
            <Text fontSize="sm" mb={1} color="gray.600">
              End date
            </Text>
            <Input
              type="date"
              value={filters.end}
              onChange={(e) => setFilters((prev) => ({ ...prev, end: e.target.value }))}
            />
          </Box>

          <Flex align="flex-end" gap={2}>
            <Button type="submit" colorScheme="blue">
              Apply
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setFilters({ module: "", search: "", start: "", end: "" });
                setPage(1);
                void fetchLogs();
              }}
            >
              Reset
            </Button>
          </Flex>
        </Flex>
      </Box>

      <Box bg="white" borderRadius="lg" boxShadow="md" overflow="hidden">
        {loading ? (
          <Flex align="center" justify="center" py={20}>
            <Spinner size="lg" />
          </Flex>
        ) : error ? (
          <Flex align="center" justify="center" py={20}>
            <Text color="red.500">{error}</Text>
          </Flex>
        ) : (
          <>
            <Table variant="simple">
              <Thead bg="gray.50">
                <Tr>
                  <Th>Timestamp</Th>
                  <Th>Module</Th>
                  <Th>Action</Th>
                  <Th>Actor</Th>
                  <Th>Role</Th>
                  <Th>Reference</Th>
                  <Th>Description</Th>
                </Tr>
              </Thead>
              <Tbody>
                {logs.length === 0 ? (
                  <Tr>
                    <Td colSpan={7} textAlign="center" py={10}>
                      ยังไม่มีข้อมูลในช่วงที่เลือก
                    </Td>
                  </Tr>
                ) : (
                  logs.map((log) => (
                    <Tr key={log.id}>
                      <Td>
                        {log.createdAt
                          ? new Date(log.createdAt).toLocaleString(undefined, {
                              timeZone: "Asia/Bangkok",
                            })
                          : "-"}
                      </Td>
                      <Td>{log.module || "-"}</Td>
                      <Td>{log.action || "-"}</Td>
                      <Td>{log.actorEmail || log.actorName || "-"}</Td>
                      <Td>{log.actorRole || "-"}</Td>
                      <Td>{log.reference || "-"}</Td>
                      <Td>{log.description || "-"}</Td>
                    </Tr>
                  ))
                )}
              </Tbody>
            </Table>

            <Flex justify="space-between" align="center" px={6} py={4}>
              <Text color="gray.600">
                Page {page} of {totalPages} • {total} records
              </Text>
              <Flex gap={2}>
                <Button
                  size="sm"
                  onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                  isDisabled={page <= 1}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
                  isDisabled={page >= totalPages}
                >
                  Next
                </Button>
              </Flex>
            </Flex>
          </>
        )}
      </Box>
    </Box>
  );
}
