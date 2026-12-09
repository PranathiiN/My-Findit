export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "/api";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: Record<string, string[]>) {
    super(message);
  }
}

/** Fired when a previously authenticated request is rejected because the session expired. */
export const SESSION_EXPIRED_EVENT = "findit:session-expired";

type Options = Omit<RequestInit, "body"> & { body?: unknown; form?: FormData; silentAuth?: boolean };

export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const { body, form, silentAuth, headers, ...rest } = options;
  const init: RequestInit = { ...rest, credentials: "include", headers: { Accept: "application/json", ...(headers as Record<string, string>) } };
  if (form) init.body = form;
  else if (body !== undefined) {
    init.body = JSON.stringify(body);
    (init.headers as Record<string, string>)["Content-Type"] = "application/json";
  }
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, init);
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "Cannot reach the FindIt server. Check your connection and try again.");
  }
  if (response.status === 204) return undefined as T;
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = payload?.error ?? {};
    const err = new ApiError(response.status, error.code ?? "REQUEST_FAILED", error.message ?? "Request failed", error.details);
    if (response.status === 401 && !silentAuth && (err.code === "SESSION_EXPIRED" || err.code === "AUTHENTICATION_REQUIRED")) {
      window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
    }
    throw err;
  }
  return payload as T;
}

/** Build a multipart body: structured fields go in `data` as JSON, files under their field name. */
export function multipart(data: unknown, files: File[] = [], field = "images") {
  const form = new FormData();
  form.append("data", JSON.stringify(data));
  for (const f of files) form.append(field, f);
  return form;
}

export function toQuery(params: Record<string, unknown>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "" && v !== false) sp.set(k, String(v));
  const s = sp.toString();
  return s ? `?${s}` : "";
}

export const fileUrl = (id: string) => `${API_BASE_URL}/files/${id}`;

export function errorMessage(error: unknown, fallback = "Something went wrong") {
  return error instanceof ApiError ? error.message : error instanceof Error ? error.message : fallback;
}
