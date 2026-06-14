import { IsString, MinLength } from 'class-validator';

export class SubmitTextDto {
  @IsString()
  @MinLength(1)
  contentText!: string;
}
