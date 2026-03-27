import { API_BASE_URL } from "./http";
import { getAuthToken } from "../utils/authStorage";

export type UploadResult = {
  fileName: string;
  fileType: string;
  filePath: string;
};

const parseErrorMessage = async (response: Response): Promise<string> => {
  const payload = await response.json().catch(() => ({}));
  return payload?.error || payload?.message || `Upload failed with status ${response.status}`;
};

const authHeaders = (): Record<string, string> => {
  const headers: Record<string, string> = {};
  const token = getAuthToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
};

export const uploadApi = {
  uploadFile: async (
    file: File,
    options?: { maxWidth?: number; maxHeight?: number }
  ): Promise<UploadResult> => {
    const formData = new FormData();
    formData.append("file", file);
    if (options?.maxWidth) formData.append("maxWidth", String(options.maxWidth));
    if (options?.maxHeight) formData.append("maxHeight", String(options.maxHeight));

    const response = await fetch(`${API_BASE_URL}/uploads`, {
      method: "POST",
      headers: authHeaders(),
      body: formData,
      credentials: "include",
    });

    if (!response.ok) {
      throw new Error(await parseErrorMessage(response));
    }

    return response.json();
  },
  uploadDataUrl: async (
    dataUrl: string,
    options?: { fileName?: string; fileType?: string; maxWidth?: number; maxHeight?: number }
  ): Promise<UploadResult> => {
    const response = await fetch(`${API_BASE_URL}/uploads`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders(),
      },
      body: JSON.stringify({
        dataUrl,
        fileName: options?.fileName,
        fileType: options?.fileType,
        maxWidth: options?.maxWidth,
        maxHeight: options?.maxHeight,
      }),
      credentials: "include",
    });

    if (!response.ok) {
      throw new Error(await parseErrorMessage(response));
    }

    return response.json();
  },
};

export default uploadApi;
