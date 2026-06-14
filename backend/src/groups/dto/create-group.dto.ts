import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Language } from '@prisma/client';

export class CreateGroupDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  // Content language of the group (drives LLM output language for group-bound
  // features). Set once at creation; there is intentionally no way to change it.
  @IsOptional()
  @IsEnum(Language)
  language?: Language;
}
