import http from "./http";

export interface NozzleRecord {
  id: number;
  tagNo: string;
  nozzleType: string;
  model?: string | null;
  line?: string | null;
  section?: string | null;
  userIssue?: string | null;
  requesterId?: string | null;
  requestName?: string | null;
  nozzleName?: string | null;
  nozzlePartNo?: string | null;
  qty?: number | null;
  issueDate?: string | null;
  withdrawQty?: number | null;
  nozzleQrRaw?: string | null;
  nozzleModel?: string | null;
  nozzleLineNo?: string | null;
  nozzleNumber?: string | null;
  shankNumber?: string | null;
  adhesiveBatchNo?: string | null;
  reason?: string | null;
  usingDate?: string | null;
  cleaningDate?: string | null;
  disposeDate?: string | null;
  disposeReason?: string | null;
  registerDate?: string | null;
  scanOutDate?: string | null;
  status: string;
  remarks?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface CreateNozzlePayload {
  tagNo: string;
  nozzleType: string;
  model?: string;
  line?: string;
  section?: string;
  userIssue?: string;
  registerDate?: string;
  scanOutDate?: string;
  status?: string;
  remarks?: string;
  performedBy?: string;
}

export type NozzleSummary = Record<string, number>;

const nozzleApi = {
  list: (params?: Record<string, string | undefined>) => {
    let query = "";
    if (params) {
      const qs = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) => {
        if (value) qs.append(key, value);
      });
      const serialized = qs.toString();
      if (serialized) query = `?${serialized}`;
    }
    return http.get<NozzleRecord[]>(`/nozzles${query}`);
  },
  summary: () => http.get<NozzleSummary>("/nozzles/summary"),
  create: (payload: CreateNozzlePayload) => http.post<NozzleRecord>("/nozzles", payload),
  update: (id: number, payload: Partial<CreateNozzlePayload> & { status?: string }) =>
    http.patch<NozzleRecord>(`/nozzles/${id}`, payload),
  remove: (id: number) => http.delete<void>(`/nozzles/${id}`),
  applyAction: (
    id: number,
    payload: {
      action: string;
      performedBy?: string;
      note?: string;
      scanOutDate?: string;
      issueDate?: string;
      requesterId?: string;
      requestName?: string;
      withdrawQty?: number;
      nozzleQrRaw?: string;
      nozzleModel?: string;
      nozzleLineNo?: string;
      nozzleNumber?: string;
      shankNumber?: string;
      adhesiveBatchNo?: string;
      reason?: string;
      balancedQty?: number;
    }
  ) => http.post<NozzleRecord>(`/nozzles/${id}/actions`, payload),

  getMasterOptions: (type?: "model" | "nozzle_name" | "part_no" | "reason") => {
    const q = type ? `?type=${type}` : "";
    return http.get<{ id: number; optionType: string; value: string; label: string; sortOrder: number }[]>(
      `/nozzles/master-options${q}`
    );
  },
  addMasterOption: (payload: { optionType: string; value: string; label?: string }) =>
    http.post(`/nozzles/master-options`, payload),
  removeMasterOption: (id: number) => http.delete(`/nozzles/master-options/${id}`),
};

export default nozzleApi;
