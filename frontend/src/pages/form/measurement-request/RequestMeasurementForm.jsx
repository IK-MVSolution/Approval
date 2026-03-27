import React, { useCallback, useEffect, useMemo, useState } from "react";
import "../../../styles/formhome.css";
import {
  Alert,
  AlertIcon,
  Badge,
  Box,
  Button,
  Container,
  Flex,
  FormControl,
  FormErrorMessage,
  FormLabel,
  Grid,
  Heading,
  HStack,
  Image,
  IconButton,
  Input,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tr,
  useToast,
} from "@chakra-ui/react";
import { QRCodeSVG } from "qrcode.react";
import { FiHome, FiPlus, FiTrash2 } from "react-icons/fi";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { API_BASE_URL } from "../../../api/http";
import nhkLogo from "../../../assets/login-illustration.png";
import NotificationBell from "../../../components/NotificationBell";
import { getAuthItem, getAuthToken } from "../../../utils/authStorage";
import { quickCardsByFlow } from "../../dashboard/dashboardConstants";
import MeasurementSection from "../../dashboard/components/MeasurementSection";
import SectionErrorBoundary from "../../dashboard/components/SectionErrorBoundary";

const PROCESS_OPTIONS = ["OQA"];
const REQUESTER_SECTIONS = ["MFG1", "MFG2"];
const MFG1_PARAMETER_OPTIONS = ["PR/GL", "Stiffness"];
const MFG1_FLOW_OPTIONS = [
  { value: "normal", label: "Normal" },
  { value: "keep_sample", label: "Keep sample" },
];
const MFG1_KEEP_SAMPLE_PART_OPTIONS = ["J-NHK", "T-NHK"];
const MFG1_KEEP_SAMPLE_PARAMETER = "Keep sample";
const MFG1_REQUEST_NOTICE = "อย่าลืมส่ง Data Stiffness ในช่วงที่มีการ S/W part เปลี่ยน Version ระหว่างสัปดาห์";
const MFG2_ZONE_OPTIONS = ["SSA", "DSA", "CLA", "SUS"];
const MFG2_FLOW_OPTIONS = [
  { value: "normal", label: "Normal (formula)" },
  { value: "special", label: "Special (manual)" },
];
const MFG2_SPECIAL_ZONE_OPTIONS = ["CLA", "DSA", "SUS", "OQA"];
const MFG2_SPECIAL_PROCESS_OPTIONS = ["CLA", "LBF", "FXF", "Laser", "GLF", "DSA", "ADJ/FPP", "OQA"];
const MFG2_SPECIAL_PARAMETER_OPTIONS = [
  "Trial PR 20 Pcs.",
  "Trial GL 20 Pcs.",
  "Trial GL/PR 20/20 Pcs.",
  "Master Corr P/R 5 Fr",
  "Master Corr GL 1 Fr",
  "Rail height & Rail Angle",
  "Tab Height + Tab twist + Step",
  "Rail height + Tab Height + Tab twist + Step F + Sag",
  "PZT All Spec & AG + GND Height",
  "LASER Texture Location",
  "Laser texure location",
  "AG Height",
  "PZT All spec + GND height + NCA Thickness",
  "Lift test + Shear test",
  "DCF",
  "Withstand Voltage ( Micro + Milli )",
  "Trial GL 20 Pcs. PR 20 Pcs.",
  "Trial  PR 20 Pcs.",
  "Master GL 1 fr",
  "Trial  GL 20 Pcs.",
  "Stiffness",
];
const DEFAULT_MFG2_SPECIAL_PAYLOAD = {
  sourceFile: "MFG2 Measurement request (Special).xlsx",
  zones: MFG2_SPECIAL_ZONE_OPTIONS,
  processes: MFG2_SPECIAL_PROCESS_OPTIONS,
  measurementParameters: MFG2_SPECIAL_PARAMETER_OPTIONS,
};
const MFG2_LOT_TYPE_OPTIONS = [
  { value: "LOT_4", label: "Lot 4" },
  { value: "LOT_9", label: "Lot 9" },
];
const MFG2_JIG_OPTIONS = ["1", "2", "3", "4"];
const MFG2_MODEL_ZONE_MATRIX = {
  Lithium: ["SSA", "SUS"],
  Iris: ["DSA", "SUS"],
  Pine: ["CLA", "SUS"],
  Trident: ["DSA", "CLA", "SUS"],
  "Trident 3.x.x": ["DSA", "CLA", "SUS"],
  "Trident 4.x.x": ["DSA", "CLA", "SUS"],
  Ranseur: ["DSA", "CLA", "SUS"],
  KAGRA: ["DSA", "CLA", "SUS"],
};
const JUDGMENT_OPTIONS = ["ป้ายแดง", "ป้ายเหลือง", "ป้ายเขียว"];

const STATUS_META = {
  pending: { label: "Pending", colorScheme: "orange" },
  receive: { label: "Receive", colorScheme: "blue" },
  return: { label: "Return", colorScheme: "purple" },
  closed: { label: "Closed", colorScheme: "green" },
  submitted: { label: "Submitted (Legacy)", colorScheme: "orange" },
  qa_in_progress: { label: "QA In Progress (Legacy)", colorScheme: "blue" },
  qa_completed: { label: "QA Completed (Legacy)", colorScheme: "cyan" },
  manager_approved: { label: "Approved (Legacy)", colorScheme: "green" },
  manager_rejected: { label: "Rejected (Legacy)", colorScheme: "red" },
};

const FILTER_OPTIONS = [
  { value: "all", label: "ทั้งหมด" },
  { value: "pending", label: "Pending" },
  { value: "receive", label: "Receive" },
  { value: "return", label: "Return" },
  { value: "closed", label: "Closed" },
];

const REQUESTER_FILTER_OPTIONS = [
  { value: "mine_all", label: "คำขอของฉันทั้งหมด" },
  { value: "mine_active", label: "กำลังดำเนินการ" },
  { value: "mine_closed", label: "ปิดงานแล้ว" },
];

const FILTER_CONFIG = {
  all: { status: "" },
  pending: { status: "pending" },
  receive: { status: "receive" },
  return: { status: "return" },
  closed: { status: "closed" },
  mine_all: { status: "" },
  mine_active: { status: "pending,receive,return" },
  mine_closed: { status: "closed" },
};

const normalizeRole = (value) => (value ? value.toLowerCase().trim().replace(/\s+/g, "_") : "");

const formatDateTime = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("th-TH", {
    timeZone: "Asia/Bangkok",
    dateStyle: "medium",
    timeStyle: "short",
  });
};

const buildMeasurementDocNoPreview = ({ requesterSection, flowType, process, zoneCode, lineNo, tagNo, partCode }) => {
  const processCode =
    requesterSection === "MFG2"
      ? String(zoneCode || "").trim().toUpperCase()
      : String(process || "").trim().toUpperCase();
  if (requesterSection === "MFG1" && flowType === "keep_sample" && !String(partCode || "").trim()) {
    return "";
  }
  const lineDigits = String(lineNo || "").replace(/\D/g, "");
  const tagDigits = String(tagNo || "").replace(/\D/g, "");
  if (!processCode || !lineDigits || !tagDigits) return "";
  const lineCode =
    requesterSection === "MFG1" && flowType === "keep_sample"
      ? `${String(partCode || "").trim().toUpperCase().startsWith("J") ? "J" : "T"}${lineDigits
          .slice(-2)
          .padStart(2, "0")}`
      : `T${lineDigits.slice(-2).padStart(2, "0")}`;
  const tagCode = tagDigits.slice(-3).padStart(3, "0");
  return `${processCode}-${lineCode}-${tagCode}-####`;
};

const parseQrCodeTag = (rawValue) => {
  const raw = (rawValue || "").trim();
  if (!raw) {
    return {
      normalized: "",
      lineNo: "",
      model: "",
      version: "",
      tagNo: "",
    };
  }

  const decodeAsciiTriplets = (text) => {
    const digits = String(text || "").replace(/\s+/g, "");
    if (!/^\d+$/.test(digits) || digits.length < 9 || digits.length % 3 !== 0) {
      return text;
    }
    const chars = [];
    for (let i = 0; i < digits.length; i += 3) {
      const code = Number(digits.slice(i, i + 3));
      if (Number.isNaN(code) || code < 32 || code > 126) {
        return text;
      }
      chars.push(String.fromCharCode(code));
    }
    const decoded = chars.join("").trim();
    const pipeParts = decoded.split("|").map((part) => part.trim());
    if (
      decoded.includes("$") ||
      decoded.includes("||") ||
      decoded.toLowerCase().startsWith("line ") ||
      (pipeParts.length === 6 && pipeParts.slice(0, 3).every(Boolean))
    ) {
      return decoded;
    }
    return text;
  };

  const normalized = decodeAsciiTriplets(raw)
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\\\$/g, "$")
    .replace(/[＄﹩]/g, "$")
    .replace(/[｜￨]/g, "|")
    .replace(/\s*[$|]\s*/g, (match) => match.replace(/\s+/g, ""))
    .trim();
  const parts = normalized.split(/[$|]/).map((part) => part.trim()).filter(Boolean);
  let lineNo = "";
  let model = "";
  let version = "";
  let tagNo = "";
  let qrType = "unknown";
  let payloadFields = {};

  if (normalized.includes("||")) {
    const [lotName, remainder = ""] = normalized.split("||", 2);
    const mammosParts = remainder.split("|");
    if (lotName.trim() && mammosParts.length >= 4) {
      qrType = "mammos_payload";
      model = String(mammosParts[1] || "").trim();
      version = String(mammosParts[2] || "").trim();
      payloadFields = {
        lotName: lotName.trim(),
        qaMc: String(mammosParts[0] || "").trim(),
        model,
        version,
        inspector: String(mammosParts[3] || "").trim(),
        noteA: String(mammosParts[4] || "").trim(),
        noteB: String(mammosParts[5] || "").trim(),
        noteC: String(mammosParts[6] || "").trim(),
        noteD: String(mammosParts[7] || "").trim(),
        noteE: String(mammosParts[8] || "").trim(),
      };
    }
  }

  if (qrType === "unknown" && parts[0]) {
    const lineMatch = parts[0].match(/(\d+)/);
    if (lineMatch) lineNo = lineMatch[1];
  }

  if (qrType === "unknown" && parts.length >= 4) {
    model = parts[1];
    version = parts[2];
    const tagMatch = parts[3].match(/(\d+)/);
    tagNo = tagMatch ? tagMatch[1] : "";
    if (lineNo && model && version && tagNo) {
      qrType = "request_tag";
    }
  } else if (qrType === "unknown" && parts.length >= 3) {
    const second = parts[1];
    const versionMatch = second.match(/(V(?:ersion)?\.?\s*[0-9]+(?:\.[0-9]+)*)/i);
    if (versionMatch) {
      version = versionMatch[1].replace(/Version/i, "V").replace(/\s+/g, "");
      model = second.slice(0, versionMatch.index).trim() || second.trim();
    } else {
      model = second;
    }
    const tagMatch = parts[2].match(/(\d+)/);
    tagNo = tagMatch ? tagMatch[1] : "";
    if (lineNo && model && version && tagNo) {
      qrType = "request_tag";
    }
  }

  if (qrType === "unknown" && (!lineNo || !model || !version || !tagNo) && normalized) {
    const compactMatch = normalized.match(
      /line\s*(\d+).{0,5}?([a-z][a-z0-9\s/-]*?)\s*(v\.?\s*\d+(?:\.\d+)*)\s*(?:[$|]|\s)*(?:no\.?\s*)?(\d+)/i
    );
    if (compactMatch) {
      lineNo = lineNo || compactMatch[1];
      model = model || compactMatch[2].trim();
      version = version || compactMatch[3].replace(/\s+/g, "");
      tagNo = tagNo || compactMatch[4];
      if (lineNo && model && version && tagNo) {
        qrType = "request_tag";
      }
    }
  }

  if (qrType === "unknown" && normalized.includes("|")) {
    const pipeParts = normalized.split("|");
    if (pipeParts.length === 6 && !normalized.includes("||")) {
      const [firstField, payloadModel, payloadVersion, payloadCodeA, payloadCodeB, payloadLot] = pipeParts.map((part) =>
        String(part || "").trim()
      );
      model = model || payloadModel;
      version = version || payloadVersion;
      if (/^J-NHK$/i.test(firstField)) {
        qrType = "keep_sample_jnhk_payload";
        payloadFields = {
          partCode: firstField,
          model: payloadModel,
          version: payloadVersion,
          remarkCode: payloadCodeA,
          areaCode: payloadCodeB,
          lotNo: payloadLot,
        };
      } else {
        qrType = "generic_six_field_payload";
        lineNo = lineNo || firstField;
        payloadFields = {
          firstField,
          lineCode: firstField,
          model: payloadModel,
          version: payloadVersion,
          remarkCode: payloadCodeA,
          areaCode: payloadCodeB,
          lotNo: payloadLot,
        };
      }
    }
  }

  return {
    normalized,
    lineNo,
    model,
    version,
    tagNo,
    qrType,
    payloadFields,
  };
};

const getQrTypeLabel = (qrType) => {
  if (!qrType || qrType === "unknown") return "";
  if (qrType === "request_tag") return "Request tag QR";
  if (qrType === "mammos_payload") return "Mammos QR payload";
  if (qrType === "keep_sample_jnhk_payload") return "Keep sample QR payload (J-NHK)";
  if (qrType === "generic_six_field_payload") return "6-field QR payload";
  return qrType;
};

const inferQrFlowHint = (parsed) => {
  const qrType = String(parsed?.qrType || "").trim().toLowerCase();
  const fields = parsed?.payloadFields || {};
  if (qrType === "keep_sample_jnhk_payload") {
    return {
      requesterSection: "",
      flowType: "",
      autoApply: false,
      status: "info",
      title: "QR นี้เป็น generated QR ของ MFG1 Keep sample (J-NHK)",
      description: "ใช้เป็น QR ปลายทางของ Keep sample ไม่ใช่ request tag สำหรับเปิดฟอร์มใหม่ หรือเรียกงาน request ตั้งต้น",
      prefill: {
        partCode: String(fields.partCode || "").trim(),
        lotNo: String(fields.lotNo || "").trim(),
      },
    };
  }
  if (qrType === "generic_six_field_payload") {
    return {
      requesterSection: "",
      flowType: "",
      autoApply: false,
      status: "warning",
      title: "QR นี้เป็น 6-field payload ที่แยก flow จากตัว QR อย่างเดียวไม่ได้",
      description:
        "format นี้พบได้ทั้ง MFG1 Normal และบางกรณีของ Keep sample ดังนั้นระบบจะไม่เดา flow อัตโนมัติ กรุณาเลือก flow เองหรือเปิดงานจากเลขเอกสารในคิว",
      prefill: {
        lotNo: String(fields.lotNo || "").trim(),
      },
    };
  }
  if (qrType === "mammos_payload") {
    return {
      requesterSection: "",
      flowType: "",
      autoApply: false,
      status: "warning",
      title: "QR นี้เป็น Mammos payload",
      description: "ใช้กับขั้น QA/ระบบปลายทาง ไม่ควรใช้เป็น request tag เพื่อเปิดฟอร์มใหม่",
      prefill: {},
    };
  }
  return null;
};

const inferMfg2LotType = (lotNo) => {
  const digits = String(lotNo || "").replace(/\D/g, "");
  if (!digits) return "";
  const lastDigit = digits.slice(-1);
  if (lastDigit === "4") return "LOT_4";
  if (lastDigit === "9") return "LOT_9";
  return "";
};

const inferMeasurementModelFamily = ({ model, version }) => {
  const modelText = String(model || "").trim().toLowerCase();
  const versionText = String(version || "").trim().toLowerCase();
  if (!modelText && !versionText) return "";
  if (modelText.includes("trident") && (versionText.startsWith("v.4") || versionText.startsWith("4"))) {
    return "Trident 4.x.x";
  }
  if (modelText.includes("trident") && (versionText.startsWith("v.3") || versionText.startsWith("3"))) {
    return "Trident 3.x.x";
  }
  if (modelText.includes("trident")) return "Trident";
  if (modelText.includes("ranseur")) return "Ranseur";
  if (modelText.includes("pine")) return "Pine";
  if (modelText.includes("lithium")) return "Lithium";
  if (modelText.includes("iris") || modelText.includes("irish")) return "Iris";
  if (modelText.includes("kagra")) return "KAGRA";
  return "";
};

const buildEmptyItem = (sequenceNo = 1, requesterSection = "MFG1", flowType = "normal") => ({
  sequenceNo,
  zoneCode: "",
  zoneLabel: "",
  processCode: "",
  parameterCode: "",
  measurementParameter:
    requesterSection === "MFG2"
      ? ""
      : flowType === "keep_sample"
        ? MFG1_KEEP_SAMPLE_PARAMETER
        : MFG1_PARAMETER_OPTIONS[0],
  specialTestDetail: "",
  sampleQty: "",
  unit: "pcs",
  remark: "",
});

const normalizeManualOption = (value) => String(value || "").trim().replace(/\s+/g, " ").toLowerCase();

const isSpecialTestParameter = (item) =>
  String(item?.measurementParameter || "").trim().toLowerCase() === "special test";

const sortMfg2Zones = (zones = []) =>
  Array.from(new Set((zones || []).map((zone) => String(zone || "").trim().toUpperCase()).filter(Boolean))).sort(
    (a, b) => MFG2_ZONE_OPTIONS.indexOf(a) - MFG2_ZONE_OPTIONS.indexOf(b)
  );

const getAllowedMfg2ZonesForModelFamily = (modelFamily) => {
  const family = String(modelFamily || "").trim();
  if (!family) return [];
  return sortMfg2Zones(MFG2_MODEL_ZONE_MATRIX[family] || []);
};

const getStoredProfile = () => {
  const storedName = getAuthItem("name") || "";
  const storedEmail = getAuthItem("email") || "";
  if (storedName) {
    return { name: storedName, email: storedEmail };
  }

  try {
    const rawUser = getAuthItem("user");
    if (rawUser) {
      const parsed = JSON.parse(rawUser);
      return {
        name: parsed?.name || storedName,
        email: parsed?.email || storedEmail,
      };
    }
  } catch {
    // ignore parse failures
  }

  return { name: storedName, email: storedEmail };
};

const buildInitialRequestForm = () => {
  const profile = getStoredProfile();
  const fallbackName =
    (profile.name || "").trim() ||
    (profile.email ? profile.email.split("@")[0] : "");

  return {
    qrCodeTag: "",
    flowType: "normal",
    partCode: "",
    zoneCode: "",
    sampleSet: "",
    lotType: "",
    laserJig: "",
    bgJig: "",
    pviName: "",
    process: "OQA",
    lotNo: "",
    requesterName: fallbackName,
    requesterSection: "MFG1",
    remark: "",
    items: [buildEmptyItem(1, "MFG1", "normal")],
  };
};

const buildRequestFormFromDocument = (document) => {
  const requesterSection = String(document?.requesterSection || "MFG1").trim().toUpperCase() || "MFG1";
  const flowType = String(document?.flowType || "normal").trim().toLowerCase() || "normal";
  const items =
    Array.isArray(document?.items) && document.items.length > 0
      ? document.items.map((item, index) => ({
          sequenceNo: Number(item.sequenceNo || index + 1),
          zoneCode: item.zoneCode || "",
          zoneLabel: item.zoneLabel || "",
          processCode: item.processCode || "",
          parameterCode: item.parameterCode || "",
          measurementParameter:
            item.measurementParameter ||
            (requesterSection === "MFG1" && flowType === "keep_sample"
              ? MFG1_KEEP_SAMPLE_PARAMETER
              : requesterSection === "MFG1"
                ? MFG1_PARAMETER_OPTIONS[0]
                : ""),
          specialTestDetail: item.specialTestDetail || "",
          sampleQty: item.sampleQty ?? "",
          unit: item.unit || "pcs",
          remark: item.remark || "",
        }))
      : [buildEmptyItem(1, requesterSection, flowType)];

  return {
    qrCodeTag: document?.sampleQr || "",
    flowType,
    partCode: document?.partCode || "",
    zoneCode: document?.zoneCode || "",
    sampleSet: document?.sampleSet || "",
    lotType: document?.lotType || "",
    laserJig: document?.laserJig || "",
    bgJig: document?.bgJig || "",
    pviName: document?.pviName || "",
    process: document?.process || "OQA",
    lotNo: document?.lotNumber || "",
    requesterName: document?.requesterName || "",
    requesterSection,
    remark: document?.remark || document?.purpose || "",
    items,
  };
};

const sectionCardStyles = {
  borderRadius: "20px",
  border: "1px solid #E2E8F0",
  bg: "white",
  boxShadow: "0 8px 24px rgba(15,23,42,0.08)",
  p: { base: 4, md: 6 },
};

const fieldStyles = {
  bg: "gray.50",
  borderRadius: "14px",
  border: "1px solid transparent",
  _focus: {
    bg: "white",
    borderColor: "green.500",
    boxShadow: "0 0 0 2px rgba(34,197,94,0.25)",
  },
};

export const MeasurementPortal = () => {
  const location = useLocation();

  const userEmail = useMemo(() => {
    const storedUser = getAuthItem("user");
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        if (parsed?.email) return parsed.email;
      } catch {
        // ignore parse issues
      }
    }
    return getAuthItem("email") || getAuthItem("userEmail") || "";
  }, []);

  const userRole = useMemo(() => {
    const explicitRole = getAuthItem("role");
    if (explicitRole) return explicitRole;
    const storedUser = getAuthItem("user");
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        if (parsed?.role) return parsed.role;
      } catch {
        // ignore parse issues
      }
    }
    return "";
  }, []);

  const displayName = useMemo(() => {
    const explicitName = getAuthItem("name");
    if (explicitName) return explicitName;
    const storedUser = getAuthItem("user");
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        if (parsed?.name) return parsed.name;
      } catch {
        // ignore parse issues
      }
    }
    return userEmail ? userEmail.split("@")[0] : "ผู้ใช้งาน";
  }, [userEmail]);

  const hasLegacyDetailQuery = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return Boolean(params.get("docNo") || params.get("doc"));
  }, [location.search]);

  if (hasLegacyDetailQuery) {
    return <Navigate to={`/forms/measurement-request/form${location.search}`} replace />;
  }

  const quickCards = quickCardsByFlow.measurement || [];

  return (
    <div className="formhome-container">
      <header className="formhome-header">
        <div className="header-left">
          <img src={nhkLogo} alt="NHK Logo" className="nhk-logo" />
          <h1>MEASUREMENT REQUEST PORTAL</h1>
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

      <div className="form-grid" style={{ marginBottom: "28px" }}>
        {quickCards.map((card) => (
          <div key={card.title} className="form-card">
            <div className="stat-icon">
              {card.iconImage ? (
                <img src={card.iconImage} alt="" />
              ) : (
                <span role="img" aria-hidden="true">
                  {card.icon}
                </span>
              )}
            </div>
            <h3>{card.title}</h3>
            <p>{card.description}</p>
            <Link className="open-btn" to={card.path}>
              {card.cta}
            </Link>
          </div>
        ))}
      </div>

      <SectionErrorBoundary sectionName="Measurement Request Portal">
        <MeasurementSection isActive userRole={userRole} />
      </SectionErrorBoundary>
    </div>
  );
};

export default function RequestMeasurementForm() {
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [role, setRole] = useState("requester");
  const currentUserEmail = useMemo(
    () => String(getAuthItem("email") || getAuthItem("userEmail") || getStoredProfile().email || "").trim().toLowerCase(),
    []
  );

  const [requestForm, setRequestForm] = useState(buildInitialRequestForm);
  const [requestErrors, setRequestErrors] = useState({});
  const [requestConflict, setRequestConflict] = useState(null);
  const [mfg2SpecialPayload, setMfg2SpecialPayload] = useState(DEFAULT_MFG2_SPECIAL_PAYLOAD);
  const [mfg2SpecialLoading, setMfg2SpecialLoading] = useState(false);
  const [mfg2SpecialError, setMfg2SpecialError] = useState("");
  const [mfg2FormulaPayload, setMfg2FormulaPayload] = useState({
    availableZones: [],
    items: [],
    grouped: {},
    sampleSets: [],
    sourceFile: "",
    generatedItems: [],
    lotValidation: null,
  });
  const [mfg2FormulaLoading, setMfg2FormulaLoading] = useState(false);
  const [mfg2FormulaError, setMfg2FormulaError] = useState("");
  const [mfg2PviOptions, setMfg2PviOptions] = useState([]);
  const [mfg2PviLoading, setMfg2PviLoading] = useState(false);
  const [mfg2PviManualMode, setMfg2PviManualMode] = useState(false);
  const [requestLoading, setRequestLoading] = useState(false);

  const [queueFilter, setQueueFilter] = useState("all");
  const [queueSearch, setQueueSearch] = useState("");
  const [qaScanTag, setQaScanTag] = useState("");
  const [queueLoading, setQueueLoading] = useState(false);
  const [qaScanLoading, setQaScanLoading] = useState(false);
  const [queueError, setQueueError] = useState("");
  const [queueItems, setQueueItems] = useState([]);

  const [activeDocument, setActiveDocument] = useState(null);

  const [qaReceiveForm, setQaReceiveForm] = useState({
    qaMc: "",
    qaInspector: "",
    qaArea: "",
  });
  const [transferRows, setTransferRows] = useState([]);
  const [transferReceiveBy, setTransferReceiveBy] = useState("");
  const [closeForm, setCloseForm] = useState({
    judgmentData: "",
    dataReceiver: "",
  });

  const [qaReceiveLoading, setQaReceiveLoading] = useState(false);
  const [qaUpdateLoading, setQaUpdateLoading] = useState(false);
  const [closeLoading, setCloseLoading] = useState(false);

  const qrPreview = useMemo(() => parseQrCodeTag(requestForm.qrCodeTag), [requestForm.qrCodeTag]);
  const qrTypeLabel = useMemo(() => getQrTypeLabel(qrPreview?.qrType), [qrPreview]);
  const qrFlowHint = useMemo(() => inferQrFlowHint(qrPreview), [qrPreview]);
  const qrPreviewRows = useMemo(() => {
    const fields = qrPreview?.payloadFields || {};
    if (!qrPreview?.qrType || qrPreview.qrType === "unknown" || qrPreview.qrType === "request_tag") return [];
    if (qrPreview.qrType === "mammos_payload") {
      return [
        ["Lot name", fields.lotName],
        ["QA M/C", fields.qaMc],
        ["Model", fields.model],
        ["Version", fields.version],
        ["Inspector", fields.inspector],
        ["Note A", fields.noteA],
        ["Note B", fields.noteB],
        ["Note C", fields.noteC],
        ["Note D", fields.noteD],
        ["Note E", fields.noteE],
      ].filter(([, value]) => String(value || "").trim());
    }
    if (qrPreview.qrType === "keep_sample_jnhk_payload") {
      return [
        ["Part", fields.partCode],
        ["Model", fields.model],
        ["Version/Product", fields.version],
        ["Remark code", fields.remarkCode],
        ["Area code", fields.areaCode],
        ["Lot no.", fields.lotNo],
      ].filter(([, value]) => String(value || "").trim());
    }
    if (qrPreview.qrType === "generic_six_field_payload") {
      return [
        ["Line/Code", fields.lineCode],
        ["Model", fields.model],
        ["Version/Product", fields.version],
        ["Remark code", fields.remarkCode],
        ["Area code", fields.areaCode],
        ["Lot no.", fields.lotNo],
      ].filter(([, value]) => String(value || "").trim());
    }
    return [];
  }, [qrPreview]);
  const isMfg2Request = requestForm.requesterSection === "MFG2";
  const isMfg1KeepSample = requestForm.requesterSection === "MFG1" && requestForm.flowType === "keep_sample";
  const isMfg2Normal = isMfg2Request && requestForm.flowType === "normal";
  const isMfg2Special = isMfg2Request && requestForm.flowType === "special";
  const inferredMfg2LotType = useMemo(() => inferMfg2LotType(requestForm.lotNo), [requestForm.lotNo]);
  const effectiveMfg2LotType = useMemo(() => {
    if (!isMfg2Normal) return requestForm.lotType || "";
    return requestForm.lotType || inferredMfg2LotType || "";
  }, [isMfg2Normal, requestForm.lotType, inferredMfg2LotType]);
  const effectiveMfg2PviOptions = useMemo(
    () =>
      Array.from(
        new Set(
          (Array.isArray(mfg2PviOptions) ? mfg2PviOptions : [])
            .map((option) => String(option || "").trim())
            .filter(Boolean)
        )
      ),
    [mfg2PviOptions]
  );
  const documentNoPreview = useMemo(
    () =>
      buildMeasurementDocNoPreview({
        requesterSection: requestForm.requesterSection,
        flowType: requestForm.flowType,
        process: requestForm.process,
        zoneCode: requestForm.zoneCode,
        lineNo: qrPreview.lineNo,
        tagNo: qrPreview.tagNo,
        partCode: requestForm.partCode,
      }),
    [
      requestForm.flowType,
      requestForm.partCode,
      requestForm.process,
      requestForm.requesterSection,
      requestForm.zoneCode,
      qrPreview.lineNo,
      qrPreview.tagNo,
    ]
  );
  const inferredMfg2ModelFamily = useMemo(
    () => (isMfg2Request ? inferMeasurementModelFamily({ model: qrPreview.model, version: qrPreview.version }) : ""),
    [isMfg2Request, qrPreview.model, qrPreview.version]
  );
  const qaScanPreview = useMemo(() => parseQrCodeTag(qaScanTag), [qaScanTag]);
  const qaScanTypeLabel = useMemo(() => getQrTypeLabel(qaScanPreview?.qrType), [qaScanPreview]);

  useEffect(() => {
    const storedRole = normalizeRole(getAuthItem("role") || "");
    if (storedRole) {
      setRole(storedRole);
    }
  }, []);

  useEffect(() => {
    if (!requestForm.qrCodeTag.trim() || !qrFlowHint?.autoApply) return;

    setRequestForm((prev) => {
      let next = prev;
      let changed = false;

      if (qrFlowHint.requesterSection && prev.requesterSection !== qrFlowHint.requesterSection) {
        next = {
          ...next,
          requesterSection: qrFlowHint.requesterSection,
          flowType: qrFlowHint.flowType || "normal",
          partCode: "",
          zoneCode: "",
          sampleSet: "",
          lotType: "",
          laserJig: "",
          bgJig: "",
          pviName: "",
          items: [buildEmptyItem(1, qrFlowHint.requesterSection, qrFlowHint.flowType || "normal")],
        };
        changed = true;
      } else if (qrFlowHint.flowType && prev.flowType !== qrFlowHint.flowType) {
        next = {
          ...next,
          flowType: qrFlowHint.flowType,
          sampleSet: "",
          lotType: "",
          laserJig: "",
          bgJig: "",
          pviName: "",
          items: [buildEmptyItem(1, prev.requesterSection, qrFlowHint.flowType)],
        };
        changed = true;
      }

      const nextPartCode = String(qrFlowHint.prefill?.partCode || "").trim();
      const nextLotNo = String(qrFlowHint.prefill?.lotNo || "").trim();
      if (nextPartCode && next.partCode !== nextPartCode) {
        next = { ...next, partCode: nextPartCode };
        changed = true;
      }
      if (nextLotNo && !String(next.lotNo || "").trim()) {
        next = { ...next, lotNo: nextLotNo };
        changed = true;
      }

      return changed ? next : prev;
    });
  }, [requestForm.qrCodeTag, qrFlowHint]);

  useEffect(() => {
    if (role === "requester") {
      setQueueFilter((prev) => (prev.startsWith("mine") ? prev : "mine_all"));
    } else {
      setQueueFilter((prev) => (prev.startsWith("mine") ? "all" : prev || "all"));
    }
  }, [role]);

  useEffect(() => {
    if (!isMfg2Special) {
      setMfg2SpecialPayload(DEFAULT_MFG2_SPECIAL_PAYLOAD);
      setMfg2SpecialError("");
      return;
    }

    const token = getAuthToken();
    const controller = new AbortController();

    setMfg2SpecialLoading(true);
    setMfg2SpecialError("");

    fetch(`${API_BASE_URL}/measurement/mfg2-special-options`, {
      method: "GET",
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(payload.message || "ไม่สามารถโหลด MFG2 special options ได้");
        }
        setMfg2SpecialPayload({
          sourceFile: payload.sourceFile || "",
          zones: Array.isArray(payload.zones) ? sortMfg2Zones(payload.zones) : [],
          processes: Array.isArray(payload.processes) ? payload.processes : [],
          measurementParameters: Array.isArray(payload.measurementParameters) ? payload.measurementParameters : [],
        });
      })
      .catch((error) => {
        if (error?.name === "AbortError") return;
        setMfg2SpecialPayload(DEFAULT_MFG2_SPECIAL_PAYLOAD);
        setMfg2SpecialError("");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setMfg2SpecialLoading(false);
        }
      });

    return () => controller.abort();
  }, [isMfg2Special]);

  useEffect(() => {
    if (!isMfg2Normal || !inferredMfg2ModelFamily) {
      setMfg2FormulaPayload({
        availableZones: [],
        items: [],
        grouped: {},
        sampleSets: [],
        sourceFile: "",
        generatedItems: [],
        lotValidation: null,
      });
      setMfg2FormulaError("");
      return;
    }

    const token = getAuthToken();
    const controller = new AbortController();
    const params = new URLSearchParams({
      modelFamily: inferredMfg2ModelFamily,
    });
    if (requestForm.zoneCode) params.set("zoneCode", requestForm.zoneCode);
    if (qrPreview.model) params.set("model", qrPreview.model);
    if (qrPreview.version) params.set("version", qrPreview.version);
    if (requestForm.lotNo) params.set("lotNo", requestForm.lotNo);

    setMfg2FormulaLoading(true);
    setMfg2FormulaError("");

    fetch(`${API_BASE_URL}/measurement/mfg2-normal-formula?${params.toString()}`, {
      method: "GET",
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(payload.message || "ไม่สามารถโหลดสูตร MFG2 Normal ได้");
        }
        setMfg2FormulaPayload({
          availableZones: Array.isArray(payload.availableZones) ? sortMfg2Zones(payload.availableZones) : [],
          items: Array.isArray(payload.items) ? payload.items : [],
          grouped: payload.grouped || {},
          sampleSets: Array.isArray(payload.sampleSets) ? payload.sampleSets : [],
          sourceFile: payload.sourceFile || "",
          generatedItems: Array.isArray(payload.generatedItems) ? payload.generatedItems : [],
          lotValidation: payload.lotValidation || null,
        });
      })
      .catch((error) => {
        if (error?.name === "AbortError") return;
        setMfg2FormulaPayload({
          availableZones: [],
          items: [],
          grouped: {},
          sampleSets: [],
          sourceFile: "",
          generatedItems: [],
          lotValidation: null,
        });
        const rawMessage = String(error?.message || "").trim();
        const formulaMessage =
          rawMessage === "Measurement request not found."
            ? "ไม่สามารถโหลด Sample set ของ MFG2 Normal ได้จาก backend ปัจจุบัน กรุณา refresh หน้า หรือ restart backend เพื่อโหลดสูตรล่าสุด"
            : rawMessage || "ไม่สามารถโหลดสูตร MFG2 Normal ได้";
        setMfg2FormulaError(formulaMessage);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setMfg2FormulaLoading(false);
        }
      });

    return () => controller.abort();
  }, [isMfg2Normal, inferredMfg2ModelFamily, qrPreview.model, qrPreview.version, requestForm.zoneCode, requestForm.lotNo]);

  useEffect(() => {
    if (!isMfg2Normal) return;

    const formulaZones = Array.isArray(mfg2FormulaPayload.availableZones)
      ? sortMfg2Zones(mfg2FormulaPayload.availableZones)
      : [];
    if (!formulaZones.length) return;

    const currentZone = String(requestForm.zoneCode || "").trim().toUpperCase();
    if (formulaZones.length === 1 && currentZone !== formulaZones[0]) {
      updateMfg2Zone(formulaZones[0]);
      return;
    }

    if (currentZone && !formulaZones.includes(currentZone)) {
      updateMfg2Zone("");
    }
  }, [isMfg2Normal, mfg2FormulaPayload.availableZones, requestForm.zoneCode]);

  useEffect(() => {
    if (!isMfg2Request || !requestForm.zoneCode) {
      setMfg2PviOptions([]);
      return;
    }

    const token = getAuthToken();
    const controller = new AbortController();
    const params = new URLSearchParams({
      plant: "MFG2",
      zoneCode: requestForm.zoneCode,
    });
    if (inferredMfg2ModelFamily) params.set("modelFamily", inferredMfg2ModelFamily);
    if (qrPreview.model) params.set("model", qrPreview.model);
    if (qrPreview.version) params.set("version", qrPreview.version);

    setMfg2PviLoading(true);
    fetch(`${API_BASE_URL}/measurement/pvi-options?${params.toString()}`, {
      method: "GET",
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(payload.message || "ไม่สามารถโหลด PVI options ได้");
        }
        setMfg2PviOptions(Array.isArray(payload.items) ? payload.items : []);
      })
      .catch((error) => {
        if (error?.name === "AbortError") return;
        setMfg2PviOptions([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setMfg2PviLoading(false);
        }
      });

    return () => controller.abort();
  }, [isMfg2Request, requestForm.zoneCode, inferredMfg2ModelFamily, qrPreview.model, qrPreview.version]);

  useEffect(() => {
    if (!isMfg2Normal) return;
    setRequestForm((prev) => {
      if (prev.flowType !== "normal") return prev;
      if (!inferredMfg2LotType) {
        if (!prev.lotType) return prev;
        return { ...prev, lotType: "" };
      }
      if (prev.lotType === inferredMfg2LotType) return prev;
      if (prev.lotType && prev.lotType !== "LOT_4" && prev.lotType !== "LOT_9") {
        return prev;
      }
      if (prev.lotType && prev.lotType !== inferredMfg2LotType) {
        return prev;
      }
      return { ...prev, lotType: inferredMfg2LotType };
    });
  }, [isMfg2Normal, inferredMfg2LotType]);

  useEffect(() => {
    if (!isMfg2Normal) return;

    const formulaRows = mfg2FormulaPayload?.grouped?.[requestForm.sampleSet]?.[effectiveMfg2LotType] || [];

    setRequestForm((prev) => {
      const nextItems = formulaRows.map((row, index) => {
        return {
          sequenceNo: index + 1,
          zoneCode: prev.zoneCode || "",
          zoneLabel: prev.zoneCode ? `${prev.zoneCode} ZONE` : "",
          processCode: row.processCode || "",
          parameterCode: `${row.processCode || ""}__${row.measurementParameter || ""}`,
          measurementParameter: row.measurementParameter || "",
          specialTestDetail: "",
          sampleQty: row.defaultQty || 1,
          unit: row.defaultUnit || "pcs",
          remark: "",
        };
      });

      return {
        ...prev,
        items: nextItems,
      };
    });
  }, [isMfg2Normal, mfg2FormulaPayload, requestForm.sampleSet, effectiveMfg2LotType]);

  useEffect(() => {
    if (!isMfg2Request) {
      setMfg2PviManualMode(false);
      return;
    }
    if (!effectiveMfg2PviOptions.length) {
      setMfg2PviManualMode(true);
      return;
    }
    if (!requestForm.pviName) {
      setMfg2PviManualMode(false);
      return;
    }
    setMfg2PviManualMode(!effectiveMfg2PviOptions.includes(requestForm.pviName));
  }, [isMfg2Request, effectiveMfg2PviOptions, requestForm.pviName]);

  const roleLabel = useMemo(() => (role || "guest").toUpperCase().replace(/_/g, " "), [role]);
  const pageTitle = useMemo(() => {
    if (requestForm.requesterSection === "MFG2") {
      return `MFG2 Measurement Request (${requestForm.flowType === "special" ? "Special" : "Normal"})`;
    }
    if (requestForm.flowType === "keep_sample") {
      return "MFG1 Measurement Request (Keep sample)";
    }
    return "MFG1 Measurement Request";
  }, [requestForm.flowType, requestForm.requesterSection]);

  const canSubmitRequest = role === "requester" || role === "admin";
  const isActiveDocumentOwner =
    role === "requester" &&
    Boolean(activeDocument?.requesterEmail) &&
    String(activeDocument.requesterEmail).trim().toLowerCase() === currentUserEmail;
  const canEditRequestForm = canSubmitRequest && (!activeDocument || role === "admin" || isActiveDocumentOwner);
  const canReceiveQa = ["admin", "qa", "qa_staff", "qa_head"].includes(role);
  const canUpdateTransfer = ["admin", "qa", "qa_staff", "qa_head", "tp_line", "store"].includes(role);
  const canClose = ["admin", "requester", "qa", "qa_staff", "qa_head"].includes(role);

  const queueFilterOptions = useMemo(
    () => (role === "requester" ? REQUESTER_FILTER_OPTIONS : FILTER_OPTIONS),
    [role]
  );

  const selectedStatusMeta = STATUS_META[(activeDocument?.status || "").toLowerCase()] || null;
  const isActiveKeepSample = (activeDocument?.flowType || "").toLowerCase() === "keep_sample";
  const isActiveMfg1Normal =
    (activeDocument?.requesterSection || "").toUpperCase() === "MFG1" &&
    (activeDocument?.flowType || "").toLowerCase() === "normal";
  const isActiveMfg2Special =
    (activeDocument?.requesterSection || "").toUpperCase() === "MFG2" &&
    (activeDocument?.flowType || "").toLowerCase() === "special";

  const availableMfg2ZoneOptions = useMemo(() => {
    if (isMfg2Normal) {
      const formulaZones = Array.isArray(mfg2FormulaPayload?.availableZones)
        ? sortMfg2Zones(mfg2FormulaPayload.availableZones)
        : [];
      if (formulaZones.length) return formulaZones;
    }

    if (isMfg2Special) {
      const specialZones = Array.isArray(mfg2SpecialPayload?.zones) ? sortMfg2Zones(mfg2SpecialPayload.zones) : [];
      if (specialZones.length) return specialZones;
    }

    const matrixAllowed = getAllowedMfg2ZonesForModelFamily(inferredMfg2ModelFamily);
    if (matrixAllowed.length) return matrixAllowed;

    return [...MFG2_ZONE_OPTIONS];
  }, [isMfg2Normal, isMfg2Special, mfg2FormulaPayload, mfg2SpecialPayload, inferredMfg2ModelFamily]);

  const mfg2SpecialProcessOptions = useMemo(
    () => (Array.isArray(mfg2SpecialPayload?.processes) ? mfg2SpecialPayload.processes : []),
    [mfg2SpecialPayload]
  );
  const mfg2SpecialParameterOptions = useMemo(
    () => (Array.isArray(mfg2SpecialPayload?.measurementParameters) ? mfg2SpecialPayload.measurementParameters : []),
    [mfg2SpecialPayload]
  );
  const specialItemErrorMessages = useMemo(
    () =>
      Array.from(
        new Set(
          Object.entries(requestErrors || {})
            .filter(([key, value]) => key.startsWith("item_") && String(value || "").trim())
            .map(([, value]) => String(value || "").trim())
        )
      ),
    [requestErrors]
  );
  const hasMfg2SpecialTestRows = useMemo(
    () => isMfg2Special && (requestForm.items || []).some((item) => isSpecialTestParameter(item)),
    [isMfg2Special, requestForm.items]
  );

  const hasMixedMfg2Zones = useMemo(() => {
    if (!isMfg2Request) return false;
    if (requestForm.flowType === "normal") return false;
    const zones = new Set(
      (requestForm.items || [])
        .map((item) => String(item.zoneCode || "").trim().toUpperCase())
        .filter(Boolean)
    );
    return zones.size > 1;
  }, [isMfg2Request, requestForm.flowType, requestForm.items]);

  const hydrateWorkflowForms = useCallback((document) => {
    const items = Array.isArray(document?.items) ? document.items : [];
    setTransferRows(
      items.map((item, index) => ({
        sequenceNo: Number(item.sequenceNo || index + 1),
        sampleReturn:
          item.sampleReturn === true ? "yes" : item.sampleReturn === false ? "no" : "",
        tpTransferData: item.tpTransferData || "",
      }))
    );
    setTransferReceiveBy(document?.receiveBy || "");

    setQaReceiveForm({
      qaMc: document?.qaMachine || "",
      qaInspector: document?.qaInspector || "",
      qaArea: document?.qaArea || "",
    });

    setCloseForm({
      judgmentData: document?.judgmentData || "",
      dataReceiver: document?.dataReceiver || "",
    });
  }, []);

  const hydrateRequestForm = useCallback((document) => {
    setMfg2PviManualMode(false);
    setRequestErrors({});
    setRequestConflict(null);
    setRequestForm(document ? buildRequestFormFromDocument(document) : buildInitialRequestForm());
  }, []);

  const fetchMeasurementDocument = useCallback(
    async (docNo, options = {}) => {
      const { silent = false } = options;
      const identifier = (docNo || "").trim();
      if (!identifier) return null;

      try {
        const token = getAuthToken();
        const response = await fetch(`${API_BASE_URL}/measurement/${encodeURIComponent(identifier)}`, {
          method: "GET",
          credentials: "include",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });

        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(payload.message || "ไม่พบเอกสารที่ระบุ");
        }

        setActiveDocument(payload.document || null);
        hydrateWorkflowForms(payload.document || null);
        hydrateRequestForm(payload.document || null);

        if (!silent) {
          toast({
            title: "โหลดเอกสารสำเร็จ",
            description: payload.document?.docNo,
            status: "success",
            duration: 3000,
            isClosable: true,
          });
        }

        return payload.document || null;
      } catch (error) {
        if (!silent) {
          toast({
            title: "ไม่สามารถโหลดเอกสารได้",
            description: error.message,
            status: "error",
            duration: 4000,
            isClosable: true,
          });
        }
        return null;
      }
    },
    [hydrateRequestForm, hydrateWorkflowForms, toast]
  );

  const handleLookupByQr = async () => {
    const qrCodeTag = qaScanTag.trim();
    if (!qrCodeTag) {
      toast({
        title: "กรุณาสแกน QR ก่อน",
        status: "warning",
        duration: 3000,
        isClosable: true,
      });
      return;
    }

    setQaScanLoading(true);
    try {
      const token = getAuthToken();
      const params = new URLSearchParams({ qrCodeTag });
      const response = await fetch(`${API_BASE_URL}/measurement/lookup-by-qr?${params.toString()}`, {
        method: "GET",
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.message || "ไม่พบเอกสารที่เปิดอยู่สำหรับ QR นี้");
      }

      setActiveDocument(payload.document || null);
      hydrateWorkflowForms(payload.document || null);
      hydrateRequestForm(payload.document || null);
      await fetchQueue();

      toast({
        title: "พบเอกสารจาก QR แล้ว",
        description: payload.document?.docNo || "",
        status: "success",
        duration: 3500,
        isClosable: true,
      });
    } catch (error) {
      toast({
        title: "ไม่สามารถเรียกเอกสารจาก QR ได้",
        description: error.message,
        status: "error",
        duration: 4000,
        isClosable: true,
      });
    } finally {
      setQaScanLoading(false);
    }
  };

  const fetchQueue = useCallback(async () => {
    setQueueLoading(true);
    setQueueError("");

    try {
      const filter = FILTER_CONFIG[queueFilter] || {};
      const params = new URLSearchParams();
      if (filter.status) {
        params.set("status", filter.status);
      }
      if (queueSearch.trim()) {
        params.set("search", queueSearch.trim());
      }
      params.set("limit", "80");

      const token = getAuthToken();
      const response = await fetch(`${API_BASE_URL}/measurement?${params.toString()}`, {
        method: "GET",
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.message || "ไม่สามารถโหลดคิวเอกสารได้");
      }

      setQueueItems(Array.isArray(payload.items) ? payload.items : []);
    } catch (error) {
      setQueueError(error.message);
      setQueueItems([]);
    } finally {
      setQueueLoading(false);
    }
  }, [queueFilter, queueSearch]);

  useEffect(() => {
    fetchQueue();
  }, [fetchQueue]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const docNo = params.get("docNo") || params.get("doc") || "";
    if (docNo) {
      fetchMeasurementDocument(docNo, { silent: true });
    }
  }, [location.search, fetchMeasurementDocument]);

  const updateRequestField = (field, value) => {
    if (field === "requesterSection") {
      setMfg2PviManualMode(false);
      setRequestForm((prev) => ({
        ...prev,
        [field]: value,
        flowType: "normal",
        partCode: "",
        zoneCode: "",
        sampleSet: "",
        lotType: "",
        laserJig: "",
        bgJig: "",
        pviName: "",
        items: [buildEmptyItem(1, value, "normal")],
      }));
    } else if (field === "flowType") {
      setMfg2PviManualMode(false);
      setRequestForm((prev) => ({
        ...prev,
        flowType: value,
        partCode: prev.requesterSection === "MFG1" && value === "keep_sample" ? prev.partCode : "",
        sampleSet: "",
        lotType: "",
        laserJig: "",
        bgJig: "",
        pviName: "",
        items: [buildEmptyItem(1, prev.requesterSection, value)],
      }));
    } else {
      setRequestForm((prev) => ({ ...prev, [field]: value }));
    }
    if (field === "qrCodeTag" && requestConflict) {
      setRequestConflict(null);
    }
  };

  const updateMfg2Zone = (zoneCode) => {
    const zoneUpper = String(zoneCode || "").trim().toUpperCase();
    setMfg2PviManualMode(false);
    setRequestForm((prev) => ({
      ...prev,
      zoneCode: zoneUpper,
      sampleSet: prev.flowType === "normal" ? "" : prev.sampleSet,
      lotType: prev.flowType === "normal" ? "" : prev.lotType,
      pviName: prev.flowType === "normal" ? "" : prev.pviName,
      items:
        prev.flowType === "special"
          ? prev.items.map((item) => ({
              ...item,
              zoneCode: zoneUpper,
              zoneLabel: zoneUpper ? `${zoneUpper} ZONE` : "",
            }))
          : prev.items,
    }));
  };

  const updateRequestItem = (index, field, value) => {
    setRequestForm((prev) => {
      const nextItems = prev.items.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [field]: value } : item
      );
      return {
        ...prev,
        items: nextItems,
      };
    });
  };

  const addRequestItem = () => {
    setRequestForm((prev) => {
      if ((prev.requesterSection === "MFG2" && prev.flowType === "normal") || (prev.requesterSection === "MFG1" && prev.flowType === "keep_sample")) {
        return prev;
      }
      const nextItem = buildEmptyItem(prev.items.length + 1, prev.requesterSection, prev.flowType);
      if (prev.requesterSection === "MFG2" && prev.zoneCode) {
        nextItem.zoneCode = prev.zoneCode;
        nextItem.zoneLabel = `${prev.zoneCode} ZONE`;
      }
      return {
        ...prev,
        items: [...prev.items, nextItem],
      };
    });
  };

  const removeRequestItem = (index) => {
    setRequestForm((prev) => {
      if ((prev.requesterSection === "MFG2" && prev.flowType === "normal") || (prev.requesterSection === "MFG1" && prev.flowType === "keep_sample")) {
        return prev;
      }
      const kept = prev.items.filter((_, itemIndex) => itemIndex !== index);
      const reIndexed = kept.map((item, itemIndex) => ({
        ...item,
        sequenceNo: itemIndex + 1,
      }));
      return {
        ...prev,
        items: reIndexed.length ? reIndexed : [buildEmptyItem(1, prev.requesterSection, prev.flowType)],
      };
    });
  };

  const validateRequestForm = () => {
    const errors = {};
    const allowedMfg2ZoneSet = new Set(availableMfg2ZoneOptions.map((zone) => String(zone || "").trim().toUpperCase()));
    const allowedSpecialProcessSet = new Set(mfg2SpecialProcessOptions.map((value) => normalizeManualOption(value)));
    const allowedSpecialParameterSet = new Set(mfg2SpecialParameterOptions.map((value) => normalizeManualOption(value)));

    if (!requestForm.qrCodeTag.trim()) {
      errors.qrCodeTag = "กรุณาสแกน QR code tag";
    }

    const qrParsed = parseQrCodeTag(requestForm.qrCodeTag);
    if (qrParsed.qrType && qrParsed.qrType !== "unknown" && qrParsed.qrType !== "request_tag") {
      errors.qrCodeTag = `QR นี้เป็น ${qrTypeLabel || "generated QR payload"} ไม่ใช่ request tag สำหรับเปิดฟอร์ม`;
    } else if (!qrParsed.lineNo || !qrParsed.model || !qrParsed.tagNo) {
      errors.qrCodeTag = "ไม่สามารถอ่าน Line/Model/Tag จาก QR ได้";
    }

    if (!isMfg2Request && !requestForm.process.trim()) {
      errors.process = "กรุณาเลือก Process";
    }

    if (!requestForm.lotNo.trim()) {
      errors.lotNo = "กรุณากรอก Lot no.";
    }

    if (!requestForm.requesterName.trim()) {
      errors.requesterName = "กรุณากรอกชื่อผู้ขอ";
    }

    if (!requestForm.requesterSection) {
      errors.requesterSection = "กรุณาเลือกแผนกผู้ขอ";
    }

    if (requestForm.requesterSection === "MFG2") {
      const zoneUpper = String(requestForm.zoneCode || "").trim().toUpperCase();
      const derivedLotType = requestForm.flowType === "normal" ? effectiveMfg2LotType : requestForm.lotType;
      if (!zoneUpper) {
        errors.zoneCode = "ต้องเลือก zone";
      } else if (allowedMfg2ZoneSet.size > 0 && !allowedMfg2ZoneSet.has(zoneUpper)) {
        errors.zoneCode = `Zone '${zoneUpper}' ไม่รองรับสำหรับ model นี้`;
      }

      if (requestForm.flowType === "normal") {
        if (!requestForm.sampleSet) {
          errors.sampleSet = "กรุณาเลือก Sample set";
        }
        if (!derivedLotType) {
          errors.lotNo = "ไม่สามารถระบุ Lot 4 / Lot 9 จาก Lot no.";
        }
        if (!requestForm.pviName.trim()) {
          errors.pviName = "กรุณากรอก PVI name";
        }
        if (!requestForm.items.length) {
          errors.items = "ยังไม่มีรายการจากสูตร MFG2 Normal";
        }
        requestForm.items.forEach((item, index) => {
          if (!item.sampleQty || Number(item.sampleQty) <= 0) {
            errors[`item_${index}_sampleQty`] = "จำนวนต้องมากกว่า 0";
          }
        });
      } else {
        requestForm.items.forEach((item, index) => {
          const processCode = String(item.processCode || "").trim();
          const measurementParameter = String(item.measurementParameter || "").trim();
          if (!processCode) {
            errors[`item_${index}_processCode`] = "ต้องกรอก process";
          } else if (allowedSpecialProcessSet.size > 0 && !allowedSpecialProcessSet.has(normalizeManualOption(processCode))) {
            errors[`item_${index}_processCode`] = "process ไม่อยู่ในรายการที่ลูกค้ากำหนด";
          }
          if (!measurementParameter) {
            errors[`item_${index}_measurementParameter`] = "ต้องกรอก parameter";
          } else if (
            allowedSpecialParameterSet.size > 0 &&
            !allowedSpecialParameterSet.has(normalizeManualOption(measurementParameter))
          ) {
            errors[`item_${index}_measurementParameter`] = "parameter ไม่อยู่ในรายการที่ลูกค้ากำหนด";
          }
          if (
            measurementParameter.toLowerCase() === "special test" &&
            !String(item.specialTestDetail || "").trim()
          ) {
            errors[`item_${index}_specialTestDetail`] = "กรุณากรอกรายละเอียด Special test";
          }
          if (!item.sampleQty || Number(item.sampleQty) <= 0) {
            errors[`item_${index}_sampleQty`] = "จำนวนต้องมากกว่า 0";
          }
          if (!String(item.remark || "").trim()) {
            errors[`item_${index}_remark`] = "กรุณากรอก remark";
          }
        });
      }
    } else {
      if (requestForm.flowType === "keep_sample" && !String(requestForm.partCode || "").trim()) {
        errors.partCode = "กรุณาเลือก Part";
      }
      requestForm.items.forEach((item, index) => {
        if (!item.measurementParameter) {
          errors[`item_${index}_measurementParameter`] = "ต้องเลือก parameter";
        }
        if (!item.sampleQty || Number(item.sampleQty) <= 0) {
          errors[`item_${index}_sampleQty`] = "จำนวนต้องมากกว่า 0";
        }
        if (!item.remark.trim()) {
          errors[`item_${index}_remark`] = "กรุณากรอก remark";
        }
      });
    }

    if (requestForm.requesterSection === "MFG2" && requestForm.flowType === "special") {
      const zones = Array.from(
        new Set(requestForm.items.map((item) => String(item.zoneCode || "").trim().toUpperCase()).filter(Boolean))
      );
      if (zones.length > 1) {
        errors.items = "MFG2 รองรับ 1 request ต่อ 1 zone เท่านั้น";
      }
    }

    setRequestErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmitRequest = async (event) => {
    event.preventDefault();
    if (!validateRequestForm()) {
      return;
    }

    setRequestConflict(null);
    setRequestLoading(true);
    try {
      const token = getAuthToken();
      const itemsPayload = requestForm.items.map((item, index) => ({
        sequenceNo: index + 1,
        zoneCode: item.zoneCode || requestForm.zoneCode || "",
        zoneLabel: item.zoneLabel || (requestForm.zoneCode ? `${requestForm.zoneCode} ZONE` : ""),
        processCode: item.processCode || "",
        parameterCode: item.parameterCode || "",
        measurementParameter: item.measurementParameter,
        specialTestDetail: item.specialTestDetail || "",
        sampleQty: Number(item.sampleQty || 1),
        unit: item.unit || "pcs",
        remark: item.remark,
      }));

      const formData = new FormData();
      formData.append("qrCodeTag", requestForm.qrCodeTag.trim());
      formData.append("process", requestForm.process.trim());
      formData.append("lotNo", requestForm.lotNo.trim());
      formData.append("requesterName", requestForm.requesterName.trim());
      formData.append("requesterSection", requestForm.requesterSection);
      formData.append("plant", requestForm.requesterSection);
      formData.append("flowType", requestForm.flowType || "normal");
      formData.append("partCode", requestForm.partCode || "");
      formData.append("zoneCode", requestForm.zoneCode || "");
      formData.append("sampleSet", requestForm.sampleSet || "");
      formData.append("lotType", effectiveMfg2LotType || "");
      formData.append("laserJig", requestForm.laserJig || "");
      formData.append("bgJig", requestForm.bgJig || "");
      formData.append("pviName", requestForm.pviName || "");
      formData.append("remark", requestForm.remark.trim());
      formData.append("items", JSON.stringify(itemsPayload));

      const response = await fetch(`${API_BASE_URL}/measurement/request`, {
        method: "POST",
        body: formData,
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const backendErrors = payload?.errors || {};
        setRequestErrors((prev) => ({ ...prev, ...backendErrors }));
        if (response.status === 409) {
          const conflictMsg =
            payload.message ||
            backendErrors.qrCodeTag ||
            "QR code นี้มีงานค้างอยู่แล้ว กรุณาใช้ QR อื่นหรือปิดงานเดิมก่อน";
          setRequestConflict({
            docNo: payload.conflictDocNo || null,
            message: conflictMsg,
          });
        } else {
          setRequestConflict(null);
        }
        throw new Error(payload.message || "ไม่สามารถส่งคำขอได้");
      }

      toast({
        title: "บันทึกคำขอสำเร็จ",
        description: payload.document?.docNo,
        status: "success",
        duration: 4000,
        isClosable: true,
      });

      setRequestForm(buildInitialRequestForm());
      setRequestErrors({});
      setMfg2PviManualMode(false);
      setRequestConflict(null);
      await fetchQueue();

      if (payload.document?.docNo) {
        await fetchMeasurementDocument(payload.document.docNo, { silent: true });
      }
    } catch (error) {
      toast({
        title: "บันทึกคำขอไม่สำเร็จ",
        description: error.message,
        status: "error",
        duration: 4500,
        isClosable: true,
      });
    } finally {
      setRequestLoading(false);
    }
  };

  const handleReceive = async () => {
    if (!activeDocument?.docNo) {
      toast({ title: "กรุณาเลือกเอกสารก่อน", status: "warning", duration: 3000, isClosable: true });
      return;
    }
    if ((activeDocument.status || "").toLowerCase() !== "pending") {
      toast({
        title: "เอกสารไม่อยู่ในสถานะ Pending",
        status: "warning",
        duration: 3500,
        isClosable: true,
      });
      return;
    }

    const isKeepSampleDocument = activeDocument?.flowType === "keep_sample";
    if (isKeepSampleDocument) {
      if (!qaReceiveForm.qaArea.trim()) {
        toast({
          title: "ข้อมูล QA ไม่ครบ",
          description: "กรุณากรอก Area",
          status: "warning",
          duration: 3500,
          isClosable: true,
        });
        return;
      }
    } else if (!qaReceiveForm.qaMc.trim() || !qaReceiveForm.qaInspector.trim()) {
      toast({
        title: "ข้อมูล QA ไม่ครบ",
        description: "กรุณากรอก QA M/C และ QA Inspector",
        status: "warning",
        duration: 3500,
        isClosable: true,
      });
      return;
    }

    setQaReceiveLoading(true);
    try {
      const token = getAuthToken();
      const formData = new FormData();
      formData.append("action", "receive");
      formData.append("docNo", activeDocument.docNo);
      formData.append("qaMc", qaReceiveForm.qaMc.trim());
      formData.append("qaInspector", qaReceiveForm.qaInspector.trim());
      formData.append("qaArea", qaReceiveForm.qaArea.trim());
      formData.append("items", JSON.stringify(activeDocument.items || []));

      const response = await fetch(`${API_BASE_URL}/measurement/qa`, {
        method: "POST",
        body: formData,
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.message || "ไม่สามารถบันทึก QA Receive ได้");
      }

      toast({
        title: "บันทึก Receive สำเร็จ",
        description: payload.document?.docNo,
        status: "success",
        duration: 3500,
        isClosable: true,
      });

      setActiveDocument(payload.document || null);
      hydrateWorkflowForms(payload.document || null);
      await fetchQueue();
    } catch (error) {
      toast({
        title: "บันทึก Receive ไม่สำเร็จ",
        description: error.message,
        status: "error",
        duration: 4500,
        isClosable: true,
      });
    } finally {
      setQaReceiveLoading(false);
    }
  };

  const updateTransferRow = (index, field, value) => {
    setTransferRows((prev) => prev.map((row, rowIndex) => (rowIndex === index ? { ...row, [field]: value } : row)));
  };

  const handleTransferUpdate = async () => {
    if (!activeDocument?.docNo) {
      toast({ title: "กรุณาเลือกเอกสารก่อน", status: "warning", duration: 3000, isClosable: true });
      return;
    }

    const statusKey = (activeDocument.status || "").toLowerCase();
    if (!["receive", "return"].includes(statusKey)) {
      toast({
        title: "เอกสารต้องอยู่ในสถานะ Receive หรือ Return",
        status: "warning",
        duration: 3500,
        isClosable: true,
      });
      return;
    }

    const hasInvalid = transferRows.some(
      (row) => !["yes", "no"].includes(row.sampleReturn) || !row.tpTransferData.trim()
    );

    if (hasInvalid) {
      toast({
        title: "ข้อมูล TP Transfer ไม่ครบ",
        description: "ทุกแถวต้องเลือก Sample return และกรอก TP Transfer",
        status: "warning",
        duration: 3500,
        isClosable: true,
      });
      return;
    }

    if (isActiveMfg1Normal && !transferReceiveBy.trim()) {
      toast({
        title: "ข้อมูล TP Transfer ไม่ครบ",
        description: "กรุณากรอก Receive by สำหรับ MFG1 Normal",
        status: "warning",
        duration: 3500,
        isClosable: true,
      });
      return;
    }

    const baseItems = Array.isArray(activeDocument.items) ? activeDocument.items : [];
    const itemsPayload = baseItems.map((item, index) => {
      const transfer = transferRows[index] || {};
      return {
        sequenceNo: Number(item.sequenceNo || index + 1),
        zoneCode: item.zoneCode || requestForm.zoneCode || "",
        zoneLabel: item.zoneLabel || (item.zoneCode ? `${item.zoneCode} ZONE` : ""),
        processCode: item.processCode || "",
        parameterCode: item.parameterCode || "",
        measurementParameter: item.measurementParameter,
        sampleQty: Number(item.sampleQty || 0),
        unit: item.unit || "pcs",
        remark: item.remark || "",
        specialTestDetail: item.specialTestDetail || "",
        sampleReturn: transfer.sampleReturn === "yes",
        tpTransferData: transfer.tpTransferData || "",
      };
    });

    setQaUpdateLoading(true);
    try {
      const token = getAuthToken();
      const formData = new FormData();
      formData.append("action", "update");
      formData.append("docNo", activeDocument.docNo);
      formData.append("receiveBy", transferReceiveBy.trim());
      formData.append("items", JSON.stringify(itemsPayload));

      const response = await fetch(`${API_BASE_URL}/measurement/qa`, {
        method: "POST",
        body: formData,
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.message || "ไม่สามารถบันทึกการอัปเดตได้");
      }

      toast({
        title: "อัปเดต TP Transfer สำเร็จ",
        description: `สถานะล่าสุด: ${payload.document?.status || "-"}`,
        status: "success",
        duration: 3500,
        isClosable: true,
      });

      setActiveDocument(payload.document || null);
      hydrateWorkflowForms(payload.document || null);
      await fetchQueue();
    } catch (error) {
      toast({
        title: "อัปเดตไม่สำเร็จ",
        description: error.message,
        status: "error",
        duration: 4500,
        isClosable: true,
      });
    } finally {
      setQaUpdateLoading(false);
    }
  };

  const handleClose = async () => {
    if (!activeDocument?.docNo) {
      toast({ title: "กรุณาเลือกเอกสารก่อน", status: "warning", duration: 3000, isClosable: true });
      return;
    }

    const statusKey = (activeDocument.status || "").toLowerCase();
    if (!["return", "closed"].includes(statusKey)) {
      toast({
        title: "เอกสารต้องผ่านขั้น Return ก่อน",
        description: "หรือเป็นเอกสารที่อยู่สถานะ Closed เพื่ออัปเดตผลสุดท้าย",
        status: "warning",
        duration: 3500,
        isClosable: true,
      });
      return;
    }

    if (!closeForm.judgmentData) {
      toast({
        title: "ข้อมูลปิดงานไม่ครบ",
        description: "กรุณาเลือก Judgment DATA",
        status: "warning",
        duration: 3500,
        isClosable: true,
      });
      return;
    }

    if (isActiveMfg1Normal && !closeForm.dataReceiver.trim()) {
      toast({
        title: "ข้อมูลปิดงานไม่ครบ",
        description: "กรุณากรอก Input Result By สำหรับ MFG1 Normal",
        status: "warning",
        duration: 3500,
        isClosable: true,
      });
      return;
    }

    setCloseLoading(true);
    try {
      const token = getAuthToken();
      const formData = new FormData();
      formData.append("action", "close");
      formData.append("docNo", activeDocument.docNo);
      formData.append("judgmentData", closeForm.judgmentData);
      formData.append("dataReceiver", closeForm.dataReceiver.trim());

      const response = await fetch(`${API_BASE_URL}/measurement/qa`, {
        method: "POST",
        body: formData,
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.message || "ไม่สามารถปิดงานได้");
      }

      toast({
        title: "ปิดเอกสารสำเร็จ",
        description: payload.document?.docNo,
        status: "success",
        duration: 3500,
        isClosable: true,
      });

      setActiveDocument(payload.document || null);
      hydrateWorkflowForms(payload.document || null);
      await fetchQueue();
    } catch (error) {
      toast({
        title: "ปิดงานไม่สำเร็จ",
        description: error.message,
        status: "error",
        duration: 4500,
        isClosable: true,
      });
    } finally {
      setCloseLoading(false);
    }
  };

  return (
    <Box bg="#FAFBFC" minH="100vh" pb={10} fontFamily="Poppins, sans-serif">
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
        <Flex align="center" flex="1">
          <Image src="/nhk_logo.png" alt="NHK Logo" h="50px" />
        </Flex>
        <Heading color="#1E293B" fontWeight="600" fontSize="xl">
          {pageTitle}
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

      <Container maxW="1400px" mt={8}>
        <Stack spacing={7}>
          <Grid
            templateColumns={{ base: "1fr", xl: "minmax(0, 1.2fr) minmax(0, 1fr)" }}
            gap={6}
            alignItems="start"
          >
            <Box {...sectionCardStyles} minW={0} as="form" onSubmit={handleSubmitRequest}>
              <Stack spacing={5}>
                <Flex justify="space-between" align="center">
                  <Text fontWeight="bold" color="gray.800" fontSize="lg">
                    Request Form
                  </Text>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setActiveDocument(null);
                      hydrateWorkflowForms(null);
                      hydrateRequestForm(null);
                      setQaScanTag("");
                    }}
                  >
                    Clear
                  </Button>
                </Flex>

                {!canSubmitRequest && (
                  <Alert status="warning" borderRadius="14px">
                    <AlertIcon />
                    บทบาทของคุณไม่สามารถสร้างคำขอใหม่ได้
                  </Alert>
                )}

                {activeDocument && !canEditRequestForm && (
                  <Alert status="info" borderRadius="14px">
                    <AlertIcon />
                    Request Form นี้อ่านอย่างเดียว แก้ไขได้เฉพาะ requester เจ้าของเอกสารหรือ admin
                  </Alert>
                )}

                <Box as="fieldset" disabled={!canEditRequestForm} border="0" m={0} p={0} minW={0}>
                  <Stack spacing={5}>

                <FormControl isRequired isInvalid={Boolean(requestErrors.qrCodeTag)} isDisabled={!canSubmitRequest}>
                  <FormLabel>QR code tag</FormLabel>
                  <Input
                    value={requestForm.qrCodeTag}
                    onChange={(event) => updateRequestField("qrCodeTag", event.target.value)}
                    placeholder="Line 47$Trident$V.4.2.1$NO.8"
                    {...fieldStyles}
                  />
                  {qrPreview.normalized && qrPreview.normalized !== requestForm.qrCodeTag.trim() && (
                    <Text fontSize="xs" color="gray.500" mt={2}>
                      Decoded: {qrPreview.normalized}
                    </Text>
                  )}
                  {qrTypeLabel && (
                    <Text fontSize="xs" color={qrPreview.qrType === "request_tag" ? "green.600" : "orange.600"} mt={1}>
                      Detected: {qrTypeLabel}
                    </Text>
                  )}
                  <FormErrorMessage>{requestErrors.qrCodeTag}</FormErrorMessage>
                </FormControl>

                {requestConflict && (
                  <Alert status="warning" borderRadius="14px">
                    <AlertIcon />
                    <Box flex="1">
                      <Text fontSize="sm" fontWeight="semibold">
                        {requestConflict.message || "QR code นี้มีงานค้างอยู่แล้ว"}
                      </Text>
                      {requestConflict.docNo && (
                        <Text fontSize="xs" color="gray.700" mt={1}>
                          Document ค้าง: {requestConflict.docNo}
                        </Text>
                      )}
                    </Box>
                    {requestConflict.docNo && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        colorScheme="orange"
                        onClick={() => fetchMeasurementDocument(requestConflict.docNo)}
                      >
                        เปิดเอกสารค้าง
                      </Button>
                    )}
                  </Alert>
                )}

                <SimpleGrid columns={{ base: 2, md: 4 }} spacing={3}>
                  <Box>
                    <Text fontSize="xs" color="gray.500" textTransform="uppercase">
                      Line no.
                    </Text>
                    <Text fontWeight="semibold" color="gray.800">
                      {qrPreview.lineNo || activeDocument?.lineNo || "-"}
                    </Text>
                  </Box>
                  <Box>
                    <Text fontSize="xs" color="gray.500" textTransform="uppercase">
                      Model
                    </Text>
                    <Text fontWeight="semibold" color="gray.800">
                      {qrPreview.model || activeDocument?.model || "-"}
                    </Text>
                  </Box>
                  <Box>
                    <Text fontSize="xs" color="gray.500" textTransform="uppercase">
                      Version
                    </Text>
                    <Text fontWeight="semibold" color="gray.800">
                      {qrPreview.version || activeDocument?.version || "-"}
                    </Text>
                  </Box>
                  <Box>
                    <Text fontSize="xs" color="gray.500" textTransform="uppercase">
                      Tag no.
                    </Text>
                    <Text fontWeight="semibold" color="gray.800">
                      {qrPreview.tagNo || activeDocument?.tagNo || "-"}
                    </Text>
                  </Box>
                </SimpleGrid>

                {qrPreviewRows.length > 0 && (
                  <Box border="1px solid #FBD38D" bg="orange.50" borderRadius="14px" p={4}>
                    <Stack spacing={2}>
                      <Text fontSize="sm" fontWeight="semibold" color="orange.800">
                        {qrTypeLabel}
                      </Text>
                      <SimpleGrid columns={{ base: 1, md: 2 }} spacing={2}>
                        {qrPreviewRows.map(([label, value]) => (
                          <Box key={`${label}-${value}`}>
                            <Text fontSize="xs" color="orange.700" textTransform="uppercase">
                              {label}
                            </Text>
                            <Text fontSize="sm" color="gray.800" fontWeight="medium" wordBreak="break-word">
                              {value}
                            </Text>
                          </Box>
                        ))}
                      </SimpleGrid>
                    </Stack>
                  </Box>
                )}

                {qrFlowHint && (
                  <Alert status={qrFlowHint.status || "info"} borderRadius="14px">
                    <AlertIcon />
                    <Box>
                      <Text fontSize="sm" fontWeight="semibold">
                        {qrFlowHint.title}
                      </Text>
                      <Text fontSize="xs">{qrFlowHint.description}</Text>
                    </Box>
                  </Alert>
                )}

                <FormControl isDisabled>
                  <FormLabel>Document no. (Auto run)</FormLabel>
                  <Input
                    value={activeDocument?.docNo || documentNoPreview}
                    placeholder={
                      isMfg2Request
                        ? "Auto generate on Submit (e.g. SUS-T49-001-####)"
                        : isMfg1KeepSample
                          ? "Auto generate on Submit (e.g. OQA-J07-008-####)"
                          : "Auto generate on Submit (e.g. OQA-T49-001-####)"
                    }
                    readOnly
                    {...fieldStyles}
                  />
                  <Text fontSize="xs" color="gray.500" mt={2}>
                    Format:{" "}
                    {isMfg2Request
                      ? "Zone-T + line 2 digits"
                      : isMfg1KeepSample
                        ? "Process-Part + line 2 digits"
                        : "Process-T + line 2 digits"}
                    -Tag no. (3 digits)-Running no. (0001-9999) | Running no. auto-run และ reset รายเดือน
                  </Text>
                </FormControl>

                <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
                  <FormControl
                    isRequired
                    isInvalid={Boolean(requestErrors.requesterSection)}
                    isDisabled={!canSubmitRequest}
                  >
                    <FormLabel>Requester section</FormLabel>
                    <Select
                      value={requestForm.requesterSection}
                      onChange={(event) => updateRequestField("requesterSection", event.target.value)}
                      {...fieldStyles}
                    >
                      {REQUESTER_SECTIONS.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </Select>
                    <FormErrorMessage>{requestErrors.requesterSection}</FormErrorMessage>
                  </FormControl>

                  {isMfg2Request ? (
                    <FormControl isDisabled={!canSubmitRequest}>
                      <FormLabel>MFG2 flow type</FormLabel>
                      <Select
                        value={requestForm.flowType}
                        onChange={(event) => updateRequestField("flowType", event.target.value)}
                        {...fieldStyles}
                      >
                        {MFG2_FLOW_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </Select>
                    </FormControl>
                  ) : (
                    <FormControl isDisabled={!canSubmitRequest}>
                      <FormLabel>MFG1 flow type</FormLabel>
                      <Select
                        value={requestForm.flowType}
                        onChange={(event) => updateRequestField("flowType", event.target.value)}
                        {...fieldStyles}
                      >
                        {MFG1_FLOW_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </Select>
                    </FormControl>
                  )}
                </SimpleGrid>

                <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
                  {!isMfg2Request && (
                    <FormControl isRequired isInvalid={Boolean(requestErrors.process)} isDisabled={!canSubmitRequest}>
                      <FormLabel>Process</FormLabel>
                      <Select
                        value={requestForm.process}
                        onChange={(event) => updateRequestField("process", event.target.value)}
                        {...fieldStyles}
                      >
                        {PROCESS_OPTIONS.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </Select>
                      <FormErrorMessage>{requestErrors.process}</FormErrorMessage>
                    </FormControl>
                  )}

                  {isMfg1KeepSample && (
                    <FormControl isRequired isInvalid={Boolean(requestErrors.partCode)} isDisabled={!canSubmitRequest}>
                      <FormLabel>Part</FormLabel>
                      <Select
                        value={requestForm.partCode}
                        onChange={(event) => updateRequestField("partCode", event.target.value)}
                        {...fieldStyles}
                      >
                        <option value="">Select part</option>
                        {MFG1_KEEP_SAMPLE_PART_OPTIONS.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </Select>
                      <FormErrorMessage>{requestErrors.partCode}</FormErrorMessage>
                    </FormControl>
                  )}

                  <FormControl isRequired isInvalid={Boolean(requestErrors.lotNo)} isDisabled={!canSubmitRequest}>
                    <FormLabel>Lot no.</FormLabel>
                    <Input
                      value={requestForm.lotNo}
                      onChange={(event) => updateRequestField("lotNo", event.target.value)}
                      placeholder={isMfg2Special ? 'Lot number หรือ "No lot"' : "Lot number"}
                      {...fieldStyles}
                    />
                    {isMfg2Special && (
                      <Text fontSize="xs" color="gray.500" mt={1}>
                        ถ้าไม่มี Lot ให้กรอก `No lot`
                      </Text>
                    )}
                    <FormErrorMessage>{requestErrors.lotNo}</FormErrorMessage>
                  </FormControl>

                  <FormControl isRequired isInvalid={Boolean(requestErrors.requesterName)} isDisabled={!canSubmitRequest}>
                    <FormLabel>Requester name</FormLabel>
                    <Input
                      value={requestForm.requesterName}
                      onChange={(event) => updateRequestField("requesterName", event.target.value)}
                      {...fieldStyles}
                    />
                    <FormErrorMessage>{requestErrors.requesterName}</FormErrorMessage>
                  </FormControl>
                </SimpleGrid>

                {isMfg2Request && (
                  <Stack spacing={4}>
                    {hasMixedMfg2Zones && (
                      <Alert status="error" borderRadius="12px">
                        <AlertIcon />
                        <Text fontSize="sm">MFG2 รองรับ 1 request ต่อ 1 zone เท่านั้น กรุณาเลือก zone เดียวสำหรับทั้งเอกสาร</Text>
                      </Alert>
                    )}
                    <SimpleGrid columns={{ base: 1, md: 1 }} spacing={4}>
                      <FormControl isRequired isInvalid={Boolean(requestErrors.zoneCode)} isDisabled={!canSubmitRequest}>
                        <FormLabel>Zone</FormLabel>
                        <Select
                          value={requestForm.zoneCode}
                          onChange={(event) => updateMfg2Zone(event.target.value)}
                          {...fieldStyles}
                        >
                          <option value="">Select zone</option>
                          {availableMfg2ZoneOptions.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </Select>
                        <FormErrorMessage>{requestErrors.zoneCode}</FormErrorMessage>
                      </FormControl>
                    </SimpleGrid>

                    {isMfg2Normal && mfg2FormulaPayload.lotValidation && requestForm.lotNo.trim() && (
                      <Alert
                        status={mfg2FormulaPayload.lotValidation.valid ? "info" : "error"}
                        borderRadius="12px"
                      >
                      <AlertIcon />
                        <Box>
                          <Text fontSize="sm" fontWeight="semibold">
                            Lot pattern: {mfg2FormulaPayload.lotValidation.customerType || "-"}
                          </Text>
                          <Text fontSize="xs">
                            Derived lot type:{" "}
                            {effectiveMfg2LotType === "LOT_4"
                              ? "Lot 4"
                              : effectiveMfg2LotType === "LOT_9"
                                ? "Lot 9"
                                : "-"}
                          </Text>
                          <Text fontSize="xs">{mfg2FormulaPayload.lotValidation.message}</Text>
                          {Array.isArray(mfg2FormulaPayload.lotValidation.warnings) &&
                            mfg2FormulaPayload.lotValidation.warnings.length > 0 && (
                              <Text fontSize="xs" mt={1}>
                                Warning: {mfg2FormulaPayload.lotValidation.warnings.join(" | ")}
                              </Text>
                            )}
                        </Box>
                      </Alert>
                    )}

                    {isMfg2Normal ? (
                      <>
                        <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
                          <FormControl
                            isRequired
                            isInvalid={Boolean(requestErrors.sampleSet)}
                            isDisabled={!canSubmitRequest || mfg2FormulaLoading}
                          >
                            <FormLabel>Sample set</FormLabel>
                            <Select
                              value={requestForm.sampleSet}
                              onChange={(event) => updateRequestField("sampleSet", event.target.value)}
                              {...fieldStyles}
                            >
                              <option value="">Select sample set</option>
                              {(mfg2FormulaPayload.sampleSets || []).map((option) => (
                                <option key={option} value={option}>
                                  {option}
                                </option>
                              ))}
                            </Select>
                            <FormErrorMessage>{requestErrors.sampleSet}</FormErrorMessage>
                          </FormControl>
                          <FormControl isRequired isInvalid={Boolean(requestErrors.pviName)} isDisabled={!canSubmitRequest}>
                            <FormLabel>PVI name</FormLabel>
                            {effectiveMfg2PviOptions.length > 0 && !mfg2PviManualMode ? (
                              <Select
                                value={requestForm.pviName}
                                onChange={(event) => {
                                  const nextValue = event.target.value;
                                  if (nextValue === "__manual__") {
                                    setMfg2PviManualMode(true);
                                    updateRequestField("pviName", "");
                                    return;
                                  }
                                  setMfg2PviManualMode(false);
                                  updateRequestField("pviName", nextValue);
                                }}
                                {...fieldStyles}
                              >
                                <option value="">Select PVI</option>
                                {effectiveMfg2PviOptions.map((option) => (
                                  <option key={option} value={option}>
                                    {option}
                                  </option>
                                ))}
                                <option value="__manual__">Other / Manual input</option>
                              </Select>
                            ) : (
                              <Input
                                value={requestForm.pviName}
                                onChange={(event) => updateRequestField("pviName", event.target.value)}
                                placeholder="PVI name"
                                {...fieldStyles}
                              />
                            )}
                            {mfg2PviLoading ? (
                              <Text fontSize="xs" color="gray.500" mt={1}>
                                Loading PVI suggestions...
                              </Text>
                            ) : effectiveMfg2PviOptions.length > 0 && !mfg2PviManualMode ? (
                              <Text fontSize="xs" color="gray.500" mt={1}>
                                Dropdown loaded from existing MFG2 documents
                              </Text>
                            ) : (
                              <Text fontSize="xs" color="gray.500" mt={1}>
                                ยังไม่มี PVI master list จากลูกค้า ใช้ manual input ชั่วคราว
                              </Text>
                            )}
                            <FormErrorMessage>{requestErrors.pviName}</FormErrorMessage>
                          </FormControl>
                          <FormControl isDisabled={!canSubmitRequest}>
                            <FormLabel>Laser jig</FormLabel>
                            <Select
                              value={requestForm.laserJig}
                              onChange={(event) => updateRequestField("laserJig", event.target.value)}
                              {...fieldStyles}
                            >
                              <option value="">Select laser jig</option>
                              {MFG2_JIG_OPTIONS.map((option) => (
                                <option key={option} value={option}>
                                  {option}
                                </option>
                              ))}
                            </Select>
                          </FormControl>
                          <FormControl isDisabled={!canSubmitRequest}>
                            <FormLabel>BG jig</FormLabel>
                            <Select
                              value={requestForm.bgJig}
                              onChange={(event) => updateRequestField("bgJig", event.target.value)}
                              {...fieldStyles}
                            >
                              <option value="">Select BG jig</option>
                              {MFG2_JIG_OPTIONS.map((option) => (
                                <option key={option} value={option}>
                                  {option}
                                </option>
                              ))}
                            </Select>
                          </FormControl>
                        </SimpleGrid>
                        {mfg2FormulaLoading && (
                          <Text fontSize="xs" color="gray.500">
                            กำลังโหลดสูตร MFG2 Normal...
                          </Text>
                        )}
                        {mfg2FormulaError && (
                          <Alert status="error" borderRadius="12px">
                            <AlertIcon />
                            <Text fontSize="sm">{mfg2FormulaError}</Text>
                          </Alert>
                        )}
                        {mfg2FormulaPayload.sourceFile && (
                          <Alert status="info" borderRadius="12px">
                            <AlertIcon />
                            <Text fontSize="sm">Formula source: {mfg2FormulaPayload.sourceFile}</Text>
                          </Alert>
                        )}
                      </>
                    ) : (
                      <>
                        <SimpleGrid columns={{ base: 1, md: 3 }} spacing={4}>
                          <FormControl isDisabled={!canSubmitRequest}>
                            <FormLabel>PVI name</FormLabel>
                            {effectiveMfg2PviOptions.length > 0 && !mfg2PviManualMode ? (
                              <Select
                                value={requestForm.pviName}
                                onChange={(event) => {
                                  const nextValue = event.target.value;
                                  if (nextValue === "__manual__") {
                                    setMfg2PviManualMode(true);
                                    updateRequestField("pviName", "");
                                    return;
                                  }
                                  setMfg2PviManualMode(false);
                                  updateRequestField("pviName", nextValue);
                                }}
                                {...fieldStyles}
                              >
                                <option value="">Select PVI</option>
                                {effectiveMfg2PviOptions.map((option) => (
                                  <option key={option} value={option}>
                                    {option}
                                  </option>
                                ))}
                                <option value="__manual__">Other / Manual input</option>
                              </Select>
                            ) : (
                              <Input
                                value={requestForm.pviName}
                                onChange={(event) => updateRequestField("pviName", event.target.value)}
                                placeholder="PVI name"
                                {...fieldStyles}
                              />
                            )}
                          </FormControl>
                          <FormControl isDisabled={!canSubmitRequest}>
                            <FormLabel>Laser jig</FormLabel>
                            <Select
                              value={requestForm.laserJig}
                              onChange={(event) => updateRequestField("laserJig", event.target.value)}
                              {...fieldStyles}
                            >
                              <option value="">Select laser jig</option>
                              {MFG2_JIG_OPTIONS.map((option) => (
                                <option key={option} value={option}>
                                  {option}
                                </option>
                              ))}
                            </Select>
                          </FormControl>
                          <FormControl isDisabled={!canSubmitRequest}>
                            <FormLabel>BG jig</FormLabel>
                            <Select
                              value={requestForm.bgJig}
                              onChange={(event) => updateRequestField("bgJig", event.target.value)}
                              {...fieldStyles}
                            >
                              <option value="">Select BG jig</option>
                              {MFG2_JIG_OPTIONS.map((option) => (
                                <option key={option} value={option}>
                                  {option}
                                </option>
                              ))}
                            </Select>
                          </FormControl>
                        </SimpleGrid>
                        {mfg2SpecialLoading && (
                          <Text fontSize="xs" color="gray.500">
                            กำลังโหลด MFG2 special manual context...
                          </Text>
                        )}
                        {mfg2SpecialError && (
                          <Alert status="error" borderRadius="12px">
                            <AlertIcon />
                            <Text fontSize="sm">{mfg2SpecialError}</Text>
                          </Alert>
                        )}
                      </>
                    )}
                  </Stack>
                )}

                <Box border="1px solid #E2E8F0" borderRadius="14px" overflow="hidden">
                  <Flex justify="space-between" align="center" px={4} py={3} bg="gray.50">
                    <Text fontWeight="semibold" color="gray.700">
                      Measurement items
                    </Text>
                    <Button
                      leftIcon={<FiPlus />}
                      size="sm"
                      colorScheme="green"
                      variant="outline"
                      borderRadius="full"
                      onClick={addRequestItem}
                      isDisabled={!canSubmitRequest || isMfg2Normal || isMfg1KeepSample}
                    >
                      Add row
                    </Button>
                  </Flex>
                  {isMfg2Normal && (
                    <Alert status="info" borderRadius="0" bg="blue.50">
                      <AlertIcon />
                      <Text fontSize="sm">
                        MFG2 Normal ใช้รายการจากสูตรเท่านั้น ไม่อนุญาตให้เพิ่ม ลบ หรือแก้ไขรายการ/จำนวนต่อแถว
                      </Text>
                    </Alert>
                  )}
                  {requestErrors.items && (
                    <Alert status="error" borderRadius="0" bg="red.50">
                      <AlertIcon />
                      <Text fontSize="sm">{requestErrors.items}</Text>
                    </Alert>
                  )}
                  {isMfg2Special && specialItemErrorMessages.length > 0 && (
                    <Alert status="error" borderRadius="0" bg="red.50">
                      <AlertIcon />
                      <Text fontSize="sm">{specialItemErrorMessages[0]}</Text>
                    </Alert>
                  )}
                  <Box overflowX="auto">
                    <Table size="sm">
                      <Thead bg="gray.100">
                        <Tr>
                          <Th>No.</Th>
                          {isMfg2Request && <Th>Process</Th>}
                          <Th>Parameter</Th>
                          {hasMfg2SpecialTestRows && <Th>Special test detail</Th>}
                          <Th>Sample qty</Th>
                          <Th>Unit</Th>
                          <Th>{isMfg2Special ? "Remark *" : "Remark"}</Th>
                          <Th />
                        </Tr>
                      </Thead>
                      <Tbody>
                        {requestForm.items.map((item, index) => (
                          <Tr key={`request-item-${index}`}>
                            <Td>{index + 1}</Td>
                            {isMfg2Request && (
                              <Td minW="180px">
                                {isMfg2Normal ? (
                                  <Input size="sm" value={item.processCode || "-"} isReadOnly />
                                ) : (
                                  mfg2SpecialProcessOptions.length > 0 ? (
                                    <Select
                                      size="sm"
                                      value={item.processCode || ""}
                                      onChange={(event) =>
                                        updateRequestItem(index, "processCode", event.target.value)
                                      }
                                      isDisabled={!canSubmitRequest}
                                    >
                                      <option value="">Select process</option>
                                      {mfg2SpecialProcessOptions.map((option) => (
                                        <option key={option} value={option}>
                                          {option}
                                        </option>
                                      ))}
                                    </Select>
                                  ) : (
                                    <Input
                                      size="sm"
                                      value={item.processCode || ""}
                                      onChange={(event) =>
                                        updateRequestItem(index, "processCode", event.target.value)
                                      }
                                      placeholder="Process"
                                      isDisabled={!canSubmitRequest}
                                    />
                                  )
                                )}
                                {requestErrors[`item_${index}_processCode`] && (
                                  <Text color="red.500" fontSize="xs" mt={1}>
                                    {requestErrors[`item_${index}_processCode`]}
                                  </Text>
                                )}
                              </Td>
                            )}
                            <Td minW="180px">
                              {isMfg2Request ? (
                                isMfg2Normal ? (
                                  <Input size="sm" value={item.measurementParameter || "-"} isReadOnly />
                                ) : (
                                  mfg2SpecialParameterOptions.length > 0 ? (
                                    <Select
                                      size="sm"
                                      value={item.measurementParameter || ""}
                                      onChange={(event) =>
                                        updateRequestItem(index, "measurementParameter", event.target.value)
                                      }
                                      isDisabled={!canSubmitRequest}
                                    >
                                      <option value="">Select measurement parameter</option>
                                      {mfg2SpecialParameterOptions.map((option) => (
                                        <option key={option} value={option}>
                                          {option}
                                        </option>
                                      ))}
                                    </Select>
                                  ) : (
                                    <Input
                                      size="sm"
                                      value={item.measurementParameter || ""}
                                      onChange={(event) =>
                                        updateRequestItem(index, "measurementParameter", event.target.value)
                                      }
                                      placeholder="Measurement parameter"
                                      isDisabled={!canSubmitRequest}
                                    />
                                  )
                                )
                              ) : (
                                isMfg1KeepSample ? (
                                  <Input size="sm" value={MFG1_KEEP_SAMPLE_PARAMETER} isReadOnly />
                                ) : (
                                  <Select
                                    size="sm"
                                    value={item.measurementParameter}
                                    onChange={(event) =>
                                      updateRequestItem(index, "measurementParameter", event.target.value)
                                    }
                                    isDisabled={!canSubmitRequest}
                                  >
                                    {MFG1_PARAMETER_OPTIONS.map((option) => (
                                      <option key={option} value={option}>
                                        {option}
                                      </option>
                                    ))}
                                  </Select>
                                )
                              )}
                              {requestErrors[`item_${index}_measurementParameter`] && (
                                <Text color="red.500" fontSize="xs" mt={1}>
                                  {requestErrors[`item_${index}_measurementParameter`]}
                                </Text>
                              )}
                            </Td>
                            {hasMfg2SpecialTestRows && (
                              <Td minW="220px">
                                {isSpecialTestParameter(item) ? (
                                  <Input
                                    size="sm"
                                    value={item.specialTestDetail || ""}
                                    onChange={(event) =>
                                      updateRequestItem(index, "specialTestDetail", event.target.value)
                                    }
                                    placeholder="Required for Special test"
                                    isDisabled={!canSubmitRequest}
                                  />
                                ) : (
                                  <Input size="sm" value="-" isReadOnly />
                                )}
                                {requestErrors[`item_${index}_specialTestDetail`] && (
                                  <Text color="red.500" fontSize="xs" mt={1}>
                                    {requestErrors[`item_${index}_specialTestDetail`]}
                                  </Text>
                                )}
                              </Td>
                            )}
                            <Td minW="120px">
                              {isMfg2Normal ? (
                                <Input size="sm" value={item.sampleQty} isReadOnly />
                              ) : (
                                <Input
                                  size="sm"
                                  type="number"
                                  min="1"
                                  value={item.sampleQty}
                                  onChange={(event) => updateRequestItem(index, "sampleQty", event.target.value)}
                                  isDisabled={!canSubmitRequest}
                                />
                              )}
                              {requestErrors[`item_${index}_sampleQty`] && (
                                <Text color="red.500" fontSize="xs" mt={1}>
                                  {requestErrors[`item_${index}_sampleQty`]}
                                </Text>
                              )}
                            </Td>
                            <Td minW="90px">
                              <Input size="sm" value={item.unit} isReadOnly />
                            </Td>
                            <Td minW="200px">
                              {isMfg2Normal ? (
                                <Input size="sm" value={item.remark || ""} placeholder="Use document remark below" isReadOnly />
                              ) : (
                                <Input
                                  size="sm"
                                  value={item.remark}
                                  onChange={(event) => updateRequestItem(index, "remark", event.target.value)}
                                  placeholder={isMfg2Special ? "Required" : ""}
                                  isDisabled={!canSubmitRequest}
                                />
                              )}
                              {requestErrors[`item_${index}_remark`] && (
                                <Text color="red.500" fontSize="xs" mt={1}>
                                  {requestErrors[`item_${index}_remark`]}
                                </Text>
                              )}
                            </Td>
                            <Td>
                              <IconButton
                                size="sm"
                                aria-label="remove row"
                                icon={<FiTrash2 />}
                                variant="ghost"
                                colorScheme="red"
                                onClick={() => removeRequestItem(index)}
                                isDisabled={
                                  !canSubmitRequest ||
                                  requestForm.items.length <= 1 ||
                                  isMfg2Normal ||
                                  isMfg1KeepSample
                                }
                              />
                            </Td>
                          </Tr>
                        ))}
                      </Tbody>
                    </Table>
                  </Box>
                </Box>

                <FormControl isDisabled={!canSubmitRequest}>
                  <FormLabel>Remark (optional)</FormLabel>
                  <Input
                    value={requestForm.remark}
                    onChange={(event) => updateRequestField("remark", event.target.value)}
                    placeholder="Remark for whole document"
                    {...fieldStyles}
                  />
                </FormControl>

                {!isMfg2Request && !isMfg1KeepSample && (
                  <Alert status="info" borderRadius="12px" bg="blue.50">
                    <AlertIcon />
                    <Text fontSize="sm">{MFG1_REQUEST_NOTICE}</Text>
                  </Alert>
                )}

                <Flex justify="flex-end">
                  <Button
                    type="submit"
                    colorScheme="green"
                    borderRadius="full"
                    px={8}
                    isLoading={requestLoading}
                    isDisabled={!canSubmitRequest}
                  >
                    Submit
                  
                  </Button>
                </Flex>
                  </Stack>
                </Box>
              </Stack>
            </Box>

            <Box {...sectionCardStyles} minW={0} overflow="hidden">
              <Stack spacing={4}>
                <Text fontWeight="bold" color="gray.800" fontSize="lg">
                  Measurement Queue
                </Text>

                <Grid templateColumns={{ base: "1fr", md: "minmax(0, 1fr) minmax(0, 1fr) 140px" }} gap={3}>
                  <FormControl minW={0}>
                    <FormLabel>Filter</FormLabel>
                    <Select value={queueFilter} onChange={(event) => setQueueFilter(event.target.value)} {...fieldStyles}>
                      {queueFilterOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </FormControl>
                  <FormControl minW={0}>
                    <FormLabel>Search</FormLabel>
                    <Input
                      value={queueSearch}
                      onChange={(event) => setQueueSearch(event.target.value)}
                      placeholder="Doc / Model / Lot / Requester"
                      {...fieldStyles}
                    />
                  </FormControl>
                  <Flex align="flex-end" minW={0}>
                    <Button width="full" variant="outline" onClick={fetchQueue} isLoading={queueLoading}>
                      Refresh
                    </Button>
                  </Flex>
                </Grid>

                <Grid templateColumns={{ base: "1fr", md: "minmax(0, 1fr) 132px" }} gap={3}>
                  <FormControl minW={0}>
                    <FormLabel>Scan QR เดิมเพื่อเรียกงานที่เปิดอยู่</FormLabel>
                    <Input
                      value={qaScanTag}
                      onChange={(event) => setQaScanTag(event.target.value)}
                      placeholder="Line 47$Trident$V.4.2.1$NO.8"
                      {...fieldStyles}
                    />
                    {qaScanTypeLabel && (
                      <Text fontSize="xs" color="gray.500" mt={1}>
                        Detected: {qaScanTypeLabel}
                      </Text>
                    )}
                  </FormControl>
                  <Flex align="flex-end" minW={0}>
                    <Button
                      width="full"
                      colorScheme="blue"
                      onClick={handleLookupByQr}
                      isLoading={qaScanLoading}
                    >
                      Load from QR
                    </Button>
                  </Flex>
                </Grid>

                {queueError && (
                  <Alert status="error" borderRadius="14px">
                    <AlertIcon />
                    {queueError}
                  </Alert>
                )}

                <Box border="1px solid #E2E8F0" borderRadius="14px" overflow="hidden">
                  <Box maxH="360px" overflowY="auto">
                    <Table size="sm">
                      <Thead bg="gray.100" position="sticky" top={0} zIndex={1}>
                        <Tr>
                          <Th>Document</Th>
                          <Th>Requester</Th>
                          <Th>Status</Th>
                          <Th>Updated</Th>
                        </Tr>
                      </Thead>
                      <Tbody>
                        {queueLoading ? (
                          <Tr>
                            <Td colSpan={4}>Loading...</Td>
                          </Tr>
                        ) : queueItems.length === 0 ? (
                          <Tr>
                            <Td colSpan={4}>ไม่พบข้อมูล</Td>
                          </Tr>
                        ) : (
                          queueItems.map((item) => {
                            const statusKey = (item.status || "").toLowerCase();
                            const statusMeta = STATUS_META[statusKey];
                            const isSelected = activeDocument?.docNo === item.docNo;

                            return (
                              <Tr
                                key={item.id || item.docNo}
                                cursor="pointer"
                                bg={isSelected ? "green.50" : "white"}
                                _hover={{ bg: "gray.50" }}
                                onClick={() => fetchMeasurementDocument(item.docNo)}
                              >
                                <Td fontWeight="semibold">{item.docNo}</Td>
                                <Td>
                                  <Text>{item.requesterName || "-"}</Text>
                                  <Text fontSize="xs" color="gray.500">
                                    {item.model || "-"} | Lot: {item.lotNumber || "-"}
                                  </Text>
                                  <Text fontSize="xs" color="gray.500">
                                    {item.requesterSection || "-"} / {item.flowType || "-"}
                                  </Text>
                                </Td>
                                <Td>
                                  <Badge colorScheme={statusMeta?.colorScheme || "gray"} borderRadius="full">
                                    {statusMeta?.label || item.status}
                                  </Badge>
                                </Td>
                                <Td>{formatDateTime(item.updatedAt || item.createdAt)}</Td>
                              </Tr>
                            );
                          })
                        )}
                      </Tbody>
                    </Table>
                  </Box>
                </Box>

                {activeDocument && (
                  <Box border="1px solid #BBF7D0" bg="green.50" borderRadius="14px" p={4}>
                    <Stack spacing={2}>
                      <HStack justify="space-between">
                        <HStack spacing={2} flexWrap="wrap">
                          <Text fontWeight="bold" color="green.800">
                            {activeDocument.docNo}
                          </Text>
                          <Badge
                            colorScheme={
                              isActiveKeepSample ? "orange" : isActiveMfg2Special ? "purple" : isActiveMfg1Normal ? "blue" : "teal"
                            }
                            borderRadius="full"
                          >
                            {`${activeDocument.requesterSection || "-"} / ${activeDocument.flowType || "-"}`}
                          </Badge>
                        </HStack>
                        <Badge colorScheme={selectedStatusMeta?.colorScheme || "gray"} borderRadius="full">
                          {selectedStatusMeta?.label || activeDocument.status}
                        </Badge>
                      </HStack>
                      <Text fontSize="sm" color="green.800">
                        {activeDocument.requesterName || "-"} / {activeDocument.requesterSection || "-"}
                      </Text>
                      <Text fontSize="sm" color="green.800">
                        Process: {activeDocument.process || "-"} | Line: {activeDocument.lineNo || "-"} | Lot: {activeDocument.lotNumber || "-"}
                      </Text>
                      <Text fontSize="sm" color="green.800">
                        Part: {activeDocument.partCode || "-"} | QA Area: {activeDocument.qaArea || "-"}
                      </Text>
                      <Text fontSize="sm" color="green.800">
                        Flow: {activeDocument.flowType || "-"} | Zone: {activeDocument.zoneCode || "-"} | Sample set:{" "}
                        {activeDocument.sampleSet || "-"}
                      </Text>
                      <Text fontSize="sm" color="green.800">
                        Laser jig: {activeDocument.laserJig || "-"} | BG jig: {activeDocument.bgJig || "-"} | PVI:{" "}
                        {activeDocument.pviName || "-"}
                      </Text>
                      <Text fontSize="sm" color="green.800">
                        Updated: {formatDateTime(activeDocument.updatedAt || activeDocument.createdAt)}
                      </Text>
                      {activeDocument.newQrCode && (
                        <Box
                          borderWidth="1px"
                          borderColor="green.100"
                          bg="white"
                          borderRadius="xl"
                          p={4}
                          maxW="320px"
                        >
                          <Stack spacing={3} align="center">
                            <Text fontSize="sm" fontWeight="semibold" color="gray.700">
                              Mammos QR
                            </Text>
                            <QRCodeSVG
                              value={activeDocument.newQrCode}
                              size={180}
                              includeMargin
                              bgColor="#FFFFFF"
                              fgColor="#111827"
                            />
                            <Text fontSize="xs" color="gray.600" textAlign="center" wordBreak="break-all">
                              {activeDocument.newQrCode}
                            </Text>
                          </Stack>
                        </Box>
                      )}
                    </Stack>
                  </Box>
                )}
              </Stack>
            </Box>
          </Grid>

          {activeDocument && (
            <Box {...sectionCardStyles}>
              <Stack spacing={5}>
                <Text fontWeight="bold" color="gray.800" fontSize="lg">
                  Workflow Update
                </Text>

                <Box border="1px solid #E2E8F0" borderRadius="14px" overflowX="auto">
                    <Table size="sm">
                      <Thead bg="gray.100">
                        <Tr>
                          <Th>No.</Th>
                          <Th>Process</Th>
                          <Th>Parameter</Th>
                          <Th>Sample qty</Th>
                          <Th>Unit</Th>
                          <Th>Remark</Th>
                        </Tr>
                    </Thead>
                    <Tbody>
                      {(activeDocument.items || []).map((item, index) => (
                        <Tr key={`doc-item-${index}`}>
                          <Td>{item.sequenceNo || index + 1}</Td>
                          <Td>{item.processCode || "-"}</Td>
                          <Td>{item.measurementParameter || "-"}</Td>
                          <Td>{item.sampleQty || "-"}</Td>
                          <Td>{item.unit || "pcs"}</Td>
                          <Td>{item.remark || "-"}</Td>
                        </Tr>
                      ))}
                    </Tbody>
                  </Table>
                </Box>

                {(canReceiveQa || canUpdateTransfer || canClose) ? (
                  <Grid
                    templateColumns={{
                      base: "1fr",
                      xl: isActiveKeepSample || isActiveMfg2Special ? "1fr" : "repeat(3, 1fr)",
                    }}
                    gap={5}
                  >
                    <Box border="1px solid #E2E8F0" borderRadius="14px" p={4}>
                      <Stack spacing={3}>
                        <Text fontWeight="semibold" color="gray.800">
                          QA Receive
                        </Text>
                        {isActiveKeepSample && (
                          <Alert status="info" borderRadius="12px">
                            <AlertIcon />
                            <Text fontSize="sm">
                              เอกสารนี้เป็น MFG1 Keep sample จึงมีเฉพาะขั้น QA Receive (Area) และไม่มี Update QA result Part 1 / Part 2
                            </Text>
                          </Alert>
                        )}
                        {isActiveMfg2Special && (
                          <Alert status="info" borderRadius="12px">
                            <AlertIcon />
                            <Text fontSize="sm">
                              เอกสารนี้เป็น MFG2 Special จึงจบ flow ที่ QA Receive และจะไม่มี Update QA result Part 1 / Part 2
                            </Text>
                          </Alert>
                        )}
                        {isActiveKeepSample ? (
                          <FormControl isDisabled={!canReceiveQa}>
                            <FormLabel>Area</FormLabel>
                            <Input
                              value={qaReceiveForm.qaArea}
                              onChange={(event) =>
                                setQaReceiveForm((prev) => ({ ...prev, qaArea: event.target.value }))
                              }
                              {...fieldStyles}
                            />
                          </FormControl>
                        ) : (
                          <>
                            <FormControl isDisabled={!canReceiveQa}>
                              <FormLabel>QA M/C</FormLabel>
                              <Input
                                value={qaReceiveForm.qaMc}
                                onChange={(event) =>
                                  setQaReceiveForm((prev) => ({ ...prev, qaMc: event.target.value }))
                                }
                                {...fieldStyles}
                              />
                            </FormControl>
                            <FormControl isDisabled={!canReceiveQa}>
                              <FormLabel>QA Inspector</FormLabel>
                              <Input
                                value={qaReceiveForm.qaInspector}
                                onChange={(event) =>
                                  setQaReceiveForm((prev) => ({ ...prev, qaInspector: event.target.value }))
                                }
                                {...fieldStyles}
                              />
                            </FormControl>
                          </>
                        )}
                        <Button
                          colorScheme="blue"
                          onClick={handleReceive}
                          isLoading={qaReceiveLoading}
                          isDisabled={!canReceiveQa}
                        >
                          Receive
                        </Button>
                      </Stack>
                    </Box>

                    {!isActiveKeepSample && !isActiveMfg2Special && (
                      <Box border="1px solid #E2E8F0" borderRadius="14px" p={4}>
                        <Stack spacing={3}>
                          <Text fontWeight="semibold" color="gray.800">
                            Update QA result (Part 1)
                          </Text>
                          {(transferRows || []).map((row, index) => (
                            <Box key={`transfer-row-${index}`} border="1px solid #EDF2F7" borderRadius="10px" p={3}>
                              <Stack spacing={2}>
                                <Text fontSize="sm" color="gray.700" fontWeight="medium">
                                  Row {index + 1}
                                </Text>
                                <SimpleGrid columns={2} spacing={2}>
                                  <FormControl isDisabled={!canUpdateTransfer}>
                                    <FormLabel fontSize="xs">Sample return</FormLabel>
                                    <Select
                                      size="sm"
                                      value={row.sampleReturn}
                                      onChange={(event) =>
                                        updateTransferRow(index, "sampleReturn", event.target.value)
                                      }
                                    >
                                      <option value="">Select</option>
                                      <option value="yes">Yes</option>
                                      <option value="no">No</option>
                                    </Select>
                                  </FormControl>
                                  <FormControl isDisabled={!canUpdateTransfer}>
                                    <FormLabel fontSize="xs">TP Transfer</FormLabel>
                                    <Input
                                      size="sm"
                                      value={row.tpTransferData}
                                      onChange={(event) =>
                                        updateTransferRow(index, "tpTransferData", event.target.value)
                                      }
                                    />
                                  </FormControl>
                                </SimpleGrid>
                              </Stack>
                            </Box>
                          ))}
                          <FormControl isDisabled={!canUpdateTransfer} isRequired={isActiveMfg1Normal}>
                            <FormLabel fontSize="xs">Receive by</FormLabel>
                            <Input
                              size="sm"
                              value={transferReceiveBy}
                              onChange={(event) => setTransferReceiveBy(event.target.value)}
                            />
                          </FormControl>
                          <Button
                            colorScheme="purple"
                            onClick={handleTransferUpdate}
                            isLoading={qaUpdateLoading}
                            isDisabled={!canUpdateTransfer}
                          >
                            Update
                          </Button>
                        </Stack>
                      </Box>
                    )}

                    {!isActiveKeepSample && !isActiveMfg2Special && (
                      <Box border="1px solid #E2E8F0" borderRadius="14px" p={4}>
                        <Stack spacing={3}>
                          <Text fontWeight="semibold" color="gray.800">
                            Update QA result (Part 2)
                          </Text>
                          <FormControl isDisabled={!canClose}>
                            <FormLabel>Judgment DATA</FormLabel>
                            <Select
                              value={closeForm.judgmentData}
                              onChange={(event) =>
                                setCloseForm((prev) => ({ ...prev, judgmentData: event.target.value }))
                              }
                              {...fieldStyles}
                            >
                              <option value="">Select</option>
                              {JUDGMENT_OPTIONS.map((option) => (
                                <option key={option} value={option}>
                                  {option}
                                </option>
                              ))}
                            </Select>
                          </FormControl>
                          <FormControl isDisabled={!canClose} isRequired={isActiveMfg1Normal}>
                            <FormLabel>Input Result By</FormLabel>
                            <Input
                              value={closeForm.dataReceiver}
                              onChange={(event) =>
                                setCloseForm((prev) => ({ ...prev, dataReceiver: event.target.value }))
                              }
                              {...fieldStyles}
                            />
                          </FormControl>
                          <Button
                            colorScheme="green"
                            onClick={handleClose}
                            isLoading={closeLoading}
                            isDisabled={!canClose}
                          >
                            Submit
                          </Button>
                        </Stack>
                      </Box>
                    )}
                  </Grid>
                ) : (
                  <Alert status="warning" borderRadius="14px">
                    <AlertIcon />
                    บทบาทของคุณไม่สามารถอัปเดต workflow ได้
                  </Alert>
                )}
              </Stack>
            </Box>
          )}
        </Stack>
      </Container>
    </Box>
  );
}
