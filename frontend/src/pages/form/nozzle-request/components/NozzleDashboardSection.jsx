import React from "react";
import {
  Box,
  Button,
  Flex,
  Heading,
  Input,
  SimpleGrid,
  Stack,
  Table,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tr,
} from "@chakra-ui/react";
import { SearchIcon } from "@chakra-ui/icons";

/**
 * Dashboard mode section for nozzle flow.
 */
export default function NozzleDashboardSection({
  dashboardCards,
  setNozzleTab,
  isLoading,
  stockTotal,
  StockFilterInputs,
  stockFilters,
  updateStockFilter,
  stockRecords,
  dashboardFormatDate,
  dashboardFormatTime,
  summary,
  lifeFilters,
  updateLifeFilter,
  lifecycleRecords,
}) {
  return (
    <Stack spacing={8}>
      <div className="form-grid" style={{ marginBottom: "12px" }}>
        {dashboardCards.map((card) => (
          <div key={card.key} className="form-card">
            <div className="stat-icon">{card.icon}</div>
            <h3>{card.title}</h3>
            <p>{card.description}</p>
            <button className="open-btn" type="button" onClick={() => setNozzleTab(card.key)}>
              {card.cta}
            </button>
          </div>
        ))}
      </div>
      <Box>
        <Heading size="sm" color="#1E293B" mb={4}>Dashboard 1: Deposit / Stock</Heading>
        <Box bg="teal.50" borderWidth="1px" borderColor="teal.200" borderRadius="lg" p={6} textAlign="center" mb={4} maxW="280px">
          <Text fontSize="sm" color="teal.700" fontWeight="600">Stock Total</Text>
          <Text fontSize="3xl" fontWeight="700" color="teal.800">{isLoading ? "-" : stockTotal}</Text>
        </Box>
        <StockFilterInputs stockFilters={stockFilters} onChange={updateStockFilter} />
        <Box overflowX="auto" bg="white" borderRadius="lg" borderWidth="1px" borderColor="gray.200">
          <Table size="sm">
            <Thead bg="gray.50">
              <Tr><Th>Nozzle name</Th><Th>Model</Th><Th>Nozzle Part no.</Th><Th>Qty (pcs)</Th><Th>Requester name</Th><Th>Receive date</Th><Th>Receive time</Th></Tr>
            </Thead>
            <Tbody>
              {isLoading ? (
                <Tr><Td colSpan={7} textAlign="center" py={8}>กำลังโหลด...</Td></Tr>
              ) : stockRecords.length === 0 ? (
                <Tr><Td colSpan={7} textAlign="center" color="gray.500" py={6}>ไม่มีข้อมูล Stock</Td></Tr>
              ) : (
                stockRecords.map((r) => (
                  <Tr key={r.id}>
                    <Td>{r.nozzleName || r.tagNo || "-"}</Td>
                    <Td>{r.model || "-"}</Td>
                    <Td>{r.nozzlePartNo || r.tagNo || "-"}</Td>
                    <Td>{r.qty != null ? r.qty : 1}</Td>
                    <Td>{r.requestName || r.userIssue || "-"}</Td>
                    <Td>{dashboardFormatDate(r.registerDate)}</Td>
                    <Td>{dashboardFormatTime(r.registerDate)}</Td>
                  </Tr>
                ))
              )}
              {!isLoading && stockRecords.length > 0 && (
                <Tr fontWeight="700" bg="gray.50">
                  <Td colSpan={3} textAlign="right">TOTAL</Td>
                  <Td>{stockTotal}</Td>
                  <Td colSpan={3} />
                </Tr>
              )}
            </Tbody>
          </Table>
        </Box>
      </Box>
      <Box>
        <Heading size="sm" color="#1E293B" mb={4}>Dashboard 2: Withdraw / Using / Cleaning / Dispose</Heading>
        <SimpleGrid columns={{ base: 2, md: 4 }} gap={4} mb={4}>
          {["Ready", "Using", "Cleaning", "Dispose"].map((st) => (
            <Box key={st} bg="white" borderWidth="1px" borderColor="gray.200" borderRadius="lg" p={4} textAlign="center">
              <Text fontSize="xs" color="gray.600" fontWeight="600">{st}</Text>
              <Text fontSize="2xl" fontWeight="700" color="#1E293B">{isLoading ? "-" : (summary && summary[st]) ?? 0}</Text>
            </Box>
          ))}
        </SimpleGrid>
        <Flex gap={2} mb={4} flexWrap="wrap" align="center">
          <Input placeholder="Nozzle name" value={lifeFilters.nozzleName} onChange={(e) => updateLifeFilter("nozzleName", e.target.value)} maxW="160px" size="sm" bg="white" />
          <Input placeholder="Model" value={lifeFilters.model} onChange={(e) => updateLifeFilter("model", e.target.value)} maxW="120px" size="sm" bg="white" />
          <Input placeholder="Line no." value={lifeFilters.lineNo} onChange={(e) => updateLifeFilter("lineNo", e.target.value)} maxW="100px" size="sm" bg="white" />
          <Input placeholder="Nozzle no." value={lifeFilters.nozzleNo} onChange={(e) => updateLifeFilter("nozzleNo", e.target.value)} maxW="110px" size="sm" bg="white" />
          <Input placeholder="Withdraw date" value={lifeFilters.withdrawDate} onChange={(e) => updateLifeFilter("withdrawDate", e.target.value)} maxW="130px" size="sm" bg="white" />
          <Input placeholder="Using date" value={lifeFilters.usingDate} onChange={(e) => updateLifeFilter("usingDate", e.target.value)} maxW="120px" size="sm" bg="white" />
          <Input placeholder="Cleaning date" value={lifeFilters.cleaningDate} onChange={(e) => updateLifeFilter("cleaningDate", e.target.value)} maxW="130px" size="sm" bg="white" />
          <Input placeholder="Dispose date" value={lifeFilters.disposeDate} onChange={(e) => updateLifeFilter("disposeDate", e.target.value)} maxW="120px" size="sm" bg="white" />
          <Button size="sm" colorScheme="blue" leftIcon={<SearchIcon />}>Search</Button>
        </Flex>
        <Box overflowX="auto" bg="white" borderRadius="lg" borderWidth="1px" borderColor="gray.200">
          <Table size="sm">
            <Thead bg="gray.50">
              <Tr>
                <Th>Nozzle name</Th><Th>Model</Th><Th>Line no.</Th><Th>Nozzle no.</Th><Th>Qty (pcs)</Th>
                <Th>Adhesive batch no.</Th><Th>Reason</Th><Th>Requester name</Th>
                <Th>Withdraw date</Th><Th>Withdraw time</Th><Th>Using date</Th><Th>Using time</Th>
                <Th>Cleaning date</Th><Th>Cleaning time</Th><Th>Dispose date</Th><Th>Dispose time</Th><Th>Reason (Dispose)</Th>
              </Tr>
            </Thead>
            <Tbody>
              {isLoading ? (
                <Tr><Td colSpan={17} textAlign="center" py={8}>กำลังโหลด...</Td></Tr>
              ) : lifecycleRecords.length === 0 ? (
                <Tr><Td colSpan={17} textAlign="center" color="gray.500" py={6}>ไม่มีข้อมูล Ready / Using / Cleaning / Dispose</Td></Tr>
              ) : (
                lifecycleRecords.map((r) => (
                  <Tr key={r.id}>
                    <Td>{r.nozzleName || r.tagNo || "-"}</Td>
                    <Td>{r.model || r.nozzleModel || "-"}</Td>
                    <Td>{r.line || r.nozzleLineNo || "-"}</Td>
                    <Td>{r.nozzleNumber || r.tagNo || "-"}</Td>
                    <Td>{r.withdrawQty != null ? r.withdrawQty : r.qty != null ? r.qty : 1}</Td>
                    <Td>{r.adhesiveBatchNo || "-"}</Td>
                    <Td>{r.reason || "-"}</Td>
                    <Td>{r.requestName || r.userIssue || "-"}</Td>
                    <Td>{dashboardFormatDate(r.issueDate)}</Td>
                    <Td>{dashboardFormatTime(r.issueDate)}</Td>
                    <Td>{dashboardFormatDate(r.usingDate)}</Td>
                    <Td>{dashboardFormatTime(r.usingDate)}</Td>
                    <Td>{dashboardFormatDate(r.cleaningDate)}</Td>
                    <Td>{dashboardFormatTime(r.cleaningDate)}</Td>
                    <Td>{dashboardFormatDate(r.disposeDate)}</Td>
                    <Td>{dashboardFormatTime(r.disposeDate)}</Td>
                    <Td>{r.disposeReason || "-"}</Td>
                  </Tr>
                ))
              )}
            </Tbody>
          </Table>
        </Box>
      </Box>
    </Stack>
  );
}
