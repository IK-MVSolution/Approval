import React from "react";
import {
  Badge,
  Box,
  Button,
  HStack,
  IconButton,
  Input,
  InputGroup,
  InputLeftElement,
  SimpleGrid,
  Stack,
  Table,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tooltip,
  Tr,
  Select,
} from "@chakra-ui/react";
import { DeleteIcon, EditIcon, SearchIcon } from "@chakra-ui/icons";

/**
 * Update tab with filters, actions, and record management.
 */
export default function NozzleUpdateSection({
  CORPORATE_CARD_PROPS,
  SectionHeading,
  UPDATE_STATUS_ORDER,
  actionSummaryLabel,
  filters,
  handleFilterChange,
  operatorName,
  setOperatorName,
  setFilters,
  loadError,
  isLoading,
  filteredRecords,
  formatDisplayDate,
  STATUS_CONFIG,
  getVisibleActionButtons,
  handleActionClick,
  actionLoadingKey,
  canManageNozzleRecords,
  handleEditRecord,
  handleDeleteRecord,
  deletingId,
}) {
  return (
    <Stack spacing={6}>
      <Box className="nozzle-form-shell" {...CORPORATE_CARD_PROPS} p={{ base: 6, md: 8 }}>
        <SectionHeading
          stepLabel="STEP 2 · TRACKING & ACTIONS"
          title="Operational tracking list"
          description="รายการรวมสำหรับสถานะ Ready / Using / Cleaning / Dispose  ในตารางเดียว สามารถกด action ได้จากที่นี่โดยตรง"
        />
        <Box
          className="nozzle-filter-shell"
          borderWidth="1px"
          borderColor="#E2E8F0"
          borderRadius="18px"
          bg="#F8FAFC"
          px={{ base: 4, md: 5 }}
          py={{ base: 4, md: 5 }}
          mb={5}
        >
          <SimpleGrid className="nozzle-filter-grid" columns={{ base: 1, md: 2, xl: 6 }} spacing={4}>
            <Select placeholder="สถานะทั้งหมด" value={filters.status} onChange={handleFilterChange("status")} w="full" minW="0" bg="white">
              {UPDATE_STATUS_ORDER.map((status) => (
                <option key={status} value={status}>
                  {actionSummaryLabel(status)}
                </option>
              ))}
            </Select>
            <Input placeholder="หมายเลขไลน์ (เช่น L#47)" value={filters.line} onChange={handleFilterChange("line")} w="full" minW="0" bg="white" />
            <Input placeholder="Scan / Search Tag No." value={filters.tag} onChange={handleFilterChange("tag")} w="full" minW="0" bg="white" />
            <InputGroup w="full" minW="0">
              <InputLeftElement pointerEvents="none" color="gray.400">
                <SearchIcon />
              </InputLeftElement>
              <Input placeholder="ค้นหา Model / User / Nozzle" value={filters.search} onChange={handleFilterChange("search")} bg="white" />
            </InputGroup>
            <Input
              placeholder="ชื่อผู้ปฏิบัติ (ใช้ตอนกด Action)"
              value={operatorName}
              onChange={(event) => setOperatorName(event.target.value)}
              w="full"
              minW="0"
              bg="white"
            />
            <Button
              variant="solid"
              bg="#1E293B"
              color="white"
              _hover={{ bg: "#0F172A" }}
              onClick={() => setFilters({ status: "", line: "", tag: "", search: "" })}
              whiteSpace="nowrap"
              w="full"
            >
              ล้างตัวกรอง
            </Button>
          </SimpleGrid>
          <Text fontSize="xs" color="#64748B" mt={3}>
            ถ้ามีหลายรายการ ให้ยิง scanner ที่ Tag No. หรือกล่องของ nozzle ในช่อง `Scan / Search Tag No.` เพื่อเรียกรายการขึ้นมาก่อน แล้วค่อยกด `Scan Out`
          </Text>
        </Box>
        {loadError && (
          <Box mb={4} color="red.500" fontWeight="500">
            {loadError}
          </Box>
        )}
        <Box className="nozzle-table-shell" overflowX="auto">
          <Table size="sm" className="nozzle-corporate-table">
            <Thead bg="gray.50">
              <Tr>
                <Th>No</Th>
                <Th>Requester / Request name</Th>
                <Th>Section</Th>
                <Th>Receive date</Th>
                <Th>Withdraw date & Time</Th>
                <Th>Line</Th>
                <Th>Model</Th>
                <Th>Nozzle name / Part no.</Th>
                <Th>Status</Th>
                <Th>Actions</Th>
              </Tr>
            </Thead>
            <Tbody>
              {isLoading ? (
                <Tr>
                  <Td colSpan={10}>
                    <Text textAlign="center" color="gray.500">
                      กำลังโหลดข้อมูล...
                    </Text>
                  </Td>
                </Tr>
              ) : filteredRecords.length > 0 ? (
                filteredRecords.map((record, index) => (
                  <Tr key={record.id} _hover={{ bg: "gray.50" }}>
                    <Td fontWeight="600" color="gray.700">
                      {index + 1}
                    </Td>
                    <Td>{record.requestName || record.userIssue || "-"}</Td>
                    <Td>{record.section || "-"}</Td>
                    <Td>{formatDisplayDate(record.registerDate)}</Td>
                    <Td>{formatDisplayDate(record.issueDate)}</Td>
                    <Td>{record.line || record.nozzleLineNo || "-"}</Td>
                    <Td>{record.model || record.nozzleModel || "-"}</Td>
                    <Td>{record.nozzleName || record.nozzlePartNo || record.tagNo || "-"}</Td>
                    <Td>
                      <Badge
                        bg={STATUS_CONFIG[record.status]?.accent ?? "gray.100"}
                        color={STATUS_CONFIG[record.status]?.color ?? "gray.600"}
                        px={3}
                        py={1}
                        borderRadius="full"
                        textTransform="capitalize"
                      >
                        {record.status}
                      </Badge>
                    </Td>
                    <Td>
                      <Stack spacing={2}>
                        <HStack spacing={2} flexWrap="wrap">
                          {getVisibleActionButtons(record.status).map((btn) => (
                            <Button
                              key={btn.action}
                              size="xs"
                              colorScheme={btn.colorScheme}
                              onClick={() => handleActionClick(record, btn.action)}
                              isLoading={actionLoadingKey === `${record.id}-${btn.action}`}
                            >
                              {btn.label}
                            </Button>
                          ))}
                          {getVisibleActionButtons(record.status).length === 0 && (
                            <Text fontSize="xs" color="gray.400">
                              -
                            </Text>
                          )}
                        </HStack>
                        {canManageNozzleRecords && (
                          <HStack spacing={2}>
                            <Tooltip label="แก้ไข">
                              <IconButton size="sm" aria-label="แก้ไข" icon={<EditIcon />} onClick={() => handleEditRecord(record)} />
                            </Tooltip>
                            <Tooltip label="ลบ">
                              <IconButton
                                size="sm"
                                aria-label="ลบ"
                                icon={<DeleteIcon />}
                                colorScheme="red"
                                onClick={() => handleDeleteRecord(record)}
                                isLoading={deletingId === record.id}
                              />
                            </Tooltip>
                          </HStack>
                        )}
                      </Stack>
                    </Td>
                  </Tr>
                ))
              ) : (
                <Tr>
                  <Td colSpan={10}>
                    <Text textAlign="center" color="gray.500">
                      ยังไม่มีข้อมูลหัวฉีดในระบบ
                    </Text>
                  </Td>
                </Tr>
              )}
            </Tbody>
          </Table>
        </Box>
      </Box>
    </Stack>
  );
}
