import { IsEmail, IsEnum, IsString, MinLength } from 'class-validator';
import { GlobalRole } from '@prisma/client';

export class RegisterDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsString()
  @MinLength(2)
  fullName!: string;

  @IsEnum(GlobalRole)
  globalRole!: GlobalRole;
}
