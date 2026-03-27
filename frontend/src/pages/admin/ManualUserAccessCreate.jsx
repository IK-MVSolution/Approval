import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  AlertDescription,
  AlertIcon,
  Badge,
  Box,
  Button,
  Checkbox,
  Flex,
  FormControl,
  FormLabel,
  Heading,
  HStack,
  Image,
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
  Table,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tr,
  VStack,
} from "@chakra-ui/react";
import { FiHome } from "react-icons/fi";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import {
  createManualAccessUser,
  deleteAccessUser,
  deleteFlowAccessRule,
  fetchAccessRules,
  fetchAccessUsers,
  fetchFlowCatalog,
  upsertFlowAccessRule,
} from "../../api/access";
import { getAuthItem } from "../../utils/authStorage";

const SYSTEM_ROLE_OPTIONS = [
  { value: "requester", label: "Requester" },
  { value: "approver", label: "Approver" },
  { value: "reviewer", label: "Reviewer" },
];
const PAGE_SIZE = 15;

const getInitialForm = () => ({
  employeeId: "",
  fullName: "",
  section: "",
  position: "",
  email: "",
  systemRole: "requester",
  responsibility: "",
});

export default function ManualUserAccessCreate() {
  const navigate = useNavigate();
  const [form, setForm] = useState(getInitialForm);
  const [flows, setFlows] = useState([]);
  const [selectedFlowKeys, setSelectedFlowKeys] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [users, setUsers] = useState([]);
  const [rules, setRules] = useState([]);
  const [tableLoading, setTableLoading] = useState(false);
  const [tableError, setTableError] = useState("");
  const [keyword, setKeyword] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [editingUser, setEditingUser] = useState(null);
  const [editFlowKeys, setEditFlowKeys] = useState([]);
  const [editRole, setEditRole] = useState("requester");
  const [editResponsibility, setEditResponsibility] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingUserId, setDeletingUserId] = useState(null);
  const [manageMessage, setManageMessage] = useState("");
  const [manageError, setManageError] = useState("");
  const roleLabel = useMemo(() => {
    if (typeof window === "undefined") return "GUEST";
    const raw = getAuthItem("role") || "";
    const normalized = raw.trim().replace(/_/g, " ");
    return (normalized || "guest").toUpperCase();
  }, []);

  const loadManagementData = async () => {
    setTableLoading(true);
    setTableError("");
    try {
      const [usersRes, rulesRes] = await Promise.all([fetchAccessUsers(), fetchAccessRules()]);
      setUsers(Array.isArray(usersRes) ? usersRes : []);
      setRules(Array.isArray(rulesRes) ? rulesRes : []);
    } catch (err) {
      setTableError(err?.message || "Cannot load employee access list");
    } finally {
      setTableLoading(false);
    }
  };

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const flowItems = await fetchFlowCatalog();
        if (!mounted) return;
        setFlows(flowItems);
      } catch (err) {
        if (mounted) setError(err?.message || "Cannot load flow catalog");
      }
      if (mounted) {
        await loadManagementData();
      }
    };
    void load();
    return () => {
      mounted = false;
    };
  }, []);

  const selectedFlowCount = useMemo(() => selectedFlowKeys.length, [selectedFlowKeys]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const toggleFlow = (flowKey) => {
    setSelectedFlowKeys((prev) =>
      prev.includes(flowKey) ? prev.filter((key) => key !== flowKey) : [...prev, flowKey]
    );
  };

  const selectAllFlows = () => {
    setSelectedFlowKeys(flows.map((flow) => flow.key));
  };

  const clearSelectedFlows = () => {
    setSelectedFlowKeys([]);
  };

  const handleSubmit = async () => {
    if (loading) return;
    setError("");
    setResult(null);

    if (!form.employeeId.trim()) {
      setError("Please fill Employee ID");
      return;
    }
    if (!form.fullName.trim()) {
      setError("Please fill Full Name");
      return;
    }
    if (!form.position.trim()) {
      setError("Please fill Position");
      return;
    }
    if (!form.email.trim()) {
      setError("Please fill E-mail");
      return;
    }
    if (!form.responsibility.trim()) {
      setError("Please fill Responsibility");
      return;
    }
    if (selectedFlowKeys.length === 0) {
      setError("Please select at least one flow");
      return;
    }

    setLoading(true);
    try {
      const payload = await createManualAccessUser({
        employeeId: form.employeeId.trim(),
        fullName: form.fullName.trim(),
        section: form.section.trim(),
        position: form.position.trim(),
        email: form.email.trim(),
        systemRole: form.systemRole,
        responsibility: form.responsibility.trim(),
        flowKeys: selectedFlowKeys,
      });
      setResult(payload);
      setForm(getInitialForm());
      setSelectedFlowKeys([]);
      await loadManagementData();
    } catch (err) {
      setError(err?.message || "Cannot save user profile");
    } finally {
      setLoading(false);
    }
  };

  const getRulesByUser = (userId) => rules.filter((rule) => rule?.userId === userId);

  const openEditModal = (user) => {
    const userRules = getRulesByUser(user.id);
    setEditingUser(user);
    setEditFlowKeys(userRules.map((item) => item.flowKey).filter(Boolean));
    setEditRole(userRules[0]?.systemRole || user.roleInSystem || "requester");
    setEditResponsibility(userRules[0]?.responsibility || "");
    setManageMessage("");
    setManageError("");
  };

  const closeEditModal = () => {
    if (savingEdit) return;
    setEditingUser(null);
    setEditFlowKeys([]);
    setEditRole("requester");
    setEditResponsibility("");
  };

  const toggleEditFlow = (flowKey) => {
    setEditFlowKeys((prev) =>
      prev.includes(flowKey) ? prev.filter((key) => key !== flowKey) : [...prev, flowKey]
    );
  };

  const handleSaveFlowEdit = async () => {
    if (!editingUser || savingEdit) return;
    if (editFlowKeys.length === 0) {
      setManageError("Please keep at least one flow for this user or use Delete action");
      return;
    }
    setSavingEdit(true);
    setManageError("");
    setManageMessage("");
    try {
      const existingRules = getRulesByUser(editingUser.id);

      for (const flowKey of editFlowKeys) {
        await upsertFlowAccessRule({
          flowKey,
          userId: editingUser.id,
          systemRole: editRole,
          responsibility: editResponsibility,
          active: true,
        });
      }

      for (const rule of existingRules) {
        if (!editFlowKeys.includes(rule.flowKey) && rule?.id) {
          await deleteFlowAccessRule(rule.id);
        }
      }

      setManageMessage("Updated flow access successfully");
      await loadManagementData();
      closeEditModal();
    } catch (err) {
      setManageError(err?.message || "Cannot update flow access");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteUser = async (user) => {
    if (deletingUserId) return;
    const confirmed = window.confirm(
      `Delete employee "${user.fullName}"?\nThis will remove all flow access rules and attempt to delete user profile.`
    );
    if (!confirmed) return;

    setDeletingUserId(user.id);
    setManageError("");
    setManageMessage("");
    try {
      const response = await deleteAccessUser(user.id);
      setManageMessage(response?.message || "Employee deleted");
      await loadManagementData();
    } catch (err) {
      setManageError(err?.message || "Cannot delete employee");
    } finally {
      setDeletingUserId(null);
    }
  };

  const filteredUsers = users.filter((user) => {
    const text = `${user.employeeId || ""} ${user.fullName || ""} ${user.department || ""} ${user.email || ""} ${user.position || ""}`
      .toLowerCase()
      .trim();
    return !keyword.trim() || text.includes(keyword.toLowerCase().trim());
  });
  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageStartIndex = (safePage - 1) * PAGE_SIZE;
  const pagedUsers = filteredUsers.slice(pageStartIndex, pageStartIndex + PAGE_SIZE);

  const flowTitleByKey = new Map(flows.map((item) => [item.key, item.title]));

  useEffect(() => {
    setCurrentPage(1);
  }, [keyword]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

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
          Add User Profile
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
            Add User Profile
          </Heading>
          <Text color="gray.600">
            Add or update one user, then assign access to multiple flows in one step.
          </Text>
        </Box>
        <Flex gap={3} wrap="wrap">
          <Button as={RouterLink} to="/admin/flow-access-import" variant="outline" colorScheme="blue">
            กลับหน้า Import User
          </Button>
        </Flex>
      </Flex>

      <Box>
        <VStack spacing={5} align="stretch">
          <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
            <FormControl>
              <FormLabel>Employee ID</FormLabel>
              <Input name="employeeId" value={form.employeeId} onChange={handleChange} />
            </FormControl>
            <FormControl>
              <FormLabel>Full Name</FormLabel>
              <Input name="fullName" value={form.fullName} onChange={handleChange} />
            </FormControl>
            <FormControl>
              <FormLabel>Section</FormLabel>
              <Input name="section" value={form.section} onChange={handleChange} />
            </FormControl>
            <FormControl>
              <FormLabel>Position</FormLabel>
              <Input name="position" value={form.position} onChange={handleChange} />
            </FormControl>
            <FormControl>
              <FormLabel>E-mail</FormLabel>
              <Input name="email" value={form.email} onChange={handleChange} />
            </FormControl>
            <FormControl>
              <FormLabel>Role in System</FormLabel>
              <Select name="systemRole" value={form.systemRole} onChange={handleChange}>
                {SYSTEM_ROLE_OPTIONS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </FormControl>
            <FormControl>
              <FormLabel>Responsibility</FormLabel>
              <Input name="responsibility" value={form.responsibility} onChange={handleChange} />
            </FormControl>
          </SimpleGrid>

          <Box borderWidth="1px" borderColor="gray.200" borderRadius="md" p={4}>
            <Flex justify="space-between" align="center" mb={3} wrap="wrap" gap={2}>
              <Text fontWeight="600">Flow Access ({selectedFlowCount} selected)</Text>
              <Flex gap={2}>
                <Button size="sm" variant="outline" onClick={selectAllFlows}>
                  Select All
                </Button>
                <Button size="sm" variant="outline" onClick={clearSelectedFlows}>
                  Clear
                </Button>
              </Flex>
            </Flex>
            <SimpleGrid columns={{ base: 1, md: 2 }} spacing={2}>
              {flows.map((flow) => (
                <Checkbox
                  key={flow.key}
                  isChecked={selectedFlowKeys.includes(flow.key)}
                  onChange={() => toggleFlow(flow.key)}
                >
                  {flow.title}
                </Checkbox>
              ))}
            </SimpleGrid>
          </Box>

          <Button colorScheme="green" onClick={() => void handleSubmit()} isLoading={loading}>
            Save User Profile
          </Button>

          {error ? (
            <Alert status="error" borderRadius="md">
              <AlertIcon />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          {result ? (
            <Alert status="success" borderRadius="md" alignItems="flex-start">
              <AlertIcon mt={1} />
              <Box>
                <Text fontWeight="bold" mb={1}>
                  บันทึกข้อมูลสำเร็จ
                </Text>
                <Text fontSize="sm">User ID: {result?.user?.id}</Text>
                <Text fontSize="sm">ชื่อ: {result?.user?.fullName}</Text>
                <Text fontSize="sm">Section: {result?.user?.section || "-"}</Text>
                <Text fontSize="sm">Created user: {result?.summary?.createdUser ? "Yes" : "No (Updated)"}</Text>
                <Text fontSize="sm">Rules created: {result?.summary?.createdRules ?? 0}</Text>
                <Text fontSize="sm">Rules updated: {result?.summary?.updatedRules ?? 0}</Text>
              </Box>
            </Alert>
          ) : null}

          {manageMessage ? (
            <Alert status="success" borderRadius="md">
              <AlertIcon />
              <AlertDescription>{manageMessage}</AlertDescription>
            </Alert>
          ) : null}

          {manageError ? (
            <Alert status="error" borderRadius="md">
              <AlertIcon />
              <AlertDescription>{manageError}</AlertDescription>
            </Alert>
          ) : null}
        </VStack>
      </Box>

      <Box mt={8}>
        <Flex justify="space-between" align={{ base: "stretch", md: "center" }} gap={3} mb={4} direction={{ base: "column", md: "row" }}>
          <Heading size="md">Employee Access List</Heading>
          <Input
            placeholder="Search by Employee ID / Name / Section / E-mail"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            maxW="420px"
            bg="white"
          />
        </Flex>

        {tableError ? (
          <Alert status="error" borderRadius="md" mb={4}>
            <AlertIcon />
            <AlertDescription>{tableError}</AlertDescription>
          </Alert>
        ) : null}

        <Box overflowX="auto" borderWidth="1px" borderColor="gray.100" borderRadius="md" bg="white">
          <Table size="md" variant="simple">
            <Thead>
              <Tr bg="gray.50">
                <Th py={4}>Employee ID</Th>
                <Th py={4}>Name</Th>
                <Th py={4}>Section</Th>
                <Th py={4}>Position</Th>
                <Th py={4}>E-mail</Th>
                <Th py={4}>Role</Th>
                <Th py={4}>Flows</Th>
                <Th py={4} textAlign="right">Action</Th>
              </Tr>
            </Thead>
            <Tbody>
              {tableLoading ? (
                <Tr>
                  <Td colSpan={8} py={6}>Loading...</Td>
                </Tr>
              ) : filteredUsers.length === 0 ? (
                <Tr>
                  <Td colSpan={8} py={6}>No employees found</Td>
                </Tr>
              ) : (
                pagedUsers.map((user, index) => {
                  const userRules = getRulesByUser(user.id);
                  const flowLabels = userRules.map((rule) => flowTitleByKey.get(rule.flowKey) || rule.flowKey);
                  return (
                    <Tr key={user.id} bg={index % 2 === 0 ? "white" : "gray.50"} _hover={{ bg: "blue.50" }}>
                      <Td py={4} fontWeight="600" color="gray.700">{user.employeeId || "-"}</Td>
                      <Td py={4} fontWeight="500">{user.fullName || "-"}</Td>
                      <Td py={4}>{user.department || "-"}</Td>
                      <Td py={4}>{user.position || "-"}</Td>
                      <Td py={4} color="gray.700">{user.email || "-"}</Td>
                      <Td py={4}>
                        {user.roleInSystem ? (
                          <Badge colorScheme="purple" borderRadius="full" px={2} py={1}>
                            {user.roleInSystem}
                          </Badge>
                        ) : (
                          "-"
                        )}
                      </Td>
                      <Td py={4} maxW="320px">
                        {flowLabels.length > 0 ? (
                          <Flex wrap="wrap" gap={2}>
                            {flowLabels.slice(0, 2).map((label) => (
                              <Badge key={`${user.id}-${label}`} colorScheme="blue" variant="subtle" px={2} py={1} borderRadius="full">
                                {label}
                              </Badge>
                            ))}
                            {flowLabels.length > 2 ? (
                              <Badge colorScheme="gray" variant="outline" px={2} py={1} borderRadius="full">
                                +{flowLabels.length - 2} more
                              </Badge>
                            ) : null}
                          </Flex>
                        ) : (
                          "-"
                        )}
                      </Td>
                      <Td py={4}>
                        <Flex justify="flex-end" gap={2}>
                          <Button size="xs" colorScheme="blue" variant="outline" onClick={() => openEditModal(user)}>
                            Manage Flows
                          </Button>
                          <Button
                            size="xs"
                            colorScheme="red"
                            variant="outline"
                            onClick={() => void handleDeleteUser(user)}
                            isLoading={deletingUserId === user.id}
                          >
                            Delete
                          </Button>
                        </Flex>
                      </Td>
                    </Tr>
                  );
                })
              )}
            </Tbody>
          </Table>
        </Box>

        <Flex
          mt={4}
          justify="space-between"
          align={{ base: "stretch", md: "center" }}
          direction={{ base: "column", md: "row" }}
          gap={3}
        >
          <Text fontSize="sm" color="gray.600">
            Showing {filteredUsers.length === 0 ? 0 : pageStartIndex + 1}-
            {Math.min(pageStartIndex + PAGE_SIZE, filteredUsers.length)} of {filteredUsers.length}
          </Text>
          <Flex gap={2} align="center">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
              isDisabled={safePage <= 1}
            >
              Previous
            </Button>
            <Text fontSize="sm" minW="84px" textAlign="center">
              Page {safePage} / {totalPages}
            </Text>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
              isDisabled={safePage >= totalPages}
            >
              Next
            </Button>
          </Flex>
        </Flex>
      </Box>

      <Modal isOpen={!!editingUser} onClose={closeEditModal} size="xl">
        <ModalOverlay />
        <ModalContent>
          <ModalHeader>Manage Flow Access</ModalHeader>
          <ModalCloseButton />
          <ModalBody>
            <Text mb={3}>
              {editingUser?.fullName || "-"} ({editingUser?.employeeId || "-"})
            </Text>
            <FormControl mb={3}>
              <FormLabel>Role in System</FormLabel>
              <Select value={editRole} onChange={(event) => setEditRole(event.target.value)}>
                {SYSTEM_ROLE_OPTIONS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </FormControl>
            <FormControl mb={4}>
              <FormLabel>Responsibility</FormLabel>
              <Input value={editResponsibility} onChange={(event) => setEditResponsibility(event.target.value)} />
            </FormControl>
            <Box borderWidth="1px" borderColor="gray.200" borderRadius="md" p={3}>
              <Text fontWeight="600" mb={2}>
                Select Flows
              </Text>
              <SimpleGrid columns={{ base: 1, md: 2 }} spacing={2}>
                {flows.map((flow) => (
                  <Checkbox
                    key={flow.key}
                    isChecked={editFlowKeys.includes(flow.key)}
                    onChange={() => toggleEditFlow(flow.key)}
                  >
                    {flow.title}
                  </Checkbox>
                ))}
              </SimpleGrid>
            </Box>
          </ModalBody>

          <ModalFooter>
            <Button variant="ghost" mr={3} onClick={closeEditModal} isDisabled={savingEdit}>
              Cancel
            </Button>
            <Button colorScheme="blue" onClick={() => void handleSaveFlowEdit()} isLoading={savingEdit}>
              Save
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
      </Box>
    </Box>
  );
}
