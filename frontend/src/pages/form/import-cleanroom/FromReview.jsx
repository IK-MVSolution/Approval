import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { ThemeProvider as MuiThemeProvider, createTheme, THEME_ID } from "@mui/material/styles";
import AttachFileIcon from "@mui/icons-material/AttachFile";
import AssignmentTurnedInIcon from "@mui/icons-material/AssignmentTurnedIn";
import CalendarTodayIcon from "@mui/icons-material/CalendarToday";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import CloudDoneIcon from "@mui/icons-material/CloudDone";
import CloudDownloadIcon from "@mui/icons-material/CloudDownload";
import CloudUploadIcon from "@mui/icons-material/CloudUpload";
import EditIcon from "@mui/icons-material/Edit";
import HubIcon from "@mui/icons-material/Hub";
import Inventory2Icon from "@mui/icons-material/Inventory2";
import PlaceIcon from "@mui/icons-material/Place";
import SyncIcon from "@mui/icons-material/Sync";
import ThumbUpIcon from "@mui/icons-material/ThumbUp";
import VerifiedUserIcon from "@mui/icons-material/VerifiedUser";
import http from "../../../api/http";
import fallbackPhoto from "../../../assets/placeholder-photo.svg";

const safeValue = (value) => (value === null || value === undefined ? "" : String(value));

const formatDateShort = (value) => {
  if (!value) return "--/--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-GB", {
    timeZone: "Asia/Bangkok",
    day: "2-digit",
    month: "short",
    year: "2-digit",
  });
};

const formatDateNumeric = (value) => {
  if (!value) return "--/--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-GB", {
    timeZone: "Asia/Bangkok",
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
};

const formatStampDateTime = (value) => {
  if (!value) return "--/--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString("en-GB", {
    timeZone: "Asia/Bangkok",
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const findLatestAction = (actions, keys) => {
  if (!Array.isArray(actions) || actions.length === 0) return null;
  const keySet = new Set(Array.isArray(keys) ? keys : [keys]);
  for (let i = actions.length - 1; i >= 0; i -= 1) {
    const action = actions[i];
    if (action && keySet.has(action.action)) {
      return action;
    }
  }
  return null;
};

const componentStyles = `.fromreview {
  font-family: "Inter", sans-serif;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
.fromreview .font-handwriting {
  font-family: "Brush Script MT", cursive;
}
.fromreview .signature-pad {
  background-image: radial-gradient(#e5e7eb 1px, transparent 1px);
  background-size: 10px 10px;
}
.dark .fromreview .signature-pad {
  background-image: radial-gradient(#374151 1px, transparent 1px);
}
.fromreview .custom-scrollbar::-webkit-scrollbar {
  height: 6px;
}
.fromreview .custom-scrollbar::-webkit-scrollbar-track {
  background: transparent;
}
.fromreview .custom-scrollbar::-webkit-scrollbar-thumb {
  background-color: #cbd5e1;
  border-radius: 3px;
}
.dark .fromreview .custom-scrollbar::-webkit-scrollbar-thumb {
  background-color: #4b5563;
}
@keyframes shimmer {
  100% {
    transform: translateX(100%);
  }
}
@keyframes dash {
  0% {
    stroke-dashoffset: 100;
  }
  50% {
    stroke-dashoffset: 0;
  }
  100% {
    stroke-dashoffset: -100;
  }
}
@media print {
  @page {
    size: A4;
    margin: 6mm;
  }
  .fromreview .print-hidden {
    display: none !important;
  }
  .fromreview main {
    padding: 0 !important;
  }
  .fromreview .print-page {
    width: 210mm;
    margin: 0 auto;
    box-shadow: none !important;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  @supports (zoom: 1) {
    .fromreview .print-page {
      zoom: 0.78;
    }
  }
  @supports not (zoom: 1) {
    .fromreview .print-page {
      transform: scale(0.78);
      transform-origin: top center;
    }
  }
}
`;

const muiTheme = createTheme();

const FromReview = () => {
  const { id } = useParams();
  const [documentData, setDocumentData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id) {
      setError("ไม่พบรหัสเอกสาร");
      setLoading(false);
      return;
    }

    let cancelled = false;

    const loadDocument = async () => {
      setLoading(true);
      setError("");
      try {
        const data = await http.get(`/import-part/${id}`);
        if (!cancelled) {
          setDocumentData(data);
        }
      } catch (fetchError) {
        if (!cancelled) {
          const message =
            fetchError?.response?.data?.message ||
            fetchError?.message ||
            "Request failed";
          setError(`ไม่สามารถโหลดข้อมูลได้ (${message})`);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadDocument();

    return () => {
      cancelled = true;
    };
  }, [id]);

  const relatedSections = useMemo(() => {
    const value = documentData?.relatedSections;
    if (!value) return [];
    if (Array.isArray(value)) return value;
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed;
      if (parsed && typeof parsed === "object") {
        return Object.keys(parsed).filter((key) => parsed[key]);
      }
    } catch {
      return [];
    }
    return [];
  }, [documentData]);

  const latestRequesterAction = useMemo(
    () => findLatestAction(documentData?.actions, ["requester_submit"]),
    [documentData]
  );
  const latestChiefAction = useMemo(
    () => findLatestAction(documentData?.actions, ["chief_forward"]),
    [documentData]
  );
  const latestManagerAction = useMemo(
    () => findLatestAction(documentData?.actions, ["manager_forward"]),
    [documentData]
  );
  const latestQAHeadAction = useMemo(
    () => findLatestAction(documentData?.actions, ["qa_staff_review", "qa_head_review"]),
    [documentData]
  );
  const latestQAMgrAction = useMemo(
    () => findLatestAction(documentData?.actions, ["qa_mgr_approve", "qa_mgr_reject"]),
    [documentData]
  );

  const systemId = documentData?.docNo
    ? `#${documentData.docNo}`
    : id
      ? `#REQ-${id}`
      : "#REQ-2024-892";
  const requesterName = documentData?.requesterName || "Requester";
  const chiefName = latestChiefAction?.actorName || "Chief";
  const managerName = latestManagerAction?.actorName || "Manager";
  const qaStaffName = latestQAHeadAction?.actorName || "QA Staff";
  const qaStaffMeta = latestQAHeadAction?.actorRole
    ? latestQAHeadAction.actorRole.replace(/_/g, " ").toUpperCase()
    : "QA STAFF";
  const requesterStampAt = latestRequesterAction?.createdAt || documentData?.submitAt || documentData?.createdAt;
  const chiefStampAt = latestChiefAction?.createdAt || documentData?.chiefApprovedAt;
  const managerStampAt = latestManagerAction?.createdAt || documentData?.managerApprovedAt;
  const qaStaffStampAt = latestQAHeadAction?.createdAt || documentData?.qaReceiveAt;
  const qaMgrStampAt = latestQAMgrAction?.createdAt || documentData?.qaMgrDecidedAt || documentData?.approvedAt;
  const requesterSigned = Boolean(requesterStampAt);
  const chiefSigned = Boolean(chiefStampAt);
  const managerSigned = Boolean(managerStampAt);
  const qaHeadSigned = Boolean(qaStaffStampAt);
  const qaMgrSigned = Boolean(qaMgrStampAt);

  const hasMsdsValue = (documentData?.hasMsdsOrLab || "").toLowerCase();
  const hasMsds = hasMsdsValue === "yes";
  const noMsds = hasMsdsValue === "no";
  const informValue = (documentData?.needInformCustomer || "").toLowerCase();
  const informYes = informValue === "yes";
  const informNo = informValue === "no";

  const qaHeadValue = (documentData?.qaHeadResult || "").toLowerCase();
  const qaPass = qaHeadValue === "pass";
  const qaFail = qaHeadValue === "fail";

  const qaMgrValue = (documentData?.qaMgrResult || "").toLowerCase();
  const statusValue = (documentData?.status || "").toLowerCase();
  const isApproved =
    qaMgrValue === "approved" || statusValue === "completed" || statusValue === "approved";
  const isRejected = qaMgrValue === "unapproved" || statusValue.includes("reject");

  const requesterDate = formatDateShort(requesterStampAt);
  const chiefDate = formatDateShort(chiefStampAt);
  const managerDate = formatDateShort(managerStampAt);
  const qaStaffDate = formatDateNumeric(qaStaffStampAt || documentData?.updatedAt || documentData?.createdAt);
  const qaMgrActionAt = qaMgrStampAt || documentData?.updatedAt;
  const qaMgrStatusText = isApproved
    ? `Approved: ${formatDateNumeric(qaMgrActionAt)}`
    : isRejected
      ? `Unapproved: ${formatDateNumeric(qaMgrActionAt)}`
      : "Pending";

  const hasPhoto = Boolean(documentData?.photo);
  const photoSrc = hasPhoto ? documentData.photo : fallbackPhoto;
  const photoLabel = hasPhoto
    ? documentData?.docNo
      ? `${documentData.docNo}.jpg`
      : "Uploaded"
    : "No photo";

  const msdsYesClass = hasMsds
    ? "group relative flex items-center gap-3 cursor-pointer p-3 rounded-lg border border-primary bg-indigo-50 dark:bg-indigo-900/20 dark:border-indigo-700 transition-all shadow-sm"
    : "flex items-center gap-3 cursor-pointer p-3 rounded-lg border border-transparent hover:bg-gray-100 dark:hover:bg-gray-700 transition-all";
  const msdsNoClass = noMsds
    ? "group relative flex items-center gap-3 cursor-pointer p-3 rounded-lg border border-gray-300 bg-gray-50 dark:bg-gray-800/40 transition-all shadow-sm"
    : "flex items-center gap-3 cursor-pointer p-3 rounded-lg border border-transparent hover:bg-gray-100 dark:hover:bg-gray-700 transition-all";

  const informYesClass = informYes
    ? "px-3 py-1 text-xs cursor-pointer rounded bg-gray-100 dark:bg-gray-700 text-primary font-bold shadow-sm"
    : "px-3 py-1 text-xs cursor-pointer rounded hover:bg-gray-100 dark:hover:bg-gray-700 transition";
  const informNoClass = informNo
    ? "px-3 py-1 text-xs cursor-pointer rounded bg-gray-100 dark:bg-gray-700 text-primary font-bold shadow-sm"
    : "px-3 py-1 text-xs cursor-pointer rounded hover:bg-gray-100 dark:hover:bg-gray-700 transition";

  const qaPassClass = qaPass
    ? "group relative flex items-center gap-3 cursor-pointer p-3 rounded-lg border border-success bg-green-50/50 dark:bg-green-900/10 dark:border-green-800 transition-all shadow-sm"
    : "group flex items-center gap-3 cursor-pointer p-3 rounded-lg border border-gray-200 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700 transition-all";
  const qaFailClass = qaFail
    ? "group relative flex items-center gap-3 cursor-pointer p-3 rounded-lg border border-danger bg-red-50/50 dark:bg-red-900/10 dark:border-red-800 transition-all shadow-sm"
    : "group flex items-center gap-3 cursor-pointer p-3 rounded-lg border border-gray-200 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700 transition-all";

  const approvedClass = isApproved
    ? "flex-1 py-2 px-4 rounded-md bg-primary text-white text-sm font-medium shadow-sm hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary flex justify-center items-center gap-2"
    : "flex-1 py-2 px-4 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-700 text-sm font-medium shadow-sm hover:bg-indigo-100 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary dark:bg-indigo-900/20 dark:border-indigo-700 dark:text-indigo-200 flex justify-center items-center gap-2";
  const unapprovedClass = isRejected
    ? "flex-1 py-2 px-4 rounded-md bg-red-50 border border-red-300 text-red-600 text-sm font-medium shadow-sm hover:bg-red-100 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 dark:bg-red-900/20 dark:border-red-700 dark:text-red-300 flex justify-center items-center gap-2"
    : "flex-1 py-2 px-4 rounded-md bg-white border border-gray-300 text-gray-700 text-sm font-medium shadow-sm hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 dark:bg-gray-800 dark:border-gray-600 dark:text-gray-300 flex justify-center items-center gap-2";
  const qaMgrStatusClass = isRejected
    ? "text-red-600"
    : isApproved
      ? "text-green-600"
      : "text-gray-500";
  const handleDownloadPdf = () => {
    if (typeof window === "undefined") return;
    window.print();
  };

  return (
    <MuiThemeProvider theme={{ [THEME_ID]: muiTheme }}>
      <div className="fromreview">
      <div className="bg-gray-100 dark:bg-gray-900 text-gray-900 dark:text-gray-100 min-h-screen flex flex-col font-sans">
    <nav className="print-hidden sticky top-0 z-50 w-full bg-white/95 dark:bg-gray-800/95 backdrop-blur-sm border-b border-gray-200 dark:border-gray-700 shadow-sm px-4 md:px-8 py-3 flex justify-between items-center transition-all">
    <div className="flex items-center gap-4">
    <div className="flex items-center gap-2">
    <div className="bg-primary/10 p-2 rounded-lg">
    <Inventory2Icon className="text-2xl text-primary" fontSize="inherit" />
    </div>
    <div className="hidden md:block leading-tight">
    <h1 className="text-sm font-bold text-gray-800 dark:text-white">Import Part Notification</h1>
    <span className="text-xs text-gray-500 dark:text-gray-400">System ID: {systemId}</span>
    </div>
    </div>
    <div className="h-8 w-px bg-gray-200 dark:bg-gray-700 mx-2"></div>
    <button className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 hover:text-primary hover:border-primary dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600 dark:hover:bg-gray-600 transition-all shadow-sm group">
    <CloudDownloadIcon
                      className="text-gray-400 text-sm group-hover:text-primary transition-colors"
                      fontSize="inherit"
                    />
                    Fetch Data
                </button>
    <div className="hidden lg:flex items-center gap-2 text-xs text-success bg-green-50 dark:bg-green-900/20 border border-green-100 dark:border-green-900 px-3 py-1.5 rounded-full animate-pulse">
    <CloudDoneIcon className="text-[14px]" fontSize="inherit" />
    <span className="font-semibold">Draft Saved</span>
    <span className="text-green-600/70 ml-1">Just now</span>
    </div>
    </div>
    <div className="flex items-center gap-3">
    <button className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary rounded-md hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary shadow-lg shadow-indigo-500/30 transition-all relative overflow-hidden group" type="button" onClick={handleDownloadPdf}>
    <span className="absolute inset-0 w-full h-full bg-gradient-to-r from-transparent via-white/10 to-transparent -translate-x-full group-hover:animate-[shimmer_1.5s_infinite]"></span>
    <SyncIcon className="animate-spin text-sm" fontSize="inherit" />
                   Download PDF
                 </button>
    </div>
    </nav>
    <main className="flex-grow p-4 md:p-8 flex flex-col items-center">
    {error && (
    <div className="w-full max-w-5xl mb-4 rounded-lg border border-red-200 bg-red-50 text-red-700 px-4 py-3 text-sm">
    {error}
    </div>
    )}
    {loading && (
    <div className="w-full max-w-5xl mb-4 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 px-4 py-3 text-sm">
    กำลังโหลดข้อมูล...
    </div>
    )}
    <form className="print-page w-full max-w-5xl bg-paper-light dark:bg-paper-dark shadow-soft rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden relative">
    <div className="grid grid-cols-1 md:grid-cols-12 border-b border-gray-200 dark:border-gray-700">
    <div className="md:col-span-8 p-6 md:p-8 border-r border-gray-200 dark:border-gray-700">
    <div className="flex items-center justify-between mb-4">
    <div className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-widest bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded inline-block">Division Code: MFG-04</div>
    <span className="flex h-2 w-2 relative">
    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75"></span>
    <span className="relative inline-flex rounded-full h-2 w-2 bg-sky-500"></span>
    </span>
    </div>
    <div className="text-sm font-medium text-gray-600 dark:text-gray-300 mb-1">DDS Division / Manufacturing Co. Ltd.</div>
    <h2 className="text-3xl font-bold text-gray-900 dark:text-white tracking-tight">Import Part Notification</h2>
    <p className="text-sm text-gray-500 mt-2">Clean Room Protocol Level 4</p>
    </div>
    <div className="md:col-span-4 grid grid-rows-2">
    <div className="p-6 border-b border-gray-200 dark:border-gray-700 flex flex-col justify-center bg-gray-50/50 dark:bg-gray-800/30 group hover:bg-gray-50 transition-colors">
    <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-1 flex items-center gap-1">
                                Issue Date
                                <CalendarTodayIcon
                                  className="text-[14px] text-gray-400"
                                  fontSize="inherit"
                                />
    </label>
    <input className="mt-1 bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-600 rounded-md px-3 py-2 text-sm focus:border-primary focus:ring-primary w-full transition-shadow shadow-sm" type="date" value={safeValue(documentData?.issueDate)} readOnly/>
    </div>
    <div className="p-6 flex flex-col justify-center bg-gray-50/50 dark:bg-gray-800/30">
    <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-1">Document No.</label>
    <div className="relative rounded-md shadow-sm">
    <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
    <span className="text-gray-500 sm:text-sm">#</span>
    </div>
    <input className="block w-full rounded-md border-gray-300 pl-7 pr-10 py-2 focus:border-primary focus:ring-primary sm:text-sm dark:bg-gray-900 dark:border-gray-600 font-mono font-bold text-primary" placeholder="0000" type="text" value={safeValue(documentData?.docNo)} readOnly/>
    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
    <CheckCircleIcon className="text-green-500 text-sm" fontSize="inherit" />
    </div>
    </div>
    </div>
    </div>
    </div>
    <div className="grid grid-cols-1 md:grid-cols-12 border-b border-gray-200 dark:border-gray-700">
    <div className="md:col-span-8 border-r border-gray-200 dark:border-gray-700 p-6 md:p-8 space-y-6">
    <div>
    <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 uppercase mb-2">Part Name <span className="text-red-500">*</span></label>
    <div className="relative">
    <input className="block w-full rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary sm:text-sm dark:bg-gray-800 dark:border-gray-600 dark:text-white py-2.5 px-3 border-l-4 border-l-success" type="text" value={safeValue(documentData?.partName)} readOnly/>
    <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
    <CheckCircleOutlineIcon className="text-success text-lg" fontSize="inherit" />
    </div>
    </div>
    </div>
    <div>
    <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 uppercase mb-2">Part Details</label>
    <textarea className="block w-full rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary sm:text-sm dark:bg-gray-800 dark:border-gray-600 dark:text-gray-200" rows="3" value={safeValue(documentData?.partDetail)} readOnly />
    </div>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
    <div>
    <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 uppercase mb-2">Reason Details</label>
    <input className="block w-full rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary sm:text-sm dark:bg-gray-800 dark:border-gray-600 dark:text-white py-2 px-3 placeholder-gray-400" placeholder="Required reason..." type="text" value={safeValue(documentData?.reason)} readOnly/>
    </div>
    <div>
    <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 uppercase mb-2">Location (Area)</label>
    <div className="relative rounded-md shadow-sm">
    <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
    <PlaceIcon className="text-gray-400 text-sm" fontSize="inherit" />
    </div>
    <input className="block w-full rounded-md border-gray-300 pl-10 focus:border-primary focus:ring-primary sm:text-sm dark:bg-gray-800 dark:border-gray-600 dark:text-white py-2" type="text" value={safeValue(documentData?.location)} readOnly/>
    </div>
    </div>
    </div>
    </div>
    <div className="md:col-span-4 bg-gray-50 dark:bg-gray-800/30 p-6 flex flex-col">
    <div className="flex justify-between items-center mb-2">
    <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">Reference Photo</label>
    <span className={`text-[10px] px-2 py-0.5 rounded font-medium ${hasPhoto ? "bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300" : "bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-200"}`}>
    {hasPhoto ? "Uploaded" : "No photo"}
    </span>
    </div>
    <div className="flex-grow w-full border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-xl flex flex-col items-center justify-center bg-white dark:bg-gray-800 cursor-pointer hover:border-primary hover:bg-indigo-50 dark:hover:bg-indigo-900/10 transition-all group relative overflow-hidden shadow-sm">
    <img alt={documentData?.partName ? `${documentData.partName} photo` : "Reference photo"} className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" src={photoSrc}/>
    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white backdrop-blur-sm">
    <div className="bg-white/20 p-3 rounded-full mb-2 backdrop-blur-md">
    <CloudUploadIcon className="text-2xl" fontSize="inherit" />
    </div>
    <span className="text-sm font-medium">Click to replace</span>
    <span className="text-xs text-gray-300 mt-1">JPG, PNG up to 5MB</span>
    </div>
    <div className="absolute top-2 right-2">
    <div className="bg-white/90 dark:bg-gray-900/90 backdrop-blur text-gray-700 dark:text-gray-200 text-[10px] font-bold px-2 py-1 rounded shadow-sm flex items-center gap-1">
    <span className="w-1.5 h-1.5 bg-green-500 rounded-full"></span>
                                    {photoLabel}
                                </div>
    </div>
    </div>
    </div>
    </div>
    <div className="grid grid-cols-1 md:grid-cols-12 border-b border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/20">
    <div className="md:col-span-5 p-6 border-r border-gray-200 dark:border-gray-700">
    <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-2">Import Date</label>
    <input className="block w-full rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary sm:text-sm dark:bg-gray-700 dark:border-gray-600 py-2 px-3" type="date" value={safeValue(documentData?.importDate)} readOnly/>
    </div>
    <div className="md:col-span-7 p-6 flex flex-col justify-center">
    <span className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-3 block">Attached technical data (MSDS) or LAB testing result?</span>
    <div className="flex items-center gap-6">
    <label className={msdsYesClass}>
    <input className="h-4 w-4 text-primary focus:ring-primary border-gray-300 dark:border-gray-600" name="msds" type="radio" checked={hasMsds} readOnly/>
    <span className="text-sm font-semibold text-primary dark:text-indigo-300">Yes, Attached</span>
    <span className="absolute -top-2 -right-2 h-4 w-4 rounded-full bg-primary flex items-center justify-center text-white text-[10px]">
    <AttachFileIcon className="text-[10px]" fontSize="inherit" />
    </span>
    </label>
    <label className={msdsNoClass}>
    <input className="h-4 w-4 text-gray-400 focus:ring-gray-400 border-gray-300 dark:border-gray-600" name="msds" type="radio" checked={noMsds} readOnly/>
    <span className="text-sm text-gray-600 dark:text-gray-400">No</span>
    </label>
    </div>
    </div>
    </div>
    <div className="border-b border-gray-200 dark:border-gray-700">
    <div className="bg-gray-50 dark:bg-gray-800/50 px-6 py-2 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider flex items-center gap-2 border-b border-gray-200 dark:border-gray-700">
    <VerifiedUserIcon className="text-sm" fontSize="inherit" />
                        Digital Approval Chain
                    </div>
    <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-gray-200 dark:divide-gray-700">
    <div className="md:col-span-7 grid grid-cols-3 divide-x divide-gray-200 dark:divide-gray-700">
    <div className="p-4 flex flex-col items-center justify-between hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors group relative">
    <div className="text-center w-full">
    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-2 block">Requester</span>
    <div className="h-20 w-full rounded-lg border border-dashed border-blue-200 bg-blue-50/30 dark:bg-blue-900/10 dark:border-blue-800 p-2 text-left">
    <div className="text-[10px] text-gray-500">Name: {requesterName}</div>
    <div className="text-[10px] text-gray-500">Position: {safeValue(documentData?.requesterSection) || "Requester"}</div>
    <div className="text-[10px] text-gray-500">Date: {formatStampDateTime(requesterStampAt)}</div>
    <div className="text-[9px] text-primary/60 mt-1">{requesterSigned ? "Stamped" : "Pending stamp"}</div>
    </div>
    </div>
    <div className="w-full mt-3 flex justify-between items-center text-xs text-gray-500 border-t border-gray-100 dark:border-gray-700 pt-2">
    <span>{requesterDate}</span>
    <span className={`text-[10px] px-1.5 rounded ${requesterSigned ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"}`}>
    {requesterSigned ? "Stamped" : "Pending"}
    </span>
    </div>
    </div>
    <div className="p-4 flex flex-col items-center justify-between hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors">
    <div className="text-center w-full">
    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-2 block">Chief</span>
    <div className="h-20 w-full rounded-lg border border-dashed border-gray-300 dark:border-gray-600 hover:border-primary transition-colors p-2 text-left">
    <div className="text-[10px] text-gray-500">Name: {chiefName}</div>
    <div className="text-[10px] text-gray-500">Position: Section Chief</div>
    <div className="text-[10px] text-gray-500">Date: {formatStampDateTime(chiefStampAt)}</div>
    <div className="text-[9px] text-primary/60 mt-1">{chiefSigned ? "Stamped" : "Pending stamp"}</div>
    </div>
    </div>
    <div className="w-full mt-3 flex justify-between items-center text-xs text-gray-500 border-t border-gray-100 dark:border-gray-700 pt-2">
    <span>{chiefDate}</span>
    <span className={`text-[10px] px-1.5 rounded ${chiefSigned ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"}`}>
    {chiefSigned ? "Stamped" : "Pending"}
    </span>
    </div>
    </div>
    <div className="p-4 flex flex-col items-center justify-between hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors">
    <div className="text-center w-full">
    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-2 block">Manager</span>
    <div className="h-20 w-full rounded-lg border border-dashed border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-800 p-2 text-left overflow-hidden">
    <div className="text-[10px] text-gray-500">Name: {managerName}</div>
    <div className="text-[10px] text-gray-500">Position: Section Manager</div>
    <div className="text-[10px] text-gray-500">Date: {formatStampDateTime(managerStampAt)}</div>
    <div className="text-[9px] text-primary/60 mt-1">{managerSigned ? "Stamped" : "Pending stamp"}</div>
    </div>
    </div>
    <div className="w-full mt-3 flex justify-between items-center text-xs text-gray-500 border-t border-gray-100 dark:border-gray-700 pt-2">
    <span>{managerDate}</span>
    <span className={`text-[10px] px-1.5 rounded ${managerSigned ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"}`}>
    {managerSigned ? "Stamped" : "Pending"}
    </span>
    </div>
    </div>
    </div>
    <div className="md:col-span-5 p-6 bg-gray-50/50 dark:bg-gray-800/10">
    <div className="mb-4">
    <div className="flex justify-between items-start mb-2">
    <label className="text-xs font-bold text-gray-600 dark:text-gray-300 uppercase">Inform Customer?</label>
    <div className="flex items-center bg-white dark:bg-gray-800 rounded-lg p-1 shadow-sm border border-gray-200 dark:border-gray-600">
    <label className={informYesClass}>
    <input className="hidden" name="inform_cust" type="radio" checked={informYes} readOnly/>
    <span className={informYes ? "text-primary" : "text-gray-500"}>Yes</span>
    </label>
    <label className={informNoClass}>
    <input className="hidden" name="inform_cust" type="radio" checked={informNo} readOnly/>
    <span className={informNo ? "text-primary" : "text-gray-500"}>No</span>
    </label>
    </div>
    </div>
    </div>
    <div>
    <label className="text-xs text-gray-500 dark:text-gray-400 block mb-1 font-bold uppercase">Approval Comment</label>
    <div className="relative">
    <input className="w-full text-sm bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-md px-3 py-2 shadow-sm focus:ring-2 focus:ring-primary focus:border-primary placeholder-gray-400" placeholder="Optional comments..." type="text" value={safeValue(documentData?.comment)} readOnly/>
    <EditIcon className="absolute right-2 top-2 text-gray-400 text-sm" fontSize="inherit" />
    </div>
    </div>
    </div>
    </div>
    </div>
    <div className="border-b border-gray-200 dark:border-gray-700 p-6 bg-gray-50 dark:bg-gray-900/30">
    <div className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-3 flex items-center gap-2">
    <HubIcon className="text-sm" fontSize="inherit" />
                        Related Departments
                    </div>
    <div className="overflow-x-auto custom-scrollbar pb-2">
    <div className="min-w-[600px] bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden">
    <div className="grid grid-cols-9 bg-gray-100 dark:bg-gray-700 border-b border-gray-200 dark:border-gray-600 text-center py-2 divide-x divide-gray-200 dark:divide-gray-600">
    <div className="px-1"><span className="text-xs font-bold text-gray-600 dark:text-gray-300">MFG1</span></div>
    <div className="px-1"><span className="text-xs font-bold text-gray-600 dark:text-gray-300">MFG2</span></div>
    <div className="px-1"><span className="text-xs font-bold text-gray-600 dark:text-gray-300">ENG1</span></div>
    <div className="px-1"><span className="text-xs font-bold text-gray-600 dark:text-gray-300">ENG2</span></div>
    <div className="px-1"><span className="text-xs font-bold text-gray-600 dark:text-gray-300">QA</span></div>
    <div className="px-1"><span className="text-xs font-bold text-gray-600 dark:text-gray-300">QE</span></div>
    <div className="px-1"><span className="text-xs font-bold text-gray-600 dark:text-gray-300">DEV</span></div>
    <div className="px-1"><span className="text-xs font-bold text-gray-600 dark:text-gray-300">MCA</span></div>
    <div className="px-1"><span className="text-xs font-bold text-gray-600 dark:text-gray-300">POS</span></div>
    </div>
    <div className="grid grid-cols-9 divide-x divide-gray-200 dark:divide-gray-600 bg-white dark:bg-gray-800">
    <div className="p-2 flex justify-center"><input className="rounded border-gray-300 text-primary focus:ring-primary h-4 w-4" type="checkbox" checked={relatedSections.includes("MFG1")} readOnly/></div>
    <div className="p-2 flex justify-center"><input className="rounded border-gray-300 text-primary focus:ring-primary h-4 w-4" type="checkbox" checked={relatedSections.includes("MFG2")} readOnly/></div>
    <div className="p-2 flex justify-center"><input className="rounded border-gray-300 text-primary focus:ring-primary h-4 w-4" type="checkbox" checked={relatedSections.includes("ENG1")} readOnly/></div>
    <div className="p-2 flex justify-center"><input className="rounded border-gray-300 text-primary focus:ring-primary h-4 w-4" type="checkbox" checked={relatedSections.includes("ENG2")} readOnly/></div>
    <div className="p-2 flex justify-center"><input className="rounded border-gray-300 text-primary focus:ring-primary h-4 w-4" type="checkbox" checked={relatedSections.includes("QA")} readOnly/></div>
    <div className="p-2 flex justify-center"><input className="rounded border-gray-300 text-primary focus:ring-primary h-4 w-4" type="checkbox" checked={relatedSections.includes("QE")} readOnly/></div>
    <div className="p-2 flex justify-center"><input className="rounded border-gray-300 text-primary focus:ring-primary h-4 w-4" type="checkbox" checked={relatedSections.includes("DEV")} readOnly/></div>
    <div className="p-2 flex justify-center"><input className="rounded border-gray-300 text-primary focus:ring-primary h-4 w-4" type="checkbox" checked={relatedSections.includes("MCA")} readOnly/></div>
    <div className="p-2 flex justify-center"><input className="rounded border-gray-300 text-primary focus:ring-primary h-4 w-4" type="checkbox" checked={relatedSections.includes("POS")} readOnly/></div>
    </div>
    <div className="grid grid-cols-9 divide-x divide-gray-200 dark:divide-gray-600 bg-gray-50/50 dark:bg-gray-800/50 h-8">
    <div className="flex items-center justify-center text-gray-400 text-[10px] font-mono">--/--</div>
    <div className="flex items-center justify-center text-gray-400 text-[10px] font-mono">--/--</div>
    <div className="flex items-center justify-center text-gray-400 text-[10px] font-mono">--/--</div>
    <div className="flex items-center justify-center text-gray-400 text-[10px] font-mono">--/--</div>
    <div className="flex items-center justify-center text-gray-400 text-[10px] font-mono">--/--</div>
    <div className="flex items-center justify-center text-gray-400 text-[10px] font-mono">--/--</div>
    <div className="flex items-center justify-center text-gray-400 text-[10px] font-mono">--/--</div>
    <div className="flex items-center justify-center text-gray-400 text-[10px] font-mono">--/--</div>
    <div className="flex items-center justify-center text-gray-400 text-[10px] font-mono">--/--</div>
    </div>
    </div>
    </div>
    </div>
    <div className="grid grid-cols-1 md:grid-cols-12 bg-white dark:bg-gray-800">
    <div className="md:col-span-8 border-r border-gray-200 dark:border-gray-700">
    <div className="bg-indigo-50 dark:bg-indigo-900/30 px-6 py-2 text-xs font-bold text-primary dark:text-indigo-300 uppercase tracking-wider border-b border-indigo-100 dark:border-indigo-800 flex items-center gap-2">
    <AssignmentTurnedInIcon className="text-sm" fontSize="inherit" />
                            QA Evaluation
                        </div>
    <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-8 border-b border-gray-200 dark:border-gray-700">
    <div>
    <div className="text-sm font-semibold mb-3 flex items-center gap-2 text-gray-700 dark:text-gray-200">
                                    Result
                                </div>
    <div className="flex flex-col gap-3">
    <label className={qaPassClass}>
    <input className="h-5 w-5 text-success focus:ring-success border-gray-300 dark:border-gray-500" name="qa_result" type="radio" checked={qaPass} readOnly/>
    <span className="font-bold text-green-700 dark:text-green-400">Pass</span>
    <CheckCircleIcon className="text-green-600 text-lg ml-auto" fontSize="inherit" />
    <div className="absolute inset-0 rounded-lg ring-2 ring-transparent group-hover:ring-green-200 transition-all"></div>
    </label>
    <label className={qaFailClass}>
    <input className="h-5 w-5 text-danger focus:ring-danger border-gray-300 dark:border-gray-500" name="qa_result" type="radio" checked={qaFail} readOnly/>
    <span className="font-medium text-gray-700 dark:text-gray-300">Not Pass</span>
    </label>
    </div>
    </div>
    <div className="flex flex-col">
    <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-2">QA Remarks</label>
    <textarea className="w-full h-full min-h-[100px] bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-600 rounded-md p-3 text-sm focus:border-primary focus:ring-primary dark:text-white shadow-inner resize-none" placeholder="Add detailed evaluation notes here..." value={safeValue(documentData?.qaHeadRemark)} readOnly />
    </div>
    </div>
    <div className="p-6 bg-gray-50/30 dark:bg-gray-800/30">
    <div className="flex flex-col md:flex-row gap-8 items-start">
    <div className="flex-1 min-w-[200px]">
    <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-3 block">Final Clean Room Approval</label>
    <div className="flex gap-4">
    <button className={approvedClass} type="button" aria-pressed={isApproved}>
    <ThumbUpIcon className="text-sm" fontSize="inherit" /> Approved
                                         </button>
    <button className={unapprovedClass} type="button" aria-pressed={isRejected}>
                                             Unapproved
                                         </button>
    </div>
    </div>
    <div className="flex-1 w-full">
    <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-2 block">Manager Comment</label>
    <input className="w-full rounded-md border-gray-300 dark:border-gray-600 shadow-sm focus:border-primary focus:ring-primary sm:text-sm dark:bg-gray-900 py-2 px-3" placeholder="Enter reason if unapproved..." type="text" value={safeValue(documentData?.qaMgrComment)} readOnly/>
    </div>
    </div>
    </div>
    </div>
    <div className="md:col-span-4 flex flex-col border-l border-gray-200 dark:border-gray-700">
    <div className="flex-1 border-b border-gray-200 dark:border-gray-700 p-6 flex flex-col items-center justify-center bg-gray-50/50 dark:bg-gray-800/20 relative overflow-hidden group">
    <div className="absolute top-2 right-2 text-right">
    <span className="block text-[10px] text-gray-400 font-bold uppercase">Received</span>
    <span className="block text-xs font-mono font-bold text-gray-600 dark:text-gray-300">{qaStaffDate}</span>
    </div>
    <div className="my-6 text-left relative z-10 p-4 border border-dashed border-blue-200 rounded-lg bg-blue-50/20 w-full max-w-[220px] hover:bg-white hover:shadow-md transition-all">
    <div className="text-[11px] text-gray-600">Name: {qaStaffName}</div>
    <div className="text-[11px] text-gray-600">Position: {qaStaffMeta || "QA Staff"}</div>
    <div className="text-[11px] text-gray-600">Date: {formatStampDateTime(qaStaffStampAt)}</div>
    <div className="text-[10px] text-blue-500 mt-2 font-mono bg-blue-100 dark:bg-blue-900/40 inline-block px-2 py-0.5 rounded-full">
    {qaHeadSigned ? "Stamped" : "Pending stamp"}
    </div>
    </div>
    <div className="w-full text-center mt-2">
    <span className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">QA Staff Verification</span>
    </div>
    </div>
    <div className="flex-1 p-6 flex flex-col items-center justify-center bg-white dark:bg-gray-800 relative group">
    <div className="my-6 text-left relative p-4 border border-dashed border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-800 w-full max-w-[220px]">
    <div className="text-[11px] text-gray-600">Name: {latestQAMgrAction?.actorName || "QA Manager"}</div>
    <div className="text-[11px] text-gray-600">Position: QA Manager</div>
    <div className="text-[11px] text-gray-600">Date: {formatStampDateTime(qaMgrStampAt)}</div>
    <div className="text-[10px] text-gray-500 mt-1">{qaMgrSigned ? "Stamped" : "Pending stamp"}</div>
    <div className={`text-[10px] font-bold mt-1 font-mono flex items-center justify-center gap-1 ${qaMgrStatusClass}`}>
    <span className={`w-1.5 h-1.5 rounded-full animate-pulse ${isRejected ? "bg-red-500" : isApproved ? "bg-green-500" : "bg-gray-400"}`}></span>
                                    {qaMgrStatusText}
                                </div>
    </div>
    <div className="w-full text-center border-t border-gray-100 dark:border-gray-700 pt-3">
    <span className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">QA Manager Approval</span>
    </div>
    </div>
    </div>
    </div>
    <div className="bg-gray-50 dark:bg-gray-900 p-3 text-center border-t border-gray-200 dark:border-gray-700 flex justify-between items-center text-[10px] text-gray-400 dark:text-gray-500 uppercase px-6">
    <span>WD-QAF-CT001 (Rev.3)</span>
    <span className="hidden md:inline">Request → MGR → QA Issue → QA MGR → Record</span>
    <span>Page 1 of 1</span>
    </div>
    </form>
    </main>
      </div>
      <style>{componentStyles}</style>
    </div>
    </MuiThemeProvider>
  );
};

export default FromReview;
