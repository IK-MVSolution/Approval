import React, { useEffect, useMemo, useState } from "react";
import {
  Badge,
  Box,
  Button,
  Flex,
  FormControl,
  FormHelperText,
  FormLabel,
  Grid,
  Heading,
  HStack,
  Input,
  Select,
  Text,
  Textarea,
  useToast,
} from "@chakra-ui/react";
import { http } from "../../../api/http";

const STATUS_OPTIONS = ["Ready", "Using", "Dispose"];
// เตือนเฉพาะ 3 ชั่วโมงสุดท้ายก่อนหมดอายุ
const EXPIRING_HOURS = 3;

const formatNowInputDatetime = () => {
  const now = new Date();
  const pad = (num) => String(num).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(
    now.getHours()
  )}:${pad(now.getMinutes())}`;
};

const ADHESIVE_LIFECYCLE_CONFIG = {
  "Ablestik 2030SC-1.5g": { hours: 24, colorLabel: "Gray" },
  "Ablestik 2030SC-13.5g": { hours: 24, colorLabel: "Gray" },
  "Ablestik 2035SC-1B1-3g": { hours: 24, colorLabel: "Red" },
  "Ablestik 2035SC-1B1-5g": { hours: 24, colorLabel: "Red" },
  "Worldrock 8775HD6-3g": { hours: 48, colorLabel: "Clear" },
  "Worldrock 87756D20S-14g": { hours: 48, colorLabel: "Clear" },
};

const defaultFilters = {
  withdrawDate: "",
  lineNo: "",
  adhesiveType: "",
  status: "Ready",
};

const formatDateTime = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString();
};

const isRecordExpiringSoon = (record) => {
  const raw = record?.expireDatetime || record?.expire_datetime;
  if (!raw) return false;
  const expire = new Date(raw);
  if (Number.isNaN(expire.getTime())) return false;
  const now = new Date();
  const diffMs = expire.getTime() - now.getTime();
  if (diffMs <= 0) return false;
  return diffMs <= EXPIRING_HOURS * 60 * 60 * 1000;
};

const statusColorMap = {
  Ready: "orange",
  Using: "green",
  Dispose: "red",
  Draft: "gray",
};

const AdhesiveLifecycleUpdatePanel = ({ embedded = false }) => {
  const [filters, setFilters] = useState(defaultFilters);
  const [appliedFilters, setAppliedFilters] = useState(defaultFilters);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedRecordId, setSelectedRecordId] = useState("");
  const [actionRemark, setActionRemark] = useState("");
  const [isUpdating, setIsUpdating] = useState(false);
  const toast = useToast();

  const selectedRecord = useMemo(
    () => records.find((record) => String(record.recordId) === String(selectedRecordId)) || null,
    [records, selectedRecordId]
  );
  const statusCounts = useMemo(() => {
    const counts = { Ready: 0, Using: 0, Dispose: 0, Draft: 0 };
    for (const record of records) {
      const status = String(record?.lifecycleStatus || record?.status || "Draft");
      if (!(status in counts)) counts[status] = 0;
      counts[status] += 1;
    }
    return counts;
  }, [records]);

  const selectedLifecycleConfig = useMemo(
    () => (selectedRecord?.adhesiveType ? ADHESIVE_LIFECYCLE_CONFIG[selectedRecord.adhesiveType] || null : null),
    [selectedRecord?.adhesiveType]
  );

  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();

    const loadRecords = async () => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams();
        if (appliedFilters.withdrawDate) {
          params.set("startDate", appliedFilters.withdrawDate);
          params.set("endDate", appliedFilters.withdrawDate);
        }
        if (appliedFilters.lineNo) params.set("line", appliedFilters.lineNo);
        if (appliedFilters.adhesiveType) params.set("adhesiveType", appliedFilters.adhesiveType);
        if (appliedFilters.status) params.set("status", appliedFilters.status);
        params.set("limit", "100");

        const data = await http.get(`/adhesive/records?${params.toString()}`, {
          signal: controller.signal,
        });

        if (!isMounted) return;
        const list = Array.isArray(data) ? data : [];
        setRecords(list);

        if (list.length === 0) {
          setSelectedRecordId("");
          setActionRemark("");
          return;
        }

        setSelectedRecordId((prev) => {
          const stillExists = list.some((record) => String(record.recordId) === String(prev));
          return stillExists ? prev : String(list[0].recordId || "");
        });
      } catch (err) {
        if (controller.signal.aborted) return;
        console.warn("Failed to load adhesive lifecycle queue", err);
        setError("ไม่สามารถโหลดรายการสำหรับอัปเดตสถานะกาวได้");
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadRecords();
    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [appliedFilters]);

  useEffect(() => {
    setActionRemark(selectedRecord?.remark || "");
  }, [selectedRecord?.recordId, selectedRecord?.remark]);

  const handleFilterChange = (event) => {
    const { name, value } = event.target;
    setFilters((prev) => ({ ...prev, [name]: value }));
  };

  const handleApply = () => {
    setAppliedFilters(filters);
  };

  const handleReset = () => {
    setFilters(defaultFilters);
    setAppliedFilters(defaultFilters);
  };

  const handleSelectRecord = (record) => {
    setSelectedRecordId(String(record.recordId || ""));
  };

  const runLifecycleAction = async (stepKey) => {
    if (!selectedRecord?.recordId) {
      toast({
        title: "ยังไม่ได้เลือกรายการ",
        description: "กรุณาเลือกรายการจากตารางก่อนกดปุ่มอัปเดตสถานะ",
        status: "warning",
        duration: 2500,
        isClosable: true,
      });
      return;
    }

    const currentStatus = String(selectedRecord.lifecycleStatus || selectedRecord.status || "");
    if (stepKey === "using" && currentStatus !== "Ready") {
      toast({
        title: "สถานะไม่ถูกต้อง",
        description: "กด Using ได้เฉพาะรายการที่สถานะ Ready เท่านั้น",
        status: "warning",
        duration: 2500,
        isClosable: true,
      });
      return;
    }
    if (stepKey === "dispose" && currentStatus !== "Using") {
      toast({
        title: "สถานะไม่ถูกต้อง",
        description: "กด Dispose ได้เฉพาะรายการที่สถานะ Using เท่านั้น",
        status: "warning",
        duration: 2500,
        isClosable: true,
      });
      return;
    }

    if (stepKey === "dispose") {
      const confirmed = window.confirm(`Dispose record ${selectedRecord.recordId}?`);
      if (!confirmed) return;
    }

    setIsUpdating(true);
    try {
      const basePayload = {
        recordId: selectedRecord.recordId,
        ...(actionRemark !== (selectedRecord.remark || "") ? { remark: actionRemark } : {}),
      };
      const nowStamp = formatNowInputDatetime();
      const payload =
        stepKey === "using"
          ? { ...basePayload, useDatetime: nowStamp }
          : stepKey === "dispose"
          ? { ...basePayload, disposeDatetime: nowStamp }
          : basePayload;
      const path = `/adhesive/records/by-record-id/${encodeURIComponent(selectedRecord.recordId)}/${stepKey}`;
      const updated = await http.patch(path, payload);

      toast({
        title: "อัปเดตสถานะสำเร็จ",
        description:
          stepKey === "using"
            ? `บันทึก ${selectedRecord.recordId} เป็น Status = Using แล้ว`
            : `บันทึก ${selectedRecord.recordId} เป็น Status = Dispose แล้ว`,
        status: "success",
        duration: 2500,
        isClosable: true,
      });

      setRecords((prev) =>
        prev.map((record) =>
          String(record.recordId) === String(selectedRecord.recordId) ? { ...record, ...(updated || {}) } : record
        )
      );
      setSelectedRecordId(String(updated?.recordId || selectedRecord.recordId));
      setAppliedFilters((prev) => ({ ...prev }));
    } catch (err) {
      const description =
        err?.response?.data?.error || err?.message || "Unable to update adhesive lifecycle status.";
      toast({
        title: "Update failed",
        description,
        status: "error",
        duration: 3000,
        isClosable: true,
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const containerProps = embedded
    ? { bg: "transparent", minH: "auto", py: 0 }
    : { bg: "#FAFBFC", minH: "100vh", py: 10 };

  return (
    <Box {...containerProps} fontFamily="Poppins, sans-serif">
      <Box
        w={embedded ? "100%" : undefined}
        bg={embedded ? "transparent" : "white"}
        maxW={embedded ? "none" : "1100px"}
        mx="auto"
        p={embedded ? 0 : { base: 5, md: 8 }}
        mt={embedded ? 4 : 10}
        borderRadius={embedded ? "none" : "2xl"}
        boxShadow={embedded ? "none" : "0 10px 25px rgba(0,0,0,0.05)"}
        sx={{
          "& .chakra-form__label": {
            color: "#334155",
            fontWeight: 600,
            fontSize: embedded ? "xs" : "sm",
            letterSpacing: embedded ? "0.02em" : "normal",
            mb: 1.5,
          },
          "& .chakra-form__helper-text": {
            color: "#64748B",
            fontSize: "12px",
          },
          "& .chakra-input, & .chakra-select, & .chakra-textarea": {
            bg: "white",
            borderColor: "#CBD5E1",
            borderRadius: "10px",
          },
          "& .chakra-input, & .chakra-select": {
            h: "44px",
          },
          "& .chakra-textarea": {
            minH: "110px",
          },
          "& .chakra-button": {
            fontWeight: 600,
            letterSpacing: "0.01em",
          },
        }}
      >
        <Box pb={5} borderBottom={embedded ? "1px solid" : undefined} borderColor={embedded ? "gray.200" : undefined}>
          <Text
            fontSize="11px"
            textTransform="uppercase"
            letterSpacing="0.08em"
            color="#007A53"
            fontWeight="700"
            mb={1}
          >
            Using / Dispose Queue
          </Text>
          <Flex
            justify="space-between"
            align={{ base: "flex-start", lg: "center" }}
            direction={{ base: "column", lg: "row" }}
            gap={3}
          >
            <Box>
              <Heading size="lg" color="#1E293B">
                Update Adhesive Lifecycle
              </Heading>
              <Text mt={2} color="gray.600" fontSize="sm">
                ค้นหารายการที่เบิกแล้ว (Ready/Using) แล้ว stamp เวลาใช้งานหรือทิ้งกาวจาก queue เดียว
              </Text>
            </Box>
            <HStack spacing={2} flexWrap="wrap">
              <Badge bg="orange.50" color="orange.700" borderRadius="md" px={3} py={1}>
                Ready {statusCounts.Ready || 0}
              </Badge>
              <Badge bg="green.50" color="green.700" borderRadius="md" px={3} py={1}>
                Using {statusCounts.Using || 0}
              </Badge>
              <Badge bg="red.50" color="red.700" borderRadius="md" px={3} py={1}>
                Dispose {statusCounts.Dispose || 0}
              </Badge>
            </HStack>
          </Flex>
        </Box>

        <Text mt={6} mb={2} fontSize="11px" fontWeight="700" color="gray.500" textTransform="uppercase" letterSpacing="0.08em">
          Filters
        </Text>
        <Grid mt={0} templateColumns={{ base: "1fr", md: "repeat(4, 1fr)" }} gap={4}>
          <FormControl>
            <FormLabel>Withdraw Date</FormLabel>
            <Input
              type="date"
              name="withdrawDate"
              value={filters.withdrawDate}
              onChange={handleFilterChange}
              borderRadius="lg"
            />
          </FormControl>
          <FormControl>
            <FormLabel>Line Number</FormLabel>
            <Input
              name="lineNo"
              value={filters.lineNo}
              onChange={handleFilterChange}
              borderRadius="lg"
              placeholder="e.g. L1"
            />
          </FormControl>
          <FormControl>
            <FormLabel>Adhesive Type</FormLabel>
            <Input
              name="adhesiveType"
              value={filters.adhesiveType}
              onChange={handleFilterChange}
              borderRadius="lg"
              placeholder="Filter by adhesive type"
            />
          </FormControl>
          <FormControl>
            <FormLabel>Status</FormLabel>
            <Select
              name="status"
              value={filters.status}
              onChange={handleFilterChange}
              borderRadius="lg"
            >
              {STATUS_OPTIONS.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </Select>
            <FormHelperText>เริ่มค้นหาจาก Ready ก่อน แล้วค่อย stamp เป็น Using</FormHelperText>
          </FormControl>
        </Grid>

        <HStack mt={4} spacing={3} flexWrap="wrap" align="center">
          <Button
            bg="#1D4ED8"
            color="white"
            borderRadius={embedded ? "md" : "full"}
            onClick={handleApply}
          >
            Apply Filter
          </Button>
          <Button variant="outline" borderRadius={embedded ? "md" : "full"} onClick={handleReset}>
            Reset
          </Button>
          <Button
            variant="ghost"
            borderRadius={embedded ? "md" : "full"}
            onClick={() => setAppliedFilters((prev) => ({ ...prev }))}
          >
            Refresh
          </Button>
          <Badge bg="gray.100" color="gray.700" px={3} py={1} borderRadius={embedded ? "md" : "full"}>
            {loading ? "Loading..." : `${records.length} record(s)`}
          </Badge>
        </HStack>

        {error ? (
          <Box mt={4} p={3} borderRadius={embedded ? "md" : "lg"} bg="red.50" color="red.600" fontSize="sm">
            {error}
          </Box>
        ) : null}

        <Text
          mt={6}
          mb={2}
          fontSize="11px"
          fontWeight="700"
          color="gray.500"
          textTransform="uppercase"
          letterSpacing="0.08em"
        >
          Queue List
        </Text>
        <Box mt={0} border="1px solid #E2E8F0" borderRadius={embedded ? "md" : "xl"} overflow="hidden" bg="white">
          <Box overflowX="auto" overflowY="auto" maxH={embedded ? "52vh" : "60vh"}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 900 }}>
              <thead>
                <tr style={{ background: "#F8FAFC" }}>
                  {[
                    "Select",
                    "Status",
                    "Record ID",
                    "Issue Time",
                    "Line",
                    "Adhesive",
                    "Batch",
                    "Qty",
                    "Reason",
                    "Requester",
                    "Expire",
                  ].map((label) => (
                    <th
                      key={label}
                      style={{
                        textAlign: "left",
                        padding: "10px 12px",
                        borderBottom: "1px solid #E2E8F0",
                        color: "#475569",
                        fontSize: "12px",
                        whiteSpace: "nowrap",
                        position: "sticky",
                        top: 0,
                        zIndex: 2,
                        background: "#F8FAFC",
                      }}
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {records.length === 0 ? (
                  <tr>
                    <td colSpan={11} style={{ padding: 16, textAlign: "center", color: "#64748B" }}>
                      {loading ? "Loading records..." : "No records match the selected filter"}
                    </td>
                  </tr>
                ) : (
                  records.map((record, index) => {
                    const recordId = String(record.recordId || "");
                    const isSelected = recordId === String(selectedRecordId);
                    const status = record.lifecycleStatus || record.status || "Draft";
                    const expiringSoon = isRecordExpiringSoon(record);
                    const baseBg = index % 2 === 0 ? "white" : "#FAFBFC";
                    const rowBg = isSelected ? "#EFF6FF" : expiringSoon ? "#FEF2F2" : baseBg;
                    return (
                      <tr key={recordId} style={{ background: rowBg }}>
                        <td style={{ padding: "10px 12px", borderBottom: "1px solid #F1F5F9" }}>
                          <Button
                            size="xs"
                            borderRadius={embedded ? "md" : "full"}
                            variant={isSelected ? "solid" : "outline"}
                            bg={isSelected ? "#1D4ED8" : "white"}
                            color={isSelected ? "white" : "gray.700"}
                            onClick={() => handleSelectRecord(record)}
                          >
                            {isSelected ? "Selected" : "Select"}
                          </Button>
                        </td>
                        <td style={{ padding: "10px 12px", borderBottom: "1px solid #F1F5F9", whiteSpace: "nowrap" }}>
                          <Badge colorScheme={statusColorMap[status] || "gray"}>{status}</Badge>
                          {expiringSoon && (
                            <Badge ml={2} colorScheme="red" variant="solid">
                              หมดอายุใน {EXPIRING_HOURS} ชม.
                            </Badge>
                          )}
                        </td>
                        <td style={{ padding: "10px 12px", borderBottom: "1px solid #F1F5F9", whiteSpace: "nowrap" }}>
                          {record.recordId || "-"}
                        </td>
                        <td style={{ padding: "10px 12px", borderBottom: "1px solid #F1F5F9", whiteSpace: "nowrap" }}>
                          {formatDateTime(record.issueDatetime)}
                        </td>
                        <td style={{ padding: "10px 12px", borderBottom: "1px solid #F1F5F9" }}>{record.lineNo || "-"}</td>
                        <td style={{ padding: "10px 12px", borderBottom: "1px solid #F1F5F9" }}>{record.adhesiveType || "-"}</td>
                        <td style={{ padding: "10px 12px", borderBottom: "1px solid #F1F5F9" }}>{record.batchNo || "-"}</td>
                        <td style={{ padding: "10px 12px", borderBottom: "1px solid #F1F5F9" }}>{record.withdrawQty ?? "-"}</td>
                        <td style={{ padding: "10px 12px", borderBottom: "1px solid #F1F5F9" }}>{record.reason || "-"}</td>
                        <td style={{ padding: "10px 12px", borderBottom: "1px solid #F1F5F9" }}>{record.operatorName || "-"}</td>
                        <td style={{ padding: "10px 12px", borderBottom: "1px solid #F1F5F9", whiteSpace: "nowrap" }}>
                          {formatDateTime(record.expireDatetime || record.expire_datetime)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </Box>
        </Box>

        <Box
          mt={6}
          p={embedded ? 0 : 5}
          pt={embedded ? 6 : undefined}
          border={embedded ? "none" : "1px solid #E2E8F0"}
          borderTop={embedded ? "1px solid" : undefined}
          borderColor={embedded ? "gray.200" : undefined}
          borderRadius={embedded ? "none" : "xl"}
          bg={embedded ? "transparent" : "#FAFBFC"}
        >
          <Flex justify="space-between" align={{ base: "flex-start", md: "center" }} direction={{ base: "column", md: "row" }} gap={3}>
            <Box>
              <Heading size="sm" color="#1E293B">
                Selected Record Action
              </Heading>
              <Text mt={1} fontSize="sm" color="gray.600">
                {selectedRecord
                  ? `Record ${selectedRecord.recordId} | Status: ${
                      selectedRecord.lifecycleStatus || selectedRecord.status || "Draft"
                    }`
                  : "Select a record from the table first"}
              </Text>
              {selectedRecord && selectedLifecycleConfig && (
                <Text mt={1} fontSize="xs" color="gray.500">
                  Spec L: {selectedLifecycleConfig.hours} hr · Color: {selectedLifecycleConfig.colorLabel}
                </Text>
              )}
            </Box>
            {selectedRecord ? (
              <HStack spacing={2} flexWrap="wrap">
                <Button
                  size="sm"
                  bg="#007A53"
                  color="white"
                  borderRadius={embedded ? "md" : "full"}
                  isLoading={isUpdating}
                  onClick={() => runLifecycleAction("using")}
                  isDisabled={String(selectedRecord.lifecycleStatus || selectedRecord.status || "") !== "Ready"}
                >
                  Stamp Using
                </Button>
                <Button
                  size="sm"
                  bg="#B42318"
                  color="white"
                  borderRadius={embedded ? "md" : "full"}
                  isLoading={isUpdating}
                  onClick={() => runLifecycleAction("dispose")}
                  isDisabled={String(selectedRecord.lifecycleStatus || selectedRecord.status || "") !== "Using"}
                >
                  Stamp Dispose
                </Button>
              </HStack>
            ) : null}
          </Flex>

          {selectedRecord ? (
            <Grid mt={4} templateColumns={{ base: "1fr", md: "repeat(2, 1fr)" }} gap={4}>
              <FormControl>
                <FormLabel>Remark (optional)</FormLabel>
                <Textarea
                  value={actionRemark}
                  onChange={(event) => setActionRemark(event.target.value)}
                  borderRadius="lg"
                  placeholder="Remark before stamping status (optional)"
                />
              </FormControl>
              <Box>
                <Text fontSize="sm" color="gray.700" fontWeight="600" mb={2}>
                  Nozzle QR (from withdraw)
                </Text>
                <Text fontSize="sm" color="gray.600">QR: {selectedRecord.nozzleQrCode || selectedRecord.nozzleQrRaw || "-"}</Text>
                <Text fontSize="sm" color="gray.600">Model: {selectedRecord.nozzleModel || "-"}</Text>
                <Text fontSize="sm" color="gray.600">Line: {selectedRecord.nozzleLineNo || "-"}</Text>
                <Text fontSize="sm" color="gray.600">Nozzle no.: {selectedRecord.nozzleNumber || "-"}</Text>
                <Text fontSize="sm" color="gray.600">Shank no.: {selectedRecord.shankNumber || "-"}</Text>
                <Text fontSize="sm" color="gray.600" mt={2}>
                  Use time: {formatDateTime(selectedRecord.useDatetime)} | Dispose time: {formatDateTime(selectedRecord.disposeDatetime)}
                </Text>
              </Box>
            </Grid>
          ) : null}
        </Box>
      </Box>
    </Box>
  );
};

export default AdhesiveLifecycleUpdatePanel;
