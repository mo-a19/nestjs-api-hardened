import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { Prisma, User } from 'generated/prisma/client';
import { PrismaService } from '@/database/prisma.service';
import { ChangePasswordDto, LoginDto, RegisterDto } from './dto/auth.dto';
import { SignedInUser } from './interfaces/jwt-payload.interface';

const ROUNDS = 12;
const DAY = 24 * 60 * 60 * 1000;
/** Two tabs can refresh at the same moment. That is not a stolen token. */
const SAME_MOMENT = 10_000;
// Checked when the account does not exist, so both answers take the same time
const NO_ACCOUNT = bcrypt.hash(randomUUID(), ROUNDS);

const sha256 = (text: string) =>
  createHash('sha256').update(text).digest('hex');

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async register(dto: RegisterDto): Promise<Tokens & { user: User }> {
    const { email, username, firstName, lastName } = dto;
    const password = await bcrypt.hash(dto.password, ROUNDS);
    try {
      const user = await this.prisma.user.create({
        data: { email, username, firstName, lastName, password },
      });
      return { user, ...(await this.startSession(user.id)) };
    } catch (error) {
      // The database decides, so two people cannot take one name together
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'This email or username is already registered',
        );
      }
      throw error;
    }
  }

  async login(dto: LoginDto): Promise<Tokens & { user: User }> {
    // A username cannot contain "@", so the two never mix
    const user = await this.prisma.user.findFirst({
      where: dto.username.includes('@')
        ? { email: dto.username }
        : { username: dto.username },
    });
    const right = await bcrypt.compare(
      dto.password,
      user?.password ?? (await NO_ACCOUNT),
    );
    if (!user || !right || !user.isActive || user.deletedAt) {
      throw new UnauthorizedException('Wrong username or password');
    }
    return { user, ...(await this.startSession(user.id)) };
  }

  /** Every refresh token works once. */
  async refresh(token: string): Promise<Tokens> {
    const invalid = new UnauthorizedException('Please sign in again');
    const [id, secret] = token.split('.');
    if (!id || !secret) throw invalid;

    const session = await this.prisma.session.findFirst({
      where: { id, user: { isActive: true, deletedAt: null } },
    });
    if (!session || session.expiresAt < new Date()) throw invalid;

    const hash = sha256(secret);
    if (hash !== session.tokenHash) {
      // An old token came back: somebody has a copy, so end the session
      if (
        hash === session.previousHash &&
        Date.now() - session.rotatedAt.getTime() > SAME_MOMENT
      ) {
        await this.prisma.session.deleteMany({ where: { id } });
      }
      throw invalid;
    }

    const next = this.newRefreshToken(id);
    const { count } = await this.prisma.session.updateMany({
      where: { id, tokenHash: hash },
      data: {
        tokenHash: next.hash,
        previousHash: hash,
        rotatedAt: new Date(),
        expiresAt: next.expiresAt,
      },
    });
    if (count === 0) throw invalid;
    return this.tokens(session.userId, id, next);
  }

  async logout(token: string | undefined): Promise<void> {
    const [id, secret] = token?.split('.') ?? [];
    if (!id || !secret) return;
    await this.prisma.session.deleteMany({
      where: { id, tokenHash: sha256(secret) },
    });
  }

  /** Signs out every other device. */
  async changePassword(me: SignedInUser, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: me.id },
    });
    if (!(await bcrypt.compare(dto.currentPassword, user.password))) {
      throw new BadRequestException('The current password is wrong');
    }
    const password = await bcrypt.hash(dto.newPassword, ROUNDS);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: me.id }, data: { password } }),
      this.prisma.session.deleteMany({
        where: { userId: me.id, id: { not: me.sessionId } },
      }),
    ]);
  }

  private async startSession(userId: string): Promise<Tokens> {
    const id = randomUUID();
    const token = this.newRefreshToken(id);
    await this.prisma.session.deleteMany({
      where: { userId, expiresAt: { lt: new Date() } },
    });
    await this.prisma.session.create({
      data: {
        id,
        userId,
        tokenHash: token.hash,
        expiresAt: token.expiresAt,
      },
    });
    return this.tokens(userId, id, token);
  }

  private newRefreshToken(sessionId: string) {
    const secret = randomBytes(32).toString('base64url');
    const days = this.config.getOrThrow<number>('jwt.refreshDays');
    return {
      value: `${sessionId}.${secret}`,
      hash: sha256(secret),
      expiresAt: new Date(Date.now() + days * DAY),
    };
  }

  private tokens(
    userId: string,
    sid: string,
    refresh: { value: string; expiresAt: Date },
  ): Tokens {
    return {
      accessToken: this.jwt.sign({ sub: userId, sid }),
      refreshToken: refresh.value,
      refreshExpiresAt: refresh.expiresAt,
    };
  }
}
