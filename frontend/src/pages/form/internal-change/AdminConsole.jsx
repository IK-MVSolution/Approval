import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Badge,
  Box,
  Button,
  Flex,
  FormControl,
  FormLabel,
  Heading,
  Icon,
  Input,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Select,
  SimpleGrid,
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
  useDisclosure,
  useToast,
} from "@chakra-ui/react";
import { FiBell, FiEye, FiEyeOff, FiList, FiRefreshCw } from "react-icons/fi";
import { useNavigate } from "react-router-dom";
import { internalChangeApi } from "../../../api/internalChange";
import { getAuthItem } from "../../../utils/authStorage";

const AdminConsole = () => {
  const toast = useToast();
  const navigate = useNavigate();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterDoc, setFilterDoc] = useState("");
  const [summary, setSummary] = useState(null);
  const [filterStatus, setFilterStatus] = useState("");
  const [filterRank, setFilterRank] = useState("");
  const [filterVisibility, setFilterVisibility] = useState("");
  const [filterJnhk, setFilterJnhk] = useState("");
  const [filterCustomer, setFilterCustomer] = useState("");
  const [filterMonitoring, setFilterMonitoring] = useState("");
  const [visibilityTarget, setVisibilityTarget] = useState(null);
  const [visibilityReason, setVisibilityReason] = useState("");
  const [remindTarget, setRemindTarget] = useState(null);
  const reasonModal = useDisclosure();
  const auditModal = useDisclosure();
  const [auditTarget, setAuditTarget] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const actorEmail = useMemo(() => getAuthItem("email") || "", []);
  const actorName = useMemo(() => getAuthItem("name") || "", []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [listRes, summaryRes] = await Promise.all([
        internalChangeApi.list({ includeHidden: true }),
        internalChangeApi.getSummary({ includeHidden: true }),
      ]);
      setRequests(listRes.items || []);
      setSummary(summaryRes);
    } catch (error) {
      toast({
        title: "Unable to load admin data",
        description: error?.message ?? "Please try again.",
        status: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openVisibilityModal = (item, nextHidden) => {
    setVisibilityTarget({ item, hidden: nextHidden });
    setVisibilityReason("");
    reasonModal.onOpen();
  };

  const closeReasonModal = () => {
    reasonModal.onClose();
    setVisibilityTarget(null);
    setVisibilityReason("");
  };

  const submitVisibilityChange = async () => {
    if (!visibilityTarget) return;
    if (!visibilityReason.trim()) {
      toast({ title: "กรุณาระบุเหตุผล", status: "warning" });
      return;
    }

    try {
      await internalChangeApi.setVisibility(visibilityTarget.item.id, visibilityTarget.hidden, {
        reason: visibilityReason.trim(),
        actorEmail,
        actorName,
      });
      toast({
        title: visibilityTarget.hidden ? "ซ่อนข้อมูลเรียบร้อย" : "แสดงข้อมูลเรียบร้อย",
        status: "success",
      });
      closeReasonModal();
      loadData();
    } catch (error) {
      toast({
        title: "Unable to update visibility",
        description: error?.message ?? "Please try again.",
        status: "error",
      });
    }
  };

  const toggleMonitoring = async (item) => {
    try {
      await internalChangeApi.update(item.id, { monitorRequired: !item.monitorRequired });
      toast({ title: "Monitoring flag updated", status: "success" });
      loadData();
    } catch (error) {
      toast({
        title: "Unable to update monitoring flag",
        description: error?.message ?? "Please try again.",
        status: "error",
      });
    }
  };

  const handleRemind = async (item) => {
    setRemindTarget(item.id);
    try {
      await internalChangeApi.remind(item.id);
      toast({ title: "ส่งแจ้งเตือนซ้ำแล้ว", status: "success" });
    } catch (error) {
      toast({
        title: "Unable to send reminder",
        description: error?.message ?? "Please try again.",
        status: "error",
      });
    } finally {
      setRemindTarget(null);
    }
  };

  const openAuditLogs = async (item) => {
    setAuditTarget(item);
    setAuditLogs([]);
    setAuditLoading(true);
    auditModal.onOpen();
    try {
      const response = await internalChangeApi.getAuditLogs(item.id);
      setAuditLogs(response.items || []);
    } catch (error) {
      toast({
        title: "Unable to load audit logs",
        description: error?.message ?? "Please try again.",
        status: "error",
      });
    } finally {
      setAuditLoading(false);
    }
  };

  const closeAuditModal = () => {
    auditModal.onClose();
    setAuditTarget(null);
  };

  const filteredRequests = useMemo(() => {
    const keyword = (filterDoc || "").toLowerCase();
    return requests.filter((item) => {
      if (keyword && !(item.docNo || "").toLowerCase().includes(keyword)) {
        return false;
      }
      if (filterStatus && (item.status || "") !== filterStatus) {
        return false;
      }
      if (filterRank) {
        const rank = (item.controlRank || "").toUpperCase();
        if (filterRank === "none") {
          if (rank) return false;
        } else if (rank !== filterRank) {
          return false;
        }
      }
      if (filterVisibility === "hidden" && !item.isHidden) return false;
      if (filterVisibility === "visible" && item.isHidden) return false;
      if (filterMonitoring === "required" && !item.monitorRequired) return false;
      if (filterMonitoring === "overdue" && (item.followupStatus || "").toLowerCase() !== "overdue") return false;

      if (filterJnhk) {
        const needs = (item.jnhkApproval || "").toLowerCase() === "need";
        const result = (item.jnhkResult || "").toLowerCase();
        if (filterJnhk === "need" && !needs) return false;
        if (filterJnhk === "pending" && (!needs || result)) return false;
        if (filterJnhk !== "need" && filterJnhk !== "pending" && result !== filterJnhk) return false;
      }

      if (filterCustomer) {
        const required = Boolean(item.customerApprovalRequired);
        const status = (item.customerApprovalStatus || "").toLowerCase();
        if (filterCustomer === "required" && !required) return false;
        if (filterCustomer === "pending" && (!required || (status && status !== "pending"))) return false;
        if (filterCustomer !== "required" && filterCustomer !== "pending" && status !== filterCustomer) return false;
      }

      return true;
    });
  }, [
    requests,
    filterDoc,
    filterStatus,
    filterRank,
    filterVisibility,
    filterJnhk,
    filterCustomer,
    filterMonitoring,
  ]);

  const branchStats = summary?.branchStats || {
    execPending: 0,
    jnhkPending: 0,
    customerPending: 0,
    monitorOverdue: 0,
  };

  return (
    <Box maxW="1200px" mx="auto" py={10} px={6}>
      <Flex align={{ base: "stretch", md: "center" }} direction={{ base: "column", md: "row" }} mb={6}>
        <Box mb={{ base: 4, md: 0 }}>
          <Heading size="lg" color="nhk.blue">
            Internal Change Admin Console
          </Heading>
          <Text color="gray.600">Manage visibility, monitoring requirements, and navigate quickly to detail views.</Text>
          {summary?.generatedAt && (
            <Text fontSize="sm" color="gray.500" mt={1}>
              Summary snapshot:{" "}
              {new Date(summary.generatedAt).toLocaleString(undefined, {
                timeZone: "Asia/Bangkok",
              })}
            </Text>
          )}
        </Box>
        <Flex gap={3} ml={{ md: "auto" }} direction={{ base: "column", md: "row" }}>
          <Button leftIcon={<Icon as={FiRefreshCw} />} variant="outline" onClick={loadData}>
            Refresh
          </Button>
          <Button variant="outline" onClick={() => navigate("/forms/internal-change/summary")}>
            Go to summary
          </Button>
          <Button variant="outline" onClick={() => navigate("/forms/internal-change/tasks")}>
            Approval inbox
          </Button>
        </Flex>
      </Flex>

      <SimpleGrid columns={{ base: 1, md: 4 }} spacing={4} mb={6}>
        <AdminStat label="Total" value={summary?.total ?? 0} />
        <AdminStat label="Hidden" value={requests.filter((item) => item.isHidden).length} />
        <AdminStat label="Monitoring required" value={requests.filter((item) => item.monitorRequired).length} />
        <AdminStat label="Completed" value={summary?.statusCounts?.completed ?? 0} />
      </SimpleGrid>
      <SimpleGrid columns={{ base: 1, md: 4 }} spacing={4} mb={6}>
        <AdminStat label="Awaiting FGM/VP" value={branchStats.execPending ?? 0} />
        <AdminStat label="Waiting JHNK" value={branchStats.jnhkPending ?? 0} />
        <AdminStat label="Customer approval pending" value={branchStats.customerPending ?? 0} />
        <AdminStat label="Monitoring overdue" value={branchStats.monitorOverdue ?? 0} />
      </SimpleGrid>

      <FormControl mb={4}>
        <FormLabel>Search by document number</FormLabel>
        <Input
          placeholder="e.g. ICR-202501-001"
          value={filterDoc}
          onChange={(event) => setFilterDoc(event.target.value)}
        />
      </FormControl>

      <SimpleGrid columns={{ base: 1, md: 3 }} spacing={4} mb={6}>
        <FormControl>
          <FormLabel>Status</FormLabel>
          <Select value={filterStatus} onChange={(event) => setFilterStatus(event.target.value)}>
            <option value="">All</option>
            <option value="draft">Draft</option>
            <option value="submitted">Submitted</option>
            <option value="in_review">In review</option>
            <option value="pending_qa_registration">QA registration</option>
            <option value="completed">Completed</option>
            <option value="rejected">Rejected</option>
          </Select>
        </FormControl>
        <FormControl>
          <FormLabel>Control rank</FormLabel>
          <Select value={filterRank} onChange={(event) => setFilterRank(event.target.value)}>
            <option value="">All</option>
            <option value="A">Rank A</option>
            <option value="B">Rank B</option>
            <option value="C">Rank C</option>
            <option value="none">Not set</option>
          </Select>
        </FormControl>
        <FormControl>
          <FormLabel>Visibility</FormLabel>
          <Select value={filterVisibility} onChange={(event) => setFilterVisibility(event.target.value)}>
            <option value="">All</option>
            <option value="visible">Visible</option>
            <option value="hidden">Hidden</option>
          </Select>
        </FormControl>
        <FormControl>
          <FormLabel>JHNK</FormLabel>
          <Select value={filterJnhk} onChange={(event) => setFilterJnhk(event.target.value)}>
            <option value="">All</option>
            <option value="need">Need approval</option>
            <option value="pending">Pending result</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </Select>
        </FormControl>
        <FormControl>
          <FormLabel>Customer approval</FormLabel>
          <Select value={filterCustomer} onChange={(event) => setFilterCustomer(event.target.value)}>
            <option value="">All</option>
            <option value="required">Required</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </Select>
        </FormControl>
        <FormControl>
          <FormLabel>Monitoring</FormLabel>
          <Select value={filterMonitoring} onChange={(event) => setFilterMonitoring(event.target.value)}>
            <option value="">All</option>
            <option value="required">Required</option>
            <option value="overdue">Overdue</option>
          </Select>
        </FormControl>
      </SimpleGrid>

      {loading ? (
        <Flex justify="center" align="center" minH="40vh">
          <Spinner size="lg" />
        </Flex>
      ) : (
        <Box bg="white" borderRadius="16px" boxShadow="sm" overflow="hidden">
          <Table size="sm">
            <Thead bg="gray.50">
            <Tr>
              <Th>Document No.</Th>
              <Th>Requester</Th>
              <Th>Customer</Th>
              <Th>Status</Th>
              <Th>Phase</Th>
              <Th>Control Rank</Th>
              <Th>PCN</Th>
              <Th>Exec</Th>
              <Th>JHNK</Th>
              <Th>Customer</Th>
              <Th>Monitoring</Th>
              <Th>Hidden</Th>
              <Th textAlign="center">Actions</Th>
            </Tr>
          </Thead>
          <Tbody>
            {filteredRequests.map((item) => (
              <Tr key={item.id}>
                <Td fontWeight="semibold">{item.docNo || "-"}</Td>
                <Td>{item.requesterName || "-"}</Td>
                <Td>{item.customerName || "-"}</Td>
                <Td textTransform="capitalize">{item.status || "-"}</Td>
                <Td>{item.phase || "-"}</Td>
                <Td>{item.controlRank || "-"}</Td>
                <Td>{item.customerFormMeta?.pcnNo || "-"}</Td>
                <Td>{renderExecBadge(item)}</Td>
                <Td>{renderJnhkBadge(item)}</Td>
                <Td>{renderCustomerBadge(item)}</Td>
                <Td>{renderMonitoringBadge(item)}</Td>
                <Td>{renderHiddenInfo(item)}</Td>
                <Td textAlign="center">
                  <Flex justify="center" gap={2}>
                    <Button size="xs" variant="outline" onClick={() => navigate(`/forms/internal-change/${item.id}/edit`)}>
                      Open
                    </Button>
                    <Button size="xs" variant="outline" onClick={() => toggleMonitoring(item)}>
                      {item.monitorRequired ? "Mark not required" : "Mark required"}
                    </Button>
                    <Button
                      size="xs"
                      leftIcon={<Icon as={FiBell} />}
                      variant="outline"
                      isLoading={remindTarget === item.id}
                      onClick={() => handleRemind(item)}
                    >
                      Remind
                    </Button>
                    <Button
                      size="xs"
                      leftIcon={<Icon as={item.isHidden ? FiEye : FiEyeOff} />}
                      onClick={() => openVisibilityModal(item, !item.isHidden)}
                    >
                      {item.isHidden ? "Unhide" : "Hide"}
                    </Button>
                    <Button
                      size="xs"
                      leftIcon={<Icon as={FiList} />}
                      variant="outline"
                      onClick={() => openAuditLogs(item)}
                    >
                      Logs
                    </Button>
                  </Flex>
                </Td>
              </Tr>
            ))}
            {filteredRequests.length === 0 && (
              <Tr>
                <Td colSpan={13} textAlign="center" color="gray.500" py={8}>
                  No requests match the current filter.
                </Td>
              </Tr>
            )}
          </Tbody>
        </Table>
      </Box>
    )}

      <Modal isOpen={reasonModal.isOpen} onClose={closeReasonModal} isCentered>
        <ModalOverlay />
        <ModalContent>
          <ModalHeader>{visibilityTarget?.hidden ? "ซ่อนคำขอ" : "แสดงคำขอ"}</ModalHeader>
          <ModalCloseButton />
          <ModalBody>
            <Text mb={3}>
              Document: <Text as="span" fontWeight="semibold">{visibilityTarget?.item.docNo}</Text>
            </Text>
            <FormControl>
              <FormLabel>เหตุผล</FormLabel>
              <Textarea
                rows={4}
                value={visibilityReason}
                onChange={(event) => setVisibilityReason(event.target.value)}
                placeholder="อธิบายเหตุผลที่ซ่อน/แสดงข้อมูล"
              />
            </FormControl>
          </ModalBody>
          <ModalFooter>
            <Button variant="ghost" mr={3} onClick={closeReasonModal}>
              ยกเลิก
            </Button>
            <Button colorScheme="red" onClick={submitVisibilityChange}>
              บันทึก
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>

      <Modal isOpen={auditModal.isOpen} onClose={closeAuditModal} size="xl" scrollBehavior="inside">
        <ModalOverlay />
        <ModalContent>
          <ModalHeader>Audit log • {auditTarget?.docNo || auditTarget?.id}</ModalHeader>
          <ModalCloseButton />
          <ModalBody>
            {auditLoading ? (
              <Flex justify="center" py={6}>
                <Spinner />
              </Flex>
            ) : auditLogs.length === 0 ? (
              <Text color="gray.500">ยังไม่มีการบันทึก</Text>
            ) : (
              <Stack spacing={3}>
                {auditLogs.map((log) => (
                  <Box key={log.id} border="1px solid" borderColor="gray.100" borderRadius="10px" p={3}>
                    <Text fontSize="sm" color="gray.500">
                      {log.createdAt
                        ? new Date(log.createdAt).toLocaleString(undefined, {
                            timeZone: "Asia/Bangkok",
                          })
                        : "-"}
                    </Text>
                    <Text fontWeight="semibold">{log.action}</Text>
                    <Text color="gray.600">{log.description}</Text>
                    <Text fontSize="sm" color="gray.500">
                      {log.actorEmail || log.actorName || "-"}
                    </Text>
                  </Box>
                ))}
              </Stack>
            )}
          </ModalBody>
          <ModalFooter>
            <Button onClick={closeAuditModal}>ปิด</Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </Box>
  );
};

const renderExecBadge = (item) => {
  const rank = (item.controlRank || "").toLowerCase();
  if (!["a", "b"].includes(rank)) {
    return <Badge colorScheme="gray">N/A</Badge>;
  }
  const status = (item.execReviewStatus || "pending").toLowerCase();
  const color =
    status === "vp_approved"
      ? "green"
      : status === "fgm_approved"
        ? "blue"
        : status === "rejected"
          ? "red"
          : "orange";
  return <Badge colorScheme={color}>{status.replace("_", " ")}</Badge>;
};

const renderCustomerBadge = (item) => {
  if (!item.customerApprovalRequired) {
    return <Badge colorScheme="gray">N/A</Badge>;
  }
  const status = (item.customerApprovalStatus || "pending").toLowerCase();
  const color = status === "approved" ? "green" : status === "rejected" ? "red" : "orange";
  return <Badge colorScheme={color}>{status}</Badge>;
};

const renderMonitoringBadge = (item) => {
  if (!item.monitorRequired) {
    return <Badge colorScheme="gray">N/A</Badge>;
  }
  const status = (item.followupStatus || "pending").toLowerCase();
  const color = status === "completed" ? "green" : status === "overdue" ? "red" : "orange";
  return <Badge colorScheme={color}>{status}</Badge>;
};

const renderJnhkBadge = (item) => {
  if ((item.jnhkApproval || "").toLowerCase() !== "need") {
    return (
      <Badge colorScheme="gray" variant="subtle">
        N/A
      </Badge>
    );
  }
  if (!item.jnhkResult) {
    return (
      <Badge colorScheme="orange" variant="subtle">
        Pending
      </Badge>
    );
  }
  const color =
    item.jnhkResult === "approved"
      ? "green"
      : item.jnhkResult === "rejected"
        ? "red"
        : "purple";
  return (
    <Badge colorScheme={color} variant="subtle">
      {item.jnhkResult}
    </Badge>
  );
};

const renderHiddenInfo = (item) => {
  if (!item.isHidden) {
    return (
      <Stack spacing={1}>
        <Badge colorScheme="green">Visible</Badge>
      </Stack>
    );
  }
  return (
    <Stack spacing={1}>
      <Badge colorScheme="red">Hidden</Badge>
      <Text fontSize="xs" color="gray.600">
        {item.hiddenReason || "No reason"}
      </Text>
      {item.hiddenAt && (
        <Text fontSize="xs" color="gray.400">
          {new Date(item.hiddenAt).toLocaleString(undefined, { timeZone: "Asia/Bangkok" })}
        </Text>
      )}
    </Stack>
  );
};

const AdminStat = ({ label, value }) => (
  <Box bg="white" borderRadius="16px" boxShadow="sm" p={4}>
    <Text color="gray.500" fontSize="sm">
      {label}
    </Text>
    <Text fontWeight="bold" fontSize="2xl">
      {value}
    </Text>
  </Box>
);

export default AdminConsole;
