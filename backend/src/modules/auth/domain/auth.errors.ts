import { ForbiddenError, NotFoundError, UnauthorizedError } from '../../../shared/errors/index.js';

export class SessionNotFoundError extends NotFoundError {
  constructor() {
    super('Session not found', 'SESSION_NOT_FOUND');
  }
}

export class InvalidCredentialsError extends UnauthorizedError {
  constructor() {
    super('Invalid email or password', 'INVALID_CREDENTIALS');
  }
}

export class AccountSuspendedError extends ForbiddenError {
  constructor() {
    super('This account is suspended', 'ACCOUNT_SUSPENDED');
  }
}

export class InvalidAccessTokenError extends UnauthorizedError {
  constructor() {
    super('Access token is missing, invalid or expired', 'INVALID_ACCESS_TOKEN');
  }
}

export class InvalidRefreshTokenError extends UnauthorizedError {
  constructor() {
    super('Refresh token is invalid, expired or revoked', 'INVALID_REFRESH_TOKEN');
  }
}
