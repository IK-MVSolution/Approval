import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "../../../styles/formhome.css";
import {
  Badge,
  Box,
  Button,
  Flex,
  FormControl,
  FormLabel,
  Grid,
  GridItem,
  Heading,
  HStack,
  IconButton,
  Image,
  Input,
  InputGroup,
  InputLeftElement,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Select,
  SimpleGrid,
  Stack,
  Tab,
  TabList,
  Table,
  Tbody,
  Td,
  Text,
  Textarea,
  Th,
  Thead,
  Tabs,
  Tooltip,
  Tr,
  useDisclosure,
  useToast,
} from "@chakra-ui/react";
import {
  RepeatIcon,
  TimeIcon,
  ExternalLinkIcon,
  WarningTwoIcon,
  CheckCircleIcon,
  EditIcon,
  DeleteIcon,
  SearchIcon,
} from "@chakra-ui/icons";
import { FiHome } from "react-icons/fi";
import nhkLogo from "../../../assets/login-illustration.png";
import NotificationBell from "../../../components/NotificationBell";
import nozzleApi from "../../../api/nozzle";
import NozzleDashboardSection from "./components/NozzleDashboardSection";
import NozzleFlowModals from "./components/NozzleFlowModals";
import NozzleUpdateSection from "./components/NozzleUpdateSection";
import NozzleReceiveSection from "./components/NozzleReceiveSection";
import NozzleWithdrawSection from "./components/NozzleWithdrawSection";
import { parseNozzleQrString, sanitizeText, validateWithdrawForm } from "../../../api/nozzleFlowUtils";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { getAuthItem } from "../../../utils/authStorage";

const DashboardReceiveIcon = () => (
  <svg viewBox="0 0 64 64" width="40" height="40" aria-hidden="true">
    <rect x="14" y="28" width="36" height="20" rx="6" fill="#E0F2FE" stroke="#0F766E" strokeWidth="2.5" />
    <path d="M32 10v16" stroke="#0F766E" strokeWidth="3.5" strokeLinecap="round" />
    <path d="m24 20 8 8 8-8" fill="none" stroke="#0F766E" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M22 35h20" stroke="#0F766E" strokeWidth="2.5" strokeLinecap="round" />
    <circle cx="32" cy="41" r="4" fill="#14B8A6" />
  </svg>
);

const DashboardWithdrawIcon = () => (
  <svg viewBox="0 0 64 64" width="40" height="40" aria-hidden="true">
    <rect x="14" y="28" width="36" height="20" rx="6" fill="#FFF7ED" stroke="#C2410C" strokeWidth="2.5" />
    <path d="M32 26V10" stroke="#C2410C" strokeWidth="3.5" strokeLinecap="round" />
    <path d="m24 18 8-8 8 8" fill="none" stroke="#C2410C" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M22 35h20" stroke="#C2410C" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M36 41h8" stroke="#EA580C" strokeWidth="3" strokeLinecap="round" />
    <circle cx="28" cy="41" r="4" fill="#FB923C" />
  </svg>
);

const DashboardUpdateIcon = () => (
  <svg viewBox="0 0 64 64" width="40" height="40" aria-hidden="true">
    <circle cx="32" cy="32" r="16" fill="#EFF6FF" stroke="#1D4ED8" strokeWidth="2.5" />
    <path d="M32 20a12 12 0 0 1 10 5.5" fill="none" stroke="#1D4ED8" strokeWidth="3" strokeLinecap="round" />
    <path d="m43 22 .5 7-6-3" fill="none" stroke="#1D4ED8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M32 44a12 12 0 0 1-10-5.5" fill="none" stroke="#2563EB" strokeWidth="3" strokeLinecap="round" />
    <path d="m21 42-.5-7 6 3" fill="none" stroke="#2563EB" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="32" cy="32" r="4" fill="#60A5FA" />
  </svg>
);

const STATUS_CONFIG = {
  Stock: {
    label: "Stock (Receive complete)",
    icon: RepeatIcon,
    color: "teal.500",
    accent: "teal.50",
  },
  Ready: {
    label: "Ready (Withdraw complete)",
    icon: CheckCircleIcon,
    color: "cyan.500",
    accent: "cyan.50",
  },
  Using: {
    label: "Using",
    icon: TimeIcon,
    color: "orange.500",
    accent: "orange.50",
  },
  Cleaning: {
    label: "Cleaning",
    icon: ExternalLinkIcon,
    color: "blue.500",
    accent: "blue.50",
  },
  Washing: {
    label: "Cleaning (legacy)",
    icon: ExternalLinkIcon,
    color: "blue.500",
    accent: "blue.50",
  },
  NG: {
    label: "NG",
    icon: WarningTwoIcon,
    color: "pink.500",
    accent: "pink.50",
  },
  Dispose: {
    label: "Dispose",
    icon: WarningTwoIcon,
    color: "red.500",
    accent: "red.50",
  },
  Out: {
    label: "Out (Scan Out complete)",
    icon: CheckCircleIcon,
    color: "purple.500",
    accent: "purple.50",
  },
};

const STATUS_ORDER = ["Stock", "Ready", "Using", "Cleaning", "Washing", "NG", "Dispose", "Out"];
const UPDATE_STATUS_ORDER = STATUS_ORDER.filter((status) => status !== "Stock");

const ACTION_BUTTONS = {
  Stock: [
    { label: "Withdraw", action: "withdraw", colorScheme: "teal" },
    { label: "Balance the nozzle stock", action: "balance_stock", colorScheme: "yellow" },
    { label: "Scan Out", action: "scan_out", colorScheme: "purple" },
  ],
  Ready: [
    { label: "Using", action: "start_using", colorScheme: "orange" },
    { label: "Cleaning", action: "to_cleaning", colorScheme: "blue" },
    { label: "Dispose", action: "dispose", colorScheme: "red" },
  ],
  Using: [
    { label: "Cleaning", action: "return_for_wash", colorScheme: "blue" },
  ],
  Cleaning: [
    { label: "Cleaning OK -> Stock", action: "wash_ok", colorScheme: "green" },
    { label: "Cleaning NG -> Dispose", action: "wash_ng", colorScheme: "red" },
  ],
  Washing: [
    { label: "Cleaning OK -> Stock", action: "wash_ok", colorScheme: "green" },
    { label: "Cleaning NG -> Dispose", action: "wash_ng", colorScheme: "pink" },
  ],
  NG: [{ label: "Scan Out", action: "scan_out", colorScheme: "purple" }],
  Dispose: [],
  Out: [],
};

const CORPORATE_CARD_PROPS = {
  bg: "white",
  borderRadius: "20px",
  borderWidth: "1px",
  borderColor: "#D9E2EC",
  boxShadow: "0 10px 28px rgba(15, 23, 42, 0.05)",
};

const CORPORATE_SECTION_BADGE_PROPS = {
  bg: "#F8FAFC",
  color: "#475569",
  borderRadius: "10px",
  borderWidth: "1px",
  borderColor: "#D9E2EC",
  px: 3.5,
  py: 1.5,
  fontSize: "11px",
  letterSpacing: "0.1em",
};

const FLOW_TAB_STYLE_PROPS = {
  borderRadius: "12px",
  fontWeight: "600",
  fontSize: "sm",
  minW: { base: "120px", md: "160px" },
  px: { base: 4, md: 6 },
  py: 2.5,
  color: "gray.600",
  _selected: {
    color: "#0F172A",
    bg: "white",
    borderWidth: "1px",
    borderColor: "#D7E0EA",
    boxShadow: "0 8px 18px rgba(15, 23, 42, 0.06)",
  },
  _hover: { color: "#0F172A", bg: "rgba(255,255,255,0.72)" },
};

function SectionHeading({ stepLabel, title, description, aside = null }) {
  return (
    <Flex
      direction={{ base: "column", lg: "row" }}
      align={{ base: "flex-start", lg: "center" }}
      justify="space-between"
      gap={4}
      mb={6}
    >
      <Stack spacing={1}>
        <Badge alignSelf="flex-start" {...CORPORATE_SECTION_BADGE_PROPS}>
          {stepLabel}
        </Badge>
        <Heading size="md" color="#0F172A">
          {title}
        </Heading>
        {description ? (
          <Text fontSize="sm" color="#64748B" maxW="760px">
            {description}
          </Text>
        ) : null}
      </Stack>
      {aside}
    </Flex>
  );
}

function StockFilterInputs({ stockFilters, onChange, className = "", maxWidths = {} }) {
  return (
    <Flex className={className} gap={3} mb={4} flexWrap="wrap" align="center">
      <Input
        placeholder="Nozzle name"
        value={stockFilters.nozzleName}
        onChange={(e) => onChange("nozzleName", e.target.value)}
        maxW={maxWidths.nozzleName || "200px"}
        size="sm"
        bg="white"
      />
      <Input
        placeholder="Model"
        value={stockFilters.model}
        onChange={(e) => onChange("model", e.target.value)}
        maxW={maxWidths.model || "180px"}
        size="sm"
        bg="white"
      />
      <Input
        placeholder="Nozzle Part no."
        value={stockFilters.nozzlePartNo}
        onChange={(e) => onChange("nozzlePartNo", e.target.value)}
        maxW={maxWidths.nozzlePartNo || "200px"}
        size="sm"
        bg="white"
      />
      <Button className="nozzle-inline-search" size="sm" colorScheme="teal" leftIcon={<SearchIcon />}>
        Search
      </Button>
    </Flex>
  );
}

const sectionOptions = ["MFG1", "MFG2", "QA", "ENG"];
const nozzleTypeOptions = ["INS-DSA", "INS-CLA", "GND-CLA", "DRV-DSA", "DRV-CLA"];

// Dropdown lists (customer spec)
const MODEL_OPTIONS = ["Iris", "Pine", "Trident", "Ranseur", "Kagra-LN05"];

const NOZZLE_NAME_OPTIONS = [
  "Iris V20's Multi Nozzle GND",
  "Iris V20's Multi Nozzle INS",
  "Iris V20's Multi Nozzle DRV(L)",
  "Iris V20's Multi Nozzle DRV(R)",
  "Multi-nozzle for INS(Pine)",
  "Multi-nozzle for DRV/GND(Pine)",
  "CLA INS 101A",
  "CLA DRV/GND 102A",
  "DSA INS1-0",
  "DSA GND3-0",
  "DSA DRV L1-0",
  "DSA DRV R1-0",
  "(DSA) GND Multi Nozzle (Trident 4.X)",
  "INS",
  "GND",
  "DRV-L",
  "DRV-R",
  "CLA-DRV",
  "CLA-GND",
  "CLA-SF1",
  "CLA-SF2",
  "DSA DRV L",
  "DSA DRV R",
  "DSA INS",
  "DSA FIL",
  "DSA GND",
];

const NOZZLE_PART_NO_OPTIONS = [
  "MLN13-001-138",
  "MLN14-001-124",
  "MLN14-016-1L",
  "MLN14-016-1R",
  "MLN17-029-101A-R02",
  "MLN17-029-102A-R02",
  "MLN22-044-101A-R00",
  "MLN22-044-102A-R01",
  "MLN21-039-Q21-R01",
  "MLN21-039-Q43-R00",
  "MLN21-039M-QL1-R02",
  "MLN21-039M-QR1-R01",
  "MLN23-045-TL1-R01",
  "MLN23-045-TR1-R01",
  "MLN21-039-Q44",
  "MLN23-046-V21-R01",
  "MLN23-039-V31-R00",
  "MLN23-046-VL1 R00",
  "MLN23-046-VR1 R00",
  "MLN20-036-005-R00",
  "MLN20-036-006-R00",
  "MLN20-036-002-R00",
  "MLN20-036-003-R00",
  "MLN20-037-NL1-R01",
  "MLN20-037-NR1-R01",
  "MLN20-035-003A-R00",
  "KFN001-005-R02",
  "MLN20-035-005N-R00",
];

const REASON_OPTIONS = [
  "Routine change",
  "Set up Line",
  "Nozzle Damage",
  "Prototype",
  "Trial",
  "Other",
];

const FLOW_TAB_ORDER = ["receive", "withdraw", "update"];
const FLOW_TAB_KEYS = new Set(FLOW_TAB_ORDER);
const WITHDRAW_DRAFT_STORAGE_KEY = "nozzle-flow-withdraw-draft";

const defaultFormState = (overrides = {}) => ({
  userIssue: "",
  section: "MFG2",
  registerDate: new Date().toISOString().slice(0, 16),
  line: "",
  model: "",
  nozzleType: "",
  tagNo: "",
  scanOutDate: "",
  status: "Stock",
  remarks: "",
  requesterId: "",
  requestName: "",
  nozzleName: "",
  nozzlePartNo: "",
  qty: "",
  ...overrides,
});

const createWithdrawFormState = (requestName = "") => ({
  issueDate: new Date().toISOString().slice(0, 16),
  requesterId: "",
  requestName: requestName || "",
  withdrawQty: 1,
  nozzleQrRaw: "",
  nozzleModel: "",
  nozzleLineNo: "",
  nozzleNumber: "",
  shankNumber: "",
  adhesiveBatchNo: "",
  reason: "",
});

const readSessionDraft = (key) => {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const writeSessionDraft = (key, value) => {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage failures and keep the live form usable.
  }
};

const clearSessionDraft = (key) => {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage failures and keep the live form usable.
  }
};

const formatDisplayDate = (value) => {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString("th-TH", {
    timeZone: "Asia/Bangkok",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const formatInputDateTime = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const tzOffset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - tzOffset).toISOString().slice(0, 16);
};

const toLowerSafe = (value) => String(value || "").toLowerCase();
const toDateIsoKey = (value) => {
  const raw = String(value || "");
  return raw ? raw.slice(0, 10) : "";
};


function NozzleFlowPage() {
  const toast = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const role = useMemo(() => {
    const raw = getAuthItem("role") || "";
    return raw.toLowerCase().trim().replace(/\s+/g, "_");
  }, []);
  const roleLabel = useMemo(() => {
    const value = (role || "guest").toUpperCase().replace(/_/g, " ");
    return value || "GUEST";
  }, [role]);
  const storedUserName = useMemo(() => {
    try {
      const name = getAuthItem("name") || getAuthItem("username") || "";
      if (name) return name;
      const rawUser = getAuthItem("user");
      if (rawUser) {
        const parsed = JSON.parse(rawUser);
        if (parsed?.name) return parsed.name;
      }
      const email = getAuthItem("email") || "";
      if (email) return email.split("@")[0] || "";
    } catch {
      return "";
    }
    return "";
  }, []);
  const userEmail = useMemo(() => {
    try {
      const rawUser = getAuthItem("user");
      if (rawUser) {
        const parsed = JSON.parse(rawUser);
        if (parsed?.email) return parsed.email;
      }
    } catch {
      return getAuthItem("email") || getAuthItem("userEmail") || "";
    }
    return getAuthItem("email") || getAuthItem("userEmail") || "";
  }, []);
  const displayName = useMemo(
    () => storedUserName || (userEmail ? userEmail.split("@")[0] : "ผู้ใช้งาน"),
    [storedUserName, userEmail]
  );
  const queryParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const [formState, setFormState] = useState(() =>
    defaultFormState({
      userIssue: storedUserName,
      requestName: storedUserName,
      line: queryParams.get("line") || "",
      tagNo: queryParams.get("nozzle") || "",
    })
  );
  const [records, setRecords] = useState([]);
  const [summary, setSummary] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [filters, setFilters] = useState({
    status: queryParams.get("status") || "",
    line: queryParams.get("line") || "",
    tag: queryParams.get("nozzle") || "",
    search: queryParams.get("nozzle") || "",
  });
  const [operatorName, setOperatorName] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [actionLoadingKey, setActionLoadingKey] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const withdrawDraftHydratedRef = useRef(false);
  const lastQueryRef = useRef(
    JSON.stringify({
      nozzle: queryParams.get("nozzle") || "",
      status: queryParams.get("status") || "",
      line: queryParams.get("line") || "",
    })
  );
  const { isOpen: isDisposeOpen, onOpen: onDisposeOpen, onClose: onDisposeClose } = useDisclosure();
  const { isOpen: isBalanceOpen, onOpen: onBalanceOpen, onClose: onBalanceClose } = useDisclosure();
  const [withdrawTarget, setWithdrawTarget] = useState(null);
  const [disposeTarget, setDisposeTarget] = useState(null);
  const [balanceTarget, setBalanceTarget] = useState(null);
  const [withdrawForm, setWithdrawForm] = useState(() => createWithdrawFormState(storedUserName));
  const [disposeReason, setDisposeReason] = useState("");
  const [disposeActionKey, setDisposeActionKey] = useState("dispose");
  const [balanceForm, setBalanceForm] = useState({
    balancedQty: "",
    note: "",
  });
  const [masterOptions, setMasterOptions] = useState({ model: [], nozzle_name: [], part_no: [], reason: [] });
  const { isOpen: isManageOptionsOpen, onOpen: onManageOptionsOpen, onClose: onManageOptionsClose } = useDisclosure();

  const isEditing = editingId !== null;
  const canManageNozzleRecords = role === "admin";
  const canManageMasterOptions = role === "admin";
  const canBalanceStock = ["admin", "store"].includes(role);
  const activeTab = useMemo(() => {
    const tab = (queryParams.get("tab") || "").trim().toLowerCase();
    if (FLOW_TAB_KEYS.has(tab)) return tab;
    const legacyView = (queryParams.get("view") || "").trim().toLowerCase();
    return legacyView === "form" ? "receive" : "";
  }, [queryParams]);
  const activeTabHeaderLabel =
    activeTab === "withdraw"
      ? "Withdraw Form"
      : activeTab === "update"
        ? "Update Panel"
        : "Deposit";
  const viewMode = activeTab ? "form" : "dashboard";
  const tabIndex = activeTab ? Math.max(0, FLOW_TAB_ORDER.indexOf(activeTab)) : 0;
  const setNozzleTab = useCallback(
    (nextTab) => {
      const normalizedTab = String(nextTab || "").trim().toLowerCase();
      const targetTab = FLOW_TAB_KEYS.has(normalizedTab) ? normalizedTab : "";
      const currentTab = (() => {
        const params = new URLSearchParams(location.search);
        const tab = (params.get("tab") || "").trim().toLowerCase();
        if (FLOW_TAB_KEYS.has(tab)) return tab;
        const legacyView = (params.get("view") || "").trim().toLowerCase();
        return legacyView === "form" ? "receive" : "";
      })();
      if (currentTab === targetTab) {
        return;
      }
      const params = new URLSearchParams(location.search);
      if (targetTab) {
        params.set("tab", targetTab);
      } else {
        params.delete("tab");
      }
      params.delete("view");
      const search = params.toString();
      navigate(
        {
          pathname: location.pathname,
          search: search ? `?${search}` : "",
        },
        { replace: true }
      );
    },
    [location.pathname, location.search, navigate]
  );
  const getVisibleActionButtons = useCallback(
    (status) =>
      (ACTION_BUTTONS[status] || []).filter(
        (button) => button.action !== "balance_stock" || canBalanceStock
      ),
    [canBalanceStock]
  );

  const loadMasterOptions = useCallback(async () => {
    try {
      const res = await nozzleApi.getMasterOptions();
      const list = Array.isArray(res) ? res : [];
      const byType = { model: [], nozzle_name: [], part_no: [], reason: [] };
      list.forEach((o) => {
        const t = (o.optionType || o.option_type || "").replace(/-/g, "_");
        if (byType[t]) byType[t].push({ id: o.id, value: o.value || o.label, label: o.label || o.value });
      });
      setMasterOptions(byType);
    } catch (e) {
      console.warn("Nozzle master options load failed, using defaults", e);
      setMasterOptions({
        model: MODEL_OPTIONS.map((v) => ({ id: 0, value: v, label: v })),
        nozzle_name: NOZZLE_NAME_OPTIONS.map((v) => ({ id: 0, value: v, label: v })),
        part_no: NOZZLE_PART_NO_OPTIONS.map((v) => ({ id: 0, value: v, label: v })),
        reason: REASON_OPTIONS.map((v) => ({ id: 0, value: v, label: v })),
      });
    }
  }, []);

  useEffect(() => {
    loadMasterOptions();
  }, [loadMasterOptions]);

  const modelOptions = useMemo(
    () =>
      masterOptions.model?.length
        ? masterOptions.model
        : [],
    [masterOptions.model]
  );
  const nozzleNameOptions = useMemo(
    () =>
      masterOptions.nozzle_name?.length
        ? masterOptions.nozzle_name
        : [],
    [masterOptions.nozzle_name]
  );
  const partNoOptions = useMemo(
    () =>
      masterOptions.part_no?.length
        ? masterOptions.part_no
        : [],
    [masterOptions.part_no]
  );
  const reasonOptions = useMemo(
    () =>
      masterOptions.reason?.length
        ? masterOptions.reason
        : [],
    [masterOptions.reason]
  );

  const clearWithdrawDraft = useCallback(() => {
    clearSessionDraft(WITHDRAW_DRAFT_STORAGE_KEY);
  }, []);

  const resetWithdrawSelection = useCallback(() => {
    withdrawDraftHydratedRef.current = true;
    setWithdrawTarget(null);
    setWithdrawForm(createWithdrawFormState(storedUserName));
    clearWithdrawDraft();
  }, [clearWithdrawDraft, storedUserName]);

  const [manageNewValues, setManageNewValues] = useState({ model: "", nozzle_name: "", part_no: "", reason: "" });
  const [manageOptionsLoading, setManageOptionsLoading] = useState(false);

  const handleAddOption = async (optionType, value) => {
    if (!canManageMasterOptions) return;
    const v = (value || "").trim();
    if (!v) return;
    setManageOptionsLoading(true);
    try {
      await nozzleApi.addMasterOption({ optionType, value: v, label: v });
      toast({ title: "เพิ่มรายการเรียบร้อย", status: "success", duration: 2000 });
      await loadMasterOptions();
      setManageNewValues((prev) => ({ ...prev, [optionType]: "" }));
    } catch (e) {
      toast({ title: e?.response?.data?.error || "เพิ่มไม่สำเร็จ", status: "error", duration: 3000 });
    } finally {
      setManageOptionsLoading(false);
    }
  };

  const handleRemoveOption = async (optionType, id) => {
    if (!canManageMasterOptions) return;
    if (!id) return;
    setManageOptionsLoading(true);
    try {
      await nozzleApi.removeMasterOption(id);
      toast({ title: "ลบรายการเรียบร้อย", status: "success", duration: 2000 });
      await loadMasterOptions();
    } catch (e) {
      toast({ title: "ลบไม่สำเร็จ", status: "error", duration: 3000 });
    } finally {
      setManageOptionsLoading(false);
    }
  };

  const handleFormChange = (field) => (event) => {
    const { value } = event.target;
    setFormState((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleFilterChange = (field) => (event) => {
    const { value } = event.target;
    setFilters((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const resetForm = () => {
    setFormState(defaultFormState({ userIssue: storedUserName, requestName: storedUserName }));
    setEditingId(null);
  };

  const loadSummary = useCallback(async () => {
    try {
      const response = await nozzleApi.summary();
      setSummary(response);
    } catch (error) {
      console.error("Failed to load nozzle summary", error);
    }
  }, []);

  const loadRecords = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const response = await nozzleApi.list();
      setRecords(Array.isArray(response) ? response : []);
    } catch (error) {
      setLoadError(error?.message || "ไม่สามารถโหลดข้อมูลหัวฉีดได้");
      setRecords([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  const refreshDashboardData = useCallback(() => {
    loadRecords();
    loadSummary();
  }, [loadRecords, loadSummary]);

  useEffect(() => {
    let interval = null;
    const startPolling = () => {
      if (interval) return;
      interval = setInterval(() => {
        refreshDashboardData();
      }, 60000);
    };
    const stopPolling = () => {
      if (interval) { clearInterval(interval); interval = null; }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        refreshDashboardData();
        startPolling();
      } else {
        stopPolling();
      }
    };
    startPolling();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopPolling();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [refreshDashboardData]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const nozzleQuery = params.get("nozzle") || "";
    const statusQuery = params.get("status") || "";
    const lineQuery = params.get("line") || "";
    const relevantQuery = JSON.stringify({
      nozzle: nozzleQuery,
      status: statusQuery,
      line: lineQuery,
    });
    if (relevantQuery === lastQueryRef.current) {
      return;
    }
    lastQueryRef.current = relevantQuery;
    setFilters({ status: statusQuery, line: lineQuery, tag: nozzleQuery, search: nozzleQuery });
    if (nozzleQuery || lineQuery) {
      setFormState((prev) => ({
        ...prev,
        tagNo: nozzleQuery || prev.tagNo,
        line: lineQuery || prev.line,
      }));
    }
  }, [location.search]);

  useEffect(() => {
    if (activeTab !== "withdraw" || withdrawDraftHydratedRef.current) {
      return;
    }
    withdrawDraftHydratedRef.current = true;
    const draft = readSessionDraft(WITHDRAW_DRAFT_STORAGE_KEY);
    if (!draft?.form) {
      return;
    }
    const matchedRecord = Array.isArray(records)
      ? records.find((record) => Number(record.id) === Number(draft.targetId))
      : null;
    const nextTarget = matchedRecord || draft.targetSnapshot || null;
    if (nextTarget) {
      setWithdrawTarget(nextTarget);
    }
    setWithdrawForm({
      ...createWithdrawFormState(storedUserName),
      ...draft.form,
      requestName: draft.form?.requestName || storedUserName || "",
    });
  }, [activeTab, records, storedUserName]);

  useEffect(() => {
    if (!withdrawTarget) {
      return;
    }
    writeSessionDraft(WITHDRAW_DRAFT_STORAGE_KEY, {
      targetId: withdrawTarget.id || null,
      targetSnapshot: {
        id: withdrawTarget.id || null,
        tagNo: withdrawTarget.tagNo || "",
        nozzleName: withdrawTarget.nozzleName || "",
        nozzlePartNo: withdrawTarget.nozzlePartNo || "",
        model: withdrawTarget.model || "",
        qty: withdrawTarget.qty != null ? withdrawTarget.qty : 1,
        status: withdrawTarget.status || "",
      },
      form: withdrawForm,
      updatedAt: new Date().toISOString(),
    });
  }, [withdrawForm, withdrawTarget]);

  useEffect(() => {
    if (!withdrawTarget?.id || !Array.isArray(records) || records.length === 0) {
      return;
    }
    const matchedRecord = records.find((record) => Number(record.id) === Number(withdrawTarget.id));
    if (!matchedRecord) {
      return;
    }
    if (
      matchedRecord.status !== withdrawTarget.status ||
      matchedRecord.nozzleName !== withdrawTarget.nozzleName ||
      matchedRecord.tagNo !== withdrawTarget.tagNo ||
      matchedRecord.nozzlePartNo !== withdrawTarget.nozzlePartNo ||
      matchedRecord.model !== withdrawTarget.model ||
      matchedRecord.qty !== withdrawTarget.qty
    ) {
      setWithdrawTarget(matchedRecord);
    }
  }, [records, withdrawTarget]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const tagNo = sanitizeText(formState.tagNo) || sanitizeText(formState.nozzlePartNo);
    const required = !!(formState.requesterId?.trim() && formState.requestName?.trim() && formState.model && (tagNo || formState.nozzlePartNo?.trim()) && (formState.qty !== "" && formState.qty != null));
    if (!required && !isEditing) {
      toast({
        title: "กรุณากรอกข้อมูลให้ครบ (Deposit)",
        description: "Requester ID, Request name, Model, Nozzle name/Part no., Qty จำเป็น",
        status: "warning",
        duration: 4000,
      });
      return;
    }
    if (!tagNo && !formState.nozzlePartNo?.trim()) {
      toast({
        title: "กรุณาระบุ Tag No. หรือ Nozzle Part no.",
        status: "warning",
        duration: 4000,
      });
      return;
    }

    const payload = {
      userIssue: sanitizeText(formState.userIssue) || sanitizeText(formState.requestName),
      section: sanitizeText(formState.section),
      registerDate: formState.registerDate
        ? new Date(formState.registerDate).toISOString()
        : undefined,
      line: sanitizeText(formState.line),
      model: sanitizeText(formState.model),
      nozzleType: formState.nozzleType || formState.model || "INS-DSA",
      tagNo: tagNo || formState.nozzlePartNo?.trim() || formState.nozzleName?.trim(),
      scanOutDate: formState.scanOutDate
        ? new Date(formState.scanOutDate).toISOString()
        : undefined,
      status: formState.status,
      remarks: sanitizeText(formState.remarks),
      requesterId: sanitizeText(formState.requesterId),
      requestName: sanitizeText(formState.requestName),
      nozzleName: sanitizeText(formState.nozzleName),
      nozzlePartNo: sanitizeText(formState.nozzlePartNo),
      qty: formState.qty !== "" && formState.qty != null ? Number(formState.qty) : undefined,
    };

    setIsSubmitting(true);
    try {
      if (isEditing) {
        await nozzleApi.update(editingId, payload);
        toast({
          title: "อัปเดตข้อมูลหัวฉีดเรียบร้อย",
          status: "success",
          duration: 3000,
        });
      } else {
        await nozzleApi.create(payload);
        toast({
          title: "บันทึกข้อมูลหัวฉีดเรียบร้อย",
          status: "success",
          duration: 3000,
        });
      }
      resetForm();
      await loadRecords();
      await loadSummary();
    } catch (error) {
      const message =
        error?.response?.data?.error ||
        error?.message ||
        "ไม่สามารถบันทึกข้อมูลหัวฉีดได้";
      toast({
        title: "เกิดข้อผิดพลาด",
        description: message,
        status: "error",
        duration: 4000,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEditRecord = (record) => {
    if (!canManageNozzleRecords) {
      toast({
        title: "เฉพาะ Admin เท่านั้นที่แก้ไขรายการได้",
        status: "error",
        duration: 3000,
      });
      return;
    }
    setEditingId(record.id);
    setFormState({
      userIssue: record.userIssue || "",
      section: record.section || "MFG2",
      registerDate: formatInputDateTime(record.registerDate) || new Date().toISOString().slice(0, 16),
      line: record.line || "",
      model: record.model || "",
      nozzleType: record.nozzleType || "",
      tagNo: record.tagNo || "",
      scanOutDate: formatInputDateTime(record.scanOutDate),
      status: record.status || "Stock",
      remarks: record.remarks || "",
      requesterId: record.requesterId || "",
      requestName: record.requestName || record.userIssue || "",
      nozzleName: record.nozzleName || "",
      nozzlePartNo: record.nozzlePartNo || record.tagNo || "",
      qty: record.qty != null ? record.qty : "",
    });
    setNozzleTab("receive");
  };

  const handleDeleteRecord = async (record) => {
    if (!canManageNozzleRecords) {
      toast({
        title: "เฉพาะ Admin เท่านั้นที่ลบรายการได้",
        status: "error",
        duration: 3000,
      });
      return;
    }
    const confirmed = window.confirm(
      `ต้องการลบหัวฉีด Tag ${record.tagNo || "-"} ออกจากระบบหรือไม่?`
    );
    if (!confirmed) return;

    setDeletingId(record.id);
    try {
      await nozzleApi.remove(record.id);
      toast({
        title: "ลบข้อมูลเรียบร้อย",
        status: "success",
        duration: 3000,
      });
      if (editingId === record.id) {
        resetForm();
      }
      await loadRecords();
      await loadSummary();
    } catch (error) {
      const message = error?.message || "ไม่สามารถลบข้อมูลหัวฉีดได้";
      toast({
        title: "เกิดข้อผิดพลาด",
        description: message,
        status: "error",
        duration: 4000,
      });
    } finally {
      setDeletingId(null);
    }
  };

  const openWithdrawFormForRecord = useCallback(
    (record) => {
      withdrawDraftHydratedRef.current = true;
      clearWithdrawDraft();
      setWithdrawTarget(record);
      setWithdrawForm(createWithdrawFormState(storedUserName));
      setNozzleTab("withdraw");
    },
    [clearWithdrawDraft, setNozzleTab, storedUserName]
  );

  const handleActionClick = (record, actionKey) => {
    if (actionKey === "withdraw") {
      openWithdrawFormForRecord(record);
      return;
    }
    if (actionKey === "dispose" || actionKey === "wash_ng") {
      setDisposeTarget(record);
      setDisposeReason("");
      setDisposeActionKey(actionKey);
      onDisposeOpen();
      return;
    }
    if (actionKey === "balance_stock") {
      if (!canBalanceStock) {
        toast({
          title: "เฉพาะ admin/store เท่านั้นที่ Balance stock ได้",
          status: "error",
          duration: 3000,
        });
        return;
      }
      setBalanceTarget(record);
      setBalanceForm({
        balancedQty: record.qty != null ? String(record.qty) : "1",
        note: "",
      });
      onBalanceOpen();
      return;
    }
    handleAction(record, actionKey);
  };

  const handleAction = async (record, actionKey, extraPayload = {}) => {
    const actionMeta = getVisibleActionButtons(record.status)?.find((btn) => btn.action === actionKey);
    setActionLoadingKey(`${record.id}-${actionKey}`);
    try {
      await nozzleApi.applyAction(record.id, {
        action: actionKey,
        performedBy: sanitizeText(operatorName),
        ...extraPayload,
      });
      toast({
        title: "อัปเดตสถานะสำเร็จ",
        description: `ดำเนินการ "${actionMeta?.label ?? actionKey}" สำเร็จ`,
        status: "success",
        duration: 3000,
      });
      await loadRecords();
      await loadSummary();
      if (actionKey === "dispose") onDisposeClose();
      if (actionKey === "wash_ng") onDisposeClose();
      if (actionKey === "balance_stock") onBalanceClose();
      return true;
    } catch (error) {
      const message =
        error?.response?.data?.error ||
        error?.message ||
        "ไม่สามารถเปลี่ยนสถานะหัวฉีดได้";
      toast({
        title: "เกิดข้อผิดพลาด",
        description: message,
        status: "error",
        duration: 4000,
      });
      return false;
    } finally {
      setActionLoadingKey(null);
    }
  };

  const handleWithdrawSubmit = async () => {
    if (!withdrawTarget) return;
    const validationMessage = validateWithdrawForm(withdrawForm);
    if (validationMessage) {
      toast({
        title: "กรอกข้อมูล Withdraw ไม่ครบ",
        description: validationMessage,
        status: "warning",
        duration: 3500,
      });
      return;
    }
    const payload = {
      issueDate: withdrawForm.issueDate ? new Date(withdrawForm.issueDate).toISOString() : undefined,
      requesterId: sanitizeText(withdrawForm.requesterId),
      requestName: sanitizeText(withdrawForm.requestName),
      withdrawQty: Number(withdrawForm.withdrawQty) || 1,
      nozzleQrRaw: sanitizeText(withdrawForm.nozzleQrRaw),
      nozzleModel: sanitizeText(withdrawForm.nozzleModel),
      nozzleLineNo: sanitizeText(withdrawForm.nozzleLineNo),
      nozzleNumber: sanitizeText(withdrawForm.nozzleNumber),
      shankNumber: sanitizeText(withdrawForm.shankNumber),
      adhesiveBatchNo: sanitizeText(withdrawForm.adhesiveBatchNo),
      reason: sanitizeText(withdrawForm.reason),
    };
    const success = await handleAction(withdrawTarget, "withdraw", payload);
    if (success) {
      resetWithdrawSelection();
    }
  };

  const handleDisposeSubmit = () => {
    if (!disposeTarget) return;
    handleAction(disposeTarget, disposeActionKey, { note: sanitizeText(disposeReason) || undefined });
    setDisposeTarget(null);
    setDisposeReason("");
    setDisposeActionKey("dispose");
  };

  const handleBalanceSubmit = () => {
    if (!balanceTarget) return;
    if (!canBalanceStock) {
      toast({
        title: "เฉพาะ admin/store เท่านั้นที่ Balance stock ได้",
        status: "error",
        duration: 3000,
      });
      return;
    }
    const balancedQty = Number(balanceForm.balancedQty);
    if (!Number.isInteger(balancedQty) || balancedQty < 1) {
      toast({
        title: "Balanced Qty ไม่ถูกต้อง",
        description: "กรุณากรอกจำนวน stock ที่เป็นตัวเลขมากกว่า 0",
        status: "warning",
        duration: 3500,
      });
      return;
    }
    if (!sanitizeText(balanceForm.note)) {
      toast({
        title: "กรุณากรอกเหตุผลการ Balance stock",
        status: "warning",
        duration: 3500,
      });
      return;
    }
    handleAction(balanceTarget, "balance_stock", {
      balancedQty,
      note: sanitizeText(balanceForm.note),
    });
    setBalanceTarget(null);
    setBalanceForm({ balancedQty: "", note: "" });
  };

  const actionSummaryLabel = (status) =>
    STATUS_CONFIG[status]?.label || status || "-";

  const [stockFilters, setStockFilters] = useState({ nozzleName: "", model: "", nozzlePartNo: "" });
  const [lifeFilters, setLifeFilters] = useState({
    nozzleName: "", model: "", lineNo: "", nozzleNo: "",
    withdrawDate: "", usingDate: "", cleaningDate: "", disposeDate: "",
  });
  const updateStockFilter = useCallback((field, value) => {
    setStockFilters((prev) => ({ ...prev, [field]: value }));
  }, []);
  const updateLifeFilter = useCallback((field, value) => {
    setLifeFilters((prev) => ({ ...prev, [field]: value }));
  }, []);
  const updateWithdrawFormField = useCallback((field, value) => {
    setWithdrawForm((prev) => ({ ...prev, [field]: value }));
  }, []);
  const handleWithdrawQrChange = useCallback((nextRaw) => {
    setWithdrawForm((p) => {
      const parsed = parseNozzleQrString(nextRaw);
      return {
        ...p,
        nozzleQrRaw: nextRaw,
        nozzleModel: parsed.nozzleModel || p.nozzleModel || "",
        nozzleLineNo: parsed.nozzleLineNo || p.nozzleLineNo || "",
        nozzleNumber: parsed.nozzleNumber || p.nozzleNumber || "",
        shankNumber: parsed.shankNumber || p.shankNumber || "",
      };
    });
  }, []);
  const clearWithdrawQrFields = useCallback(() => {
    setWithdrawForm((p) => ({
      ...p,
      nozzleQrRaw: "",
      nozzleModel: "",
      nozzleLineNo: "",
      nozzleNumber: "",
      shankNumber: "",
    }));
  }, []);

  const dashboardFormatDate = (iso) => {
    if (!iso) return "-";
    try {
      const d = new Date(iso);
      return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "2-digit" }).replace(/\//g, "/");
    } catch {
      return "-";
    }
  };
  const dashboardFormatTime = (iso) => {
    if (!iso) return "-";
    try {
      const d = new Date(iso);
      return Number.isNaN(d.getTime()) ? iso : d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
    } catch {
      return "-";
    }
  };

  const indexedRecords = useMemo(
    () =>
      (records || []).map((record) => ({
        ...record,
        _search: {
          status: toLowerSafe(record.status),
          stockName: toLowerSafe(record.nozzleName || record.tagNo),
          stockModel: toLowerSafe(record.model),
          stockPart: toLowerSafe(record.nozzlePartNo || record.tagNo),
          line: toLowerSafe(record.line || record.nozzleLineNo),
          tag: toLowerSafe(record.tagNo),
          lifecycleModel: toLowerSafe(record.model || record.nozzleModel),
          lifecycleNozzle: toLowerSafe(record.nozzleNumber || record.tagNo),
          freeText: toLowerSafe(
            [
              record.tagNo,
              record.model,
              record.nozzleModel,
              record.requestName,
              record.userIssue,
              record.nozzleName,
              record.nozzlePartNo,
              record.nozzleNumber,
            ]
              .filter(Boolean)
              .join(" ")
          ),
          issueDateDisplay: dashboardFormatDate(record.issueDate),
          usingDateDisplay: dashboardFormatDate(record.usingDate),
          cleaningDateDisplay: dashboardFormatDate(record.cleaningDate),
          disposeDateDisplay: dashboardFormatDate(record.disposeDate),
          issueDateIso: toDateIsoKey(record.issueDate),
          usingDateIso: toDateIsoKey(record.usingDate),
          cleaningDateIso: toDateIsoKey(record.cleaningDate),
          disposeDateIso: toDateIsoKey(record.disposeDate),
        },
      })),
    [records]
  );

  const stockRecords = useMemo(() => {
    let list = indexedRecords.filter((r) => r.status === "Stock" && (r.qty == null || Number(r.qty) > 0));
    const n = (stockFilters.nozzleName || "").trim().toLowerCase();
    const m = (stockFilters.model || "").trim().toLowerCase();
    const p = (stockFilters.nozzlePartNo || "").trim().toLowerCase();
    if (n) list = list.filter((r) => r._search.stockName.includes(n));
    if (m) list = list.filter((r) => r._search.stockModel.includes(m));
    if (p) list = list.filter((r) => r._search.stockPart.includes(p));
    return list;
  }, [indexedRecords, stockFilters]);

  const stockTotal = useMemo(
    () => stockRecords.reduce((total, record) => total + (record.qty != null ? Number(record.qty) || 0 : 1), 0),
    [stockRecords]
  );

  const filteredRecords = useMemo(() => {
    let list = indexedRecords.filter((record) => record.status !== "Stock");
    const status = (filters.status || "").trim().toLowerCase();
    const line = (filters.line || "").trim().toLowerCase();
    const tag = (filters.tag || "").trim().toLowerCase();
    const search = (filters.search || "").trim().toLowerCase();

    if (status) {
      list = list.filter((r) => r._search.status === status);
    }
    if (line) {
      list = list.filter((r) => r._search.line.includes(line));
    }
    if (tag) {
      list = list.filter((r) => r._search.tag.includes(tag));
    }
    if (search) {
      list = list.filter((r) => r._search.freeText.includes(search));
    }
    return list;
  }, [indexedRecords, filters]);
  const lifecycleRecords = useMemo(() => {
    const statuses = ["Ready", "Using", "Cleaning", "Dispose"];
    let list = indexedRecords.filter((r) => statuses.includes(r.status));
    const n = (lifeFilters.nozzleName || "").trim().toLowerCase();
    const m = (lifeFilters.model || "").trim().toLowerCase();
    const line = (lifeFilters.lineNo || "").trim().toLowerCase();
    const no = (lifeFilters.nozzleNo || "").trim().toLowerCase();
    const wd = (lifeFilters.withdrawDate || "").trim();
    const ud = (lifeFilters.usingDate || "").trim();
    const cd = (lifeFilters.cleaningDate || "").trim();
    const dd = (lifeFilters.disposeDate || "").trim();
    if (n) list = list.filter((r) => r._search.stockName.includes(n));
    if (m) list = list.filter((r) => r._search.lifecycleModel.includes(m));
    if (line) list = list.filter((r) => r._search.line.includes(line));
    if (no) list = list.filter((r) => r._search.lifecycleNozzle.includes(no));
    if (wd) list = list.filter((r) => r._search.issueDateDisplay === wd || r._search.issueDateIso === wd);
    if (ud) list = list.filter((r) => r._search.usingDateDisplay === ud || r._search.usingDateIso === ud);
    if (cd) list = list.filter((r) => r._search.cleaningDateDisplay === cd || r._search.cleaningDateIso === cd);
    if (dd) list = list.filter((r) => r._search.disposeDateDisplay === dd || r._search.disposeDateIso === dd);
    return list;
  }, [indexedRecords, lifeFilters]);

  return (
    <Box
      className={viewMode === "dashboard" ? "formhome-container nozzle-corporate-page nozzle-corporate-page--dashboard" : "nozzle-corporate-page"}
      bg={viewMode === "dashboard" ? undefined : "linear-gradient(180deg, #f3f7fb 0%, #eef3f8 100%)"}
      minH="100vh"
      pb={10}
      fontFamily="Poppins, sans-serif"
    >
      {viewMode === "dashboard" ? (
        <header className="formhome-header">
          <div className="header-left">
            <img src={nhkLogo} alt="NHK Logo" className="nhk-logo" />
            <h1>NOZZLE FLOW DASHBOARD</h1>
          </div>
          <div className="header-buttons">
            <div className="welcome-bubble">
              <div className="welcome-text">
                <p className="welcome-title">สวัสดีครับ</p>
                <p className="welcome-name">{displayName || "เพื่อน NHK"}</p>
              </div>
            </div>
            <NotificationBell userEmail={userEmail} />
            <Link className="dashboard-btn" to="/home">
              Back to Home
            </Link>
          </div>
        </header>
      ) : (
        <Flex
          align="center"
          justify="space-between"
          px={{ base: 6, md: 10 }}
          py={3}
          bg="white"
          position="sticky"
          top="0"
          zIndex={20}
          boxShadow="0 4px 10px rgba(0,0,0,0.06)"
          borderBottom="3px solid #1E293B"
        >
          <Flex align="center" flex="1" gap={3}>
            <Image src="/nhk_logo.png" alt="NHK Logo" h="50px" />
          </Flex>
          <Heading color="#1E293B" fontWeight="600" fontSize="xl">
            {`Nozzle Flow - ${activeTabHeaderLabel}`}
          </Heading>
          <Flex flex="1" justify="flex-end">
            <HStack spacing={3}>
              <Badge bg="gray.100" color="gray.700" borderRadius="full" px={4} py={1}>
                ROLE: {roleLabel}
              </Badge>
              <Button
                size="sm"
                bg="teal.50"
                color="teal.800"
                borderRadius="full"
                _hover={{ bg: "teal.100" }}
                onClick={() => setNozzleTab("")}
              >
                Dashboard
              </Button>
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
      )}

      <Box maxW="1600px" mx="auto" mt={viewMode === "dashboard" ? 0 : 8} px={{ base: 4, md: 8 }} w="100%">
        {viewMode === "dashboard" ? (
          <NozzleDashboardSection
            dashboardCards={[
              {
                key: "receive",
                icon: <DashboardReceiveIcon />,
                title: "Deposit",
                description: "Register new nozzle stock before line usage starts.",
                cta: "Open Deposit",
              },
              {
                key: "withdraw",
                icon: <DashboardWithdrawIcon />,
                title: "Withdraw Form",
                description: "Withdraw nozzle from stock and record usage details.",
                cta: "Open Withdraw Form",
              },
              {
                key: "update",
                icon: <DashboardUpdateIcon />,
                title: "Update Panel",
                description: "Update Ready, Using, Cleaning, Dispose and lifecycle exceptions.",
                cta: "Open Update Panel",
              },
            ]}
            setNozzleTab={setNozzleTab}
            isLoading={isLoading}
            stockTotal={stockTotal}
            StockFilterInputs={StockFilterInputs}
            stockFilters={stockFilters}
            updateStockFilter={updateStockFilter}
            stockRecords={stockRecords}
            dashboardFormatDate={dashboardFormatDate}
            dashboardFormatTime={dashboardFormatTime}
            summary={summary}
            lifeFilters={lifeFilters}
            updateLifeFilter={updateLifeFilter}
            lifecycleRecords={lifecycleRecords}
          />
        ) : (
        <Stack spacing={6}>
        <Flex justify="flex-end" align="center" gap={3} wrap="wrap">
          {activeTab === "receive" && canManageMasterOptions && (
            <Button className="nozzle-secondary-action" size="sm" colorScheme="gray" variant="outline" onClick={onManageOptionsOpen}>
              จัดการรายการ (Model / Nozzle name / Part no. / Reason)
            </Button>
          )}
        </Flex>

        <Box
          className="nozzle-tab-shell"
          bg="#EEF2F7"
          borderRadius="xl"
          boxShadow="inset 0 1px 0 rgba(255,255,255,0.7), 0 8px 20px rgba(15,23,42,0.04)"
          borderWidth="1px"
          borderColor="#D7E0EA"
          overflow="hidden"
        >
          <Tabs index={tabIndex} onChange={(index) => setNozzleTab(FLOW_TAB_ORDER[index])} variant="unstyled" size="md">
            <TabList
              bg="transparent"
              px={{ base: 2, md: 6 }}
              py={2}
              gap={2}
              flexWrap="wrap"
              justifyContent="center"
            >
              <Tab {...FLOW_TAB_STYLE_PROPS}>
                Deposit
              </Tab>
              <Tab {...FLOW_TAB_STYLE_PROPS}>
                Withdraw
              </Tab>
              <Tab {...FLOW_TAB_STYLE_PROPS}>
                Update
              </Tab>
            </TabList>
          </Tabs>
        </Box>

        {activeTab === "receive" && (
          <NozzleReceiveSection
            CORPORATE_CARD_PROPS={CORPORATE_CARD_PROPS}
            SectionHeading={SectionHeading}
            isEditing={isEditing}
            handleSubmit={handleSubmit}
            formState={formState}
            handleFormChange={handleFormChange}
            modelOptions={modelOptions}
            nozzleNameOptions={nozzleNameOptions}
            partNoOptions={partNoOptions}
            sectionOptions={sectionOptions}
            STATUS_ORDER={STATUS_ORDER}
            actionSummaryLabel={actionSummaryLabel}
            resetForm={resetForm}
            isSubmitting={isSubmitting}
          />
        )}
        {activeTab === "withdraw" && (
          <NozzleWithdrawSection
            CORP_CARD_PROPS={CORPORATE_CARD_PROPS}
            SectionHeading={SectionHeading}
            StockFilterInputs={StockFilterInputs}
            stockFilters={stockFilters}
            updateStockFilter={updateStockFilter}
            isLoading={isLoading}
            stockTotal={stockTotal}
            stockRecords={stockRecords}
            dashboardFormatDate={dashboardFormatDate}
            dashboardFormatTime={dashboardFormatTime}
            openWithdrawFormForRecord={openWithdrawFormForRecord}
            withdrawTarget={withdrawTarget}
            resetWithdrawSelection={resetWithdrawSelection}
            withdrawForm={withdrawForm}
            updateWithdrawFormField={updateWithdrawFormField}
            onWithdrawQrChange={handleWithdrawQrChange}
            onWithdrawQrClear={clearWithdrawQrFields}
            reasonOptions={reasonOptions}
            handleWithdrawSubmit={handleWithdrawSubmit}
            actionLoadingKey={actionLoadingKey}
          />
        )}
        {activeTab === "update" && (
          <NozzleUpdateSection
            CORPORATE_CARD_PROPS={CORPORATE_CARD_PROPS}
            SectionHeading={SectionHeading}
            UPDATE_STATUS_ORDER={UPDATE_STATUS_ORDER}
            actionSummaryLabel={actionSummaryLabel}
            filters={filters}
            handleFilterChange={handleFilterChange}
            operatorName={operatorName}
            setOperatorName={setOperatorName}
            setFilters={setFilters}
            loadError={loadError}
            isLoading={isLoading}
            filteredRecords={filteredRecords}
            formatDisplayDate={formatDisplayDate}
            STATUS_CONFIG={STATUS_CONFIG}
            getVisibleActionButtons={getVisibleActionButtons}
            handleActionClick={handleActionClick}
            actionLoadingKey={actionLoadingKey}
            canManageNozzleRecords={canManageNozzleRecords}
            handleEditRecord={handleEditRecord}
            handleDeleteRecord={handleDeleteRecord}
            deletingId={deletingId}
          />
        )}

        <NozzleFlowModals
          isBalanceOpen={isBalanceOpen}
          onBalanceClose={onBalanceClose}
          balanceTarget={balanceTarget}
          balanceForm={balanceForm}
          setBalanceForm={setBalanceForm}
          handleBalanceSubmit={handleBalanceSubmit}
          actionLoadingKey={actionLoadingKey}
          canManageMasterOptions={canManageMasterOptions}
          isManageOptionsOpen={isManageOptionsOpen}
          onManageOptionsClose={onManageOptionsClose}
          masterOptions={masterOptions}
          manageNewValues={manageNewValues}
          setManageNewValues={setManageNewValues}
          handleAddOption={handleAddOption}
          handleRemoveOption={handleRemoveOption}
          manageOptionsLoading={manageOptionsLoading}
          isDisposeOpen={isDisposeOpen}
          onDisposeClose={onDisposeClose}
          disposeActionKey={disposeActionKey}
          disposeTarget={disposeTarget}
          disposeReason={disposeReason}
          setDisposeReason={setDisposeReason}
          handleDisposeSubmit={handleDisposeSubmit}
        />
      </Stack>
        )}
    </Box>
    </Box>
  );
}

export default NozzleFlowPage;
