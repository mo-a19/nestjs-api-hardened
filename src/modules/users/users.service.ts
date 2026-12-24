import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from 'generated/prisma/client';
import {
  CursorPaginationResult,
  PaginationResult,
} from '@/common/interfaces/response.interface';
import { decodeCursor, encodeCursor } from '@/common/utils/cursor.util';
import { PrismaService } from '@/database/prisma.service';
import { UpdateUserDto } from './dto/update-user.dto';
import { toUserResponse, UserResponseDto } from './dto/users.response.dto';

const existing = { deletedAt: null };

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async getOne(id: string): Promise<UserResponseDto> {
    const user = await this.prisma.user.findFirst({
      where: { id, ...existing },
    });
    if (!user) throw new NotFoundException('User not found');
    return toUserResponse(user);
  }

  async getPage(
    page: number,
    limit: number,
  ): Promise<PaginationResult<UserResponseDto>> {
    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where: existing,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.user.count({ where: existing }),
    ]);
    return { items: users.map(toUserResponse), page, limit, total };
  }

  /** Pages that stay correct while people are added. Ordered by id. */
  async getCursorPage(
    cursor: string | undefined,
    prevCursor: string | undefined,
    limit: number,
  ): Promise<CursorPaginationResult<UserResponseDto>> {
    const back = !cursor && !!prevCursor;
    const id = cursor
      ? { gt: decodeCursor(cursor) }
      : prevCursor
        ? { lt: decodeCursor(prevCursor) }
        : undefined;

    // One more than asked, to know if there is another page
    const found = await this.prisma.user.findMany({
      where: { ...existing, id },
      orderBy: { id: back ? 'desc' : 'asc' },
      take: limit + 1,
    });
    const more = found.length > limit;
    const users = found.slice(0, limit);
    if (back) users.reverse();

    const first = users[0]?.id;
    const last = users[users.length - 1]?.id;
    return {
      items: users.map(toUserResponse),
      limit,
      nextCursor: last && (back || more) ? encodeCursor(last) : null,
      prevCursor:
        first && (back ? more : !!cursor) ? encodeCursor(first) : null,
    };
  }

  async update(id: string, dto: UpdateUserDto): Promise<UserResponseDto> {
    const { role, isActive } = dto;
    return this.changeSafely(id, { role, isActive });
  }

  /** The row stays, but the person cannot sign in and is in no list. */
  async remove(id: string): Promise<void> {
    await this.changeSafely(id, { deletedAt: new Date(), isActive: false });
  }

  /** Never leaves the system without an admin. */
  private async changeSafely(id: string, data: Prisma.UserUpdateInput) {
    return this.prisma.$transaction(async (tx) => {
      // Admin changes wait for each other, so two cannot remove the last two
      await tx.$queryRaw`SELECT id FROM users WHERE role = 'ADMIN' ORDER BY id FOR UPDATE`;

      const { count } = await tx.user.updateMany({
        where: { id, ...existing },
        data,
      });
      if (count === 0) throw new NotFoundException('User not found');

      const admins = await tx.user.count({
        where: { role: 'ADMIN', isActive: true, ...existing },
      });
      if (admins === 0) {
        throw new ConflictException('There must be at least one admin');
      }

      const user = await tx.user.findUniqueOrThrow({ where: { id } });
      if (!user.isActive)
        await tx.session.deleteMany({ where: { userId: id } });
      return toUserResponse(user);
    });
  }
}
