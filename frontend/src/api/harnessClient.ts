import { API_BASE_URL } from "../config/env";
import type {
  RunFileContentResponse,
  RunFilesResponse,
  SendMessageRequest,
  SendMessageResponse,
} from "../types/ide";

export class ApiError extends Error {
  readonly status?: number;
  readonly isNetworkError: boolean;

  constructor(message: string, options?: { status?: number; isNetworkError?: boolean }) {
    super(message);
    this.name = "ApiError";
    this.status = options?.status;
    this.isNetworkError = Boolean(options?.isNetworkError);
  }
}

function extractErrorDetail(payload: unknown, fallbackStatus: number, statusText: string): string {
  if (payload && typeof payload === "object" && "detail" in payload) {
    const detail = (payload as { detail: unknown }).detail;
    if (typeof detail === "string" && detail.trim().length > 0) {
      return detail;
    }
    if (Array.isArray(detail) && detail.length > 0) {
      const formatted = detail
        .map((item) => {
          if (item && typeof item === "object" && "msg" in item) {
            return String((item as { msg: unknown }).msg);
          }
          return JSON.stringify(item);
        })
        .join("; ");
      if (formatted) {
        return formatted;
      }
    }
  }
  return `Backend returned HTTP ${fallbackStatus}${statusText ? ` (${statusText})` : ""}.`;
}

function buildApiUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${API_BASE_URL}${normalizedPath}`;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<{ data: T; status: number }> {
  const endpoint = buildApiUrl(path);
  let response: Response;

  try {
    response = await fetch(endpoint, init);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Network request failed";
    const targetLabel = API_BASE_URL || "same-origin dev proxy";
    throw new ApiError(
      `Unable to reach backend via ${targetLabel} (${detail}). Ensure FastAPI is running on 127.0.0.1:8000.`,
      { isNetworkError: true },
    );
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    if (response.status >= 502 && payload === null) {
      throw new ApiError(
        `Backend unreachable via proxy (HTTP ${response.status}). Ensure FastAPI is running on 127.0.0.1:8000.`,
        { status: response.status, isNetworkError: true },
      );
    }
    const message = extractErrorDetail(payload, response.status, response.statusText);
    throw new ApiError(message, { status: response.status });
  }

  return { data: payload as T, status: response.status };
}

export async function checkBackendHealth(signal?: AbortSignal): Promise<boolean> {
  try {
    const response = await fetch(buildApiUrl("/openapi.json"), {
      method: "GET",
      signal,
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function sendMessage(
  request: SendMessageRequest,
  signal?: AbortSignal,
): Promise<SendMessageResponse> {
  const { data, status } = await requestJson<Partial<SendMessageResponse>>("/send_message", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ prompt: request.prompt }),
    signal,
  });

  if (
    !data ||
    typeof data !== "object" ||
    typeof data.run_id !== "string" ||
    typeof data.final_answer !== "string"
  ) {
    throw new ApiError("Unexpected response shape from POST /send_message.", { status });
  }

  return {
    run_id: data.run_id,
    final_answer: data.final_answer,
    files: Array.isArray(data.files) ? data.files : [],
    steps: typeof data.steps === "number" ? data.steps : 0,
  };
}

export async function listRunFiles(
  runId: string,
  signal?: AbortSignal,
): Promise<RunFilesResponse> {
  const { data, status } = await requestJson<Partial<RunFilesResponse>>(
    `/runs/${encodeURIComponent(runId)}/files`,
    { method: "GET", signal },
  );

  if (!data || typeof data !== "object" || !Array.isArray(data.files)) {
    throw new ApiError("Unexpected response shape from GET /runs/{run_id}/files.", { status });
  }

  return {
    run_id: typeof data.run_id === "string" ? data.run_id : runId,
    files: data.files.filter((item): item is string => typeof item === "string"),
  };
}

export async function readRunFile(
  runId: string,
  filePath: string,
  signal?: AbortSignal,
): Promise<RunFileContentResponse> {
  const encodedPath = filePath
    .split("/")
    .filter((segment) => segment.length > 0)
    .map(encodeURIComponent)
    .join("/");

  const { data, status } = await requestJson<Partial<RunFileContentResponse>>(
    `/runs/${encodeURIComponent(runId)}/files/${encodedPath}`,
    { method: "GET", signal },
  );

  if (
    !data ||
    typeof data !== "object" ||
    typeof data.path !== "string" ||
    typeof data.content !== "string"
  ) {
    throw new ApiError("Unexpected response shape from GET /runs/{run_id}/files/{file_path}.", {
      status,
    });
  }

  return {
    run_id: typeof data.run_id === "string" ? data.run_id : runId,
    path: data.path,
    content: data.content,
    content_type: typeof data.content_type === "string" ? data.content_type : "text/plain",
  };
}
