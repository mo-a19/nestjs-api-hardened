import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CookieOptions, Request, Response } from 'express';
import {
  REFRESH_COOKIE,
  REFRESH_COOKIE_PATH,
} from '@/common/constants/routes.constant';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Public } from '@/common/decorators/public.decorator';
import {
  toUserResponse,
  UserResponseDto,
} from '../users/dto/users.response.dto';
import { UsersService } from '../users/users.service';
import { AuthService, Tokens } from './auth.service';
import {
  AuthResponseDto,
  ChangePasswordDto,
  LoginDto,
  RefreshResponseDto,
  RegisterDto,
} from './dto/auth.dto';
import { SignedInUser } from './interfaces/jwt-payload.interface';

const FEW_TRIES = { default: { ttl: 60_000, limit: 5 } };

const cookieOptions = (): CookieOptions => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  path: REFRESH_COOKIE_PATH,
});

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly users: UsersService,
  ) {}

  @Public()
  @Throttle(FEW_TRIES)
  @Post('register')
  @ApiOperation({ summary: 'Make an account and sign in' })
  @ApiConflictResponse({ description: 'The email or username is taken' })
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const { user, ...tokens } = await this.auth.register(dto);
    return { user: toUserResponse(user), ...this.send(res, tokens) };
  }

  @Public()
  @Throttle(FEW_TRIES)
  @HttpCode(200)
  @Post('login')
  @ApiOperation({ summary: 'Sign in with a username or an email' })
  @ApiUnauthorizedResponse({ description: 'Wrong username or password' })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const { user, ...tokens } = await this.auth.login(dto);
    return { user: toUserResponse(user), ...this.send(res, tokens) };
  }

  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  @HttpCode(200)
  @Post('refresh')
  @ApiOperation({ summary: 'New access token. The old refresh token ends.' })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<RefreshResponseDto> {
    const token = this.refreshCookie(req);
    if (!token) throw new UnauthorizedException('Please sign in again');
    return this.send(res, await this.auth.refresh(token));
  }

  // Public, because people also sign out after the access token has ended
  @Public()
  @HttpCode(200)
  @Post('logout')
  @ApiOperation({ summary: 'Sign out on this device' })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(this.refreshCookie(req));
    res.clearCookie(REFRESH_COOKIE, cookieOptions());
    return { success: true };
  }

  @Throttle(FEW_TRIES)
  @HttpCode(200)
  @Post('change-password')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'New password. Signs out all other devices.' })
  async changePassword(
    @CurrentUser() me: SignedInUser,
    @Body() dto: ChangePasswordDto,
  ) {
    await this.auth.changePassword(me, dto);
    return { success: true };
  }

  @Get('me')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'My account' })
  me(@CurrentUser() me: SignedInUser): Promise<UserResponseDto> {
    return this.users.getOne(me.id);
  }

  private refreshCookie(req: Request): string | undefined {
    const value: unknown = (req.cookies as Record<string, unknown>)?.[
      REFRESH_COOKIE
    ];
    return typeof value === 'string' ? value : undefined;
  }

  private send(res: Response, tokens: Tokens): RefreshResponseDto {
    res.cookie(REFRESH_COOKIE, tokens.refreshToken, {
      ...cookieOptions(),
      expires: tokens.refreshExpiresAt,
    });
    return { accessToken: tokens.accessToken };
  }
}
