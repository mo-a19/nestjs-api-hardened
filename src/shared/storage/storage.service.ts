import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { StoredFile } from 'generated/prisma/client';
import { PaginationResult } from '@/common/interfaces/response.interface';
import { PrismaService } from '@/database/prisma.service';
import { detectFileType } from './file-type';
import {
  IStorageProvider,
  STORAGE_PROVIDER,
} from './interfaces/storage-provider.interface';

const toResponse = ({ id, name, mimetype, size, createdAt }: StoredFile) => ({
  id,
  name,
  mimetype,
  size,
  createdAt,
});
export type FileResponse = ReturnType<typeof toResponse>;

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);

  constructor(
    @Inject(STORAGE_PROVIDER) private readonly provider: IStorageProvider,
    private readonly prisma: PrismaService,
  ) {}

  /** Saves all files or none. */
  async upload(
    ownerId: string,
    files: Express.Multer.File[] | undefined,
  ): Promise<FileResponse[]> {
    if (!files?.length) throw new BadRequestException('Please choose a file');

    const rows = files.map((file) => {
      // Multer reads names as latin1, which breaks "Übung.pdf"
      const name = Buffer.from(file.originalname, 'latin1').toString('utf8');
      const type = detectFileType(file.buffer);
      if (!type) {
        throw new BadRequestException(
          `"${name}" is not a JPEG, PNG, WebP or PDF file`,
        );
      }
      return {
        data: file.buffer,
        row: {
          ownerId,
          key: `${ownerId}/${randomUUID()}.${type.ext}`,
          name: name.slice(0, 200),
          mimetype: type.mimetype,
          size: file.size,
        },
      };
    });

    try {
      for (const { data, row } of rows) {
        await this.provider.save(row.key, data, row.mimetype);
      }
      const saved = await this.prisma.storedFile.createManyAndReturn({
        data: rows.map(({ row }) => row),
      });
      return saved.map(toResponse);
    } catch (error) {
      for (const { row } of rows) await this.removeQuietly(row.key);
      throw error;
    }
  }

  async list(
    ownerId: string,
    page: number,
    limit: number,
  ): Promise<PaginationResult<FileResponse>> {
    const where = { ownerId };
    const [files, total] = await Promise.all([
      this.prisma.storedFile.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.storedFile.count({ where }),
    ]);
    return { items: files.map(toResponse), page, limit, total };
  }

  async read(ownerId: string, id: string) {
    const file = await this.own(ownerId, id);
    return { file, stream: await this.provider.read(file.key) };
  }

  async remove(ownerId: string, id: string): Promise<void> {
    const file = await this.own(ownerId, id);
    await this.prisma.storedFile.deleteMany({ where: { id: file.id } });
    await this.removeQuietly(file.key);
  }

  /** The files of other people do not exist for you. */
  private async own(ownerId: string, id: string) {
    const file = await this.prisma.storedFile.findFirst({
      where: { id, ownerId },
    });
    if (!file) throw new NotFoundException('File not found');
    return file;
  }

  private async removeQuietly(key: string) {
    try {
      await this.provider.remove(key);
    } catch (error) {
      this.logger.error(`Could not remove ${key}`, error);
    }
  }
}
