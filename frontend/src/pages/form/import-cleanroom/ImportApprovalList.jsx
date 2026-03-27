import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Box,
  Button,
  Flex,
  Heading,
  HStack,
  IconButton,
  Input,
  InputGroup,
  InputLeftElement,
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
  Tag,
} from "@chakra-ui/react";
import { FiArrowLeft, FiRefreshCw, FiSearch } from "react-icons/fi";
import { http } from "../../../api/http";
import { useNavigate } from "react-router-dom";

const formatDate = (value) => {
  if (!value) return "-";
  try {
    return new Date(value).toLocaleString("en-US", {
      timeZone: "Asia/Bangkok",
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return value;
  }
};

const statusColor = {
  completed: "green",
  qa_approved: "green",
  qa_rejected: "red",
  rejected: "red",
  chief_review: "orange",
  manager_review: "yellow",
  qa_head_review: "purple",
  qa_mgr_review: "blue",
};

function ImportApprovalList() {
  const toast = useToast();
  const navigate = useNavigate();
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    try {
      const response = await http.get("/import-part/approved");
      setRecords(response?.documents ?? []);
      setLastUpdated(new Date());
    } catch (error) {
      toast({
        title: "Cannot load approval list",
        description: error?.message || "Unexpected error",
        status: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  const filtered = useMemo(() => {
    if (!search.trim()) return records;
    const needle = search.trim().toLowerCase();
    return records.filter((record) =>
      [record.docNo, record.partName, record.requesterName, record.location, String(record.itemCount || "")]
        .filter(Boolean)
        .some((field) => field.toLowerCase().includes(needle))
    );
  }, [records, search]);

  return (
    <Box bg="#f7f9fc" minH="100vh" py={10} px={{ base: 4, md: 10 }}>
      <Stack spacing={6} maxW="1200px" mx="auto">
        <Stack spacing={3}>
          <Heading size="lg">Approved Cleanroom Requests</Heading>
          <Text color="gray.600">
            Every record below already passed QA Manager approval. Use the search box to quickly locate a document number or requester.
          </Text>
        </Stack>

        <HStack spacing={3}>
          <Button
            variant="outline"
            leftIcon={<FiArrowLeft />}
            onClick={() => navigate("/forms/import-cleanroom")}
          >
            Dashboard
          </Button>
        </HStack>

        <Flex
          direction={{ base: "column", md: "row" }}
          justify="space-between"
          align={{ base: "flex-start", md: "center" }}
          gap={4}
          bg="white"
          borderRadius="xl"
          p={4}
          boxShadow="sm"
        >
          <HStack spacing={6} flexWrap="wrap">
            <Stack spacing={0}>
              <Text fontSize="sm" color="gray.500">
                Total approved
              </Text>
              <Text fontSize="2xl" fontWeight="bold">
                {records.length}
              </Text>
            </Stack>
            {lastUpdated && (
              <Stack spacing={0}>
                <Text fontSize="sm" color="gray.500">
                  Last updated
                </Text>
                <Text>{formatDate(lastUpdated)}</Text>
              </Stack>
            )}
          </HStack>
          <HStack spacing={3}>
            <InputGroup maxW="280px">
              <InputLeftElement pointerEvents="none">
                <FiSearch color="#94a3b8" />
              </InputLeftElement>
              <Input
                placeholder="Search doc no. / part / requester"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </InputGroup>
            <IconButton
              icon={<FiRefreshCw />}
              aria-label="Refresh"
              onClick={loadRecords}
              isLoading={loading}
            />
          </HStack>
        </Flex>

        <Box bg="white" borderRadius="2xl" boxShadow="lg" p={6}>
          {loading ? (
            <Flex justify="center" py={20}>
              <Spinner size="xl" />
            </Flex>
          ) : filtered.length === 0 ? (
            <Text color="gray.500" textAlign="center">
              No approved records found.
            </Text>
          ) : (
            <Table variant="simple" size="md">
              <Thead>
                <Tr>
                  <Th>Doc No.</Th>
                  <Th>Requester</Th>
                  <Th>Part / Model</Th>
                  <Th>Location</Th>
                  <Th>Status</Th>
                  <Th textAlign="right">Approved At</Th>
                </Tr>
              </Thead>
              <Tbody>
                {filtered.map((record) => (
                  <Tr key={record.id} _hover={{ bg: "gray.50" }}>
                    <Td fontWeight="semibold">{record.docNo}</Td>
                    <Td>
                      <Stack spacing={0}>
                        <Text>{record.requesterName || "-"}</Text>
                        <Text fontSize="sm" color="gray.500">
                          {record.requesterEmail || "-"}
                        </Text>
                      </Stack>
                    </Td>
                    <Td>
                      <Stack spacing={0}>
                        <Text>{record.partName || "-"}</Text>
                        {Number(record.itemCount || 0) > 1 && (
                          <Text fontSize="sm" color="gray.500">
                            {record.itemCount} items
                          </Text>
                        )}
                        <Text fontSize="sm" color="gray.500">
                          {record.model || record.partDetail || ""}
                        </Text>
                      </Stack>
                    </Td>
                    <Td>{record.location || "-"}</Td>
                    <Td>
                      <Tag colorScheme={statusColor[record.status] || "purple"} borderRadius="full">
                        {record.status}
                      </Tag>
                    </Td>
                    <Td textAlign="right">{formatDate(record.approvedAt || record.updatedAt)}</Td>
                  </Tr>
                ))}
              </Tbody>
            </Table>
          )}
        </Box>
      </Stack>
    </Box>
  );
}

export default ImportApprovalList;
