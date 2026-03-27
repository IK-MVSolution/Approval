import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Box,
  Button,
  Card,
  CardBody,
  Flex,
  Heading,
  Icon,
  SimpleGrid,
  Spinner,
  Stat,
  StatHelpText,
  StatLabel,
  StatNumber,
  Table,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tr,
  useToast,
} from "@chakra-ui/react";
import { FiDownload, FiRefreshCw } from "react-icons/fi";
import { internalChangeApi } from "../../../api/internalChange";

const SummaryDashboard = () => {
  const toast = useToast();
  const [summary, setSummary] = useState(null);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [summaryRes, listRes] = await Promise.all([
        internalChangeApi.getSummary(),
        internalChangeApi.list(),
      ]);
      setSummary(summaryRes);
      setRequests(listRes.items || []);
    } catch (error) {
      toast({
        title: "Unable to load dashboard",
        description: error?.message ?? "Please try again.",
        status: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const downloadFile = async (type) => {
    setDownloading(true);
    try {
      const blob =
        type === "csv" ? await internalChangeApi.exportCsv() : await internalChangeApi.exportPdf();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download =
        type === "csv" ? "internal_change_requests.csv" : "internal_change_requests.pdf";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      toast({
        title: `Unable to export ${type.toUpperCase()}`,
        description: error?.message ?? "Please try again.",
        status: "error",
      });
    } finally {
      setDownloading(false);
    }
  };

  const statusRows = useMemo(() => {
    if (!summary?.statusCounts) return [];
    return Object.entries(summary.statusCounts).map(([status, count]) => ({ status, count }));
  }, [summary]);

  const stepRows = useMemo(() => {
    if (!summary?.stepCounts) return [];
    return Object.entries(summary.stepCounts).map(([step, count]) => ({ step, count }));
  }, [summary]);

  const controlRankRows = useMemo(() => {
    if (!summary?.branchStats?.controlRankCounts) return [];
    return Object.entries(summary.branchStats.controlRankCounts).map(([rank, count]) => ({
      rank,
      count,
    }));
  }, [summary]);

  const branchStats = summary?.branchStats || {
    execPending: 0,
    jnhkRequired: 0,
    jnhkPending: 0,
    customerPending: 0,
    monitorRequired: 0,
    monitorOverdue: 0,
  };

  const recentRequests = useMemo(() => requests.slice(0, 8), [requests]);

  if (loading) {
    return (
      <Flex justify="center" align="center" minH="60vh">
        <Spinner size="xl" />
      </Flex>
    );
  }

  return (
    <Box maxW="1200px" mx="auto" py={10} px={6}>
      <Flex align={{ base: "stretch", md: "center" }} direction={{ base: "column", md: "row" }} mb={6}>
        <Box mb={{ base: 4, md: 0 }}>
          <Heading size="lg" color="nhk.blue">
            Internal Change Summary
          </Heading>
          <Text color="gray.600">
            Snapshot of all Internal Change Requests, approval progress, and follow-up workload.
          </Text>
          {summary?.generatedAt && (
            <Text fontSize="sm" color="gray.500" mt={1}>
              Last refreshed:{" "}
              {new Date(summary.generatedAt).toLocaleString(undefined, {
                timeZone: "Asia/Bangkok",
              })}
            </Text>
          )}
        </Box>
        <Flex gap={3} ml={{ md: "auto" }} direction={{ base: "column", md: "row" }}>
          <Button leftIcon={<Icon as={FiRefreshCw} />} variant="outline" onClick={load}>
            Refresh
          </Button>
          <Button
            leftIcon={<Icon as={FiDownload} />}
            onClick={() => downloadFile("csv")}
            isLoading={downloading}
            variant="outline"
          >
            Export CSV
          </Button>
          <Button
            leftIcon={<Icon as={FiDownload} />}
            colorScheme="red"
            onClick={() => downloadFile("pdf")}
            isLoading={downloading}
          >
            Export PDF
          </Button>
        </Flex>
      </Flex>

      <SimpleGrid columns={{ base: 1, md: 4 }} spacing={4} mb={6}>
        <StatCard label="Total Requests" value={summary?.total ?? 0} />
        <StatCard label="Pending Follow-ups" value={summary?.pendingFollowups ?? 0} color="orange.500" />
        <StatCard label="Overdue Follow-ups" value={summary?.overdueFollowups ?? 0} color="red.500" />
        <StatCard
          label="Completed Requests"
          value={summary?.statusCounts?.completed ?? 0}
          color="green.500"
          helpText={`${((summary?.statusCounts?.completed ?? 0) / (summary?.total || 1) * 100).toFixed(0)}% closed`}
        />
      </SimpleGrid>

      <SimpleGrid columns={{ base: 1, md: 4 }} spacing={4} mb={6}>
        <StatCard label="Awaiting FGM / VP" value={branchStats.execPending ?? 0} color="purple.500" />
        <StatCard label="Waiting JHNK" value={branchStats.jnhkPending ?? 0} color="blue.500" />
        <StatCard label="Customer approval pending" value={branchStats.customerPending ?? 0} color="teal.500" />
        <StatCard label="Monitoring overdue" value={branchStats.monitorOverdue ?? 0} color="red.500" />
      </SimpleGrid>

      <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4} mb={6}>
        <Card>
          <CardBody>
            <Heading size="md" mb={3}>
              Status distribution
            </Heading>
            <Table size="sm">
              <Thead>
                <Tr>
                  <Th>Status</Th>
                  <Th isNumeric>Count</Th>
                </Tr>
              </Thead>
              <Tbody>
                {statusRows.map((row) => (
                  <Tr key={row.status}>
                    <Td textTransform="capitalize">{row.status}</Td>
                    <Td isNumeric>{row.count}</Td>
                  </Tr>
                ))}
                {statusRows.length === 0 && (
                  <Tr>
                    <Td colSpan={2} textAlign="center" color="gray.500">
                      No data available
                    </Td>
                  </Tr>
                )}
              </Tbody>
            </Table>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <Heading size="md" mb={3}>
              Current step overview
            </Heading>
            <Table size="sm">
              <Thead>
                <Tr>
                  <Th>Current step</Th>
                  <Th isNumeric>Count</Th>
                </Tr>
              </Thead>
              <Tbody>
                {stepRows.map((row) => (
                  <Tr key={row.step}>
                    <Td textTransform="capitalize">{row.step}</Td>
                    <Td isNumeric>{row.count}</Td>
                  </Tr>
                ))}
                {stepRows.length === 0 && (
                  <Tr>
                    <Td colSpan={2} textAlign="center" color="gray.500">
                      No data available
                    </Td>
                  </Tr>
                )}
              </Tbody>
            </Table>
          </CardBody>
        </Card>
      </SimpleGrid>

      <SimpleGrid columns={{ base: 1, md: 3 }} spacing={4} mb={6}>
        <StatCard label="Monitoring Required" value={branchStats.monitorRequired ?? 0} color="orange.400" />
      </SimpleGrid>

      <Card>
        <CardBody>
          <Heading size="md" mb={3}>
            Control rank overview
          </Heading>
          <Table size="sm">
            <Thead>
              <Tr>
                <Th>Rank</Th>
                <Th isNumeric>Count</Th>
              </Tr>
            </Thead>
            <Tbody>
              {controlRankRows.map((row) => (
                <Tr key={row.rank}>
                  <Td textTransform="uppercase">{row.rank}</Td>
                  <Td isNumeric>{row.count}</Td>
                </Tr>
              ))}
              {controlRankRows.length === 0 && (
                <Tr>
                  <Td colSpan={2} textAlign="center" color="gray.500">
                    No data available
                  </Td>
                </Tr>
              )}
            </Tbody>
          </Table>
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          <Heading size="md" mb={3}>
            Recent requests
          </Heading>
          <Table size="sm">
            <Thead>
              <Tr>
                <Th>Document No.</Th>
                <Th>Requester</Th>
                <Th>Customer</Th>
                <Th>Status</Th>
                <Th>Phase</Th>
                <Th>PCN</Th>
                <Th>Follow-up</Th>
              </Tr>
            </Thead>
            <Tbody>
              {recentRequests.map((req) => (
                <Tr key={req.id}>
                  <Td fontWeight="semibold">{req.docNo || "-"}</Td>
                  <Td>{req.requesterName || "-"}</Td>
                  <Td>{req.customerName || "-"}</Td>
                  <Td textTransform="capitalize">{req.status || "-"}</Td>
                  <Td>{req.phase || "-"}</Td>
                  <Td>{req.customerFormMeta?.pcnNo || "-"}</Td>
                  <Td>
                    {req.followupStatus
                      ? req.followupStatus
                      : req.monitorRequired
                        ? "pending"
                        : "N/A"}
                  </Td>
                </Tr>
              ))}
              {recentRequests.length === 0 && (
                <Tr>
                  <Td colSpan={7} textAlign="center" color="gray.500">
                    No recent requests found.
                  </Td>
                </Tr>
              )}
            </Tbody>
          </Table>
        </CardBody>
      </Card>
    </Box>
  );
};

const StatCard = ({ label, value, color = "nhk.blue", helpText }) => (
  <Card>
    <CardBody>
      <Stat>
        <StatLabel>{label}</StatLabel>
        <StatNumber color={color}>{value}</StatNumber>
        {helpText && <StatHelpText>{helpText}</StatHelpText>}
      </Stat>
    </CardBody>
  </Card>
);

export default SummaryDashboard;
