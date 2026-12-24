import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '@/database/prisma.service';
import { JwtPayload, SignedInUser } from '../interfaces/jwt-payload.interface';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: config.getOrThrow<string>('jwt.secret'),
      algorithms: ['HS256'],
    });
  }

  async validate({ sub, sid }: JwtPayload): Promise<SignedInUser> {
    const session = await this.prisma.session.findFirst({
      where: {
        id: sid,
        userId: sub,
        expiresAt: { gt: new Date() },
        user: { isActive: true, deletedAt: null },
      },
      select: { id: true, user: { select: { id: true, role: true } } },
    });
    if (!session) throw new UnauthorizedException('Please sign in again');
    return { ...session.user, sessionId: session.id };
  }
}
