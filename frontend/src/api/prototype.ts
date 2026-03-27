import { API_BASE_URL, http } from "./http";
import { getAuthToken } from "../utils/authStorage";

export interface PrototypeCheckItemPayload {
  part: string;
  groupKey: string;
  itemNo: number;
  reviewItem?: string;
  plannedDate?: string;
  completionDate?: string;
  responsibleSection?: string;
  comments?: string;
}

export interface PrototypeSignaturePayload {
  part: string;
  sectionCode: string;
  roleType: string;
  signerName?: string;
  signedAt?: string;
  remark?: string;
}

export interface PrototypeSampleShipmentLine {
  sampleDetailsQty?: string;
  shipmentDate?: string;
}

export interface PrototypeDocumentPayload {
  issueDate?: string;
  programName?: string;
  lineNo?: string;
  detail?: string;
  customerName?: string;
  partNo?: string;
  ppiNo?: string;
  ifcMasterPlanNo?: string;
  ecnOrSpcnNo?: string;
  /** Multiple sample qty + shipment date pairs (customer: กรอกทีละรายการ) */
  sampleShipmentLines?: PrototypeSampleShipmentLine[];
  concernFlag?: boolean;
  concernNote?: string;
  checkItems?: PrototypeCheckItemPayload[];
  signatures?: PrototypeSignaturePayload[];
  createdById?: number;
  createdByName?: string;
  actorRole?: string;
  actorName?: string;
  note?: string;
}

export interface PrototypeStagePayload {
  stage: "early" | "conditional" | "done";
  /** approve = notify managers + acknowledge round; skip = next stage, no email, status unchanged; reject = end workflow */
  decision?: "approve" | "skip" | "reject";
  approveDate: string;
  comment?: string;
  attachment?: {
    fileName?: string;
    fileType?: string;
    filePath: string;
  };
  actorRole?: string;
  actorName?: string;
  actorEmail?: string;
  note?: string;
}

export interface PrototypeAcknowledgePayload {
  actorRole?: string;
  actorName?: string;
  actorEmail?: string;
  sectionCode?: string;
}

const unwrapDocument = <T = any>(response: any): T => {
  if (response && typeof response === "object" && "document" in response && response.document) {
    return response.document as T;
  }
  return response as T;
};

export const prototypeApi = {
  getNextDocNo: () => http.get<{ doc_no: string }>("/prototype/next-docno"),
  listDocuments: (params?: { status?: string; q?: string }) => {
    const searchParams = new URLSearchParams();
    if (params?.status && params.status !== "all") {
      searchParams.set("status", params.status);
    }
    if (params?.q) {
      searchParams.set("q", params.q);
    }
    const query = searchParams.toString();
    return http.get<{ documents: any[] }>(`/prototype${query ? `?${query}` : ""}`);
  },
  getDocument: async (id: number) => unwrapDocument(await http.get(`/prototype/${id}`)),
  createDocument: async (payload: PrototypeDocumentPayload) =>
    unwrapDocument(await http.post("/prototype", payload)),
  updateDocument: async (id: number, payload: PrototypeDocumentPayload) =>
    unwrapDocument(await http.put(`/prototype/${id}`, payload)),
  submitDocument: async (id: number, payload?: Partial<PrototypeDocumentPayload>) =>
    unwrapDocument(await http.post(`/prototype/${id}/submit`, payload)),
  updateStage: async (id: number, payload: PrototypeStagePayload) =>
    unwrapDocument(await http.post(`/prototype/${id}/stage-update`, payload, { timeoutMs: 90000 })),
  acknowledgeStage: async (id: number, payload: PrototypeAcknowledgePayload) =>
    unwrapDocument(await http.post(`/prototype/${id}/acknowledge`, payload)),
  signDocument: (
    id: number,
    payload: PrototypeSignaturePayload & { actorRole?: string; actorName?: string; actorEmail?: string }
  ) =>
    http.post(`/prototype/${id}/sign`, payload),
  completeDocument: async (id: number, payload?: Partial<PrototypeDocumentPayload>) =>
    unwrapDocument(await http.post(`/prototype/${id}/complete`, payload)),
  exportDocument: async (id: number, format: "excel" | "xlsx" = "excel") => {
    const token = getAuthToken();
    const response = await fetch(`${API_BASE_URL}/prototype/${id}/export?format=${format}`, {
      method: "GET",
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      credentials: "include",
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(text || "Failed to export document");
    }
    return response.blob();
  },
};

export default prototypeApi;
