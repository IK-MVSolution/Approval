import React from "react";
import {
  Box,
  Button,
  Flex,
  FormControl,
  FormLabel,
  Grid,
  HStack,
  Input,
  Select,
  Stack,
  Table,
  Tbody,
  Td,
  Text,
  Textarea,
  Th,
  Thead,
  Tr,
} from "@chakra-ui/react";

/**
 * Withdraw tab with stock selection and withdraw form.
 */
export default function NozzleWithdrawSection({
  CORP_CARD_PROPS,
  SectionHeading,
  StockFilterInputs,
  stockFilters,
  updateStockFilter,
  isLoading,
  stockTotal,
  stockRecords,
  dashboardFormatDate,
  dashboardFormatTime,
  openWithdrawFormForRecord,
  withdrawTarget,
  resetWithdrawSelection,
  withdrawForm,
  updateWithdrawFormField,
  onWithdrawQrChange,
  onWithdrawQrClear,
  reasonOptions,
  handleWithdrawSubmit,
  actionLoadingKey,
}) {
  return (
    <Stack spacing={6}>
      <Box className="nozzle-form-shell" {...CORP_CARD_PROPS} p={{ base: 6, md: 8 }}>
        <SectionHeading
          stepLabel="STEP 1 · SELECT STOCK"
          title="Choose nozzle from stock"
          description="เลือกหัวฉีดที่อยู่ในสถานะ Stock ก่อนเปิด Withdraw form"
          aside={
            <Box borderWidth="1px" borderColor="#D7E0EA" borderRadius="16px" px={4} py={3} bg="#F8FAFC" minW={{ base: "100%", lg: "220px" }}>
              <Text fontSize="xs" fontWeight="700" color="#64748B" letterSpacing="0.08em">
                STOCK TOTAL
              </Text>
              <Text fontSize="2xl" fontWeight="700" color="#0F172A">
                {isLoading ? "-" : stockTotal}
              </Text>
              <Text fontSize="xs" color="#94A3B8">Nozzles available for withdraw</Text>
            </Box>
          }
        />
        <StockFilterInputs stockFilters={stockFilters} onChange={updateStockFilter} className="nozzle-filter-bar" />
        <Box className="nozzle-table-shell" overflowX="auto">
          <Table size="sm" className="nozzle-corporate-table">
            <Thead bg="gray.50">
              <Tr><Th>Nozzle name</Th><Th>Model</Th><Th>Nozzle Part no.</Th><Th>Qty (pcs)</Th><Th>Requester name</Th><Th>Receive date</Th><Th>Receive time</Th><Th>Action</Th></Tr>
            </Thead>
            <Tbody>
              {isLoading ? (
                <Tr><Td colSpan={8} textAlign="center" py={8}>กำลังโหลด...</Td></Tr>
              ) : stockRecords.length === 0 ? (
                <Tr><Td colSpan={8} textAlign="center" color="gray.500" py={6}>ไม่มีข้อมูล Stock</Td></Tr>
              ) : (
                stockRecords.map((r) => (
                  <Tr key={`withdraw-stock-${r.id}`}>
                    <Td>{r.nozzleName || r.tagNo || "-"}</Td>
                    <Td>{r.model || "-"}</Td>
                    <Td>{r.nozzlePartNo || r.tagNo || "-"}</Td>
                    <Td>{r.qty != null ? r.qty : 1}</Td>
                    <Td>{r.requestName || r.userIssue || "-"}</Td>
                    <Td>{dashboardFormatDate(r.registerDate)}</Td>
                    <Td>{dashboardFormatTime(r.registerDate)}</Td>
                    <Td>
                      <Button size="xs" colorScheme="orange" onClick={() => openWithdrawFormForRecord(r)}>
                        Select
                      </Button>
                    </Td>
                  </Tr>
                ))
              )}
            </Tbody>
          </Table>
        </Box>
      </Box>

      <Box className="nozzle-form-shell" {...CORP_CARD_PROPS} p={{ base: 6, md: 8 }}>
        <SectionHeading
          stepLabel="STEP 2 · WITHDRAW"
          title="Withdraw form"
          description={withdrawTarget ? "ตรวจสอบข้อมูลหัวฉีดที่เลือก แล้วกรอกข้อมูลให้ครบก่อน Submit" : "เลือกหัวฉีดจากตารางด้านบนก่อนกรอก Withdraw form"}
        />
        {withdrawTarget ? (
          <Stack spacing={4}>
            <Flex justify="space-between" align={{ base: "flex-start", md: "center" }} gap={3} flexWrap="wrap">
              <Text fontSize="sm" color="gray.600">
                Nozzle: {withdrawTarget.nozzleName || withdrawTarget.tagNo || withdrawTarget.nozzlePartNo || "-"}
              </Text>
              <Button size="sm" variant="ghost" onClick={resetWithdrawSelection}>Change nozzle</Button>
            </Flex>
            <FormControl isRequired>
              <FormLabel>Withdraw date & Time</FormLabel>
              <Input type="datetime-local" value={withdrawForm.issueDate} onChange={(e) => updateWithdrawFormField("issueDate", e.target.value)} />
            </FormControl>
            <FormControl isRequired>
              <FormLabel>Requester ID</FormLabel>
              <Input value={withdrawForm.requesterId} onChange={(e) => updateWithdrawFormField("requesterId", e.target.value)} placeholder="รหัสพนักงาน" />
            </FormControl>
            <FormControl isRequired>
              <FormLabel>Request name</FormLabel>
              <Input value={withdrawForm.requestName} onChange={(e) => updateWithdrawFormField("requestName", e.target.value)} placeholder="ชื่อผู้ขอ" />
            </FormControl>
            <FormControl isRequired>
              <FormLabel>Withdraw Qty (numbers only)</FormLabel>
              <Input type="number" min={1} value={withdrawForm.withdrawQty} onChange={(e) => updateWithdrawFormField("withdrawQty", e.target.value)} />
            </FormControl>
            <FormControl isRequired>
              <FormLabel>Scan Nozzle QR code</FormLabel>
              <Box position="relative">
                <Textarea
                  value={withdrawForm.nozzleQrRaw}
                  rows={2}
                  resize="none"
                  fontFamily="mono"
                  fontSize="sm"
                  bg="gray.50"
                  borderRadius="lg"
                  onChange={(e) => onWithdrawQrChange(e.target.value || "")}
                  placeholder="ยิง QR จากป้ายหัวฉีดลงช่องนี้ (scanner สามารถส่งได้หลายบรรทัดเหมือนใน Excel)"
                />
                {(withdrawForm.nozzleModel || withdrawForm.nozzleLineNo || withdrawForm.nozzleNumber || withdrawForm.shankNumber) && (
                  <Button
                    size="xs"
                    variant="ghost"
                    colorScheme="red"
                    position="absolute"
                    top="4px"
                    right="4px"
                    onClick={onWithdrawQrClear}
                  >
                    ล้าง
                  </Button>
                )}
              </Box>
              <Text fontSize="xs" color="gray.500" mt={1}>
                ตัวอย่างป้าย: Model, Nozzle Type (DSA GND), Nozzle No., Shank No., Date, Line No. — สแกน QR ที่ป้ายให้ครบ
              </Text>
              {(withdrawForm.nozzleModel || withdrawForm.nozzleLineNo || withdrawForm.nozzleNumber || withdrawForm.shankNumber) && (
                <Grid templateColumns={{ base: "1fr", md: "repeat(2, 1fr)" }} gap={3} mt={3}>
                  <FormControl><FormLabel fontSize="xs" color="gray.600" mb={1}>Model (จาก QR)</FormLabel><Input value={withdrawForm.nozzleModel || ""} isReadOnly bg="gray.50" /></FormControl>
                  <FormControl><FormLabel fontSize="xs" color="gray.600" mb={1}>Line no. (จาก QR)</FormLabel><Input value={withdrawForm.nozzleLineNo || ""} isReadOnly bg="gray.50" /></FormControl>
                  <FormControl><FormLabel fontSize="xs" color="gray.600" mb={1}>Nozzle no. (จาก QR)</FormLabel><Input value={withdrawForm.nozzleNumber || ""} isReadOnly bg="gray.50" /></FormControl>
                  <FormControl><FormLabel fontSize="xs" color="gray.600" mb={1}>Shank no. (จาก QR)</FormLabel><Input value={withdrawForm.shankNumber || ""} isReadOnly bg="gray.50" /></FormControl>
                </Grid>
              )}
            </FormControl>
            <FormControl>
              <FormLabel>Scan Adhesive QR code (Batch no.)</FormLabel>
              <Input value={withdrawForm.adhesiveBatchNo} onChange={(e) => updateWithdrawFormField("adhesiveBatchNo", e.target.value)} placeholder="Batch no." />
            </FormControl>
            <FormControl isRequired>
              <FormLabel>Reason</FormLabel>
              <Select value={withdrawForm.reason} onChange={(e) => updateWithdrawFormField("reason", e.target.value)} placeholder="เลือก Reason">
                {reasonOptions.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </Select>
            </FormControl>
            <Flex justify="flex-end">
              <Button colorScheme="teal" onClick={handleWithdrawSubmit} isLoading={withdrawTarget ? actionLoadingKey === `${withdrawTarget.id}-withdraw` : false}>
                Submit
              </Button>
            </Flex>
          </Stack>
        ) : (
          <Box className="nozzle-empty-state" borderWidth="1px" borderStyle="dashed" borderColor="#CBD5E1" borderRadius="18px" bg="#F8FAFC" px={6} py={8} textAlign="center">
            <Text fontSize="md" fontWeight="600" color="#334155">ยังไม่ได้เลือกหัวฉีดสำหรับ Withdraw</Text>
            <Text fontSize="sm" color="#64748B" mt={2}>เลือก nozzle จากตาราง Stock ด้านบนก่อน แล้วระบบจะเปิดฟอร์มให้กรอกข้อมูลต่อทันที</Text>
          </Box>
        )}
      </Box>
    </Stack>
  );
}
