import type { ApiErrorResponse, ApiSuccessResponse } from '@hms/shared';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export type FieldErrorMap = Record<string, string[]>;

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }

  getFieldErrors(): FieldErrorMap {
    if (!this.details || typeof this.details !== 'object' || Array.isArray(this.details)) {
      return {};
    }
    const result: FieldErrorMap = {};
    for (const [key, value] of Object.entries(this.details as Record<string, unknown>)) {
      if (Array.isArray(value)) {
        const msgs = value.filter((v): v is string => typeof v === 'string' && v.length > 0);
        if (msgs.length > 0) {
          result[key] = msgs;
        }
      }
    }
    return result;
  }

  getFieldError(field: string): string | undefined {
    return this.getFieldErrors()[field]?.[0];
  }

  getReadableMessage(): string {
    const fieldErrors = this.getFieldErrors();
    const entries = Object.entries(fieldErrors);
    if (entries.length === 0) {
      return this.message;
    }
    return entries
      .map(([field, msgs]) => {
        const label = field
          .replace(/([A-Z])/g, ' $1')
          .replace(/^./, (c) => c.toUpperCase())
          .trim();
        return `${label}: ${msgs[0]}`;
      })
      .join(' | ');
  }
}

let refreshPromise: Promise<boolean> | null = null;

async function attemptTokenRefresh(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    })
      .then((res) => res.ok)
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { skipAuthRefresh?: boolean } = {},
): Promise<T> {
  const { skipAuthRefresh, headers, ...rest } = options;

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  });

  if (response.status === 401 && !skipAuthRefresh && path !== '/auth/login' && path !== '/auth/refresh') {
    const refreshed = await attemptTokenRefresh();
    if (refreshed) {
      return apiFetch<T>(path, { ...options, skipAuthRefresh: true });
    }
  }

  const body = (await response.json().catch(() => null)) as
    | ApiSuccessResponse<T>
    | ApiErrorResponse
    | null;

  if (!response.ok || !body || !body.success) {
    const errorObj = body && !body.success ? body.error : null;
    throw new ApiClientError(
      response.status,
      errorObj?.code ?? 'REQUEST_FAILED',
      errorObj?.message ?? `Request failed with status ${response.status}`,
      errorObj?.details,
    );
  }

  return body.data;
}
