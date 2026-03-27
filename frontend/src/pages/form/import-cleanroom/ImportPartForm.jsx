import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Badge,
  Box,
  Button,
  Checkbox,
  Container,
  Divider,
  Stack,
  Flex,
  FormControl,
  FormLabel,
  Heading,
  HStack,
  Image,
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
  Text,
  Textarea,
  VStack,
  useToast,
} from "@chakra-ui/react";
import { motion } from "framer-motion";
import { FiHome, FiLayout } from "react-icons/fi";
import { http } from "../../../api/http";
import uploadApi from "../../../api/uploads";
import { getAuthItem } from "../../../utils/authStorage";

const palette = {
  background: "#F8FAFC",
  card: "#FFFFFF",
  green: "#2A9D8F",
  greenSoft: "#E6FAF4",
  border: "#CBD5E1",
  text: "#1E293B",
};

const steps = [
  { id: 1, label: "Requester details" },
  { id: 2, label: "Supporting documents" },
  { id: 3, label: "Approval stamp" },
  { id: 4, label: "Review" },
];

const sectionOptions = ["ADM", "DEV", "ENG1", "ENG2", "MCA", "MFG1", "MFG2", "POS", "PQS", "QA", "QE", "SHE"];
const customerOptions = ["Seagate", "WDC"];
const stepEmojis = ["🌱", "📁", "✍️", "📮"];
const MAX_PHOTO_SIZE_BYTES = 2 * 1024 * 1024;
const MAX_ATTACHMENT_SIZE_BYTES = 10 * 1024 * 1024;

const normalizeSectionKey = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/_/g, "");

const getCandidateSectionKey = (item) =>
  normalizeSectionKey(
    item?.section ||
      item?.sectionCode ||
      item?.requesterSection ||
      item?.dept ||
      item?.department ||
      ""
  );

const toYesNoLabel = (value) => {
  if (value === "yes") return "Yes";
  if (value === "no") return "No";
  return value || "-";
};

const getStoredUserProfile = () => {
  if (typeof window === "undefined") return null;
  try {
    const raw = getAuthItem("user");
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const isManagerLevelRequester = () => {
  const user = getStoredUserProfile();
  const position = String(user?.position || "")
    .toLowerCase()
    .trim();
  return position.includes("manager");
};

const getActorEmail = () => {
  if (typeof window === "undefined") return "";
  return (getAuthItem("email") || "").trim().toLowerCase();
};

const createAdditionalItem = () => ({
  id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  partName: "",
  brandMaker: "",
  modelType: "",
  partDetail: "",
  hasMsdsOrLab: "",
  photo: "",
  photoName: "",
  msdsFile: "",
  msdsFileName: "",
  labFile: "",
  labFileName: "",
});

const normalizeAdditionalItems = (value) => {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item) => item && typeof item === "object")
    .map((item) => ({
      id: item.id || createAdditionalItem().id,
      partName: item.partName || "",
      brandMaker: item.brandMaker || "",
      modelType: item.modelType || "",
      partDetail: item.partDetail || "",
      hasMsdsOrLab: item.hasMsdsOrLab || "",
      photo: item.photo || "",
      photoName: item.photoName || "",
      msdsFile: item.msdsFile || "",
      msdsFileName: item.msdsFileName || "",
      labFile: item.labFile || "",
      labFileName: item.labFileName || "",
    }));
};

const emptyForm = {
  docNo: "",
  issueDate: "",
  requestType: "new",
  referDocNo: "",
  importDate: "",
  partName: "",
  brandMaker: "",
  modelType: "",
  partDetail: "",
  reason: "",
  location: "",
  customer: "",
  hasMsdsOrLab: "",
  needInformCustomer: "",
  relatedSections: [],
  comment: "",
  photo: "",
  photoName: "",
  msdsFile: "",
  msdsFileName: "",
  labFile: "",
  labFileName: "",
  requesterName: "",
  requesterEmail: "",
  requesterSection: "",
  chiefName: "",
  chiefEmail: "",
  managerName: "",
  managerEmail: "",
  additionalItems: [],
};

const useImportPartNextDocNo = ({ toast, setLoadingDoc, setFormData }) =>
  useCallback(async () => {
    setLoadingDoc(true);
    try {
      const response = await http.get("/import-part/next-docno");
      const nextDoc =
        typeof response === "object" && response
          ? response.doc_no || response.docNo
          : undefined;
      if (nextDoc) {
        setFormData((prev) => ({ ...prev, docNo: nextDoc }));
        return nextDoc;
      }
      return "";
    } catch (error) {
      console.error("Failed to fetch document number", error);
      toast({
        title: "Cannot fetch document number",
        description: "Please refresh the page or contact the administrator.",
        status: "error",
      });
      return "";
    } finally {
      setLoadingDoc(false);
    }
  }, [toast]);

const useImportPartOptions = (setFlowOptions) => {
  useEffect(() => {
    let cancelled = false;
    const loadOptions = async () => {
      try {
        const response = await http.get("/import-part/options");
        if (cancelled || !response || typeof response !== "object") return;
        setFlowOptions((prev) => ({
          sections: Array.isArray(response.sections) && response.sections.length > 0 ? response.sections : prev.sections,
          customers:
            Array.isArray(response.customers) && response.customers.length > 0
              ? response.customers
              : prev.customers,
          chiefCandidates: Array.isArray(response.chiefCandidates) ? response.chiefCandidates : [],
          managerCandidates: Array.isArray(response.managerCandidates) ? response.managerCandidates : [],
        }));
      } catch (error) {
        console.error("Failed to load import-part options", error);
      }
    };
    loadOptions();
    return () => {
      cancelled = true;
    };
  }, [setFlowOptions]);
};

const useImportPartDraft = ({ formData, setFormData, fetchNextDocNo, toast }) => {
  useEffect(() => {
    const today = new Date().toISOString().split("T")[0];
    let draft;

    try {
      const rawDraft = window.localStorage.getItem("importPartDraft");
      if (rawDraft) {
        draft = JSON.parse(rawDraft);
      }
    } catch {
      draft = undefined;
    }

    const storedName = getAuthItem("name") || "";
    const storedEmail = getAuthItem("email") || "";
    const draftItems = Array.isArray(draft?.items) ? draft.items : [];
    const normalizedDraftAdditionalItems = normalizeAdditionalItems(draft?.additionalItems);
    const draftAdditionalItems =
      normalizedDraftAdditionalItems.length > 0
        ? normalizedDraftAdditionalItems
        : normalizeAdditionalItems(draftItems.slice(1));
    const draftFirstItem =
      draftItems[0] && typeof draftItems[0] === "object" ? draftItems[0] : null;

    setFormData((prev) => ({
      ...prev,
      ...draft,
      issueDate: draft?.issueDate || prev.issueDate || today,
      partName: draft?.partName || draftFirstItem?.partName || "",
      brandMaker: draft?.brandMaker || draftFirstItem?.brandMaker || "",
      modelType: draft?.modelType || draftFirstItem?.modelType || "",
      partDetail: draft?.partDetail || draftFirstItem?.partDetail || "",
      photo: draft?.photo || draftFirstItem?.photo || "",
      photoName: draft?.photoName || draftFirstItem?.photoName || "",
      hasMsdsOrLab: draft?.hasMsdsOrLab || draftFirstItem?.hasMsdsOrLab || "",
      msdsFile: draft?.msdsFile || draftFirstItem?.msdsFile || "",
      msdsFileName: draft?.msdsFileName || draftFirstItem?.msdsFileName || "",
      labFile: draft?.labFile || draftFirstItem?.labFile || "",
      labFileName: draft?.labFileName || draftFirstItem?.labFileName || "",
      additionalItems: draftAdditionalItems,
      requesterName: draft?.requesterName || storedName,
      requesterEmail: draft?.requesterEmail || storedEmail,
      docNo: draft?.docNo || prev.docNo || "",
    }));

    if (!draft?.docNo) {
      void fetchNextDocNo();
    }
  }, [fetchNextDocNo, setFormData]);

  const saveDraft = () => {
    try {
      window.localStorage.setItem("importPartDraft", JSON.stringify(formData));
      toast({ title: "Draft saved on this device.", status: "success" });
    } catch (error) {
      console.error("Draft save failed", error);
      toast({ title: "Cannot save draft right now.", status: "error" });
    }
  };

  return saveDraft;
};

const ImportPartForm = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const roleLabel = useMemo(() => {
    if (typeof window === "undefined") return "GUEST";
    const raw = getAuthItem("role") || "";
    const normalized = raw.trim().replace(/_/g, " ");
    return (normalized || "guest").toUpperCase();
  }, []);
  const managerLevelRequester = useMemo(() => isManagerLevelRequester(), []);

  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState(emptyForm);
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [referenceDocsOpen, setReferenceDocsOpen] = useState(false);
  const [referenceDocsLoading, setReferenceDocsLoading] = useState(false);
  const [referenceDocsLoaded, setReferenceDocsLoaded] = useState(false);
  const [referenceDocsSearch, setReferenceDocsSearch] = useState("");
  const [referenceDocs, setReferenceDocs] = useState([]);
  const [flowOptions, setFlowOptions] = useState({
    sections: sectionOptions,
    customers: customerOptions,
    chiefCandidates: [],
    managerCandidates: [],
  });

  const fetchNextDocNo = useImportPartNextDocNo({ toast, setLoadingDoc, setFormData });
  const saveDraft = useImportPartDraft({ formData, setFormData, fetchNextDocNo, toast });
  useImportPartOptions(setFlowOptions);

  const updateField = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const updateAdditionalItemField = (itemId, field, value) => {
    setFormData((prev) => ({
      ...prev,
      additionalItems: prev.additionalItems.map((item) =>
        item.id === itemId ? { ...item, [field]: value } : item
      ),
    }));
  };

  const addAdditionalItem = () => {
    setFormData((prev) => ({
      ...prev,
      additionalItems: [...prev.additionalItems, createAdditionalItem()],
    }));
  };

  const removeAdditionalItem = (itemId) => {
    setFormData((prev) => ({
      ...prev,
      additionalItems: prev.additionalItems.filter((item) => item.id !== itemId),
    }));
  };

  const handleApproverSelection = (type, email) => {
    const candidates = type === "chief" ? filteredChiefCandidates : filteredManagerCandidates;
    const selected = candidates.find((item) => (item?.email || "") === email);
    if (type === "chief") {
      setFormData((prev) => ({
        ...prev,
        chiefEmail: email || "",
        chiefName: selected?.name || "",
      }));
      return;
    }
    setFormData((prev) => ({
      ...prev,
      managerEmail: email || "",
      managerName: selected?.name || "",
    }));
  };

  const clearAttachment = (valueKey, nameKey) => {
    setFormData((prev) => ({
      ...prev,
      [valueKey]: "",
      [nameKey]: "",
    }));
  };

  const clearAdditionalItemAttachment = (itemId, valueKey, nameKey) => {
    setFormData((prev) => ({
      ...prev,
      additionalItems: prev.additionalItems.map((item) =>
        item.id === itemId
          ? {
              ...item,
              [valueKey]: "",
              [nameKey]: "",
            }
          : item
      ),
    }));
  };

  const toggleSection = (value) => {
    setFormData((prev) => {
      const next = new Set(prev.relatedSections);
      if (next.has(value)) {
        next.delete(value);
      } else {
        next.add(value);
      }
      return { ...prev, relatedSections: Array.from(next).sort() };
    });
  };

  const uploadAttachment = async (event, maxSizeBytes) => {
    const file = event.target.files?.[0];
    if (!file) return null;

    if (maxSizeBytes && file.size > maxSizeBytes) {
      const sizeLimitMb = Math.round((maxSizeBytes / (1024 * 1024)) * 10) / 10;
      toast({
        title: "Cannot attach file",
        description: `ไฟล์ต้องมีขนาดไม่เกิน ${sizeLimitMb}MB`,
        status: "warning",
      });
      event.target.value = "";
      return null;
    }

    try {
      const { filePath, fileName } = await uploadApi.uploadFile(file, {
        maxWidth: 1600,
        maxHeight: 1600,
      });
      return { filePath, fileName: fileName || file.name };
    } catch (error) {
      console.error("Upload failed", error);
      toast({
        title: "Cannot attach file",
        description: "Try again with a smaller file.",
        status: "error",
      });
      return null;
    }
  };

  const handleFileUpload = async (event, valueKey, nameKey, maxSizeBytes) => {
    const uploaded = await uploadAttachment(event, maxSizeBytes);
    if (!uploaded) return;
    setFormData((prev) => ({
      ...prev,
      [valueKey]: uploaded.filePath,
      [nameKey]: uploaded.fileName,
    }));
  };

  const handleAdditionalItemFileUpload = async (event, itemId, valueKey, nameKey, maxSizeBytes) => {
    const uploaded = await uploadAttachment(event, maxSizeBytes);
    if (!uploaded) return;

    setFormData((prev) => ({
      ...prev,
      additionalItems: prev.additionalItems.map((item) =>
        item.id === itemId
          ? {
              ...item,
              [valueKey]: uploaded.filePath,
              [nameKey]: uploaded.fileName,
            }
          : item
      ),
    }));
  };

  const loadReferenceDocs = useCallback(async (force = false) => {
    if (referenceDocsLoaded && !force) return;
    setReferenceDocsLoading(true);
    try {
      const response = await http.get("/import-part/all");
      const docs = Array.isArray(response?.documents)
        ? response.documents
        : Array.isArray(response)
          ? response
          : [];
      setReferenceDocs(docs);
      setReferenceDocsLoaded(true);
    } catch (error) {
      console.error("Failed to load reference documents", error);
      toast({
        title: "Cannot load documents",
        description: "Please try again.",
        status: "error",
      });
    } finally {
      setReferenceDocsLoading(false);
    }
  }, [referenceDocsLoaded, toast]);

  const filteredReferenceDocs = useMemo(() => {
    const needle = referenceDocsSearch.trim().toLowerCase();
    const sorted = [...referenceDocs].sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
    if (!needle) return sorted;
    return sorted.filter((doc) =>
      [
        doc.docNo,
        doc.partName,
        doc.requesterName,
        doc.requesterEmail,
        doc.status,
        doc.importDate,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle))
    );
  }, [referenceDocs, referenceDocsSearch]);

  const validateForm = () => {
    const missing = [];
    const validateItem = (item, label) => {
      if (!item.partName?.trim()) missing.push(`${label} - Part name`);
      if (!item.brandMaker?.trim()) missing.push(`${label} - Brand / Maker`);
      if (!item.modelType?.trim()) missing.push(`${label} - Model type`);
      if (!item.partDetail?.trim()) missing.push(`${label} - Part detail`);
      if (!item.photo) missing.push(`${label} - Photo`);
      if (!item.hasMsdsOrLab) missing.push(`${label} - MSDS / lab availability`);
      if (item.hasMsdsOrLab === "yes" && !item.msdsFile && !item.labFile) {
        missing.push(`${label} - MSDS or lab attachment`);
      }
    };

    validateItem(
      {
        partName: formData.partName,
        brandMaker: formData.brandMaker,
        modelType: formData.modelType,
        partDetail: formData.partDetail,
        photo: formData.photo,
        hasMsdsOrLab: formData.hasMsdsOrLab,
        msdsFile: formData.msdsFile,
        labFile: formData.labFile,
      },
      "Item #1"
    );
    (formData.additionalItems || []).forEach((item, index) => {
      validateItem(item, `Item #${index + 2}`);
    });

    if (!formData.reason.trim()) missing.push("Reason");
    if (!formData.location.trim()) missing.push("Location");
    if (!formData.customer) missing.push("Customer");
    if (!formData.importDate) missing.push("Import date");
    if (!formData.needInformCustomer) missing.push("Customer notification decision");
    if (!formData.requesterName.trim()) missing.push("Requester name");
    if (!formData.requesterSection) missing.push("Requester section");
    if (chiefSelectionRequired && !formData.chiefEmail) {
      missing.push("Chief");
    }
    if (managerSelectionRequired && !formData.managerEmail) missing.push("Manager");
    if (formData.requestType === "change" && !formData.referDocNo.trim()) {
      missing.push("Reference document number");
    }

    if (missing.length) {
      toast({
        title: "Please complete the required information",
        description: missing.join(", "),
        status: "warning",
        duration: 4500,
        isClosable: true,
      });
      return false;
    }
    return true;
  };

  const normalizedRequesterSection = normalizeSectionKey(formData.requesterSection || "");

  const filteredChiefCandidates = useMemo(() => {
    const list = flowOptions.chiefCandidates || [];
    if (!normalizedRequesterSection || !Array.isArray(list) || list.length === 0) {
      return list;
    }
    const actorEmail = getActorEmail();
    return list.filter((item) => {
      const candidateSection = getCandidateSectionKey(item);
      const candidateEmail = String(item?.email || "").trim().toLowerCase();
      // Chief approval must be done by someone other than the requester themselves.
      const isSelf = actorEmail && candidateEmail === actorEmail;
      return candidateSection === normalizedRequesterSection && !isSelf;
    });
  }, [flowOptions.chiefCandidates, normalizedRequesterSection]);

  const filteredManagerCandidates = useMemo(() => {
    const list = flowOptions.managerCandidates || [];
    if (!normalizedRequesterSection || !Array.isArray(list) || list.length === 0) {
      return list;
    }
    const bySection = list.filter((item) => {
      return getCandidateSectionKey(item) === normalizedRequesterSection;
    });
    if (bySection.length > 0) {
      return bySection;
    }
    // If this section has no dedicated manager, fall back to Factory General Manager (FGM) only.
    const factoryManagers = list.filter((item) => {
      const positionText = String(item?.position || "")
        .toLowerCase()
        .trim();
      const isFactoryGeneralManager =
        (positionText.includes("factory") && positionText.includes("general") && positionText.includes("manager")) ||
        positionText.includes("(fgm)");
      return isFactoryGeneralManager;
    });
    return factoryManagers.length > 0 ? factoryManagers : list;
  }, [flowOptions.managerCandidates, normalizedRequesterSection]);

  const chiefSelectionRequired = !managerLevelRequester && filteredChiefCandidates.length > 0;
  const managerSelectionRequired = filteredManagerCandidates.length > 0;

  useEffect(() => {
    if (!formData.chiefEmail) return;
    const stillAvailable = filteredChiefCandidates.some((item) => item.email === formData.chiefEmail);
    if (!stillAvailable) {
      setFormData((prev) =>
        prev.chiefEmail
          ? {
              ...prev,
              chiefEmail: "",
              chiefName: "",
            }
          : prev
      );
    }
  }, [filteredChiefCandidates, formData.chiefEmail]);

  useEffect(() => {
    if (!formData.managerEmail) return;
    const stillAvailable = filteredManagerCandidates.some((item) => item.email === formData.managerEmail);
    if (!stillAvailable) {
      setFormData((prev) =>
        prev.managerEmail
          ? {
              ...prev,
              managerEmail: "",
              managerName: "",
            }
          : prev
      );
    }
  }, [filteredManagerCandidates, formData.managerEmail]);

  const reviewSummaryRows = useMemo(
    () => [
      { label: "Document no.", value: formData.docNo || "-" },
      { label: "Issue date", value: formData.issueDate || "-" },
      { label: "Import date", value: formData.importDate || "-" },
      {
        label: "Request type",
        value: formData.requestType === "change" ? "Change existing record" : "New material / equipment",
      },
      ...(formData.requestType === "change"
        ? [{ label: "Reference document no.", value: formData.referDocNo || "-" }]
        : []),
      { label: "Customer", value: formData.customer || "-" },
      { label: "Location / area", value: formData.location || "-" },
      { label: "Reason", value: formData.reason || "-" },
      { label: "Requester name", value: formData.requesterName || "-" },
      { label: "Requester email", value: formData.requesterEmail || getAuthItem("email") || "-" },
      { label: "Requester section", value: formData.requesterSection || "-" },
      {
        label: "Chief",
        value: managerLevelRequester
          ? "Skip chief approval for manager-level requester"
          : formData.chiefName || formData.chiefEmail || "System role fallback",
      },
      {
        label: "Manager",
        value: formData.managerName || formData.managerEmail || "System role fallback",
      },
      {
        label: "Need to inform customer?",
        value: toYesNoLabel(formData.needInformCustomer),
      },
      {
        label: "Related sections",
        value:
          Array.isArray(formData.relatedSections) && formData.relatedSections.length > 0
            ? formData.relatedSections.join(", ")
            : "-",
      },
      { label: "Requester comment", value: formData.comment || "-" },
    ],
    [formData, managerLevelRequester]
  );

  const handleNextStep = () => {
    setStep((prev) => Math.min(prev + 1, steps.length));
  };

  const buildSubmitPayload = (data) => {
    const submissionItems = [
      {
        partName: data.partName,
        brandMaker: data.brandMaker,
        modelType: data.modelType,
        partDetail: data.partDetail,
        photo: data.photo || null,
        hasMsdsOrLab: data.hasMsdsOrLab,
        msdsFile: data.msdsFile || null,
        labFile: data.labFile || null,
      },
      ...(data.additionalItems || []).map((item) => ({
        partName: item.partName,
        brandMaker: item.brandMaker,
        modelType: item.modelType,
        partDetail: item.partDetail,
        photo: item.photo || null,
        hasMsdsOrLab: item.hasMsdsOrLab,
        msdsFile: item.msdsFile || null,
        labFile: item.labFile || null,
      })),
    ];

    return {
      requestType: data.requestType,
      referDocNo: data.requestType === "change" ? data.referDocNo.trim() : null,
      issueDate: data.issueDate,
      importDate: data.importDate,
      partName: data.partName,
      brandMaker: data.brandMaker,
      modelType: data.modelType,
      partDetail: data.partDetail,
      reason: data.reason,
      location: data.location,
      customer: data.customer,
      photo: data.photo || null,
      comment: data.comment || null,
      hasMsdsOrLab: data.hasMsdsOrLab,
      needInformCustomer: data.needInformCustomer,
      relatedSections: data.relatedSections,
      msdsFile: data.msdsFile || null,
      labFile: data.labFile || null,
      requesterName: data.requesterName,
      requesterEmail: getAuthItem("email") || "",
      requesterSection: data.requesterSection,
      chiefName: data.chiefName || null,
      chiefEmail: data.chiefEmail || null,
      managerName: data.managerName || null,
      managerEmail: data.managerEmail || null,
      items: submissionItems,
    };
  };

  const handleSubmit = async () => {
    if (!validateForm()) return;
    setSubmitting(true);
    try {
      const payload = buildSubmitPayload(formData);

      const response = await http.post("/import-part", payload);
      const document =
        response && typeof response === "object" && "document" in response
          ? response.document
          : undefined;

      toast({
        title: "ส่งคำขอให้หัวหน้าตรวจสอบแล้ว",
        description: document?.docNo
          ? `เอกสาร ${document.docNo} ถูกส่งต่อให้หัวหน้าพิจารณา`
          : "คำขอถูกส่งต่อให้หัวหน้าพิจารณาเรียบร้อย",
        status: "success",
      });

      window.localStorage.removeItem("importPartDraft");

      const today = new Date().toISOString().split("T")[0];
      setFormData(() => ({
        ...emptyForm,
        requesterName: formData.requesterName,
        requesterEmail: formData.requesterEmail || getAuthItem("email") || "",
        requesterSection: formData.requesterSection,
        issueDate: today,
      }));
      setStep(1);
      await fetchNextDocNo();
    } catch (error) {
      console.error("Submit failed", error);
      const description =
        error?.response?.data?.message ||
        error?.response?.data?.error ||
        error?.message ||
        "Request failed with status 500";
      toast({
        title: "Cannot submit request",
        description,
        status: "error",
        duration: 5000,
        isClosable: true,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const Step1 = () => (
    <VStack spacing={6} align="stretch">
      <Heading size="sm" color={palette.text}>
        Document details
      </Heading>
      <Flex gap={4} direction={{ base: "column", md: "row" }}>
        <FormControl isDisabled>
          <FormLabel>Document no.</FormLabel>
          <Input value={loadingDoc ? "Loading..." : formData.docNo} readOnly />
        </FormControl>
        <FormControl isRequired isDisabled>
          <FormLabel>Issue date</FormLabel>
          <Input type="date" value={formData.issueDate} readOnly />
        </FormControl>
        <FormControl isRequired>
          <FormLabel>Import date</FormLabel>
          <Input
            type="date"
            value={formData.importDate}
            onChange={(event) => updateField("importDate", event.target.value)}
          />
        </FormControl>
      </Flex>

      <Flex gap={4} direction={{ base: "column", md: "row" }}>
        <FormControl isRequired maxW={{ md: "240px" }}>
          <FormLabel>Request type</FormLabel>
          <Select
            value={formData.requestType}
            onChange={(event) => {
              const nextType = event.target.value;
              updateField("requestType", nextType);
              if (nextType !== "change") {
                updateField("referDocNo", "");
              }
            }}
          >
            <option value="new">New material / equipment</option>
            <option value="change">Change existing record</option>
          </Select>
        </FormControl>
        {formData.requestType === "change" && (
          <FormControl isRequired>
            <FormLabel>Reference document no.</FormLabel>
            <Flex gap={2} direction={{ base: "column", md: "row" }}>
              <Input
                value={formData.referDocNo}
                onChange={(event) => updateField("referDocNo", event.target.value)}
                placeholder="Enter previous document number"
              />
              <Button
                variant="outline"
                minW={{ md: "190px" }}
                onClick={() => {
                  setReferenceDocsOpen(true);
                  loadReferenceDocs();
                }}
              >
                Select from list
              </Button>
            </Flex>
            <Text fontSize="xs" color="gray.500" mt={1}>
              ค้นหาและเลือกเอกสารเดิมจากรายการได้
            </Text>
          </FormControl>
        )}
      </Flex>

      <Divider />

      <Flex gap={4} direction={{ base: "column", md: "row" }}>
        <FormControl isRequired>
          <FormLabel>Part / material name</FormLabel>
          <Input
            value={formData.partName}
            onChange={(event) => updateField("partName", event.target.value)}
            placeholder="Part or material name"
          />
        </FormControl>
        <FormControl isRequired>
          <FormLabel>Brand / Maker</FormLabel>
          <Input
            value={formData.brandMaker}
            onChange={(event) => updateField("brandMaker", event.target.value)}
            placeholder="Brand or maker"
          />
        </FormControl>
      </Flex>

      <Flex gap={4} direction={{ base: "column", md: "row" }}>
        <FormControl isRequired>
          <FormLabel>Model type</FormLabel>
          <Input
            value={formData.modelType}
            onChange={(event) => updateField("modelType", event.target.value)}
            placeholder="Model type"
          />
        </FormControl>
        <FormControl isRequired>
          <FormLabel>Location / area</FormLabel>
          <Input
            value={formData.location}
            onChange={(event) => updateField("location", event.target.value)}
            placeholder="Location inside cleanroom"
          />
        </FormControl>
      </Flex>

      <Flex gap={4} direction={{ base: "column", md: "row" }}>
        <FormControl isRequired maxW={{ md: "280px" }}>
          <FormLabel>Customer</FormLabel>
          <Select
            placeholder="Select customer"
            value={formData.customer}
            onChange={(event) => updateField("customer", event.target.value)}
          >
            {(flowOptions.customers || customerOptions).map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
        </FormControl>
      </Flex>

      <FormControl isRequired>
        <FormLabel>Part / material detail</FormLabel>
        <Textarea
          value={formData.partDetail}
          onChange={(event) => updateField("partDetail", event.target.value)}
          rows={3}
        />
      </FormControl>

      <Divider />

      {(formData.additionalItems || []).length > 0 && (
        <VStack spacing={4} align="stretch">
          {(formData.additionalItems || []).map((item, index) => (
            <Box
              key={item.id}
              border="1px solid"
              borderColor="gray.200"
              borderRadius="xl"
              p={4}
              bg="gray.50"
            >
              <Flex justify="space-between" align="center" mb={3}>
                <Heading size="xs" color={palette.text}>
                  Item #{index + 2}
                </Heading>
                <Button
                  size="xs"
                  colorScheme="red"
                  variant="outline"
                  onClick={() => removeAdditionalItem(item.id)}
                >
                  Remove
                </Button>
              </Flex>
              <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
                <FormControl isRequired>
                  <FormLabel>Part / material name</FormLabel>
                  <Input
                    value={item.partName}
                    onChange={(event) =>
                      updateAdditionalItemField(item.id, "partName", event.target.value)
                    }
                    placeholder="Part or material name"
                  />
                </FormControl>
                <FormControl isRequired>
                  <FormLabel>Brand / Maker</FormLabel>
                  <Input
                    value={item.brandMaker}
                    onChange={(event) =>
                      updateAdditionalItemField(item.id, "brandMaker", event.target.value)
                    }
                    placeholder="Brand or maker"
                  />
                </FormControl>
                <FormControl isRequired>
                  <FormLabel>Model type</FormLabel>
                  <Input
                    value={item.modelType}
                    onChange={(event) =>
                      updateAdditionalItemField(item.id, "modelType", event.target.value)
                    }
                    placeholder="Model type"
                  />
                </FormControl>
                <FormControl isRequired>
                  <FormLabel>MSDS or lab report available?</FormLabel>
                  <Select
                    placeholder="Select an option"
                    value={item.hasMsdsOrLab}
                    onChange={(event) =>
                      updateAdditionalItemField(
                        item.id,
                        "hasMsdsOrLab",
                        event.target.value
                      )
                    }
                  >
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                  </Select>
                </FormControl>
                <FormControl isRequired gridColumn={{ md: "span 2" }}>
                  <FormLabel>Part / material detail</FormLabel>
                  <Textarea
                    rows={3}
                    value={item.partDetail}
                    onChange={(event) =>
                      updateAdditionalItemField(item.id, "partDetail", event.target.value)
                    }
                  />
                </FormControl>
              </SimpleGrid>
            </Box>
          ))}
        </VStack>
      )}

      <FormControl isRequired>
        <FormLabel>Reason for request</FormLabel>
        <Textarea
          value={formData.reason}
          onChange={(event) => updateField("reason", event.target.value)}
          rows={3}
        />
      </FormControl>

      <Flex gap={4} direction={{ base: "column", md: "row" }}>
        <FormControl isRequired>
          <FormLabel>Requester name</FormLabel>
          <Input
            value={formData.requesterName}
            onChange={(event) => updateField("requesterName", event.target.value)}
            placeholder="Your full name"
          />
        </FormControl>
      </Flex>

      <Flex gap={4} direction={{ base: "column", md: "row" }}>
        <FormControl isRequired maxW={{ md: "280px" }}>
          <FormLabel>Requester section</FormLabel>
          <Select
            placeholder="Select section"
            value={formData.requesterSection}
            onChange={(event) => {
              const nextSection = event.target.value;
              setFormData((prev) => ({
                ...prev,
                requesterSection: nextSection,
                chiefEmail: "",
                chiefName: "",
                managerEmail: "",
                managerName: "",
              }));
            }}
          >
            {(flowOptions.sections || sectionOptions).map((section) => (
              <option key={section} value={section}>
                {section}
              </option>
            ))}
          </Select>
        </FormControl>
        <FormControl isRequired={chiefSelectionRequired}>
          <FormLabel>Chief</FormLabel>
          {managerLevelRequester ? (
            <Text color="gray.500" fontSize="sm">
              ผู้ขอเป็นระดับ Manager ขึ้นไป จึงไม่ต้องผ่าน Chief
            </Text>
          ) : chiefSelectionRequired ? (
            <Select
              placeholder="Select chief"
              value={formData.chiefEmail}
              onChange={(event) => handleApproverSelection("chief", event.target.value)}
            >
              {(filteredChiefCandidates || []).map((item) => (
                <option key={item.email} value={item.email}>
                  {item.name} ({item.email})
                </option>
              ))}
            </Select>
          ) : formData.requesterSection ? (
            <Text color="gray.500" fontSize="sm">
              ไม่พบ Chief ของ section นี้ในรายการ ระบบจะแสดงตาม role `chief` แทน
            </Text>
          ) : (
            <Text color="gray.500" fontSize="sm">
              เลือก section ก่อนเพื่อกรองรายชื่อ Chief
            </Text>
          )}
        </FormControl>
        <FormControl isRequired={managerSelectionRequired}>
          <FormLabel>Manager</FormLabel>
          {managerSelectionRequired ? (
            <Select
              placeholder="Select manager"
              value={formData.managerEmail}
              onChange={(event) => handleApproverSelection("manager", event.target.value)}
            >
              {(filteredManagerCandidates || []).map((item) => (
                <option key={item.email} value={item.email}>
                  {item.name} ({item.email})
                </option>
              ))}
            </Select>
          ) : formData.requesterSection ? (
            <Text color="gray.500" fontSize="sm">
              ไม่พบ Manager สำหรับ section นี้ ระบบจะแสดงตาม role `manager` แทน
            </Text>
          ) : (
            <Text color="gray.500" fontSize="sm">
              เลือก section ก่อนเพื่อกรองรายชื่อ Manager
            </Text>
          )}
        </FormControl>
      </Flex>

      <FormControl>
        <FormLabel>Requester comment</FormLabel>
        <Textarea
          value={formData.comment}
          onChange={(event) => updateField("comment", event.target.value)}
          rows={3}
        />
      </FormControl>

      <Flex gap={4} direction={{ base: "column", md: "row" }}>
        <FormControl isRequired>
          <FormLabel>Need to inform customer?</FormLabel>
          <Select
            placeholder="Select an option"
            value={formData.needInformCustomer}
            onChange={(event) => updateField("needInformCustomer", event.target.value)}
          >
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </Select>
        </FormControl>
        <FormControl isDisabled>
          <FormLabel>MSDS / Lab availability</FormLabel>
          <Text color="gray.500" fontSize="sm" mt={2}>
            ระบุเป็นราย item ใน Step 2
          </Text>
        </FormControl>
      </Flex>
    </VStack>
  );

  const Step2 = () => (
    <VStack spacing={6} align="stretch">
      <Flex
        justify="space-between"
        align={{ base: "start", md: "center" }}
        direction={{ base: "column", md: "row" }}
        gap={3}
      >
        <Box>
          <Heading size="sm" color={palette.text}>
            Supporting documents (per item)
          </Heading>
          <Text fontSize="sm" color="gray.500" mt={1}>
            เพิ่มรายการ item เพื่อแนบไฟล์หลายชิ้นงานได้จากหน้านี้
          </Text>
        </Box>
        <Button colorScheme="green" variant="outline" onClick={addAdditionalItem}>
          + Add item
        </Button>
      </Flex>

      <Box border="1px solid" borderColor="gray.200" borderRadius="xl" p={4} bg="gray.50">
        <Heading size="xs" color={palette.text} mb={3}>
          Item #1
        </Heading>
        <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
          <FormControl isRequired>
            <FormLabel>Photo / drawing</FormLabel>
            <Input
              type="file"
              accept="image/*"
              onChange={(event) => handleFileUpload(event, "photo", "photoName", MAX_PHOTO_SIZE_BYTES)}
            />
            {formData.photo && (
              <Box mt={3}>
                <Image
                  src={formData.photo}
                  alt="Item 1 attachment preview"
                  maxH="200px"
                  borderRadius="md"
                  border="1px solid"
                  borderColor={palette.border}
                />
                <HStack mt={2} spacing={2}>
                  <Badge colorScheme="green">{formData.photoName || "Photo attached"}</Badge>
                  <Button size="xs" variant="ghost" colorScheme="red" onClick={() => clearAttachment("photo", "photoName")}>
                    Clear
                  </Button>
                </HStack>
              </Box>
            )}
          </FormControl>
          <FormControl isRequired>
            <FormLabel>MSDS or lab report available?</FormLabel>
            <Select
              placeholder="Select an option"
              value={formData.hasMsdsOrLab}
              onChange={(event) => updateField("hasMsdsOrLab", event.target.value)}
            >
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </Select>
          </FormControl>
          <FormControl>
            <FormLabel>MSDS attachment</FormLabel>
            <Input
              type="file"
              accept=".pdf,.xls,.xlsx"
              onChange={(event) => handleFileUpload(event, "msdsFile", "msdsFileName", MAX_ATTACHMENT_SIZE_BYTES)}
            />
            {formData.msdsFile && (
              <HStack mt={2} spacing={2}>
                <Badge colorScheme="green">{formData.msdsFileName || "File attached"}</Badge>
                <Button size="xs" variant="ghost" colorScheme="red" onClick={() => clearAttachment("msdsFile", "msdsFileName")}>
                  Clear
                </Button>
              </HStack>
            )}
          </FormControl>
          <FormControl>
            <FormLabel>Lab test attachment</FormLabel>
            <Input
              type="file"
              accept=".pdf,.xls,.xlsx"
              onChange={(event) => handleFileUpload(event, "labFile", "labFileName", MAX_ATTACHMENT_SIZE_BYTES)}
            />
            {formData.labFile && (
              <HStack mt={2} spacing={2}>
                <Badge colorScheme="green">{formData.labFileName || "File attached"}</Badge>
                <Button size="xs" variant="ghost" colorScheme="red" onClick={() => clearAttachment("labFile", "labFileName")}>
                  Clear
                </Button>
              </HStack>
            )}
          </FormControl>
        </SimpleGrid>
      </Box>

      {(formData.additionalItems || []).map((item, index) => (
        <Box key={item.id} border="1px solid" borderColor="gray.200" borderRadius="xl" p={4} bg="gray.50">
          <Flex justify="space-between" align="center" mb={3}>
            <Heading size="xs" color={palette.text}>
              Item #{index + 2}
            </Heading>
            <Button size="xs" colorScheme="red" variant="outline" onClick={() => removeAdditionalItem(item.id)}>
              Remove
            </Button>
          </Flex>
          <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
            <FormControl isRequired>
              <FormLabel>Photo / drawing</FormLabel>
              <Input
                type="file"
                accept="image/*"
                onChange={(event) =>
                  handleAdditionalItemFileUpload(event, item.id, "photo", "photoName", MAX_PHOTO_SIZE_BYTES)
                }
              />
              {item.photo && (
                <Box mt={3}>
                  <Image
                    src={item.photo}
                    alt={`Item ${index + 2} attachment preview`}
                    maxH="200px"
                    borderRadius="md"
                    border="1px solid"
                    borderColor={palette.border}
                  />
                  <HStack mt={2} spacing={2}>
                    <Badge colorScheme="green">{item.photoName || "Photo attached"}</Badge>
                    <Button size="xs" variant="ghost" colorScheme="red" onClick={() => clearAdditionalItemAttachment(item.id, "photo", "photoName")}>
                      Clear
                    </Button>
                  </HStack>
                </Box>
              )}
            </FormControl>
            <FormControl isRequired>
              <FormLabel>MSDS or lab report available?</FormLabel>
              <Select
                placeholder="Select an option"
                value={item.hasMsdsOrLab}
                onChange={(event) => updateAdditionalItemField(item.id, "hasMsdsOrLab", event.target.value)}
              >
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </Select>
            </FormControl>
            <FormControl>
              <FormLabel>MSDS attachment</FormLabel>
              <Input
                type="file"
                accept=".pdf,.xls,.xlsx"
                onChange={(event) =>
                  handleAdditionalItemFileUpload(event, item.id, "msdsFile", "msdsFileName", MAX_ATTACHMENT_SIZE_BYTES)
                }
              />
              {item.msdsFile && (
                <HStack mt={2} spacing={2}>
                  <Badge colorScheme="green">{item.msdsFileName || "File attached"}</Badge>
                  <Button
                    size="xs"
                    variant="ghost"
                    colorScheme="red"
                    onClick={() => clearAdditionalItemAttachment(item.id, "msdsFile", "msdsFileName")}
                  >
                    Clear
                  </Button>
                </HStack>
              )}
            </FormControl>
            <FormControl>
              <FormLabel>Lab test attachment</FormLabel>
              <Input
                type="file"
                accept=".pdf,.xls,.xlsx"
                onChange={(event) =>
                  handleAdditionalItemFileUpload(event, item.id, "labFile", "labFileName", MAX_ATTACHMENT_SIZE_BYTES)
                }
              />
              {item.labFile && (
                <HStack mt={2} spacing={2}>
                  <Badge colorScheme="green">{item.labFileName || "File attached"}</Badge>
                  <Button
                    size="xs"
                    variant="ghost"
                    colorScheme="red"
                    onClick={() => clearAdditionalItemAttachment(item.id, "labFile", "labFileName")}
                  >
                    Clear
                  </Button>
                </HStack>
              )}
            </FormControl>
          </SimpleGrid>
        </Box>
      ))}

      <Divider />

      <Heading size="sm" color={palette.text}>
        Related sections to notify
      </Heading>
      <Flex gap={4} wrap="wrap">
        {(flowOptions.sections || sectionOptions).map((section) => (
          <Checkbox
            key={section}
            isChecked={formData.relatedSections.includes(section)}
            onChange={() => toggleSection(section)}
            colorScheme="green"
          >
            {section}
          </Checkbox>
        ))}
      </Flex>
    </VStack>
  );

  const Step3 = () => (
    <VStack spacing={6} align="stretch">
      <Heading size="sm" color={palette.text}>
        Approval Stamp
      </Heading>
      <Text color="gray.600">
        ระบบจะบันทึกชื่อ ตำแหน่ง และวันที่ (Stamp) แทนการลงลายเซ็น
      </Text>
      <SimpleGrid columns={{ base: 1, md: 3 }} spacing={4}>
        <StampPreview
          label="Requester Stamp"
          name={formData.requesterName || "-"}
          position={formData.requesterSection ? `Requester (${formData.requesterSection})` : "Requester"}
          date={formData.issueDate || "-"}
          isPending={false}
        />
        <StampPreview
          label="Chief Stamp"
          name={formData.chiefName || "-"}
          position="Section Chief"
          date="-"
          isPending
        />
        <StampPreview
          label="Manager Stamp"
          name={formData.managerName || "-"}
          position="Section Manager"
          date="-"
          isPending
        />
      </SimpleGrid>
    </VStack>
  );

  const Step4 = () => (
    <VStack spacing={6} align="stretch">
      <Heading size="sm" color={palette.text}>
        Review submission
      </Heading>
      <Text color="gray.600">
        ตรวจสอบความถูกต้องก่อนส่งต่อให้ QA Head
      </Text>
      <Box
        bg="white"
        borderRadius="2xl"
        border="1px solid rgba(15,23,42,0.08)"
        p={{ base: 4, md: 6 }}
        boxShadow="0 12px 30px rgba(15,23,42,0.08)"
      >
        <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
          {reviewSummaryRows.map((row) => (
            <Box key={row.label} p={3} borderRadius="lg" bg="#f8fafc">
              <Text fontWeight="semibold" color="gray.600">
                {row.label}
              </Text>
              <Text color={palette.text}>
                {row.value || "-"}
              </Text>
            </Box>
          ))}
        </SimpleGrid>
        <Divider my={6} />
        <Heading size="xs" mb={3}>
          Item summary
        </Heading>
        <VStack spacing={4} align="stretch">
          {[
            {
              id: "primary",
              partName: formData.partName,
              brandMaker: formData.brandMaker,
              modelType: formData.modelType,
              partDetail: formData.partDetail,
              hasMsdsOrLab: formData.hasMsdsOrLab,
              photo: formData.photo,
              msdsFile: formData.msdsFile,
              labFile: formData.labFile,
            },
            ...(formData.additionalItems || []),
          ].map((item, index) => (
            <Box
              key={item.id || `item-${index + 1}`}
              p={4}
              borderRadius="lg"
              border="1px solid #E2E8F0"
            >
              <Text fontWeight="semibold" mb={2}>
                Item #{index + 1}
              </Text>
              <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3}>
                <Text>
                  <strong>Part:</strong> {item.partName || "-"}
                </Text>
                <Text>
                  <strong>Brand/Maker:</strong> {item.brandMaker || "-"}
                </Text>
                <Text>
                  <strong>Model:</strong> {item.modelType || "-"}
                </Text>
                <Text>
                  <strong>MSDS/Lab:</strong> {item.hasMsdsOrLab || "-"}
                </Text>
              </SimpleGrid>
              <Text mt={2}>
                <strong>Detail:</strong> {item.partDetail || "-"}
              </Text>
              <HStack mt={3} spacing={2} flexWrap="wrap">
                {item.msdsFile && <Badge colorScheme="green">MSDS attached</Badge>}
                {item.labFile && <Badge colorScheme="green">Lab attached</Badge>}
              </HStack>
              {item.photo && (
                <Image
                  src={item.photo}
                  alt={`Item ${index + 1} photo`}
                  maxH="200px"
                  mt={3}
                  borderRadius="md"
                  border="1px solid rgba(148,163,184,0.4)"
                />
              )}
            </Box>
          ))}
        </VStack>
      </Box>
    </VStack>
  );

  return (
    <Box
      bg={palette.background}
      minH="100vh"
      fontFamily="system-ui, -apple-system, sans-serif"
      as={motion.div}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.35 }}
    >
      <Flex
        align="center"
        justify="space-between"
        px={{ base: 6, md: 10 }}
        py={3}
        bg="white"
        position="sticky"
        top="0"
        zIndex={20}
        boxShadow="0 1px 3px rgba(0,0,0,0.04)"
        borderBottom="1px solid"
        borderColor="gray.200"
      >
        <Flex align="center" flex="1">
          <Image src="/nhk_logo.png" alt="NHK Logo" h={{ base: "36px", md: "42px" }} />
        </Flex>
        <Heading color="gray.800" fontWeight="600" fontSize={{ base: "md", md: "lg" }}>
          Import Part / Material Request
        </Heading>
        <Flex flex="1" justify="flex-end">
          <HStack spacing={3}>
            <Badge bg="gray.100" color="gray.700" borderRadius="full" px={4} py={1}>
              ROLE: {roleLabel}
            </Badge>
            <Button
              size="sm"
              leftIcon={<FiLayout />}
              bg="green.50"
              color="gray.800"
              borderRadius="full"
              _hover={{ bg: "green.100" }}
              onClick={() => navigate("/forms/import-cleanroom")}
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

      <Container maxW="1600px" mt={6} pb={{ base: 10, md: 12 }} px={{ base: 4, md: 6, xl: 8 }}>
        <Stack spacing={8}>
          <SimpleGrid columns={{ base: 1, sm: 2, lg: 4 }} spacing={4}>
            {steps.map((item, index) => (
              <Flex
                key={item.id}
                align="center"
                gap={3}
                px={4}
                py={4}
                bg={step === item.id ? palette.greenSoft : "white"}
                borderRadius="24px"
                border="1px solid rgba(15,23,42,0.05)"
                boxShadow={step === item.id ? "0 12px 28px rgba(15,23,42,0.12)" : "0 4px 12px rgba(15,23,42,0.04)"}
              >
                <Text fontSize="xl">{stepEmojis[index]}</Text>
                <Box>
                  <Text fontWeight="semibold" color={palette.text}>
                    Step {item.id}
                  </Text>
                  <Text fontSize="sm" color="gray.500">
                    {item.label}
                  </Text>
                </Box>
              </Flex>
            ))}
          </SimpleGrid>

          <Box
            bg={palette.card}
            borderRadius="xl"
            borderWidth="1px"
            borderColor="gray.200"
            boxShadow="0 1px 3px rgba(0,0,0,0.06)"
            p={{ base: 6, md: 10 }}
          >
            <Heading size="md" color={palette.text} mb={6}>
              ขอข้อมูลเบื้องต้น
            </Heading>
            <Text color="gray.500" mb={8}>
              เติมรายละเอียดให้ครบ แล้วกด Next เพื่อไหลเข้าสเตปถัดไป
            </Text>

        {step === 1 && (<> 
          <Step1 />
          {/* 
          <VStack spacing={6} align="stretch">
            <Heading size="sm" color={palette.text}>
              Document details
            </Heading>
            <Flex gap={4} direction={{ base: "column", md: "row" }}>
              <FormControl isDisabled>
                <FormLabel>Document no.</FormLabel>
                <Input value={loadingDoc ? "Loading..." : formData.docNo} readOnly />
              </FormControl>
              <FormControl isRequired isDisabled>
                <FormLabel>Issue date</FormLabel>
                <Input type="date" value={formData.issueDate} readOnly />
              </FormControl>
              <FormControl isRequired>
                <FormLabel>Import date</FormLabel>
                <Input
                  type="date"
                  value={formData.importDate}
                  onChange={(event) => updateField("importDate", event.target.value)}
                />
              </FormControl>
            </Flex>

            <Flex gap={4} direction={{ base: "column", md: "row" }}>
              <FormControl isRequired maxW={{ md: "240px" }}>
                <FormLabel>Request type</FormLabel>
                <Select
                  value={formData.requestType}
                  onChange={(event) => {
                    const nextType = event.target.value;
                    updateField("requestType", nextType);
                    if (nextType !== "change") {
                      updateField("referDocNo", "");
                    }
                  }}
                >
                  <option value="new">New material / equipment</option>
                  <option value="change">Change existing record</option>
                </Select>
              </FormControl>
              {formData.requestType === "change" && (
                <FormControl isRequired>
                  <FormLabel>Reference document no.</FormLabel>
                  <Flex gap={2} direction={{ base: "column", md: "row" }}>
                    <Input
                      value={formData.referDocNo}
                      onChange={(event) => updateField("referDocNo", event.target.value)}
                      placeholder="Enter previous document number"
                    />
                    <Button
                      variant="outline"
                      minW={{ md: "190px" }}
                      onClick={() => {
                        setReferenceDocsOpen(true);
                        loadReferenceDocs();
                      }}
                    >
                      Select from list
                    </Button>
                  </Flex>
                  <Text fontSize="xs" color="gray.500" mt={1}>
                    ค้นหาและเลือกเอกสารเดิมจากรายการได้
                  </Text>
                </FormControl>
              )}
            </Flex>

            <Divider />

            <Flex gap={4} direction={{ base: "column", md: "row" }}>
              <FormControl isRequired>
                <FormLabel>Part / material name</FormLabel>
                <Input
                  value={formData.partName}
                  onChange={(event) => updateField("partName", event.target.value)}
                  placeholder="Part or material name"
                />
              </FormControl>
              <FormControl isRequired>
                <FormLabel>Brand / Maker</FormLabel>
                <Input
                  value={formData.brandMaker}
                  onChange={(event) => updateField("brandMaker", event.target.value)}
                  placeholder="Brand or maker"
                />
              </FormControl>
            </Flex>

            <Flex gap={4} direction={{ base: "column", md: "row" }}>
              <FormControl isRequired>
                <FormLabel>Model type</FormLabel>
                <Input
                  value={formData.modelType}
                  onChange={(event) => updateField("modelType", event.target.value)}
                  placeholder="Model type"
                />
              </FormControl>
              <FormControl isRequired>
                <FormLabel>Location / area</FormLabel>
                <Input
                  value={formData.location}
                  onChange={(event) => updateField("location", event.target.value)}
                  placeholder="Location inside cleanroom"
                />
              </FormControl>
            </Flex>

            <Flex gap={4} direction={{ base: "column", md: "row" }}>
              <FormControl isRequired maxW={{ md: "280px" }}>
                <FormLabel>Customer</FormLabel>
                <Select
                  placeholder="Select customer"
                  value={formData.customer}
                  onChange={(event) => updateField("customer", event.target.value)}
                >
                  {(flowOptions.customers || customerOptions).map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </Select>
              </FormControl>
            </Flex>

        <FormControl isRequired>
          <FormLabel>Part / material detail</FormLabel>
          <Textarea
            value={formData.partDetail}
            onChange={(event) => updateField("partDetail", event.target.value)}
            rows={3}
          />
        </FormControl>

        <Divider />

        {(formData.additionalItems || []).length > 0 && (
          <VStack spacing={4} align="stretch">
            {(formData.additionalItems || []).map((item, index) => (
              <Box
                key={item.id}
                border="1px solid"
                borderColor="gray.200"
                borderRadius="xl"
                p={4}
                bg="gray.50"
              >
                <Flex justify="space-between" align="center" mb={3}>
                  <Heading size="xs" color={palette.text}>
                    Item #{index + 2}
                  </Heading>
                  <Button
                    size="xs"
                    colorScheme="red"
                    variant="outline"
                    onClick={() => removeAdditionalItem(item.id)}
                  >
                    Remove
                  </Button>
                </Flex>
                <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
                  <FormControl isRequired>
                    <FormLabel>Part / material name</FormLabel>
                    <Input
                      value={item.partName}
                      onChange={(event) => updateAdditionalItemField(item.id, "partName", event.target.value)}
                      placeholder="Part or material name"
                    />
                  </FormControl>
                  <FormControl isRequired>
                    <FormLabel>Brand / Maker</FormLabel>
                    <Input
                      value={item.brandMaker}
                      onChange={(event) => updateAdditionalItemField(item.id, "brandMaker", event.target.value)}
                      placeholder="Brand or maker"
                    />
                  </FormControl>
                  <FormControl isRequired>
                    <FormLabel>Model type</FormLabel>
                    <Input
                      value={item.modelType}
                      onChange={(event) => updateAdditionalItemField(item.id, "modelType", event.target.value)}
                      placeholder="Model type"
                    />
                  </FormControl>
                  <FormControl isRequired>
                    <FormLabel>MSDS or lab report available?</FormLabel>
                    <Select
                      placeholder="Select an option"
                      value={item.hasMsdsOrLab}
                      onChange={(event) => updateAdditionalItemField(item.id, "hasMsdsOrLab", event.target.value)}
                    >
                      <option value="yes">Yes</option>
                      <option value="no">No</option>
                    </Select>
                  </FormControl>
                  <FormControl isRequired gridColumn={{ md: "span 2" }}>
                    <FormLabel>Part / material detail</FormLabel>
                    <Textarea
                      rows={3}
                      value={item.partDetail}
                      onChange={(event) => updateAdditionalItemField(item.id, "partDetail", event.target.value)}
                    />
                  </FormControl>
                </SimpleGrid>
              </Box>
            ))}
          </VStack>
        )}

        <FormControl isRequired>
          <FormLabel>Reason for request</FormLabel>
          <Textarea
            value={formData.reason}
            onChange={(event) => updateField("reason", event.target.value)}
            rows={3}
          />
        </FormControl>

        <Flex gap={4} direction={{ base: "column", md: "row" }}>
          <FormControl isRequired>
            <FormLabel>Requester name</FormLabel>
            <Input
              value={formData.requesterName}
              onChange={(event) => updateField("requesterName", event.target.value)}
              placeholder="Your full name"
            />
          </FormControl>
        </Flex>

        <Flex gap={4} direction={{ base: "column", md: "row" }}>
          <FormControl isRequired maxW={{ md: "280px" }}>
            <FormLabel>Requester section</FormLabel>
            <Select
              placeholder="Select section"
              value={formData.requesterSection}
              onChange={(event) => {
                const nextSection = event.target.value;
                setFormData((prev) => ({
                  ...prev,
                  requesterSection: nextSection,
                  chiefEmail: "",
                  chiefName: "",
                  managerEmail: "",
                  managerName: "",
                }));
              }}
            >
              {(flowOptions.sections || sectionOptions).map((section) => (
                <option key={section} value={section}>
                  {section}
                </option>
              ))}
            </Select>
          </FormControl>
          <FormControl
            isRequired={chiefSelectionRequired}
          >
            <FormLabel>Chief</FormLabel>
            {managerLevelRequester ? (
              <Text color="gray.500" fontSize="sm">
                ผู้ขอเป็นระดับ Manager ขึ้นไป จึงไม่ต้องผ่าน Chief
              </Text>
            ) : chiefSelectionRequired ? (
              <Select
                placeholder="Select chief"
                value={formData.chiefEmail}
                onChange={(event) => handleApproverSelection("chief", event.target.value)}
              >
                {(filteredChiefCandidates || []).map((item) => (
                  <option key={item.email} value={item.email}>
                    {item.name} ({item.email})
                  </option>
                ))}
              </Select>
            ) : formData.requesterSection ? (
              <Text color="gray.500" fontSize="sm">
                ไม่พบ Chief ของ section นี้ในรายการ ระบบจะแสดงตาม role `chief` แทน
              </Text>
            ) : (
              <Text color="gray.500" fontSize="sm">
                เลือก section ก่อนเพื่อกรองรายชื่อ Chief
              </Text>
            )}
          </FormControl>
          <FormControl isRequired={managerSelectionRequired}>
            <FormLabel>Manager</FormLabel>
            {managerSelectionRequired ? (
              <Select
                placeholder="Select manager"
                value={formData.managerEmail}
                onChange={(event) => handleApproverSelection("manager", event.target.value)}
              >
                {(filteredManagerCandidates || []).map((item) => (
                  <option key={item.email} value={item.email}>
                    {item.name} ({item.email})
                  </option>
                ))}
              </Select>
            ) : formData.requesterSection ? (
              <Text color="gray.500" fontSize="sm">
                ไม่พบ Manager สำหรับ section นี้ ระบบจะแสดงตาม role `manager` แทน
              </Text>
            ) : (
              <Text color="gray.500" fontSize="sm">
                เลือก section ก่อนเพื่อกรองรายชื่อ Manager
              </Text>
            )}
          </FormControl>
        </Flex>

        <FormControl>
          <FormLabel>Requester comment</FormLabel>
          <Textarea
            value={formData.comment}
                onChange={(event) => updateField("comment", event.target.value)}
                rows={3}
              />
            </FormControl>

            <Flex gap={4} direction={{ base: "column", md: "row" }}>
              <FormControl isRequired>
                <FormLabel>Need to inform customer?</FormLabel>
                <Select
                  placeholder="Select an option"
                  value={formData.needInformCustomer}
                  onChange={(event) => updateField("needInformCustomer", event.target.value)}
                >
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </Select>
              </FormControl>
              <FormControl isDisabled>
                <FormLabel>MSDS / Lab availability</FormLabel>
                <Text color="gray.500" fontSize="sm" mt={2}>
                  ระบุเป็นราย item ใน Step 2
                </Text>
              </FormControl>
            </Flex>
          </VStack>
          */}
          </>
        )}

        {step === 2 && (<> 
          <VStack spacing={6} align="stretch">
            <Flex justify="space-between" align={{ base: "start", md: "center" }} direction={{ base: "column", md: "row" }} gap={3}>
              <Box>
                <Heading size="sm" color={palette.text}>
                  Supporting documents (per item)
                </Heading>
                <Text fontSize="sm" color="gray.500" mt={1}>
                  เพิ่มรายการ item เพื่อแนบไฟล์หลายชิ้นงานได้จากหน้านี้
                </Text>
              </Box>
              <Button colorScheme="green" variant="outline" onClick={addAdditionalItem}>
                + Add item
              </Button>
            </Flex>

            <Box border="1px solid" borderColor="gray.200" borderRadius="xl" p={4} bg="gray.50">
              <Heading size="xs" color={palette.text} mb={3}>
                Item #1
              </Heading>
              <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
                <FormControl isRequired>
                  <FormLabel>Photo / drawing</FormLabel>
                  <Input
                    type="file"
                    accept="image/*"
                    onChange={(event) => handleFileUpload(event, "photo", "photoName", MAX_PHOTO_SIZE_BYTES)}
                  />
                  {formData.photo && (
                    <Box mt={3}>
                      <Image
                        src={formData.photo}
                        alt="Item 1 attachment preview"
                        maxH="200px"
                        borderRadius="md"
                        border="1px solid"
                        borderColor={palette.border}
                      />
                      <HStack mt={2} spacing={2}>
                        <Badge colorScheme="green">{formData.photoName || "Photo attached"}</Badge>
                        <Button
                          size="xs"
                          variant="ghost"
                          colorScheme="red"
                          onClick={() => clearAttachment("photo", "photoName")}
                        >
                          Clear
                        </Button>
                      </HStack>
                    </Box>
                  )}
                </FormControl>
                <FormControl isRequired>
                  <FormLabel>MSDS or lab report available?</FormLabel>
                  <Select
                    placeholder="Select an option"
                    value={formData.hasMsdsOrLab}
                    onChange={(event) => updateField("hasMsdsOrLab", event.target.value)}
                  >
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                  </Select>
                </FormControl>
                <FormControl>
                  <FormLabel>MSDS attachment</FormLabel>
                  <Input
                    type="file"
                    accept=".pdf,.xls,.xlsx"
                    onChange={(event) => handleFileUpload(event, "msdsFile", "msdsFileName", MAX_ATTACHMENT_SIZE_BYTES)}
                  />
                  {formData.msdsFile && (
                    <HStack mt={2} spacing={2}>
                      <Badge colorScheme="green">
                        {formData.msdsFileName || "File attached"}
                      </Badge>
                      <Button
                        size="xs"
                        variant="ghost"
                        colorScheme="red"
                        onClick={() => clearAttachment("msdsFile", "msdsFileName")}
                      >
                        Clear
                      </Button>
                    </HStack>
                  )}
                </FormControl>
                <FormControl>
                  <FormLabel>Lab test attachment</FormLabel>
                  <Input
                    type="file"
                    accept=".pdf,.xls,.xlsx"
                    onChange={(event) => handleFileUpload(event, "labFile", "labFileName", MAX_ATTACHMENT_SIZE_BYTES)}
                  />
                  {formData.labFile && (
                    <HStack mt={2} spacing={2}>
                      <Badge colorScheme="green">
                        {formData.labFileName || "File attached"}
                      </Badge>
                      <Button
                        size="xs"
                        variant="ghost"
                        colorScheme="red"
                        onClick={() => clearAttachment("labFile", "labFileName")}
                      >
                        Clear
                      </Button>
                    </HStack>
                  )}
                </FormControl>
              </SimpleGrid>
            </Box>

            {(formData.additionalItems || []).map((item, index) => (
              <Box key={item.id} border="1px solid" borderColor="gray.200" borderRadius="xl" p={4} bg="gray.50">
                <Flex justify="space-between" align="center" mb={3}>
                  <Heading size="xs" color={palette.text}>
                    Item #{index + 2}
                  </Heading>
                  <Button
                    size="xs"
                    colorScheme="red"
                    variant="outline"
                    onClick={() => removeAdditionalItem(item.id)}
                  >
                    Remove
                  </Button>
                </Flex>
                <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
                  <FormControl isRequired>
                    <FormLabel>Photo / drawing</FormLabel>
                    <Input
                      type="file"
                      accept="image/*"
                      onChange={(event) =>
                        handleAdditionalItemFileUpload(event, item.id, "photo", "photoName", MAX_PHOTO_SIZE_BYTES)
                      }
                    />
                    {item.photo && (
                      <Box mt={3}>
                        <Image
                          src={item.photo}
                          alt={`Item ${index + 2} attachment preview`}
                          maxH="200px"
                          borderRadius="md"
                          border="1px solid"
                          borderColor={palette.border}
                        />
                        <HStack mt={2} spacing={2}>
                          <Badge colorScheme="green">{item.photoName || "Photo attached"}</Badge>
                          <Button
                            size="xs"
                            variant="ghost"
                            colorScheme="red"
                            onClick={() => clearAdditionalItemAttachment(item.id, "photo", "photoName")}
                          >
                            Clear
                          </Button>
                        </HStack>
                      </Box>
                    )}
                  </FormControl>
                  <FormControl isRequired>
                    <FormLabel>MSDS or lab report available?</FormLabel>
                    <Select
                      placeholder="Select an option"
                      value={item.hasMsdsOrLab}
                      onChange={(event) => updateAdditionalItemField(item.id, "hasMsdsOrLab", event.target.value)}
                    >
                      <option value="yes">Yes</option>
                      <option value="no">No</option>
                    </Select>
                  </FormControl>
                  <FormControl>
                    <FormLabel>MSDS attachment</FormLabel>
                    <Input
                      type="file"
                      accept=".pdf,.xls,.xlsx"
                      onChange={(event) =>
                        handleAdditionalItemFileUpload(event, item.id, "msdsFile", "msdsFileName", MAX_ATTACHMENT_SIZE_BYTES)
                      }
                    />
                    {item.msdsFile && (
                      <HStack mt={2} spacing={2}>
                        <Badge colorScheme="green">
                          {item.msdsFileName || "File attached"}
                        </Badge>
                        <Button
                          size="xs"
                          variant="ghost"
                          colorScheme="red"
                          onClick={() => clearAdditionalItemAttachment(item.id, "msdsFile", "msdsFileName")}
                        >
                          Clear
                        </Button>
                      </HStack>
                    )}
                  </FormControl>
                  <FormControl>
                    <FormLabel>Lab test attachment</FormLabel>
                    <Input
                      type="file"
                      accept=".pdf,.xls,.xlsx"
                      onChange={(event) =>
                        handleAdditionalItemFileUpload(event, item.id, "labFile", "labFileName", MAX_ATTACHMENT_SIZE_BYTES)
                      }
                    />
                    {item.labFile && (
                      <HStack mt={2} spacing={2}>
                        <Badge colorScheme="green">
                          {item.labFileName || "File attached"}
                        </Badge>
                        <Button
                          size="xs"
                          variant="ghost"
                          colorScheme="red"
                          onClick={() => clearAdditionalItemAttachment(item.id, "labFile", "labFileName")}
                        >
                          Clear
                        </Button>
                      </HStack>
                    )}
                  </FormControl>
                </SimpleGrid>
              </Box>
            ))}

            <Divider />

            <Heading size="sm" color={palette.text}>
              Related sections to notify
            </Heading>
            <Flex gap={4} wrap="wrap">
              {(flowOptions.sections || sectionOptions).map((section) => (
                <Checkbox
                  key={section}
                  isChecked={formData.relatedSections.includes(section)}
                  onChange={() => toggleSection(section)}
                  colorScheme="green"
                >
                  {section}
                </Checkbox>
              ))}
            </Flex>
          </VStack>
          
          </>
        )}

        {step === 3 && <Step3 />}

        {step === 4 && <Step4 />}

        <Flex mt={10} justify="space-between" align="center" wrap="wrap" gap={4}>
          <Button
            variant="outline"
            borderColor={palette.green}
            color={palette.green}
            onClick={() => setStep((prev) => Math.max(prev - 1, 1))}
            isDisabled={step === 1}
          >
            Back
          </Button>

          <HStack spacing={3} ml="auto">
            <Button variant="ghost" colorScheme="green" onClick={saveDraft}>
              Save draft
            </Button>
            {step < steps.length && (
              <Button
                colorScheme="green"
                onClick={handleNextStep}
              >
                Next
              </Button>
            )}
            {step === steps.length && (
              <Button colorScheme="green" onClick={handleSubmit} isLoading={submitting}>
                Submit
              </Button>
            )}
          </HStack>
        </Flex>
      </Box>
        </Stack>
      </Container>

      <Modal
        isOpen={referenceDocsOpen}
        onClose={() => setReferenceDocsOpen(false)}
        size="4xl"
        isCentered
        scrollBehavior="inside"
      >
        <ModalOverlay />
        <ModalContent>
          <ModalHeader>Select reference document</ModalHeader>
          <ModalCloseButton />
          <ModalBody>
            <Input
              placeholder="Search by document no. / part / requester / status"
              value={referenceDocsSearch}
              onChange={(event) => setReferenceDocsSearch(event.target.value)}
              mb={4}
            />
            {referenceDocsLoading ? (
              <Flex justify="center" py={8}>
                <Spinner />
              </Flex>
            ) : filteredReferenceDocs.length === 0 ? (
              <Text color="gray.500" textAlign="center" py={8}>
                No documents found.
              </Text>
            ) : (
              <VStack align="stretch" spacing={2}>
                {filteredReferenceDocs.slice(0, 200).map((doc) => (
                  <Flex
                    key={doc.id || doc.docNo}
                    justify="space-between"
                    align={{ base: "start", md: "center" }}
                    direction={{ base: "column", md: "row" }}
                    gap={3}
                    p={3}
                    border="1px solid"
                    borderColor="gray.200"
                    borderRadius="md"
                  >
                    <Box>
                      <Text fontWeight="600">{doc.docNo || "-"}</Text>
                      <Text fontSize="sm" color="gray.600">
                        {doc.partName || "-"} · {doc.requesterName || "-"}
                      </Text>
                      <Text fontSize="xs" color="gray.500">
                        {doc.status || "-"} · {doc.importDate || doc.issueDate || "-"}
                      </Text>
                    </Box>
                    <Button
                      size="sm"
                      colorScheme="blue"
                      onClick={() => {
                        updateField("referDocNo", doc.docNo || "");
                        setReferenceDocsOpen(false);
                      }}
                    >
                      Select
                    </Button>
                  </Flex>
                ))}
              </VStack>
            )}
          </ModalBody>
          <ModalFooter>
            <Button variant="ghost" onClick={() => setReferenceDocsOpen(false)}>
              Close
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </Box>
  );
};

function StampPreview({ label, name, position, date, isPending = false }) {
  return (
    <Box>
      <FormLabel>{label}</FormLabel>
      <Box border={`1px dashed ${palette.border}`} borderRadius="8px" bg="#F8FAFC" p={4}>
        <Text color="gray.700">
          <strong>Name:</strong> {name || "-"}
        </Text>
        <Text color="gray.700">
          <strong>Position:</strong> {position || "-"}
        </Text>
        <Text color="gray.700">
          <strong>Date:</strong> {date || "-"}
        </Text>
        <Badge mt={2} colorScheme={isPending ? "yellow" : "green"}>
          {isPending ? "Pending stamp" : "Stamped"}
        </Badge>
      </Box>
    </Box>
  );
}

export default ImportPartForm;
