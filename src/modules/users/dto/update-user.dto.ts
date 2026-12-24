import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, ValidateIf } from 'class-validator';
import { UserRole } from 'generated/prisma/enums';

const given = (_: object, value: unknown) => value !== undefined;

export class UpdateUserDto {
  @ApiPropertyOptional({ enum: UserRole })
  @ValidateIf(given)
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiPropertyOptional()
  @ValidateIf(given)
  @IsBoolean()
  isActive?: boolean;
}
