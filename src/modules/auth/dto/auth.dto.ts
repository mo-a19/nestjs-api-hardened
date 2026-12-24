import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  registerDecorator,
} from 'class-validator';
import { UserResponseDto } from '../../users/dto/users.response.dto';

const clean = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const cleanLower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/** bcrypt ignores everything after 72 bytes, so a longer password is refused. */
function IsStrongPassword() {
  return (target: object, propertyName: string) => {
    MinLength(8)(target, propertyName);
    registerDecorator({
      name: 'isStrongPassword',
      target: target.constructor,
      propertyName,
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' &&
          Buffer.byteLength(value) <= 72 &&
          [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].every((r) => r.test(value)),
        defaultMessage: () =>
          `${propertyName} needs a small letter, a capital letter, a number and a symbol, and at most 72 characters`,
      },
    });
    IsString()(target, propertyName);
  };
}

export class LoginDto {
  @ApiProperty({ example: 'ann', description: 'Username or email' })
  @Transform(cleanLower)
  @IsString()
  @MaxLength(254)
  username: string;

  @ApiProperty({ example: 'Correct-horse-1' })
  @IsString()
  @MaxLength(200)
  password: string;
}

export class RegisterDto {
  @ApiProperty({ example: 'ann@example.com' })
  @Transform(cleanLower)
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({ example: 'Correct-horse-1' })
  @IsStrongPassword()
  password: string;

  @ApiProperty({ example: 'ann' })
  @Transform(cleanLower)
  @IsString()
  @Matches(/^[a-z0-9_-]{3,30}$/, {
    message:
      'username must be 3 to 30 letters, numbers, underscores or hyphens',
  })
  username: string;

  // Names from every alphabet: 李, Zoë, O'Neil
  @ApiProperty({ example: 'Ann' })
  @Transform(clean)
  @IsString()
  @Matches(/^[\p{L}\p{M}][\p{L}\p{M}\s.'’-]{0,79}$/u, {
    message: 'firstName can only contain letters, spaces and hyphens',
  })
  firstName: string;

  @ApiProperty({ example: 'Lee' })
  @Transform(clean)
  @IsString()
  @Matches(/^[\p{L}\p{M}][\p{L}\p{M}\s.'’-]{0,79}$/u, {
    message: 'lastName can only contain letters, spaces and hyphens',
  })
  lastName: string;
}

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @MaxLength(200)
  currentPassword: string;

  @ApiProperty()
  @IsStrongPassword()
  newPassword: string;
}

export class RefreshResponseDto {
  @ApiProperty()
  accessToken: string;
}

export class AuthResponseDto extends RefreshResponseDto {
  @ApiProperty({ type: UserResponseDto })
  user: UserResponseDto;
}
