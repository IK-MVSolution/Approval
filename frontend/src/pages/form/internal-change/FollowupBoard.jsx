import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Badge,
  Box,
  Button,
  Flex,
  FormControl,
  FormLabel,
  Heading,
  HStack,
  Icon,
  IconButton,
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
import { FiCheck, FiFilter, FiPlus, FiRefreshCw } from "react-icons/fi";
import { internalChangeApi } from "../../../api/internalChange";
import uploadApi from "../../../api/uploads";

const FOLLOWUP_STATUSES = ["pending", "in_progress", "completed", "overdue"];
const FOLLOWUP_STAGES = [
  { value: "respond", label: "Awaiting response" },
  { value: "qa_review", label: "QA review" },
  { value: "cqe_chief_review", label: "CQE/DEV Chief" },
  { value: "cqe_manager_review", label: "CQE/DEV Manager" },
  { value: "completed", label: "Completed" },
];

const FollowupBoard = () => {
  const toast = useToast();
  const [followups, setFollowups] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState("pending");
  const [filterResponsible, setFilterResponsible] = useState("");
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState({ status: "pending", comment: "", dueDate: "", result: "", stage: "respond" });
  const [creating, setCreating] = useState(false);
  const [newFollowup, setNewFollowup] = useState({
    docNo: "",
    itemType: "monitoring",
    responsible: "",
    dueDate: "",
    comment: "",
    description: "",
  });
  const [newEvidence, setNewEvidence] = useState(null);
  const editModal = useDisclosure();
  const createModal = useDisclosure();

  const handleEvidenceUpload = async (event) => {
    const file = event?.target?.files?.[0];
    if (!file) return;
    try {
      const { filePath, fileName, fileType } = await uploadApi.uploadFile(file, {
        maxWidth: 1600,
        maxHeight: 1600,
      });
      setNewEvidence({
        evidenceFileName: fileName || file.name,
        evidenceFileType: fileType || file.type || "application/octet-stream",
        evidenceFilePath: filePath,
      });
      toast({
        title: "เอกสารถูกแนบเรียบร้อย",
        status: "success",
      });
    } catch (error) {
      toast({
        title: "ไม่สามารถแนบไฟล์ได้",
        description: error?.message ?? "ลองใหม่อีกครั้ง",
        status: "error",
      });
    } finally {
      if (event?.target) {
        event.target.value = "";
      }
    }
  };

  const downloadEvidence = (item) => {
    if (!item?.followup?.evidenceFilePath) {
      toast({ title: "ไม่พบไฟล์แนบ", status: "info" });
      return;
    }
    const link = document.createElement("a");
    link.href = item.followup.evidenceFilePath;
    link.download = item.followup.evidenceFileName || "followup_evidence";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [followupRes, requestRes] = await Promise.all([
        internalChangeApi.queryFollowups({
          status: filterStatus || undefined,
          responsible: filterResponsible || undefined,
        }),
        internalChangeApi.list({ includeHidden: true }),
      ]);
      setFollowups(followupRes.items || []);
      setRequests(requestRes.items || []);
    } catch (error) {
      toast({
        title: "Unable to load follow-ups",
        description: error?.message ?? "Please try again.",
        status: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [filterStatus, filterResponsible, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const closeEditModal = () => {
    editModal.onClose();
    setNewEvidence(null);
  };

  const openEditModal = (item) => {
    setSelected(item);
    setForm({
      status: item.followup.status || "pending",
      comment: item.followup.comment || "",
      dueDate: item.followup.dueDate || "",
      result: item.followup.result || "",
      stage: item.followup.stage || "respond",
    });
    setNewEvidence(null);
    editModal.onOpen();
  };

  const handleUpdate = async () => {
    if (!selected) return;
    try {
      await internalChangeApi.updateFollowup(selected.followup.id, {
        status: form.status,
        comment: form.comment,
        dueDate: form.dueDate,
        result: form.result,
        stage: form.stage,
        ...(newEvidence || {}),
      });
      toast({ title: "Follow-up updated", status: "success" });
      closeEditModal();
      setNewEvidence(null);
      loadData();
    } catch (error) {
      toast({
        title: "Unable to update follow-up",
        description: error?.message ?? "Please try again.",
        status: "error",
      });
    }
  };

  const createFollowup = async () => {
    if (!newFollowup.docNo) {
      toast({ title: "Please select a document", status: "warning" });
      return;
    }
    const request = requests.find((item) => item.docNo === newFollowup.docNo);
    if (!request) {
      toast({ title: "Document not found", status: "warning" });
      return;
    }
    setCreating(true);
    try {
      await internalChangeApi.createFollowup(request.id, {
        itemType: newFollowup.itemType,
        responsible: newFollowup.responsible,
        dueDate: newFollowup.dueDate,
        comment: newFollowup.comment,
        description: newFollowup.description,
      });
      toast({ title: "Follow-up created", status: "success" });
      createModal.onClose();
      setNewFollowup({
        docNo: "",
        itemType: "monitoring",
        responsible: "",
        dueDate: "",
        comment: "",
        description: "",
      });
      loadData();
    } catch (error) {
      toast({
        title: "Unable to create follow-up",
        description: error?.message ?? "Please try again.",
        status: "error",
      });
    } finally {
      setCreating(false);
    }
  };

  const responsibleOptions = useMemo(() => {
    const set = new Set();
    followups.forEach((item) => {
      if (item.followup.responsible) {
        set.add(item.followup.responsible);
      }
    });
    return Array.from(set);
  }, [followups]);

  return (
    <Box maxW="1200px" mx="auto" py={10} px={6}>
      <Flex align={{ base: "stretch", md: "center" }} direction={{ base: "column", md: "row" }} mb={6}>
        <Box mb={{ base: 4, md: 0 }}>
          <Heading size="lg" color="nhk.blue">
            Follow-up Board
          </Heading>
          <Text color="gray.600">
            Manage monitoring requests, customer responses, and implementation results after approvals.
          </Text>
        </Box>
        <Flex gap={3} ml={{ md: "auto" }} direction={{ base: "column", md: "row" }}>
          <Button leftIcon={<Icon as={FiRefreshCw} />} variant="outline" onClick={loadData}>
            Refresh
          </Button>
          <Button leftIcon={<Icon as={FiPlus} />} colorScheme="red" onClick={createModal.onOpen}>
            Add Follow-up
          </Button>
        </Flex>
      </Flex>

      <SimpleGrid columns={{ base: 1, md: 3 }} spacing={4} mb={4}>
        <FormControl>
          <FormLabel>Filter by status</FormLabel>
          <Select
            value={filterStatus}
            onChange={(event) => setFilterStatus(event.target.value)}
            icon={<FiFilter />}
          >
            <option value="">All</option>
            {FOLLOWUP_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </Select>
        </FormControl>
        <FormControl>
          <FormLabel>Responsible (email)</FormLabel>
          <Select
            placeholder="All"
            value={filterResponsible}
            onChange={(event) => setFilterResponsible(event.target.value)}
          >
            {responsibleOptions.map((email) => (
              <option key={email} value={email}>
                {email}
              </option>
            ))}
          </Select>
        </FormControl>
        <FormControl>
          <FormLabel>&nbsp;</FormLabel>
          <Button width="full" variant="outline" onClick={() => setFilterResponsible("")}>
            Clear filters
          </Button>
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
                <Th>Document</Th>
                <Th>Type</Th>
                <Th>Stage</Th>
                <Th>Responsible</Th>
                <Th>Due Date</Th>
                <Th>Status</Th>
                <Th>Comment</Th>
                <Th>Evidence</Th>
                <Th textAlign="center">Actions</Th>
              </Tr>
            </Thead>
            <Tbody>
              {followups.map((item) => (
                <Tr key={item.followup.id}>
                  <Td fontWeight="semibold">{item.changeRequest.docNo || "-"}</Td>
                  <Td textTransform="capitalize">{item.followup.itemType}</Td>
                  <Td>{renderStageBadge(item.followup.stage)}</Td>
                  <Td>{item.followup.responsible || "-"}</Td>
                  <Td>{renderDueBadge(item.followup.dueDate)}</Td>
                  <Td>
                    <Badge
                      colorScheme={
                        item.followup.status === "completed"
                          ? "green"
                          : item.followup.status === "overdue"
                            ? "red"
                            : "orange"
                      }
                    >
                      {item.followup.status}
                    </Badge>
                  </Td>
                  <Td maxW="240px">
                    <Text noOfLines={2} fontSize="sm">
                      {item.followup.comment || "-"}
                    </Text>
                  </Td>
                  <Td>
                    {item.followup.evidenceFileName ? (
                      <Button size="xs" variant="outline" onClick={() => downloadEvidence(item)}>
                        ดาวน์โหลด
                      </Button>
                    ) : (
                      <Text fontSize="xs" color="gray.400">
                        ไม่มีไฟล์
                      </Text>
                    )}
                  </Td>
                  <Td textAlign="center">
                    <IconButton
                      size="sm"
                      colorScheme="blue"
                      variant="outline"
                      icon={<FiCheck />}
                      aria-label="Update follow-up"
                      onClick={() => openEditModal(item)}
                    />
                  </Td>
                </Tr>
              ))}
              {followups.length === 0 && (
                <Tr>
                  <Td colSpan={9} textAlign="center" color="gray.500" py={8}>
                    No follow-up items found.
                  </Td>
                </Tr>
              )}
            </Tbody>
          </Table>
        </Box>
      )}

      <Modal isOpen={editModal.isOpen} onClose={closeEditModal} size="lg" isCentered>
        <ModalOverlay />
        <ModalContent>
          <ModalHeader>Update follow-up</ModalHeader>
          <ModalCloseButton />
          <ModalBody>
            <SimpleGrid columns={{ base: 1, md: 3 }} spacing={4}>
              <FormControl>
                <FormLabel>Status</FormLabel>
                <Select
                  value={form.status}
                  onChange={(event) => setForm((prev) => ({ ...prev, status: event.target.value }))}
                >
                  {FOLLOWUP_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </Select>
              </FormControl>
              <FormControl>
                <FormLabel>Stage</FormLabel>
                <Select
                  value={form.stage}
                  onChange={(event) => setForm((prev) => ({ ...prev, stage: event.target.value }))}
                >
                  {FOLLOWUP_STAGES.map((stage) => (
                    <option key={stage.value} value={stage.value}>
                      {stage.label}
                    </option>
                  ))}
                </Select>
              </FormControl>
              <FormControl>
                <FormLabel>Due date</FormLabel>
                <Input
                  type="date"
                  value={form.dueDate || ""}
                  onChange={(event) => setForm((prev) => ({ ...prev, dueDate: event.target.value }))}
                />
              </FormControl>
            </SimpleGrid>
            <FormControl mt={4}>
              <FormLabel>Result</FormLabel>
              <Textarea
                rows={3}
                value={form.result || ""}
                onChange={(event) => setForm((prev) => ({ ...prev, result: event.target.value }))}
              />
            </FormControl>
            <FormControl mt={4}>
              <FormLabel>Comment / Remark</FormLabel>
              <Textarea
                rows={3}
                value={form.comment || ""}
                onChange={(event) => setForm((prev) => ({ ...prev, comment: event.target.value }))}
              />
            </FormControl>
            <Stack mt={4} spacing={3}>
              <FormControl>
                <FormLabel>Evidence file</FormLabel>
                <Input type="file" onChange={handleEvidenceUpload} />
              </FormControl>
              {(selected?.followup?.evidenceFileName || newEvidence?.evidenceFileName) && (
                <HStack justify="space-between" border="1px dashed" borderColor="gray.200" borderRadius="10px" p={3}>
                  <Box>
                    <Text fontWeight="medium">
                      {newEvidence?.evidenceFileName || selected.followup.evidenceFileName}
                    </Text>
                    <Text fontSize="xs" color="gray.500">
                      {newEvidence ? "ไฟล์ใหม่ (ยังไม่บันทึก)" : "ไฟล์เดิม"}
                    </Text>
                  </Box>
                  {!newEvidence && (
                    <Button size="sm" variant="outline" onClick={() => downloadEvidence(selected)}>
                      ดาวน์โหลด
                    </Button>
                  )}
                </HStack>
              )}
            </Stack>
          </ModalBody>
          <ModalFooter>
            <Button variant="ghost" mr={3} onClick={closeEditModal}>
              Cancel
            </Button>
            <Button colorScheme="red" onClick={handleUpdate}>
              Save changes
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>

      <Modal isOpen={createModal.isOpen} onClose={createModal.onClose} size="lg" isCentered>
        <ModalOverlay />
        <ModalContent>
          <ModalHeader>Create follow-up</ModalHeader>
          <ModalCloseButton />
          <ModalBody>
            <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
              <FormControl isRequired>
                <FormLabel>Document</FormLabel>
                <Select
                  placeholder="Select document"
                  value={newFollowup.docNo}
                  onChange={(event) => setNewFollowup((prev) => ({ ...prev, docNo: event.target.value }))}
                >
                  {requests.map((doc) => (
                    <option key={doc.id} value={doc.docNo}>
                      {doc.docNo} — {doc.requesterName}
                    </option>
                  ))}
                </Select>
              </FormControl>
              <FormControl>
                <FormLabel>Type</FormLabel>
                <Select
                  value={newFollowup.itemType}
                  onChange={(event) =>
                    setNewFollowup((prev) => ({ ...prev, itemType: event.target.value }))
                  }
                >
                  <option value="monitoring">Monitoring</option>
                  <option value="implementation_result">Implementation result</option>
                  <option value="customer_feedback">Customer feedback</option>
                </Select>
              </FormControl>
              <FormControl>
                <FormLabel>Responsible (email)</FormLabel>
                <Input
                  value={newFollowup.responsible}
                  onChange={(event) =>
                    setNewFollowup((prev) => ({ ...prev, responsible: event.target.value }))
                  }
                />
              </FormControl>
              <FormControl>
                <FormLabel>Due date</FormLabel>
                <Input
                  type="date"
                  value={newFollowup.dueDate}
                  onChange={(event) =>
                    setNewFollowup((prev) => ({ ...prev, dueDate: event.target.value }))
                  }
                />
              </FormControl>
            </SimpleGrid>
            <FormControl mt={4}>
              <FormLabel>Description</FormLabel>
              <Textarea
                rows={3}
                value={newFollowup.description}
                onChange={(event) =>
                  setNewFollowup((prev) => ({ ...prev, description: event.target.value }))
                }
              />
            </FormControl>
            <FormControl mt={4}>
              <FormLabel>Initial comment</FormLabel>
              <Textarea
                rows={3}
                value={newFollowup.comment}
                onChange={(event) =>
                  setNewFollowup((prev) => ({ ...prev, comment: event.target.value }))
                }
              />
            </FormControl>
          </ModalBody>
          <ModalFooter>
            <Button variant="ghost" mr={3} onClick={createModal.onClose}>
              Cancel
            </Button>
            <Button colorScheme="red" onClick={createFollowup} isLoading={creating}>
              Create follow-up
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </Box>
  );
};

export default FollowupBoard;

const STAGE_COLOR = {
  respond: "gray",
  qa_review: "blue",
  cqe_chief_review: "purple",
  cqe_manager_review: "pink",
  completed: "green",
};

const renderStageBadge = (stage) => {
  const label = FOLLOWUP_STAGES.find((item) => item.value === stage)?.label || "Not set";
  return (
    <Badge colorScheme={STAGE_COLOR[stage] || "gray"} variant="subtle">
      {label}
    </Badge>
  );
};

const renderDueBadge = (dueDate) => {
  if (!dueDate) {
    return (
      <Text fontSize="sm" color="gray.400">
        N/A
      </Text>
    );
  }
  const today = new Date().setHours(0, 0, 0, 0);
  const due = new Date(dueDate).setHours(0, 0, 0, 0);
  let color = "green";
  if (due < today) {
    color = "red";
  } else if (due - today <= 3 * 24 * 60 * 60 * 1000) {
    color = "orange";
  }
  return (
    <Stack spacing={0}>
      <Badge colorScheme={color}>{dueDate}</Badge>
      <Text fontSize="xs" color="gray.500">
        {color === "red" ? "เกินกำหนด" : color === "orange" ? "ใกล้กำหนด" : "ปกติ"}
      </Text>
    </Stack>
  );
};
