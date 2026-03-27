import React, { useCallback, useEffect, useState } from "react";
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
  Image,
  Input,
  Select,
  Text,
  Textarea,
  useToast,
} from "@chakra-ui/react";
import { motion } from "framer-motion";
import { http } from "../../../api/http";

const MotionBox = motion(Box);

const RequiredMark = () => (
  <Text as="span" color="red.500" ml={1}>
    *
  </Text>
);

const createEmptyNozzleRecords = () => Array.from({ length: 5 }, () => ({ lot: "", nozzle: "" }));

const ADHESIVE_OPTIONS = [
  "Ablestik 2030SC-1.5g",
  "Ablestik 2030SC-13.5g",
  "Ablestik 2035SC-1B1-3g",
  "Ablestik 2035SC-1B1-5g",
  "Worldrock 8775HD6-3g",
  "Worldrock 87756D20S-14g",
];

const ADHESIVE_LIFECYCLE_CONFIG = Object.freeze({
  "Ablestik 2030SC-1.5g": { hours: 24, colorLabel: "Gray" },
  "Ablestik 2030SC-13.5g": { hours: 24, colorLabel: "Gray" },
  "Ablestik 2035SC-1B1-3g": { hours: 24, colorLabel: "Red" },
  "Ablestik 2035SC-1B1-5g": { hours: 24, colorLabel: "Red" },
  "Worldrock 8775HD6-3g": { hours: 48, colorLabel: "Clear" },
  "Worldrock 87756D20S-14g": { hours: 48, colorLabel: "Clear" },
});
const getAdhesiveCcByType = (adhesiveType = "") =>
  ADHESIVE_LIFECYCLE_CONFIG[String(adhesiveType || "").trim()]?.colorLabel || "";

const FREEZER_OPTIONS = [1, 2, 3, 4];
const WITHDRAW_REASON_OPTIONS = [
  "Adhesive expire",
  "Setup line",
  "Adhesive NG",
  "Prototype",
  "Trial",
  "Sampling test",
  "Other",
];

const formatNowInputDatetime = () => {
  const now = new Date();
  const pad = (num) => String(num).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(
    now.getHours()
  )}:${pad(now.getMinutes())}`;
};

const ADHESIVE_STATUS_FLOW = Object.freeze({
  stock: {
    key: "stock",
    status: "Stock",
    ownerForm: "AdhesiveDepositForm",
    timestampField: "receivedDatetime",
    endpoint: { method: "POST", path: "/adhesive/deposits", enabled: true },
  },
  ready: {
    key: "ready",
    status: "Ready",
    ownerForm: "AdhesiveForm",
    timestampField: "issueDatetime",
    endpoint: { method: "POST", path: "/adhesive/records", enabled: true },
  },
  using: {
    key: "using",
    status: "Using",
    ownerForm: "AdhesiveForm",
    timestampField: "useDatetime",
    endpoint: { method: "PATCH", path: "/adhesive/records/:id/using", enabled: false },
  },
  dispose: {
    key: "dispose",
    status: "Dispose",
    ownerForm: "AdhesiveForm",
    timestampField: "disposeDatetime",
    endpoint: { method: "PATCH", path: "/adhesive/records/:id/dispose", enabled: false },
  },
});

const USAGE_LIFECYCLE_STEPS = [
  {
    key: ADHESIVE_STATUS_FLOW.ready.key,
    title: "Withdraw",
    status: ADHESIVE_STATUS_FLOW.ready.status,
    accent: "#E94E1B",
    description: "Create usage record, cut freezer stock, and stamp Issue Date & Time.",
  },
  {
    key: ADHESIVE_STATUS_FLOW.using.key,
    title: "Start Using",
    status: ADHESIVE_STATUS_FLOW.using.status,
    accent: "#007A53",
    description: "Update Use Date & Time after putting adhesive into the machine.",
  },
  {
    key: ADHESIVE_STATUS_FLOW.dispose.key,
    title: "Dispose",
    status: ADHESIVE_STATUS_FLOW.dispose.status,
    accent: "#B42318",
    description: "Update Dispose Date & Time after removing adhesive.",
  },
];

const getInitialFormState = () => ({
  recordId: "",
  operatorId: "",
  operatorName: "",
  lineNo: "",
  freezerNo: "",
  adhesiveType: "",
  adhesiveCc: "",
  batchNo: "",
  stockId: "",
  withdrawQty: "",
  reason: "",
  issueDatetime: "",
  expireDatetime: "",
  useDatetime: "",
  disposeDatetime: "",
  nozzleQrCode: "",
  nozzleModel: "",
  nozzleLineNo: "",
  nozzleNumber: "",
  shankNumber: "",
  nozzleRecords: createEmptyNozzleRecords(),
  viscosity: "",
  remark: "",
});

const getInitialLifecycleRefState = () => ({
  targetRecordId: "",
  targetUsageId: "",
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
  return `ADH-${datePart}-${timePart}-${suffix}`;
};

const formatInputDatetime = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (num) => String(num).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
};

const normalizeFilter = (value = "") => value.toLowerCase().replace(/\s+/g, " ").trim();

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

const collapseScannerWhitespace = (value = "") =>
  Array.from(String(value || ""))
    .map((char) => {
      const code = char.charCodeAt(0);
      if (code === 10 || code === 13) return "\n";
      return code <= 31 || code === 127 ? " " : char;
    })
    .join("");

const normalizeNozzleScanText = (value = "") =>
  collapseScannerWhitespace(value)
    .replace(/\n+/g, "\n")
    .trim();

const maybeDecodeAsciiTriplets = (raw = "") => {
  const digits = String(raw || "").trim();
  if (!/^\d{12,}$/.test(digits) || digits.length % 3 !== 0) return "";

  let decoded = "";
  for (let i = 0; i < digits.length; i += 3) {
    const code = Number(digits.slice(i, i + 3));
    if (!Number.isInteger(code)) return "";
    if (code === 10 || code === 13) {
      decoded += "\n";
      continue;
    }
    if (code < 32 || code > 126) return "";
    decoded += String.fromCharCode(code);
  }
  return normalizeNozzleScanText(decoded);
};

const looksLikeCompactModelToken = (value = "") => {
  const token = String(value || "").replace(/\s+/g, "");
  if (!token || token.includes(".")) return false;
  if (/^\d+$/.test(token)) return false;
  return /[A-Za-z]/.test(token) && /\d/.test(token) && /^[A-Z0-9-]{3,}$/i.test(token);
};

const looksLikeNozzleNumberToken = (value = "") => {
  const token = String(value || "").replace(/\s+/g, "");
  if (!token || token.includes(".")) return false;
  return (
    /[A-Za-z]/.test(token) &&
    /\d/.test(token) &&
    /^[A-Z0-9-]{3,}$/i.test(token) &&
    !/^(?:LN|LINE)\s*#?\s*\d{1,3}$/i.test(token)
  );
};

const parseNozzleQrString = (value = "") => {
  const original = normalizeNozzleScanText(value);
  const decoded = maybeDecodeAsciiTriplets(original);
  const text = decoded ? `${original}\n${decoded}` : original;
  const primaryText = decoded || original;
  if (!text) {
    return {
      nozzleModel: "",
      nozzleLineNo: "",
      nozzleNumber: "",
      shankNumber: "",
    };
  }

  const parsed = {};
  const parts = text.split(/[|,;\n]+/).map((part) => part.trim()).filter(Boolean);
  parts.forEach((part) => {
    const [rawKey, ...rest] = part.split(/[:=]/);
    if (!rawKey || rest.length === 0) return;
    const key = rawKey.toLowerCase().replace(/\s+/g, "");
    const valueText = rest.join(":").trim();
    if (!valueText) return;
    if (["model", "nozzlemodel"].includes(key)) parsed.nozzleModel = valueText;
    if (["line", "lineno", "nozzleline", "nozzlelineno"].includes(key)) parsed.nozzleLineNo = valueText;
    if (["nozzle", "nozzleno", "nozzlenumber"].includes(key)) parsed.nozzleNumber = valueText;
    if (["shank", "shankno", "shanknumber"].includes(key)) parsed.shankNumber = valueText;
  });

  const whitespaceTokens = primaryText.split(/\s+/).map((part) => part.trim()).filter(Boolean);
  if (
    whitespaceTokens.length >= 4 &&
    (!parsed.nozzleModel || !parsed.nozzleLineNo || !parsed.nozzleNumber || !parsed.shankNumber)
  ) {
    for (let index = 0; index <= whitespaceTokens.length - 4; index += 1) {
      const [modelCandidate, lineCandidate, nozzleCandidate, shankCandidate] = whitespaceTokens.slice(
        index,
        index + 4
      );
      const lineNumeric = lineCandidate.replace(/[^0-9]/g, "");
      const shankNumeric = shankCandidate.replace(/\D+/g, "");

      if (
        looksLikeCompactModelToken(modelCandidate) &&
        lineNumeric &&
        lineNumeric.length <= 3 &&
        looksLikeNozzleNumberToken(nozzleCandidate) &&
        shankNumeric.length >= 4 &&
        shankNumeric.length <= 8
      ) {
        parsed.nozzleModel = parsed.nozzleModel || modelCandidate.replace(/\s+/g, "").toUpperCase();
        parsed.nozzleLineNo = parsed.nozzleLineNo || `#${lineNumeric.padStart(2, "0")}`;
        parsed.nozzleNumber = parsed.nozzleNumber || nozzleCandidate.replace(/\s+/g, "").toUpperCase();
        parsed.shankNumber = parsed.shankNumber || shankNumeric;
        break;
      }
    }
  }

  // Heuristics for scanner outputs without key-value labels.
  for (const part of parts) {
    // Prefer explicit "#xx" token over inferred LNxx token when both exist.
    let lineMatch = part.match(/^#\s*(\d{1,3})$/);
    if (lineMatch) {
      parsed.nozzleLineNo = `#${lineMatch[1].padStart(2, "0")}`;
    } else if (!parsed.nozzleLineNo) {
      lineMatch = part.match(/^(?:LN|LINE)\s*#?\s*(\d{1,3})$/i);
      if (lineMatch) parsed.nozzleLineNo = `#${lineMatch[1].padStart(2, "0")}`;
    }

    if (!parsed.nozzleNumber) {
      const match = part.match(/\b(KG\d{2,6})\b/i);
      if (match) parsed.nozzleNumber = match[1].toUpperCase();
    }

    if (!parsed.shankNumber) {
      const match = part.match(/^\d{4,8}$/);
      if (match) parsed.shankNumber = match[0];
    }
  }

  if (!parsed.nozzleLineNo) {
    const lineMatch = text.match(/line\s*no\.?\s*[:#]?\s*(#?\s*\d{1,3})/i);
    if (lineMatch) {
      const numeric = lineMatch[1].replace(/[^0-9]/g, "");
      if (numeric) parsed.nozzleLineNo = `#${numeric.padStart(2, "0")}`;
    }
  }

  return parsed;
};

const parseDateTime = (value) => {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const toNozzlePayload = (records = []) =>
  records.map((entry, index) => ({
    slot: index + 1,
    lot: entry.lot?.trim() || "",
    nozzle: entry.nozzle?.trim() || "",
  }));

const deriveUsageLifecycleStatus = ({ issueDatetime, useDatetime, disposeDatetime }) => {
  if (disposeDatetime) return ADHESIVE_STATUS_FLOW.dispose.status;
  if (useDatetime) return ADHESIVE_STATUS_FLOW.using.status;
  if (issueDatetime) return ADHESIVE_STATUS_FLOW.ready.status;
  return "Draft";
};

const getStepConfig = (stepKey) =>
  USAGE_LIFECYCLE_STEPS.find((step) => step.key === stepKey) || USAGE_LIFECYCLE_STEPS[0];

const buildReadyPayload = (formData, withdrawQtyNumber) => ({
  recordId: formData.recordId,
  operatorId: formData.operatorId,
  operatorName: formData.operatorName,
  lineNo: formData.lineNo,
  freezerNo: formData.freezerNo ? Number(formData.freezerNo) : null,
  adhesiveType: formData.adhesiveType,
  adhesiveCc: formData.adhesiveCc || getAdhesiveCcByType(formData.adhesiveType) || null,
  batchNo: formData.batchNo,
  stockId: formData.stockId ? Number(formData.stockId) : null,
  withdrawQty: withdrawQtyNumber,
  issueDatetime: formData.issueDatetime,
  expireDatetime: formData.expireDatetime || null,
  useDatetime: null,
  disposeDatetime: null,
  remark: formData.remark,
  nozzles: toNozzlePayload(formData.nozzleRecords),
  reason: formData.reason || null,
  nozzleQrCode: formData.nozzleQrCode || null,
  nozzleQrRaw: formData.nozzleQrCode || null,
  nozzleQrParsed: {
    model: formData.nozzleModel || null,
    lineNo: formData.nozzleLineNo || null,
    nozzleNumber: formData.nozzleNumber || null,
    shankNumber: formData.shankNumber || null,
  },
  lifecycleStatus: ADHESIVE_STATUS_FLOW.ready.status,
  lifecycleStep: "withdraw_submit",
  lifecycleMeta: {
    statusChangedAtField: ADHESIVE_STATUS_FLOW.ready.timestampField,
  },
});

const buildUsingPayload = (formData, lifecycleRefs) => ({
  ...(lifecycleRefs.targetUsageId?.trim() ? { id: Number(lifecycleRefs.targetUsageId.trim()) } : {}),
  ...(lifecycleRefs.targetRecordId?.trim() ? { recordId: lifecycleRefs.targetRecordId.trim() } : {}),
  operatorId: formData.operatorId || null,
  operatorName: formData.operatorName || null,
  lineNo: formData.lineNo || null,
  useDatetime: formData.useDatetime || null,
  remark: formData.remark || null,
  nozzles: toNozzlePayload(formData.nozzleRecords),
  nozzleQrCode: formData.nozzleQrCode || null,
  nozzleQrRaw: formData.nozzleQrCode || null,
  nozzleQrParsed: {
    model: formData.nozzleModel || null,
    lineNo: formData.nozzleLineNo || null,
    nozzleNumber: formData.nozzleNumber || null,
    shankNumber: formData.shankNumber || null,
  },
  lifecycleStatus: ADHESIVE_STATUS_FLOW.using.status,
  lifecycleStep: "update_using",
  updateMask: ["useDatetime", "remark", "nozzles"],
});

const buildDisposePayload = (formData, lifecycleRefs) => ({
  ...(lifecycleRefs.targetUsageId?.trim() ? { id: Number(lifecycleRefs.targetUsageId.trim()) } : {}),
  ...(lifecycleRefs.targetRecordId?.trim() ? { recordId: lifecycleRefs.targetRecordId.trim() } : {}),
  operatorId: formData.operatorId || null,
  operatorName: formData.operatorName || null,
  lineNo: formData.lineNo || null,
  disposeDatetime: formData.disposeDatetime || null,
  remark: formData.remark || null,
  nozzleQrCode: formData.nozzleQrCode || null,
  nozzleQrRaw: formData.nozzleQrCode || null,
  nozzleQrParsed: {
    model: formData.nozzleModel || null,
    lineNo: formData.nozzleLineNo || null,
    nozzleNumber: formData.nozzleNumber || null,
    shankNumber: formData.shankNumber || null,
  },
  lifecycleStatus: ADHESIVE_STATUS_FLOW.dispose.status,
  lifecycleStep: "update_dispose",
  updateMask: ["disposeDatetime", "remark"],
});

const buildLifecycleUpdatePath = (stepKey, lifecycleRefs) => {
  const usageId = lifecycleRefs.targetUsageId?.trim();
  const recordId = lifecycleRefs.targetRecordId?.trim();
  if (usageId) {
    return `/adhesive/records/${encodeURIComponent(usageId)}/${stepKey}`;
  }
  if (recordId) {
    return `/adhesive/records/by-record-id/${encodeURIComponent(recordId)}/${stepKey}`;
  }
  return "";
};

const AdhesiveForm = ({ embedded = false, allowedSteps = null, initialStep = null, isActive = true }) => {
  const allowedStepKeys = Array.isArray(allowedSteps) && allowedSteps.length ? allowedSteps : null;
  const isSingleStepMode = Boolean(allowedStepKeys && allowedStepKeys.length === 1);
  const stepOptions = allowedStepKeys
    ? USAGE_LIFECYCLE_STEPS.filter((step) => allowedStepKeys.includes(step.key))
    : USAGE_LIFECYCLE_STEPS;
  const resolvedInitialStep =
    (initialStep &&
      stepOptions.some((step) => step.key === initialStep) &&
      initialStep) ||
    stepOptions[0]?.key ||
    ADHESIVE_STATUS_FLOW.ready.key;

  const [activeStep, setActiveStep] = useState(resolvedInitialStep);
  const [formData, setFormData] = useState(() => {
    const initial = getInitialFormState();
    initial.recordId = generateRecordId();
    return initial;
  });
  const [lifecycleRefs, setLifecycleRefs] = useState(getInitialLifecycleRefState);
  const [masterFreezerOptions, setMasterFreezerOptions] = useState(() =>
    FREEZER_OPTIONS.map((value) => String(value))
  );
  const [masterOptionsReady, setMasterOptionsReady] = useState(false);
  const [stockOptions, setStockOptions] = useState([]);
  const [selectedStock, setSelectedStock] = useState(null);
  const [stockLoading, setStockLoading] = useState(false);
  const [stockError, setStockError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lastPreparedPayload, setLastPreparedPayload] = useState(null);
  const toast = useToast();

  const selectedLifecycleConfig = ADHESIVE_LIFECYCLE_CONFIG[formData.adhesiveType] || null;

  const isReadyStep = activeStep === ADHESIVE_STATUS_FLOW.ready.key;
  const isUsingStep = activeStep === ADHESIVE_STATUS_FLOW.using.key;
  const isDisposeStep = activeStep === ADHESIVE_STATUS_FLOW.dispose.key;
  const activeStepConfig = getStepConfig(activeStep);
  const activeEndpointConfig = ADHESIVE_STATUS_FLOW[activeStep]?.endpoint || ADHESIVE_STATUS_FLOW.ready.endpoint;
  const localDerivedStatus = deriveUsageLifecycleStatus(formData);
  const showLifecycleStepPanel = !isSingleStepMode || !isReadyStep;
  const freezerOptions = sortFreezerOptionValues(
    masterOptionsReady ? masterFreezerOptions : FREEZER_OPTIONS.map((value) => String(value))
  );
  const freezerAdhesiveOptions = Array.from(
    new Set(
      stockOptions
        .map((item) => String(item?.adhesiveType || "").trim())
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));

  useEffect(() => {
    if (stepOptions.some((step) => step.key === activeStep)) return;
    setActiveStep(stepOptions[0]?.key || ADHESIVE_STATUS_FLOW.ready.key);
  }, [activeStep, stepOptions]);

  const refreshMasterOptions = useCallback(async (options = {}) => {
    const { silent = false } = options;
    try {
      const payload = await http.get("/adhesive/master-options");
      const freezerValues = getMasterOptionValues(payload, "freezerNo");
      setMasterFreezerOptions(freezerValues);
      setMasterOptionsReady(true);
      return true;
    } catch (error) {
      if (!silent) {
        toast({
          title: "โหลดรายการ Freezer ไม่สำเร็จ",
          description:
            error?.response?.data?.error ||
            "ใช้รายการตั้งต้นชั่วคราว (1-4) กรุณาตรวจสอบ master options ของ Adhesive",
          status: "warning",
          duration: 3500,
          isClosable: true,
        });
      }
      return false;
    }
  }, [toast]);

  useEffect(() => {
    if (!isActive) return;
    void refreshMasterOptions({ silent: true });
  }, [isActive, refreshMasterOptions]);

  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();

    const loadStock = async () => {
      if (!isReadyStep || !formData.freezerNo) {
        setStockOptions([]);
        setSelectedStock(null);
        setStockError("");
        setStockLoading(false);
        return;
      }

      setStockLoading(true);
      setStockError("");
      try {
        const data = await http.get(`/adhesive/stock?freezer=${formData.freezerNo}`, {
          signal: controller.signal,
        });
        if (!isMounted) return;
        const list = Array.isArray(data) ? data : [];
        setStockOptions(list);
      } catch {
        if (controller.signal.aborted) return;
        setStockError("ไม่สามารถโหลดสต๊อกจากตู้เย็นได้");
      } finally {
        if (isMounted) setStockLoading(false);
      }
    };

    loadStock();
    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [formData.freezerNo, isReadyStep]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((prev) => {
      const next = { ...prev, [name]: value };
      if (name === "nozzleQrCode") {
        const parsed = parseNozzleQrString(value);
        if (!String(value || "").trim()) {
          next.nozzleModel = "";
          next.nozzleLineNo = "";
          next.nozzleNumber = "";
          next.shankNumber = "";
        } else {
          // Reflect only values parsed from the latest scan input to avoid stale carry-over.
          next.nozzleModel = parsed.nozzleModel || "";
          next.nozzleLineNo = parsed.nozzleLineNo || "";
          next.nozzleNumber = parsed.nozzleNumber || "";
          next.shankNumber = parsed.shankNumber || "";
        }
      }
      if (name === "freezerNo") {
        next.adhesiveType = "";
        next.adhesiveCc = "";
        next.stockId = "";
        next.batchNo = "";
        next.expireDatetime = "";
        next.viscosity = "";
        setSelectedStock(null);
      }
      if (name === "adhesiveType") {
        next.adhesiveCc = getAdhesiveCcByType(value);
        next.stockId = "";
        next.batchNo = "";
        next.expireDatetime = "";
        next.viscosity = "";
        setSelectedStock(null);
      }
      return next;
    });
  };

  const handleLifecycleRefChange = (event) => {
    const { name, value } = event.target;
    setLifecycleRefs((prev) => ({ ...prev, [name]: value }));
  };

  const handleStepChange = (stepKey) => {
    if (allowedStepKeys && !allowedStepKeys.includes(stepKey)) return;
    setActiveStep(stepKey);
    setLastPreparedPayload(null);
  };

  const handleStockSelect = (event) => {
    const stockId = event.target.value;
    const stock = stockOptions.find((item) => String(item.id) === String(stockId));
    setSelectedStock(stock || null);
    setFormData((prev) => ({
      ...prev,
      stockId,
      batchNo: stock?.batchNo || "",
      adhesiveType: stock?.adhesiveType || prev.adhesiveType,
      adhesiveCc: stock?.adhesiveCc || getAdhesiveCcByType(stock?.adhesiveType || prev.adhesiveType),
      viscosity: stock?.viscosity || "",
      expireDatetime: formatInputDatetime(stock?.expireDatetime),
    }));
  };

  const handleNozzleChange = (index, field, value) => {
    setFormData((prev) => {
      const updated = prev.nozzleRecords.map((item, idx) =>
        idx === index ? { ...item, [field]: value } : item
      );
      return { ...prev, nozzleRecords: updated };
    });
  };

  const validateUpdateReference = () => {
    const hasRecordId = lifecycleRefs.targetRecordId?.trim();
    const hasUsageId = lifecycleRefs.targetUsageId?.trim();
    if (hasUsageId && !/^\d+$/.test(hasUsageId)) {
      toast({
        title: "Usage Row ID ไม่ถูกต้อง",
        description: "Usage Row ID ต้องเป็นตัวเลขเท่านั้น",
        status: "warning",
        duration: 2500,
        isClosable: true,
      });
      return false;
    }
    if (hasRecordId || hasUsageId) return true;

    toast({
      title: "ยังไม่ได้ระบุรายการที่ต้องการอัปเดต",
      description: "กรุณาระบุ Target Record ID หรือ Usage Row ID ก่อนดำเนินการ",
      status: "warning",
      duration: 2500,
      isClosable: true,
    });
    return false;
  };

  const handleReadySubmit = async () => {
    const requiredFields = [
      { key: "operatorId", label: "Requester ID" },
      { key: "operatorName", label: "Requester name" },
      { key: "lineNo", label: "Line" },
      { key: "freezerNo", label: "Freezer" },
      { key: "stockId", label: "Batch (from stock)" },
      { key: "adhesiveType", label: "Adhesive Type" },
      { key: "batchNo", label: "Batch No." },
      { key: "withdrawQty", label: "Withdraw Quantity (syringe in box)" },
      { key: "reason", label: "Reason" },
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

    const withdrawQtyNumber = Number(formData.withdrawQty);
    if (Number.isNaN(withdrawQtyNumber) || withdrawQtyNumber <= 0) {
      toast({
        title: "จำนวนที่เบิกไม่ถูกต้อง",
        description: "กรุณากรอกจำนวนที่เบิกเป็นตัวเลขมากกว่า 0",
        status: "warning",
        duration: 2500,
        isClosable: true,
      });
      return;
    }

    if (selectedStock && withdrawQtyNumber > Number(selectedStock.qtyAvailable || 0)) {
      toast({
        title: "สต๊อกไม่เพียงพอ",
        description: `จำนวนที่เบิกมากกว่าสต๊อกคงเหลือ (${selectedStock.qtyAvailable || 0})`,
        status: "error",
        duration: 2500,
        isClosable: true,
      });
      return;
    }

    const systemIssueDatetime = formatNowInputDatetime();
    const issueDate = parseDateTime(systemIssueDatetime);
    if (!issueDate) {
      toast({
        title: "รูปแบบเวลาไม่ถูกต้อง",
        description: "โปรดตรวจสอบค่า Issue Date & Time (System stamp) อีกครั้ง",
        status: "error",
        duration: 2500,
        isClosable: true,
      });
      return;
    }

    const readyFormData = { ...formData, issueDatetime: systemIssueDatetime };
    setFormData((prev) => ({ ...prev, issueDatetime: systemIssueDatetime }));
    const payload = buildReadyPayload(readyFormData, withdrawQtyNumber);

    setIsSubmitting(true);
    try {
      await http.post("/adhesive/records", payload);

      toast({
        title: "Withdraw saved",
        description: "Adhesive usage record created with status Ready.",
        status: "success",
        duration: 2500,
        isClosable: true,
      });

      const reset = getInitialFormState();
      reset.recordId = generateRecordId();
      setFormData(reset);
      setLifecycleRefs(getInitialLifecycleRefState());
      setSelectedStock(null);
      setLastPreparedPayload(null);
    } catch (error) {
      const description =
        error?.response?.data?.error ||
        error?.message ||
        "Unable to save adhesive usage record. Please try again.";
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

  const handleLifecycleUpdateSubmit = async () => {
    if (!validateUpdateReference()) return;

    if (isUsingStep) {
      const useDate = parseDateTime(formData.useDatetime);
      if (!useDate) {
        toast({
          title: "รูปแบบเวลาไม่ถูกต้อง",
          description: "โปรดระบุ Use Date & Time ให้ถูกต้อง",
          status: "error",
          duration: 2500,
          isClosable: true,
        });
        return;
      }

      const issueDate = parseDateTime(formData.issueDatetime);
      if (issueDate && useDate < issueDate) {
        toast({
          title: "เวลาใช้งานไม่ถูกต้อง",
          description: "Use Date & Time ต้องไม่น้อยกว่า Issue Date & Time",
          status: "warning",
          duration: 2500,
          isClosable: true,
        });
        return;
      }
    }

    if (isDisposeStep) {
      const disposeDate = parseDateTime(formData.disposeDatetime);
      if (!disposeDate) {
        toast({
          title: "รูปแบบเวลาไม่ถูกต้อง",
          description: "โปรดระบุ Dispose Date & Time ให้ถูกต้อง",
          status: "error",
          duration: 2500,
          isClosable: true,
        });
        return;
      }

      const useDate = parseDateTime(formData.useDatetime);
      if (useDate && disposeDate < useDate) {
        toast({
          title: "เวลาทิ้งกาวไม่ถูกต้อง",
          description: "Dispose Date & Time ต้องไม่ก่อน Use Date & Time",
          status: "warning",
          duration: 2500,
          isClosable: true,
        });
        return;
      }

      const issueDate = parseDateTime(formData.issueDatetime);
      if (!useDate && issueDate && disposeDate < issueDate) {
        toast({
          title: "เวลาทิ้งกาวไม่ถูกต้อง",
          description: "Dispose Date & Time ต้องไม่ก่อน Issue Date & Time",
          status: "warning",
          duration: 2500,
          isClosable: true,
        });
        return;
      }
    }

    const payload = isUsingStep
      ? buildUsingPayload(formData, lifecycleRefs)
      : buildDisposePayload(formData, lifecycleRefs);
    const plannedPath = buildLifecycleUpdatePath(activeStep, lifecycleRefs);
    setLastPreparedPayload({
      endpoint: {
        method: activeEndpointConfig.method,
        path: plannedPath || activeEndpointConfig.path,
        enabled: activeEndpointConfig.enabled,
      },
      payload,
    });

    if (!activeEndpointConfig.enabled) {
      toast({
        title: "Prepared lifecycle payload",
        description:
          "Step นี้เตรียม payload ให้แล้ว แต่ backend update endpoint ยังไม่เปิด (พร้อมต่อในรอบถัดไป)",
        status: "info",
        duration: 3500,
        isClosable: true,
      });
      return;
    }

    if (!plannedPath) {
      toast({
        title: "ไม่พบ endpoint path",
        description: "กรุณาระบุ Target Record ID หรือ Usage Row ID ให้ครบถ้วน",
        status: "error",
        duration: 2500,
        isClosable: true,
      });
      return;
    }

    setIsSubmitting(true);
    try {
      await http.patch(plannedPath, payload);
      toast({
        title: "Lifecycle updated",
        description: `Adhesive record updated to status ${activeStepConfig.status}.`,
        status: "success",
        duration: 2500,
        isClosable: true,
      });
    } catch (error) {
      const description =
        error?.response?.data?.error ||
        error?.message ||
        "Unable to update adhesive lifecycle record. Please try again.";
      toast({
        title: "Update failed",
        description,
        status: "error",
        duration: 3000,
        isClosable: true,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async () => {
    if (isSubmitting) return;
    if (isReadyStep) {
      await handleReadySubmit();
      return;
    }
    await handleLifecycleUpdateSubmit();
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
          borderBottom="3px solid #E94E1B"
        >
          <Image src="/nhk_logo.png" alt="NHK Logo" h="50px" />
          <Heading color="#1E293B" fontWeight="600" fontSize="xl">
            Adhesive Usage Lifecycle (MFG2)
          </Heading>
          <Box w="50px" />
        </Flex>
      )}

      <MotionBox
        w={embedded ? "100%" : undefined}
        bg={embedded ? "transparent" : "white"}
        maxW={embedded ? "none" : "950px"}
        mx="auto"
        p={embedded ? 0 : { base: 5, md: 10 }}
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
          "& .chakra-input[readonly], & .chakra-input[aria-readonly='true'], & .chakra-select[disabled]": {
            bg: "#F8FAFC",
          },
          "& .chakra-button": {
            fontWeight: 600,
            letterSpacing: "0.01em",
          },
          "& h2": embedded
            ? {
                letterSpacing: "-0.01em",
              }
            : undefined,
        }}
      >
        {embedded && isSingleStepMode && (
          <Box mb={6} pb={5} borderBottom="1px solid" borderColor="gray.200">
            <Text
              fontSize="11px"
              textTransform="uppercase"
              letterSpacing="0.08em"
              color="#E94E1B"
              fontWeight="700"
              mb={1}
            >
              Withdraw
            </Text>
            <Heading size="lg" color="#1E293B">
              Adhesive Withdraw Request
            </Heading>
            <Text mt={2} fontSize="sm" color="gray.600">
              เบิกกาวจากตู้เย็น, ระบุเหตุผลการใช้งาน, และบันทึกสถานะเป็น Ready สำหรับการใช้งานในไลน์ผลิต
            </Text>
          </Box>
        )}

        {showLifecycleStepPanel && (
          <MotionBox
            p={embedded ? 0 : 5}
            pb={embedded ? 6 : undefined}
            borderBottom={embedded ? "1px solid" : undefined}
            borderColor={embedded ? "gray.200" : undefined}
            borderRadius={embedded ? "none" : "xl"}
            bg={embedded ? "transparent" : "#FAFBFC"}
            transition="0.4s"
            whileHover={embedded ? undefined : { scale: 1.005, boxShadow: "0 0 0 2px #E94E1B20" }}
          >
            {!isSingleStepMode && (
              <Flex
                justify="space-between"
                align={{ base: "flex-start", md: "center" }}
                direction={{ base: "column", md: "row" }}
                gap={3}
              >
                <Box>
                  <Heading as="h2" fontWeight="700" color="#1E293B" size="md">
                    Usage Lifecycle Steps
                  </Heading>
                  <Text fontSize="sm" color="gray.600" mt={1}>
                    Stock status is handled by Deposit tab (`AdhesiveDepositForm`) and starts the lifecycle.
                  </Text>
                </Box>
                <Badge bg="gray.100" color="gray.700" borderRadius="full" px={4} py={1}>
                  Local Derived Status: {localDerivedStatus}
                </Badge>
              </Flex>
            )}

            {stepOptions.length > 1 && (
              <Flex mt={4} gap={3} wrap="wrap">
                {stepOptions.map((step) => {
                  const isActive = activeStep === step.key;
                  return (
                    <Button
                      key={step.key}
                      onClick={() => handleStepChange(step.key)}
                      borderRadius={embedded ? "none" : "full"}
                      variant={embedded ? "ghost" : isActive ? "solid" : "outline"}
                      bg={embedded ? "transparent" : isActive ? step.accent : "white"}
                      color={embedded ? (isActive ? step.accent : "gray.700") : isActive ? "white" : "gray.700"}
                      borderColor={embedded ? "transparent" : isActive ? step.accent : "gray.200"}
                      borderBottom={embedded ? "2px solid" : undefined}
                      px={embedded ? 2 : undefined}
                      _hover={{
                        bg: embedded ? "transparent" : isActive ? step.accent : "gray.50",
                      }}
                      sx={embedded ? { borderColor: isActive ? step.accent : "transparent" } : undefined}
                    >
                      {step.title} ({step.status})
                    </Button>
                  );
                })}
              </Flex>
            )}

            {!isSingleStepMode && (
              <Box
                mt={4}
                p={embedded ? 0 : 4}
                pt={embedded ? 3 : undefined}
                borderRadius={embedded ? "none" : "lg"}
                border={embedded ? "none" : "1px solid #E2E8F0"}
                borderLeft={embedded ? "3px solid" : undefined}
                borderLeftColor={embedded ? activeStepConfig.accent : undefined}
                bg={embedded ? "transparent" : "white"}
              >
                <HStack spacing={3} mb={2} align="center">
                  <Badge bg={activeStepConfig.accent} color="white" borderRadius="full" px={3} py={1}>
                    Status = {activeStepConfig.status}
                  </Badge>
                  <Text fontWeight="600" color="#1E293B">
                    {activeStepConfig.title}
                  </Text>
                </HStack>
                <Text fontSize="sm" color="gray.600">
                  {activeStepConfig.description}
                </Text>
                <Text fontSize="xs" color="gray.500" mt={2}>
                  API (current/planned): {activeEndpointConfig.method} {activeEndpointConfig.path}
                </Text>
                {!activeEndpointConfig.enabled && (
                  <Text fontSize="xs" color="orange.600" mt={1}>
                    Update endpoint ยังไม่เปิดใน backend ตอนนี้ ฟอร์มจะเตรียม payload preview ให้ก่อน
                  </Text>
                )}
              </Box>
            )}

            {!isReadyStep && (
              <Grid templateColumns={{ base: "1fr", md: "repeat(2, 1fr)" }} gap={5} mt={5}>
                <FormControl isRequired>
                  <FormLabel>Target Record ID <RequiredMark /></FormLabel>
                  <Input
                    name="targetRecordId"
                    value={lifecycleRefs.targetRecordId}
                    onChange={handleLifecycleRefChange}
                    placeholder="ADH-YYYYMMDD-HHMMSS"
                    borderRadius="lg"
                  />
                  <FormHelperText>
                    ใช้รหัสรายการ Withdraw ที่ต้องการอัปเดตสถานะ
                  </FormHelperText>
                </FormControl>
                <FormControl>
                  <FormLabel>Usage Row ID (optional)</FormLabel>
                  <Input
                    name="targetUsageId"
                    value={lifecycleRefs.targetUsageId}
                    onChange={handleLifecycleRefChange}
                    placeholder="numeric id (optional)"
                    borderRadius="lg"
                  />
                  <FormHelperText>
                    ใช้สำรองกรณี update ผ่าน numeric id
                  </FormHelperText>
                </FormControl>
              </Grid>
            )}
          </MotionBox>
        )}

        <MotionBox
          mt={10}
          p={embedded ? 0 : 5}
          pt={embedded ? 6 : undefined}
          borderTop={embedded ? "1px solid" : undefined}
          borderColor={embedded ? "gray.200" : undefined}
          borderRadius={embedded ? "none" : "xl"}
          bg={embedded ? "transparent" : "#FAFBFC"}
          transition="0.4s"
          whileHover={embedded ? undefined : { scale: 1.01, boxShadow: "0 0 0 2px #E94E1B20" }}
        >
          <Heading as="h2" mb={4} fontWeight="700" color="#1E293B" size={embedded ? "md" : "lg"}>
            {isReadyStep ? "Record Information" : "Update Context (Optional)"}
          </Heading>

          <Grid templateColumns={{ base: "1fr", md: "repeat(2, 1fr)" }} gap={5}>
            <FormControl>
              <FormLabel>Line {isReadyStep ? <RequiredMark /> : null}</FormLabel>
              <Input name="lineNo" value={formData.lineNo} onChange={handleChange} borderRadius="lg" />
            </FormControl>
            {isReadyStep && (
              <FormControl>
                <FormLabel>Freezer no. <RequiredMark /></FormLabel>
                <Select
                  placeholder="Select freezer no."
                  name="freezerNo"
                  value={formData.freezerNo}
                  onChange={handleChange}
                  borderRadius="lg"
                >
                  {freezerOptions.map((freezer) => (
                    <option key={freezer} value={freezer}>
                      Freezer {freezer}
                    </option>
                  ))}
                </Select>
              </FormControl>
            )}
            <FormControl>
              <FormLabel>Requester ID {isReadyStep ? <RequiredMark /> : null}</FormLabel>
              <Input
                name="operatorId"
                value={formData.operatorId}
                onChange={handleChange}
                borderRadius="lg"
              />
            </FormControl>
            <FormControl>
              <FormLabel>Requester name {isReadyStep ? <RequiredMark /> : null}</FormLabel>
              <Input
                name="operatorName"
                value={formData.operatorName}
                onChange={handleChange}
                borderRadius="lg"
              />
            </FormControl>
          </Grid>
        </MotionBox>

        {isReadyStep && (
          <MotionBox
            mt={10}
            p={embedded ? 0 : 5}
            pt={embedded ? 6 : undefined}
            borderTop={embedded ? "1px solid" : undefined}
            borderColor={embedded ? "gray.200" : undefined}
            borderRadius={embedded ? "none" : "xl"}
            bg={embedded ? "transparent" : "#FAFBFC"}
            transition="0.4s"
            whileHover={embedded ? undefined : { scale: 1.01, boxShadow: "0 0 0 2px #E94E1B20" }}
          >
            <Heading as="h2" mb={4} fontWeight="700" color="#1E293B" size={embedded ? "md" : "lg"}>
              Adhesive Information (Withdraw)
            </Heading>
            {stockLoading && (
              <Box mb={3} fontSize="sm" color="gray.500">
                กำลังโหลดสต๊อกตู้เย็น...
              </Box>
            )}
            {stockError && (
              <Box mb={3} fontSize="sm" color="red.500">
                {stockError}
              </Box>
            )}
            <Grid templateColumns={{ base: "1fr", md: "repeat(2, 1fr)" }} gap={5}>
              <FormControl>
                <FormLabel>Adhesive type <RequiredMark /></FormLabel>
                <Select
                  placeholder={formData.freezerNo ? "Select adhesive type" : "เลือกตู้เย็นก่อน"}
                  name="adhesiveType"
                  value={formData.adhesiveType}
                  onChange={handleChange}
                  borderRadius="lg"
                  isDisabled={!formData.freezerNo}
                >
                  {freezerAdhesiveOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </Select>
              </FormControl>
              {selectedLifecycleConfig && (
                <FormControl>
                  <FormLabel>Adhesive L / Color (spec)</FormLabel>
                  <Box
                    borderRadius="lg"
                    borderWidth="1px"
                    borderColor="gray.200"
                    px={3}
                    py={2}
                    bg="white"
                    fontSize="sm"
                  >
                    <HStack spacing={2}>
                      <Badge
                        colorScheme={selectedLifecycleConfig.hours === 24 ? "orange" : "green"}
                        borderRadius="full"
                        px={3}
                        py={1}
                      >
                        {selectedLifecycleConfig.hours} hr
                      </Badge>
                      <Badge
                        colorScheme={
                          selectedLifecycleConfig.colorLabel === "Red"
                            ? "red"
                            : selectedLifecycleConfig.colorLabel === "Gray"
                            ? "gray"
                            : "blue"
                        }
                        borderRadius="full"
                        px={3}
                        py={1}
                      >
                        {selectedLifecycleConfig.colorLabel}
                      </Badge>
                    </HStack>
                    <Text mt={1} fontSize="xs" color="gray.600">
                      อายุการใช้งานหลัง withdraw ตาม spec (L) ของกาวตัวนี้
                    </Text>
                  </Box>
                </FormControl>
              )}
              <FormControl>
                <FormLabel>Batch (from stock) <RequiredMark /></FormLabel>
                <Select
                  placeholder={formData.freezerNo ? "Select batch" : "เลือกตู้เย็นก่อน"}
                  name="stockId"
                  value={formData.stockId}
                  onChange={handleStockSelect}
                  borderRadius="lg"
                  isDisabled={!formData.freezerNo}
                >
                  {stockOptions
                    .filter((item) => {
                      if (!item) return false;
                      if (formData.adhesiveType) {
                        const typeMatch =
                          normalizeFilter(item.adhesiveType || "") === normalizeFilter(formData.adhesiveType);
                        if (!typeMatch) return false;
                      }
                      return true;
                    })
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.batchNo} · {item.adhesiveType || "-"} · CC {item.adhesiveCc || "-"} ·{" "}
                        {item.qtyAvailable}
                      </option>
                    ))}
                </Select>
              </FormControl>
              <FormControl>
                <FormLabel>Batch no. <RequiredMark /></FormLabel>
                <Input
                  name="batchNo"
                  value={formData.batchNo}
                  onChange={handleChange}
                  borderRadius="lg"
                  placeholder="Manual input or scan QR code"
                />
                <FormHelperText>Manual input or scan QR code</FormHelperText>
              </FormControl>
              <FormControl>
                <FormLabel>Withdraw Quantity (syringe in box) <RequiredMark /></FormLabel>
                <Input
                  name="withdrawQty"
                  type="number"
                  value={formData.withdrawQty}
                  onChange={handleChange}
                  borderRadius="lg"
                  max={selectedStock?.qtyAvailable || undefined}
                />
                {selectedStock ? (
                  <Box mt={1} fontSize="xs" color="gray.500">
                    คงเหลือในสต๊อก: {selectedStock.qtyAvailable || 0}
                  </Box>
                ) : null}
              </FormControl>
              <FormControl>
                <FormLabel>Reason <RequiredMark /></FormLabel>
                <Select
                  placeholder="Select reason"
                  name="reason"
                  value={formData.reason}
                  onChange={handleChange}
                  borderRadius="lg"
                >
                  {WITHDRAW_REASON_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </Select>
              </FormControl>
              <FormControl>
                <FormLabel>Nozzle QR code (Optional)</FormLabel>
                <Input
                  name="nozzleQrCode"
                  value={formData.nozzleQrCode}
                  onChange={handleChange}
                  borderRadius="lg"
                  placeholder="Scan QR code ที่หลอด Nozzle"
                />
                <FormHelperText>ไม่จำเป็นต้องกรอกก่อนเบิก ถ้ามีค่อยสแกน QR code ที่หลอด Nozzle</FormHelperText>
              </FormControl>
              <FormControl>
                <FormLabel>Nozzle Model (parsed)</FormLabel>
                <Input
                  name="nozzleModel"
                  value={formData.nozzleModel}
                  onChange={handleChange}
                  borderRadius="lg"
                />
              </FormControl>
              <FormControl>
                <FormLabel>Nozzle Line No. (parsed)</FormLabel>
                <Input
                  name="nozzleLineNo"
                  value={formData.nozzleLineNo}
                  onChange={handleChange}
                  borderRadius="lg"
                />
              </FormControl>
              <FormControl>
                <FormLabel>Nozzle Number (parsed)</FormLabel>
                <Input
                  name="nozzleNumber"
                  value={formData.nozzleNumber}
                  onChange={handleChange}
                  borderRadius="lg"
                />
              </FormControl>
              <FormControl>
                <FormLabel>Shank Number (parsed)</FormLabel>
                <Input
                  name="shankNumber"
                  value={formData.shankNumber}
                  onChange={handleChange}
                  borderRadius="lg"
                />
              </FormControl>
            </Grid>
          </MotionBox>
        )}

        <MotionBox
          mt={10}
          p={embedded ? 0 : 5}
          pt={embedded ? 6 : undefined}
          borderTop={embedded ? "1px solid" : undefined}
          borderColor={embedded ? "gray.200" : undefined}
          borderRadius={embedded ? "none" : "xl"}
          bg={embedded ? "transparent" : "#FAFBFC"}
          transition="0.4s"
          whileHover={embedded ? undefined : { scale: 1.01, boxShadow: "0 0 0 2px #E94E1B20" }}
        >
          <Heading as="h2" mb={4} fontWeight="700" color="#1E293B" size={embedded ? "md" : "lg"}>
            Lifecycle Timestamp
          </Heading>

          {isReadyStep && (
            <Grid templateColumns={{ base: "1fr", md: "repeat(2, 1fr)" }} gap={5}>
              <FormControl>
                <FormLabel>Withdraw date &amp; Time (Auto default / System date)</FormLabel>
                <Input
                  type="datetime-local"
                  name="issueDatetime"
                  value={formData.issueDatetime || formatNowInputDatetime()}
                  isReadOnly
                  bg="#f3f6fa"
                  borderRadius="lg"
                />
                <FormHelperText>ระบบ stamp ตอน submit → Status = Ready, Stamp date &amp; time of withdraw</FormHelperText>
              </FormControl>
              <FormControl>
                <FormLabel>Expire Date &amp; Time</FormLabel>
                <Input
                  type="datetime-local"
                  name="expireDatetime"
                  value={formData.expireDatetime}
                  isReadOnly
                  bg="#f3f6fa"
                  borderRadius="lg"
                />
                <FormHelperText>ดึงอัตโนมัติจาก stock batch ที่เลือก</FormHelperText>
              </FormControl>
            </Grid>
          )}

          {isUsingStep && (
            <Grid templateColumns={{ base: "1fr", md: "repeat(2, 1fr)" }} gap={5}>
              <FormControl>
                <FormLabel>Use Date &amp; Time <RequiredMark /></FormLabel>
                <Input
                  type="datetime-local"
                  name="useDatetime"
                  value={formData.useDatetime}
                  onChange={handleChange}
                  borderRadius="lg"
                />
              </FormControl>
              <FormControl>
                <FormLabel>Issue Date &amp; Time (optional reference)</FormLabel>
                <Input
                  type="datetime-local"
                  name="issueDatetime"
                  value={formData.issueDatetime}
                  onChange={handleChange}
                  borderRadius="lg"
                />
                <FormHelperText>
                  ใส่เพื่อช่วยตรวจลำดับเวลา (ถ้ายังไม่ได้โหลด record)
                </FormHelperText>
              </FormControl>
              <FormControl>
                <FormLabel>Expire Date &amp; Time (optional reference)</FormLabel>
                <Input
                  type="datetime-local"
                  name="expireDatetime"
                  value={formData.expireDatetime}
                  onChange={handleChange}
                  borderRadius="lg"
                />
              </FormControl>
              <FormControl>
                <FormLabel>Dispose Date &amp; Time (optional reference)</FormLabel>
                <Input
                  type="datetime-local"
                  name="disposeDatetime"
                  value={formData.disposeDatetime}
                  onChange={handleChange}
                  borderRadius="lg"
                />
              </FormControl>
            </Grid>
          )}

          {isDisposeStep && (
            <Grid templateColumns={{ base: "1fr", md: "repeat(2, 1fr)" }} gap={5}>
              <FormControl>
                <FormLabel>Dispose Date &amp; Time <RequiredMark /></FormLabel>
                <Input
                  type="datetime-local"
                  name="disposeDatetime"
                  value={formData.disposeDatetime}
                  onChange={handleChange}
                  borderRadius="lg"
                />
              </FormControl>
              <FormControl>
                <FormLabel>Use Date &amp; Time (optional reference)</FormLabel>
                <Input
                  type="datetime-local"
                  name="useDatetime"
                  value={formData.useDatetime}
                  onChange={handleChange}
                  borderRadius="lg"
                />
                <FormHelperText>
                  ใส่เพื่อช่วยตรวจลำดับเวลาเมื่ออัปเดต Dispose แบบ manual
                </FormHelperText>
              </FormControl>
              <FormControl>
                <FormLabel>Issue Date &amp; Time (optional reference)</FormLabel>
                <Input
                  type="datetime-local"
                  name="issueDatetime"
                  value={formData.issueDatetime}
                  onChange={handleChange}
                  borderRadius="lg"
                />
              </FormControl>
              <FormControl>
                <FormLabel>Expire Date &amp; Time (optional reference)</FormLabel>
                <Input
                  type="datetime-local"
                  name="expireDatetime"
                  value={formData.expireDatetime}
                  onChange={handleChange}
                  borderRadius="lg"
                />
              </FormControl>
            </Grid>
          )}
        </MotionBox>

        {isUsingStep && (
          <MotionBox
            mt={10}
            p={embedded ? 0 : 5}
            pt={embedded ? 6 : undefined}
            borderTop={embedded ? "1px solid" : undefined}
            borderColor={embedded ? "gray.200" : undefined}
            borderRadius={embedded ? "none" : "xl"}
            bg={embedded ? "transparent" : "#FAFBFC"}
            transition="0.4s"
            whileHover={embedded ? undefined : { scale: 1.01, boxShadow: "0 0 0 2px #E94E1B20" }}
          >
            <Heading as="h2" mb={4} fontWeight="700" color="#1E293B" size={embedded ? "md" : "lg"}>
              Nozzle Records (Optional)
            </Heading>
            {formData.nozzleRecords.map((record, index) => (
              <Grid
                templateColumns={{ base: "1fr", md: "repeat(2, 1fr)" }}
                gap={5}
                mb={3}
                key={index}
              >
                <FormControl>
                  <FormLabel>Nozzle {index + 1} LOT</FormLabel>
                  <Input
                    value={record.lot}
                    onChange={(event) => handleNozzleChange(index, "lot", event.target.value)}
                    borderRadius="lg"
                  />
                </FormControl>
                <FormControl>
                  <FormLabel>Nozzle {index + 1} No.</FormLabel>
                  <Input
                    value={record.nozzle}
                    onChange={(event) => handleNozzleChange(index, "nozzle", event.target.value)}
                    borderRadius="lg"
                  />
                </FormControl>
              </Grid>
            ))}
          </MotionBox>
        )}

        <MotionBox
          mt={10}
          p={embedded ? 0 : 5}
          pt={embedded ? 6 : undefined}
          borderTop={embedded ? "1px solid" : undefined}
          borderColor={embedded ? "gray.200" : undefined}
          borderRadius={embedded ? "none" : "xl"}
          bg={embedded ? "transparent" : "#FAFBFC"}
          transition="0.4s"
          whileHover={embedded ? undefined : { scale: 1.01, boxShadow: "0 0 0 2px #E94E1B20" }}
        >
          <Heading as="h2" mb={4} fontWeight="700" color="#1E293B" size={embedded ? "md" : "lg"}>
            Summary
          </Heading>
          <FormControl mb={4}>
            <FormLabel>Remark</FormLabel>
            <Textarea
              name="remark"
              value={formData.remark}
              onChange={handleChange}
              borderRadius="lg"
              placeholder={
                isReadyStep
                  ? "Optional note for withdraw / usage preparation"
                  : isUsingStep
                  ? "Optional note for using update"
                  : "Optional note for dispose update"
              }
            />
          </FormControl>
        </MotionBox>

        {!isReadyStep && lastPreparedPayload && (
          <MotionBox
            mt={10}
            p={embedded ? 0 : 5}
            pt={embedded ? 6 : undefined}
            borderTop={embedded ? "1px solid" : undefined}
            borderColor={embedded ? "gray.200" : undefined}
            borderRadius={embedded ? "none" : "xl"}
            bg={embedded ? "transparent" : "#FAFBFC"}
            transition="0.4s"
            whileHover={embedded ? undefined : { scale: 1.01, boxShadow: "0 0 0 2px #007A5320" }}
          >
            <Heading as="h2" mb={4} fontWeight="700" color="#1E293B" size={embedded ? "md" : "lg"}>
              API Payload Preview (Lifecycle Update)
            </Heading>
            <Textarea
              value={JSON.stringify(lastPreparedPayload, null, 2)}
              isReadOnly
              minH="220px"
              fontFamily="mono"
              fontSize="sm"
              bg="white"
              borderRadius="lg"
            />
          </MotionBox>
        )}

        <motion.div whileHover={embedded ? undefined : { scale: 1.02 }}>
          <Button
            w="100%"
            bg={activeStepConfig.accent}
            color="white"
            size="lg"
            borderRadius={embedded ? "lg" : "2xl"}
            mt={6}
            fontWeight="700"
            _hover={{
              bg: isReadyStep ? "#C23E11" : activeStepConfig.accent,
              boxShadow: embedded ? "none" : "0 8px 20px rgba(0,0,0,0.15)",
            }}
            transition="0.25s"
            onClick={handleSubmit}
            isLoading={isSubmitting}
            loadingText={isReadyStep ? "Saving..." : "Updating..."}
          >
            {isReadyStep
              ? "Submit"
              : !activeEndpointConfig.enabled
              ? `Prepare ${activeStepConfig.status} Payload`
              : `Submit ${activeStepConfig.status} Update`}
          </Button>
        </motion.div>

        {!(embedded && isSingleStepMode) && (
          <Box textAlign="center" mt={8} fontSize="sm" color="gray.500">
            {isReadyStep
              ? "Withdraw step creates the usage record (status Ready). Using/Dispose are updated later via lifecycle steps."
              : "Lifecycle update step prepares API payload and validation flow. Backend endpoint can be enabled later without UI rewrite."}
          </Box>
        )}
      </MotionBox>
    </Box>
  );
};

export default AdhesiveForm;
