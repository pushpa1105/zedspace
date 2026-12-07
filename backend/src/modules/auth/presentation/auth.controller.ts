import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { z } from 'zod';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AppConfig, loadConfig } from '../../../config/index.js';
import { ApiProblem, ApiProblemResponses } from '../../../core/http/problem-details.js';
import { CurrentUser, Public, type AuthenticatedUser } from '../../../core/security/index.js';
import { toUserResponse } from '../../users/index.js';
import {
  AuthService,
  type AuthResult,
  type ClientContext,
  type TokenPair,
} from '../application/auth.service.js';
import { InvalidRefreshTokenError } from '../domain/auth.errors.js';
import {
  authResponseSchema,
  loginSchema,
  refreshSchema,
  sessionSchema,
  registerSchema,
  tokenPairSchema,
  type AuthResponse,
  type LoginRequest,
  type RefreshRequest,
  type RegisterRequest,
} from './auth.schemas.js';

/**
 * Stricter rate limits on credential endpoints to slow brute-force attacks. The limit is
 * read from THROTTLE_AUTH_LIMIT when the module loads (decorators run before DI exists).
 */
const CREDENTIALS_THROTTLE = { default: { limit: loadConfig().throttle.authLimit, ttl: 60_000 } };
/**
 * Refresh is not a guessing target (the token is a signed, rotated JWT) and a browser calls
 * it on every page load, so it gets room for normal use while still being bounded.
 */
const REFRESH_THROTTLE = { default: { limit: 60, ttl: 60_000 } };

@ApiTags('Auth')
@ApiProblemResponses()
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: AppConfig,
  ) {}

  @Public()
  @Throttle(CREDENTIALS_THROTTLE)
  @Post('register')
  @ApiOperation({ summary: 'Create an account and start a session' })
  @ApiCreatedResponse({ standardSchema: authResponseSchema })
  @ApiProblem(409, '`USER_EMAIL_TAKEN`: the email is already registered')
  async register(
    @Body({ schema: registerSchema }) body: RegisterRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const result = await this.auth.register(body, clientContext(req));
    this.setRefreshCookie(res, result.tokens.refreshToken);
    return present(result);
  }

  @Public()
  @Throttle(CREDENTIALS_THROTTLE)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Exchange credentials for tokens' })
  @ApiOkResponse({ standardSchema: authResponseSchema })
  @ApiProblem(401, '`INVALID_CREDENTIALS`: wrong email or password')
  @ApiProblem(403, '`ACCOUNT_SUSPENDED`: an administrator suspended the account')
  async login(
    @Body({ schema: loginSchema }) body: LoginRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const result = await this.auth.login(body.email, body.password, clientContext(req));
    this.setRefreshCookie(res, result.tokens.refreshToken);
    return present(result);
  }

  @Public()
  @Throttle(REFRESH_THROTTLE)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Rotate the refresh token and get a new access token',
    description:
      'Refresh tokens are single-use. Store the returned pair and discard the old one: ' +
      'presenting a token that was already rotated revokes every session of the user.',
  })
  @ApiOkResponse({ standardSchema: tokenPairSchema })
  @ApiProblem(
    401,
    '`INVALID_REFRESH_TOKEN`: invalid, expired, revoked or already used. Send the user to login.',
  )
  async refresh(
    @Body({ schema: refreshSchema }) body: RefreshRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<TokenPair> {
    // Browsers send the httpOnly cookie; API clients send the token in the body.
    const token = body.refreshToken ?? readCookie(req, REFRESH_COOKIE);
    if (!token) throw new InvalidRefreshTokenError();
    const tokens = await this.auth.refresh(token);
    this.setRefreshCookie(res, tokens.refreshToken);
    return tokens;
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Revoke the current session',
    description:
      'The refresh token stops working immediately. The access token stays valid until it expires.',
  })
  @ApiNoContentResponse()
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logout(user.sessionId);
    this.setRefreshCookie(res, '');
  }

  @Get('sessions')
  @ApiOperation({ summary: 'The devices the current user is signed in on, newest first' })
  @ApiOkResponse({ standardSchema: z.array(sessionSchema) })
  async sessions(@CurrentUser() user: AuthenticatedUser) {
    return (await this.auth.listSessions(user.id)).map(
      ({ id, userAgent, ipAddress, createdAt }) => ({
        id,
        userAgent,
        ipAddress,
        createdAt,
        current: id === user.sessionId,
      }),
    );
  }

  @Delete('sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Sign one of your devices out',
    description: 'Its access token stays valid until it expires (15 minutes by default).',
  })
  @ApiNoContentResponse()
  @ApiProblem(404, '`SESSION_NOT_FOUND`: no such session of yours')
  async revokeSession(
    @CurrentUser('id') userId: string,
    @Param('id', { schema: z.uuid() }) sessionId: string,
  ): Promise<void> {
    await this.auth.revokeSession(userId, sessionId);
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke every session of the current user (all devices)' })
  @ApiNoContentResponse()
  async logoutAll(@CurrentUser('id') userId: string): Promise<void> {
    await this.auth.logoutAll(userId);
  }

  /**
   * The refresh token also travels as an httpOnly cookie scoped to the auth routes, so
   * browser code never holds it. It is only ever exchanged for tokens returned in a
   * CORS-protected body, and every other route needs the Bearer header: a forged
   * cross-site request gains nothing. An empty value clears the cookie.
   */
  private setRefreshCookie(res: Response, token: string): void {
    const sameSite = this.config.auth.cookieSameSite;
    res.cookie(REFRESH_COOKIE, token, {
      httpOnly: true,
      secure: this.config.isProduction || sameSite === 'none',
      sameSite,
      path: '/' + this.config.http.apiPrefix + '/v1/auth',
      maxAge: token ? this.config.auth.refreshTtlSeconds * 1000 : 0,
    });
  }
}

const REFRESH_COOKIE = 'zed_rt';

function readCookie(req: Request, name: string): string | undefined {
  const match = req.headers.cookie?.split('; ').find((part) => part.startsWith(name + '='));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : undefined;
}

function clientContext(req: Request): ClientContext {
  return { userAgent: req.headers['user-agent'], ipAddress: req.ip };
}

function present(result: AuthResult): AuthResponse {
  return { user: toUserResponse(result.user), tokens: result.tokens };
}
