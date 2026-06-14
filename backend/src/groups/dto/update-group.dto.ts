import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

// NOTE: `language` is intentionally omitted — a group's language is immutable
// after creation. The global ValidationPipe (whitelist + forbidNonWhitelisted)
// rejects any attempt to PATCH it with a 400.
export class UpdateGroupDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}
