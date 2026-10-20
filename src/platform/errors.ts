/** Domain error with a stable machine-readable code, mapped to an HTTP status by the error handler. */
export class AppError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const errors = {
  badRequest: (message: string, details?: unknown) => new AppError("BAD_REQUEST", 400, message, details),
  validation: (message: string, details?: unknown) => new AppError("VALIDATION_ERROR", 400, message, details),
  unauthorized: (message = "Sign in to continue") => new AppError("UNAUTHENTICATED", 401, message),
  forbidden: (message = "You do not have access to this resource") => new AppError("FORBIDDEN", 403, message),
  notFound: (what: string) => new AppError("NOT_FOUND", 404, `${what} not found`),
  conflict: (code: string, message: string, details?: unknown) => new AppError(code, 409, message, details),
  unprocessable: (code: string, message: string, details?: unknown) => new AppError(code, 422, message, details),
  walletRequired: () =>
    new AppError("WALLET_REQUIRED", 403, "Connect and verify an Allora wallet to perform this action"),
  onboardingRequired: () => new AppError("ONBOARDING_REQUIRED", 403, "Set your matching area and roles in Settings before using AI matching"),
  featureDisabled: (feature: string) => new AppError("FEATURE_DISABLED", 403, `${feature} is disabled in this deployment`),
  upstream: (service: string, message: string) => new AppError("UPSTREAM_UNAVAILABLE", 502, `${service}: ${message}`),
};
