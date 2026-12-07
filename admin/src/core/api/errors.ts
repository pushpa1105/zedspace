import { AxiosError } from 'axios';
import { ZodError } from 'zod';

import { i18n } from '@/core/i18n/i18n';

/**
 * Every failure coming out of the API layer is normalized to an `ApiError`,
 * so UI code only ever deals with one error shape.
 */
export class ApiError extends Error {
  readonly status: number | null;
  readonly code: 'network' | 'http' | 'contract';
  /** The API's stable error code (RFC 9457 problem body), e.g. `CANNOT_MODIFY_SELF`. */
  readonly problem?: string;

  constructor(
    message: string,
    options: { status?: number | null; code: ApiError['code']; problem?: string },
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = options.status ?? null;
    this.code = options.code;
    this.problem = options.problem;
  }

  /** 4xx: the request was wrong; retrying won't help. */
  get isClientError() {
    return this.status !== null && this.status >= 400 && this.status < 500;
  }
}

/** The fields of the API's `application/problem+json` body this app reads. */
type Problem = { code?: string; detail?: string; errors?: { path?: string; message: string }[] };

export function toApiError(error: unknown, url?: string): ApiError {
  if (error instanceof ApiError) return error;

  if (error instanceof ZodError) {
    // The backend answered with a shape the frontend doesn't expect.
    return new ApiError(`Unexpected response from ${url ?? 'the server'}`, { code: 'contract' });
  }

  if (error instanceof AxiosError && error.response) {
    const problem = error.response.data as Problem | undefined;
    const invalid = problem?.errors?.[0];
    return new ApiError(
      (invalid ? `${invalid.path ?? ''} ${invalid.message}`.trim() : problem?.detail) ??
        error.message,
      { code: 'http', status: error.response.status, problem: problem?.code },
    );
  }

  return new ApiError(error instanceof Error ? error.message : 'Something went wrong', {
    code: 'network',
  });
}

/**
 * Human-readable message for any thrown value: the translation of the API's error code
 * when the app has one (`apiErrors` in the common namespace), else the server's own text.
 */
export function getErrorMessage(error: unknown): string {
  const apiError = toApiError(error);
  const key = apiError.code === 'network' ? 'NETWORK' : apiError.problem;
  return key ? i18n.t(`apiErrors.${key}`, { defaultValue: apiError.message }) : apiError.message;
}
