import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '@/common/decorators/roles.decorator';
import {
  CursorPaginationDto,
  PaginationDto,
} from '@/common/dto/pagination.dto';
import { UserRole } from 'generated/prisma/enums';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersService } from './users.service';

@ApiTags('Users (admins only)')
@ApiBearerAuth('JWT-auth')
@Roles(UserRole.ADMIN)
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'All users, newest first' })
  getPage(@Query() { page, limit }: PaginationDto) {
    return this.users.getPage(page, limit);
  }

  @Get('cursor')
  @ApiOperation({ summary: 'All users with next and previous cursors' })
  getCursorPage(@Query() { cursor, prevCursor, limit }: CursorPaginationDto) {
    return this.users.getCursorPage(cursor, prevCursor, limit);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One user' })
  getOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.getOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change the role, or block and unblock' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto) {
    return this.users.update(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Remove a user and sign them out everywhere' })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.users.remove(id);
    return { success: true };
  }
}
