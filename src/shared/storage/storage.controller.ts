import {
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { PaginationDto } from '@/common/dto/pagination.dto';
import { StorageService } from './storage.service';

const MOST_FILES = 5;

@ApiTags('My files')
@ApiBearerAuth('JWT-auth')
@Controller('files')
export class StorageController {
  constructor(private readonly storage: StorageService) {}

  @Post()
  @ApiOperation({
    summary: `Upload 1 to ${MOST_FILES} files (JPEG, PNG, WebP, PDF)`,
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        files: { type: 'array', items: { type: 'string', format: 'binary' } },
      },
    },
  })
  @UseInterceptors(FilesInterceptor('files', MOST_FILES))
  upload(
    @CurrentUser('id') me: string,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    return this.storage.upload(me, files);
  }

  @Get()
  @ApiOperation({ summary: 'My files, newest first' })
  list(@CurrentUser('id') me: string, @Query() { page, limit }: PaginationDto) {
    return this.storage.list(me, page, limit);
  }

  @Get(':id/content')
  @ApiOperation({ summary: 'Download one of my files' })
  async content(
    @CurrentUser('id') me: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const { file, stream } = await this.storage.read(me, id);
    return new StreamableFile(stream, {
      type: file.mimetype,
      length: file.size,
      // Always a download, so a file never runs as a page of this website
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
    });
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete one of my files' })
  async remove(
    @CurrentUser('id') me: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.storage.remove(me, id);
    return { success: true };
  }
}
