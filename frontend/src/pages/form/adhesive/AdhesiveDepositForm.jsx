import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Box,
  Button,
  Flex,
  FormControl,
  FormHelperText,
  FormLabel,
  Grid,
  Heading,
  HStack,
  Image,
  Input,
  Text,
  Textarea,
  useToast,
} from "@chakra-ui/react";
import { motion } from "framer-motion";
import { http } from "../../../api/http";
import { clearAuthSession, getAuthItem, getAuthToken } from "../../../utils/authStorage";
import { parseAdhesiveScan } from "./adhesiveScanParser";

const MotionBox = motion(Box);

const RequiredMark = () => (
  <Text as="span" color="red.500" ml={1}>
    *
  </Text>
);

const ADHESIVE_OPTIONS = [
  "Ablestik 2030SC-1.5g",
  "Ablestik 2030SC-13.5g",
  "Ablestik 2035SC-1B1-3g",
  "Ablestik 2035SC-1B1-5g",
  "Worldrock 8775HD6-3g",
  "Worldrock 87756D20S-14g",
];
const ADHESIVE_CC_BY_TYPE = Object.freeze({
  "Ablestik 2030SC-1.5g": "Gray",
  "Ablestik 2030SC-13.5g": "Gray",
  "Ablestik 2035SC-1B1-3g": "Red",
  "Ablestik 2035SC-1B1-5g": "Red",
  "Worldrock 8775HD6-3g": "Clear",
  "Worldrock 87756D20S-14g": "Clear",
});
const getAdhesiveCcByType = (adhesiveType = "") => ADHESIVE_CC_BY_TYPE[String(adhesiveType || "").trim()] || "";

const FREEZER_OPTIONS = [1, 2, 3, 4];
const AUTO_SCAN_IDLE_MS = 150;
const AUTO_SCAN_BURST_WINDOW_MS = 700;
const AUTO_SCAN_MIN_LENGTH = 8;
const RECENT_SCAN_GUARD_MS = 800;

const normalizeOptionValue = (value) => String(value ?? "").trim();

const uniqueOptionValues = (values) => {
  const seen = new Set();
  return values
    .map((item) => normalizeOptionValue(item))
    .filter((item) => {
      if (!item) return false;
      const key = item.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
};

const compareFreezerValues = (left, right) => {
  const a = normalizeOptionValue(left);
  const b = normalizeOptionValue(right);
  const aIsNumeric = /^\d+$/.test(a);
  const bIsNumeric = /^\d+$/.test(b);

  if (aIsNumeric && bIsNumeric) return Number(a) - Number(b);
  if (aIsNumeric) return -1;
  if (bIsNumeric) return 1;
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
};

const sortFreezerOptionValues = (values) => uniqueOptionValues(values).sort(compareFreezerValues);

const getMasterOptionValues = (payload, key) => {
  const items = Array.isArray(payload?.[key]) ? payload[key] : [];
  return uniqueOptionValues(items.map((item) => item?.value ?? item));
};

const formatNowInputDatetime = () => {
  const now = new Date();
  const pad = (num) => String(num).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(
    now.getHours()
  )}:${pad(now.getMinutes())}`;
};

const normalizeDateInputValue = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  const pad = (num) => String(num).padStart(2, "0");
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
};

const toEndOfDayDatetimeValue = (value) => {
  const dateOnly = normalizeDateInputValue(value);
  if (!dateOnly) return "";
  return `${dateOnly}T23:59`;
};

const getInitialFormState = () => ({
  recordId: "",
  operatorId: "",
  operatorName: "",
  freezerNo: "",
  adhesiveType: "",
  batchNo: "",
  adhesiveCc: "",
  viscosity: "",
  qty: "",
  receivedDatetime: formatNowInputDatetime(),
  expireDatetime: "",
  scanRawText: "",
  barcode: "",
  remark: "",
});

const generateRecordId = () => {
  const now = new Date();
  const datePart = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
    now.getDate()
  ).padStart(2, "0")}`;
  const timePart = `${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(
    2,
    "0"
  )}${String(now.getSeconds()).padStart(2, "0")}`;
  const suffix =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 6).toUpperCase()
      : Math.random().toString(36).slice(2, 8).toUpperCase();
  return `ADH-IN-${datePart}-${timePart}-${suffix}`;
};

const AdhesiveDepositForm = ({ embedded = false }) => {
  const scanInputRef = useRef(null);
  const scanParseTimerRef = useRef(null);
  const scanBurstStartedAtRef = useRef(0);
  const lastParsedScanRef = useRef({ value: "", at: 0 });
  const [formData, setFormData] = useState(() => {
    const initial = getInitialFormState();
    initial.recordId = generateRecordId();
    return initial;
  });
  const [masterFreezerOptions, setMasterFreezerOptions] = useState(() =>
    FREEZER_OPTIONS.map((value) => String(value))
  );
  const [masterAdhesiveOptions, setMasterAdhesiveOptions] = useState(() => [...ADHESIVE_OPTIONS]);
  const [masterOptionsReady, setMasterOptionsReady] = useState(false);
  const [isMasterOptionsSyncing, setIsMasterOptionsSyncing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const toast = useToast();
  const hasAdminRole = (getAuthItem("role") || "").trim().toLowerCase() === "admin";
  const hasAuthToken = Boolean(getAuthToken());
  const canManageMasterOptions = hasAdminRole && hasAuthToken;

  const freezerOptions = masterOptionsReady
    ? sortFreezerOptionValues(masterFreezerOptions)
    : sortFreezerOptionValues([...FREEZER_OPTIONS.map((item) => String(item))]);
  const adhesiveOptions = masterOptionsReady
    ? uniqueOptionValues(masterAdhesiveOptions)
    : uniqueOptionValues([...ADHESIVE_OPTIONS]);

  const handleChange = (event) => {
    const { name, value, dataset } = event.target;
    const fieldName = dataset.field || name;
    setFormData((prev) => ({
      ...prev,
      [fieldName]: value,
      ...(fieldName === "adhesiveType" ? { adhesiveCc: getAdhesiveCcByType(value) } : {}),
    }));
  };

  const clearPendingScanParse = useCallback(() => {
    if (scanParseTimerRef.current) {
      clearTimeout(scanParseTimerRef.current);
      scanParseTimerRef.current = null;
    }
  }, []);

  const wasRecentlyParsed = useCallback((rawValue) => {
    const raw = String(rawValue || "").trim();
    if (!raw) return false;
    const last = lastParsedScanRef.current;
    return last.value === raw && Date.now() - last.at < RECENT_SCAN_GUARD_MS;
  }, []);

  const focusScanInput = () => {
    if (!scanInputRef.current) return;
    try {
      scanInputRef.current.focus();
      scanInputRef.current.select?.();
    } catch {
      // ignore focus issues
    }
  };

  const refreshMasterOptions = useCallback(async (options = {}) => {
    const { silent = false } = options;
    try {
      const payload = await http.get("/adhesive/master-options");
      const freezerValues = getMasterOptionValues(payload, "freezerNo");
      const adhesiveValues = getMasterOptionValues(payload, "adhesiveType");

      setMasterFreezerOptions(freezerValues);
      setMasterAdhesiveOptions(adhesiveValues);
      setMasterOptionsReady(true);
      return true;
    } catch (error) {
      if (!silent) {
        toast({
          title: "โหลดรายการตัวเลือกไม่สำเร็จ",
          description:
            error?.response?.data?.error ||
            "ใช้รายการตั้งต้นชั่วคราว (ยังไม่ sync กับฐานข้อมูล) กรุณาตรวจสอบ backend/migration",
          status: "warning",
          duration: 3500,
          isClosable: true,
        });
      }
      return false;
    }
  }, [toast]);

  useEffect(() => {
    void refreshMasterOptions({ silent: true });
  }, [refreshMasterOptions]);

  useEffect(() => () => clearPendingScanParse(), [clearPendingScanParse]);

  const createMasterOption = async (optionType, value, options = {}) => {
    const { silent = false } = options;
    if (!canManageMasterOptions) {
      if (!silent) {
        toast({
          title: hasAdminRole ? "กรุณาเข้าสู่ระบบใหม่" : "ไม่มีสิทธิ์",
          description: hasAdminRole
            ? "Session ของ Admin ไม่พร้อมใช้งานแล้ว กรุณา login ใหม่ก่อนเพิ่มรายการกลาง"
            : "เฉพาะ Admin เท่านั้นที่เพิ่มรายการกลางได้",
          status: "error",
          duration: 2400,
          isClosable: true,
        });
      }
      return false;
    }
    const normalized = normalizeOptionValue(value);
    if (!normalized) {
      if (!silent) {
        toast({
          title: "ยังไม่มีค่า",
          description: "กรุณากรอกค่าก่อนเพิ่มเข้ารายการ",
          status: "warning",
          duration: 2200,
          isClosable: true,
        });
      }
      return false;
    }
    if (optionType === "freezerNo" && !/^\d+$/.test(normalized)) {
      if (!silent) {
        toast({
          title: "รูปแบบ Freezer ไม่ถูกต้อง",
          description: "Freezer no. ต้องเป็นตัวเลข เช่น 1, 2, 5",
          status: "warning",
          duration: 2400,
          isClosable: true,
        });
      }
      return false;
    }
    try {
      setIsMasterOptionsSyncing(true);
      const result = await http.post("/adhesive/master-options", {
        type: optionType,
        value: normalized,
      });
      await refreshMasterOptions({ silent: true });

      if (!silent) {
        const created = Boolean(result?.created);
        toast({
          title: created ? "เพิ่มรายการสำเร็จ" : "มีรายการนี้แล้ว",
          description:
            optionType === "freezerNo"
              ? `รายการ Freezer no. ${normalized} พร้อมใช้งานทุกเครื่องแล้ว`
              : "รายการ Adhesive type พร้อมใช้งานทุกเครื่องแล้ว",
          status: created ? "success" : "info",
          duration: 2400,
          isClosable: true,
        });
      }
      return true;
    } catch (error) {
      if (!silent) {
        const isUnauthorized = Number(error?.response?.status) === 401;
        if (isUnauthorized) {
          clearAuthSession();
        }
        toast({
          title: "เพิ่มรายการไม่สำเร็จ",
          description: isUnauthorized
            ? "Session หมดอายุหรือไม่ถูกต้อง กรุณา login ใหม่ก่อนเพิ่มรายการกลาง"
            : error?.response?.data?.error || "ไม่สามารถบันทึกรายการลงฐานข้อมูลได้",
          status: "error",
          duration: 2800,
          isClosable: true,
        });
      }
      return false;
    } finally {
      setIsMasterOptionsSyncing(false);
    }
  };

  const addCustomFreezerOption = (value, options = {}) => createMasterOption("freezerNo", value, options);

  const addCustomAdhesiveOption = (value, options = {}) =>
    createMasterOption("adhesiveType", value, options);

  const removeMasterOption = async (optionType, value) => {
    if (!canManageMasterOptions) {
      toast({
        title: hasAdminRole ? "กรุณาเข้าสู่ระบบใหม่" : "ไม่มีสิทธิ์",
        description: hasAdminRole
          ? "Session ของ Admin ไม่พร้อมใช้งานแล้ว กรุณา login ใหม่ก่อนลบรายการกลาง"
          : "เฉพาะ Admin เท่านั้นที่ลบรายการกลางได้",
        status: "error",
        duration: 2400,
        isClosable: true,
      });
      return false;
    }
    const normalized = normalizeOptionValue(value);
    if (!normalized) {
      toast({
        title: "ยังไม่มีค่า",
        description: "กรุณาเลือกหรือพิมพ์รายการที่ต้องการลบก่อน",
        status: "warning",
        duration: 2200,
        isClosable: true,
      });
      return false;
    }

    try {
      setIsMasterOptionsSyncing(true);
      const query = `type=${encodeURIComponent(optionType)}&value=${encodeURIComponent(normalized)}`;
      await http.delete(`/adhesive/master-options?${query}`);
      await refreshMasterOptions({ silent: true });
      setFormData((prev) => {
        if (optionType === "freezerNo" && normalizeOptionValue(prev.freezerNo) === normalized) {
          return { ...prev, freezerNo: "" };
        }
        if (optionType === "adhesiveType" && normalizeOptionValue(prev.adhesiveType) === normalized) {
          return { ...prev, adhesiveType: "", adhesiveCc: "" };
        }
        return prev;
      });
      toast({
        title: "ลบรายการสำเร็จ",
        description:
          optionType === "freezerNo"
            ? `ลบ Freezer no. ${normalized} ออกจากรายการกลางแล้ว`
            : "ลบ Adhesive type ออกจากรายการกลางแล้ว",
        status: "success",
        duration: 2400,
        isClosable: true,
      });
      return true;
    } catch (error) {
      const isUnauthorized = Number(error?.response?.status) === 401;
      if (isUnauthorized) {
        clearAuthSession();
      }
      toast({
        title: "ลบรายการไม่สำเร็จ",
        description: isUnauthorized
          ? "Session หมดอายุหรือไม่ถูกต้อง กรุณา login ใหม่ก่อนลบรายการกลาง"
          : error?.response?.data?.error ||
            "ไม่พบรายการในฐานข้อมูล หรือ backend ยังไม่รองรับ master options",
        status: "error",
        duration: 3000,
        isClosable: true,
      });
      return false;
    } finally {
      setIsMasterOptionsSyncing(false);
    }
  };

  const removeCustomFreezerOption = (value) => removeMasterOption("freezerNo", value);
  const removeCustomAdhesiveOption = (value) => removeMasterOption("adhesiveType", value);

  const applyScanParse = (rawInput, options = {}) => {
    const { triggeredByScanner = false, suppressEmptyToast = false } = options;
    const raw = String(rawInput || "").trim();
    const result = parseAdhesiveScan(raw, { currentAdhesiveType: formData.adhesiveType });

    if (!raw) {
      if (suppressEmptyToast) return false;
      toast({
        title: "ไม่มีข้อมูลสำหรับ parse",
        description: "กรุณาวางข้อความจากเครื่องสแกน (Raw scan text) หรือ Barcode ก่อน",
        status: "warning",
        duration: 2500,
        isClosable: true,
      });
      return false;
    }

    if (!result.ok) {
      toast({
        title: "Parse ไม่สำเร็จ",
        description: "ระบบยังอ่านข้อมูลไม่ได้ กรุณากรอกข้อมูลเองหรือส่ง raw text จริงมาปรับ parser",
        status: "warning",
        duration: 3000,
        isClosable: true,
      });
      return false;
    }

    lastParsedScanRef.current = { value: raw, at: Date.now() };
    setFormData((prev) => {
      const nextAdhesiveType = result.fields.adhesiveType || prev.adhesiveType;
      return {
        ...prev,
        adhesiveType: nextAdhesiveType,
        adhesiveCc: getAdhesiveCcByType(nextAdhesiveType) || prev.adhesiveCc,
        batchNo: result.fields.batchNo || prev.batchNo,
        expireDatetime: result.fields.expireDatetime
          ? normalizeDateInputValue(result.fields.expireDatetime)
          : prev.expireDatetime,
        qty: result.fields.qty || prev.qty,
        barcode: prev.barcode || raw,
        ...(triggeredByScanner ? { scanRawText: "" } : {}),
      };
    });

    toast({
      title: "Parse scan สำเร็จ",
      description: `Profile: ${result.profile} | Filled: ${result.matchedFields.join(", ")}`,
      status: "success",
      duration: 2800,
      isClosable: true,
    });

    if (triggeredByScanner) {
      setTimeout(() => focusScanInput(), 0);
    }
    return true;
  };

  const handleScanInputChange = (event) => {
    const value = event.target.value;
    const trimmed = String(value || "").trim();
    const previousTrimmed = String(formData.scanRawText || "").trim();

    setFormData((prev) => ({ ...prev, scanRawText: value }));
    clearPendingScanParse();

    if (!trimmed) {
      scanBurstStartedAtRef.current = 0;
      return;
    }

    if (!previousTrimmed) {
      scanBurstStartedAtRef.current = Date.now();
    }

    if (trimmed.length < AUTO_SCAN_MIN_LENGTH) return;

    scanParseTimerRef.current = setTimeout(() => {
      scanParseTimerRef.current = null;
      const elapsed = scanBurstStartedAtRef.current ? Date.now() - scanBurstStartedAtRef.current : 0;
      const looksLikeScannerBurst =
        elapsed <= AUTO_SCAN_BURST_WINDOW_MS || trimmed.length >= 18 || /[,\n\r-]/.test(trimmed);

      if (!looksLikeScannerBurst || wasRecentlyParsed(trimmed)) return;
      applyScanParse(trimmed, {
        triggeredByScanner: true,
        suppressEmptyToast: true,
      });
    }, AUTO_SCAN_IDLE_MS);
  };

  const handleLiveScanKeyDown = (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    clearPendingScanParse();
    const raw = String(formData.scanRawText || "").trim();
    if (!raw) return;
    if (wasRecentlyParsed(raw)) {
      setFormData((prev) => ({ ...prev, scanRawText: "" }));
      setTimeout(() => focusScanInput(), 0);
      return;
    }
    applyScanParse(raw, { triggeredByScanner: true });
  };

  const handleSubmit = async () => {
    if (isSubmitting) return;

    const requiredFields = [
      { key: "receivedDatetime", label: "Receive Date" },
      { key: "operatorId", label: "Requester ID" },
      { key: "operatorName", label: "Requester name" },
      { key: "freezerNo", label: "Freezer" },
      { key: "adhesiveType", label: "Adhesive Type" },
      { key: "batchNo", label: "Batch No." },
      { key: "qty", label: "Deposit Qty" },
      { key: "expireDatetime", label: "Expire Date" },
    ];

    const missingField = requiredFields.find((item) => {
      const value = formData[item.key];
      return value === null || value === undefined || String(value).trim() === "";
    });

    if (missingField) {
      toast({
        title: "กรอกข้อมูลไม่ครบ",
        description: `โปรดระบุ ${missingField.label} ก่อนบันทึกฟอร์ม`,
        status: "warning",
        duration: 2500,
        isClosable: true,
      });
      return;
    }

    const qtyNumber = Number(formData.qty);
    if (Number.isNaN(qtyNumber) || qtyNumber <= 0) {
      toast({
        title: "จำนวนที่ฝากไม่ถูกต้อง",
        description: "กรุณากรอกจำนวนที่ฝากเป็นตัวเลขมากกว่า 0",
        status: "warning",
        duration: 2500,
        isClosable: true,
      });
      return;
    }

    const parseDateTime = (value) => {
      if (!value) return null;
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? null : parsed;
    };

    const expireDate = parseDateTime(toEndOfDayDatetimeValue(formData.expireDatetime));
    const receivedDate = parseDateTime(formData.receivedDatetime);
    if (!expireDate) {
      toast({
        title: "รูปแบบวันที่ไม่ถูกต้อง",
        description: "โปรดตรวจสอบค่า Expire Date อีกครั้ง",
        status: "error",
        duration: 2500,
        isClosable: true,
      });
      return;
    }
    if (!receivedDate) {
      toast({
        title: "รูปแบบเวลาไม่ถูกต้อง",
        description: "โปรดตรวจสอบค่า Receive Date (System Date) อีกครั้ง",
        status: "error",
        duration: 2500,
        isClosable: true,
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        recordId: formData.recordId,
        operatorId: formData.operatorId,
        operatorName: formData.operatorName,
        freezerNo: Number(formData.freezerNo),
        adhesiveType: formData.adhesiveType,
        batchNo: formData.batchNo,
        adhesiveCc: formData.adhesiveCc,
        viscosity: formData.viscosity,
        qty: qtyNumber,
        receivedDatetime: formData.receivedDatetime || formatNowInputDatetime(),
        expireDatetime: toEndOfDayDatetimeValue(formData.expireDatetime),
        barcode: formData.barcode,
        remark: formData.remark,
      };

      await http.post("/adhesive/deposits", payload);

      // Keep master options in DB in sync after successful save (shared across machines).
      if (canManageMasterOptions) {
        await addCustomFreezerOption(formData.freezerNo, { silent: true });
        await addCustomAdhesiveOption(formData.adhesiveType, { silent: true });
      }

      toast({
        title: "บันทึกสำเร็จ",
        description: "บันทึกการฝากกาวเข้าตู้เย็นเรียบร้อยแล้ว",
        status: "success",
        duration: 2500,
        isClosable: true,
      });

      const reset = getInitialFormState();
      reset.recordId = generateRecordId();
      setFormData(reset);
    } catch (error) {
      const description =
        error?.response?.data?.error ||
        error?.message ||
        "Unable to save adhesive deposit record. Please try again.";
      toast({
        title: "Save failed",
        description,
        status: "error",
        duration: 3000,
        isClosable: true,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const containerProps = embedded
    ? { bg: "transparent", minH: "auto", py: 0 }
    : { bg: "#FAFBFC", minH: "100vh", py: 10 };

  return (
    <Box {...containerProps} fontFamily="Poppins, sans-serif">
      {!embedded && (
        <Flex
          align="center"
          justify="space-between"
          px={10}
          py={3}
          bg="white"
          boxShadow="0 4px 10px rgba(0,0,0,0.06)"
          borderBottom="3px solid #1D4ED8"
        >
          <Image src="/nhk_logo.png" alt="NHK Logo" h="50px" />
          <Heading color="#1E293B" fontWeight="600" fontSize="xl">
            Adhesive Deposit Form (Freezer)
          </Heading>
          <Box w="50px" />
        </Flex>
      )}

      <MotionBox
        w={embedded ? "100%" : undefined}
        bg={embedded ? "transparent" : "white"}
        maxW={embedded ? "none" : "950px"}
        mx="auto"
        p={embedded ? 0 : 10}
        mt={embedded ? 4 : 10}
        borderRadius={embedded ? "none" : "2xl"}
        boxShadow={embedded ? "none" : "0 10px 25px rgba(0,0,0,0.05)"}
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition="0.6s ease-out"
        _hover={embedded ? undefined : { boxShadow: "0 12px 35px rgba(0,0,0,0.08)" }}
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
          "& .chakra-input, & .chakra-textarea": {
            bg: "white",
            borderColor: "#CBD5E1",
            borderRadius: "10px",
          },
          "& .chakra-input": {
            h: "44px",
          },
          "& .chakra-input[readonly], & .chakra-input[aria-readonly='true']": {
            bg: "#F8FAFC",
          },
          "& .chakra-textarea": {
            minH: "120px",
          },
          "& .chakra-button": {
            fontWeight: 600,
            letterSpacing: "0.01em",
          },
        }}
      >
        {embedded && (
          <Box mb={6} pb={5} borderBottom="1px solid" borderColor="gray.200">
            <Text
              fontSize="11px"
              textTransform="uppercase"
              letterSpacing="0.08em"
              color="blue.700"
              fontWeight="700"
              mb={1}
            >
              Deposit
            </Text>
            <Heading size="lg" color="#1E293B">
              Deposit Form
            </Heading>
            <Text mt={2} fontSize="sm" color="gray.600">
              รับกาวเข้าสต๊อก, สแกนข้อมูลฉลาก, และบันทึกเข้าตู้เย็นให้พร้อมใช้งานในไลน์ผลิต
            </Text>
          </Box>
        )}

        <FormControl mb={6}>
          <FormLabel color="#1D4ED8" fontWeight="600">
            Scan Here (Auto Fill)
          </FormLabel>
          <Input
            ref={scanInputRef}
            name="scanRawText"
            value={formData.scanRawText}
            onChange={handleScanInputChange}
            onKeyDown={handleLiveScanKeyDown}
            borderRadius="lg"
            placeholder="Click here, scan code, then wait for auto fill"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
          />
          <FormHelperText>
            ยิงสแกนแล้วระบบจะเติมข้อมูลอัตโนมัติทันทีเมื่อสแกนจบ โดยไม่ต้องกด Enter และยังสแกน 2 ครั้งติดกันได้ (ภายใน 1–2 วินาที): ครั้งที่ 1 กล่อง/ฉลาก, ครั้งที่ 2 QR รอบหลอด → ระบบจะรวมข้อมูลลงฟิลด์ (เช่น Batch no.) ให้อัตโนมัติ
          </FormHelperText>
        </FormControl>

        <Text
          mb={3}
          fontSize="11px"
          fontWeight="700"
          color="gray.500"
          textTransform="uppercase"
          letterSpacing="0.08em"
        >
          Requester & Storage
        </Text>
        <Grid templateColumns={{ base: "1fr", md: "repeat(2, 1fr)" }} gap={6}>
          <FormControl>
            <FormLabel>Freezer no. <RequiredMark /></FormLabel>
            <Input
              list="adhesive-freezer-options"
              name="adhesiveFreezerNoInput"
              data-field="freezerNo"
              value={formData.freezerNo}
              onChange={handleChange}
              borderRadius="lg"
              placeholder="Select or type freezer no."
              inputMode="numeric"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
            />
            <datalist id="adhesive-freezer-options">
              {freezerOptions.map((freezer) => (
                <option key={freezer} value={String(freezer)}>
                  {`Freezer ${freezer}`}
                </option>
              ))}
            </datalist>
            <HStack mt={2} spacing={2} align="start" flexWrap="wrap">
              {canManageMasterOptions && (
                <>
                  <Button
                    size="xs"
                    variant="outline"
                    isLoading={isMasterOptionsSyncing}
                    onClick={() => addCustomFreezerOption(formData.freezerNo)}
                  >
                    เพิ่มเข้ารายการ
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    colorScheme="red"
                    isLoading={isMasterOptionsSyncing}
                    onClick={() => removeCustomFreezerOption(formData.freezerNo)}
                  >
                    ลบจากรายการกลาง
                  </Button>
                </>
              )}
              <Text fontSize="xs" color="gray.600">
                รายการกลาง ใช้ร่วมกันทุกเครื่อง (Freezer เป็นตัวเลข)
              </Text>
              {hasAdminRole && !hasAuthToken ? (
                <Text fontSize="xs" color="orange.600">
                  Session admin หมดอายุหรือไม่มี token กรุณา login ใหม่ก่อนเพิ่ม/ลบรายการกลาง
                </Text>
              ) : null}
            </HStack>
          </FormControl>
          <FormControl>
            <FormLabel>Requester ID <RequiredMark /></FormLabel>
            <Input
              name="operatorId"
              value={formData.operatorId}
              onChange={handleChange}
              borderRadius="lg"
            />
          </FormControl>
          <FormControl>
            <FormLabel>Requester name <RequiredMark /></FormLabel>
            <Input
              name="operatorName"
              value={formData.operatorName}
              onChange={handleChange}
              borderRadius="lg"
            />
          </FormControl>
        </Grid>

        <MotionBox
          mt={10}
          p={embedded ? 0 : 5}
          pt={embedded ? 6 : undefined}
          borderTop={embedded ? "1px solid" : undefined}
          borderColor={embedded ? "gray.200" : undefined}
          borderRadius={embedded ? "none" : "xl"}
          bg={embedded ? "transparent" : "#FAFBFC"}
          transition="0.4s"
          whileHover={embedded ? undefined : { scale: 1.01, boxShadow: "0 0 0 2px #1D4ED820" }}
        >
          <Heading as="h2" mb={1} fontWeight="700" color="#1E293B" size={embedded ? "md" : "lg"}>
            Adhesive Details
          </Heading>
          <Text fontSize="sm" color="gray.600" mb={4}>
            ข้อมูลกาวและรายละเอียด stock สำหรับสร้างสถานะเริ่มต้นเป็น Stock
          </Text>
          <Grid templateColumns={{ base: "1fr", md: "repeat(2, 1fr)" }} gap={5}>
            <FormControl>
              <FormLabel>Adhesive type <RequiredMark /></FormLabel>
              <Input
                list="adhesive-type-options-deposit"
                name="adhesiveType"
                value={formData.adhesiveType}
                onChange={handleChange}
                borderRadius="lg"
                placeholder="Select or type adhesive type"
              />
              <datalist id="adhesive-type-options-deposit">
                {adhesiveOptions.map((option) => (
                  <option key={option} value={option} />
                ))}
              </datalist>
              <HStack mt={2} spacing={2} align="start" flexWrap="wrap">
                {canManageMasterOptions && (
                  <>
                    <Button
                      size="xs"
                      variant="outline"
                      isLoading={isMasterOptionsSyncing}
                      onClick={() => addCustomAdhesiveOption(formData.adhesiveType)}
                    >
                      เพิ่มเข้ารายการ
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      colorScheme="red"
                      isLoading={isMasterOptionsSyncing}
                      onClick={() => removeCustomAdhesiveOption(formData.adhesiveType)}
                    >
                      ลบจากรายการกลาง
                    </Button>
                  </>
                )}
                <Text fontSize="xs" color="gray.600">
                  รายการกลาง ใช้ร่วมกันทุกเครื่อง
                </Text>
                {hasAdminRole && !hasAuthToken ? (
                  <Text fontSize="xs" color="orange.600">
                    Session admin หมดอายุหรือไม่มี token กรุณา login ใหม่ก่อนเพิ่ม/ลบรายการกลาง
                  </Text>
                ) : null}
              </HStack>
            </FormControl>
            <FormControl>
              <FormLabel>Batch no. <RequiredMark /></FormLabel>
              <Input
                name="batchNo"
                value={formData.batchNo}
                onChange={handleChange}
                borderRadius="lg"
                placeholder="หรือสแกน QR code รอบหลอดการ"
              />
              <FormHelperText>Scan QR code รอบหลอดการ (หรือกรอกมือ)</FormHelperText>
            </FormControl>
            <FormControl>
              <FormLabel>Deposit Quantity (syringe in box) <RequiredMark /></FormLabel>
              <Input
                name="qty"
                type="number"
                value={formData.qty}
                onChange={handleChange}
                borderRadius="lg"
                placeholder="จำนวน syringe ในกล่อง"
              />
            </FormControl>
            <FormControl>
              <FormLabel>Deposit date &amp; Time (Auto default / System date) <RequiredMark /></FormLabel>
              <Input
                type="datetime-local"
                name="receivedDatetime"
                value={formData.receivedDatetime}
                isReadOnly
                bg="#f3f6fa"
                borderRadius="lg"
              />
            </FormControl>
            <FormControl>
              <FormLabel>Expire date <RequiredMark /></FormLabel>
              <Input
                type="date"
                name="expireDatetime"
                value={formData.expireDatetime}
                onChange={handleChange}
                borderRadius="lg"
              />
              <FormHelperText>รอบหลอดการ (around the tube/container)</FormHelperText>
            </FormControl>
          </Grid>
        </MotionBox>

        <MotionBox
          mt={10}
          p={embedded ? 0 : 5}
          pt={embedded ? 6 : undefined}
          borderTop={embedded ? "1px solid" : undefined}
          borderColor={embedded ? "gray.200" : undefined}
          borderRadius={embedded ? "none" : "xl"}
          bg={embedded ? "transparent" : "#FAFBFC"}
          transition="0.4s"
          whileHover={embedded ? undefined : { scale: 1.01, boxShadow: "0 0 0 2px #1D4ED820" }}
        >
          <Heading as="h2" mb={1} fontWeight="700" color="#1E293B" size={embedded ? "md" : "lg"}>
            Summary
          </Heading>
          <Text fontSize="sm" color="gray.600" mb={4}>
            หมายเหตุเพิ่มเติมสำหรับการรับเข้า (ถ้ามี)
          </Text>
          <FormControl mb={4}>
            <FormLabel>Remark</FormLabel>
            <Textarea name="remark" value={formData.remark} onChange={handleChange} borderRadius="lg" />
          </FormControl>
        </MotionBox>

        <motion.div whileHover={embedded ? undefined : { scale: 1.03 }}>
          <Button
            w="100%"
            bg="#1D4ED8"
            color="white"
            size="lg"
            borderRadius={embedded ? "md" : "2xl"}
            mt={6}
            fontWeight="700"
            _hover={{
              bg: embedded ? "#1E3A8A" : "#0F172A",
              boxShadow: embedded ? "none" : "0 8px 20px rgba(0,0,0,0.15)",
            }}
            transition="0.25s"
            onClick={handleSubmit}
            isLoading={isSubmitting}
            loadingText="Saving..."
          >
            Submit
          </Button>
        </motion.div>

        {!embedded && (
          <Box textAlign="center" mt={8} fontSize="sm" color="gray.500">
            ใช้ช่อง Scan Here (Auto Fill) สแกนจากกล่อง/ฉลากกาว หรือกรอกข้อมูลด้วยมือ
          </Box>
        )}
      </MotionBox>
    </Box>
  );
};

export default AdhesiveDepositForm;
