import { IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class GradeDto {
  @IsNumber()
  @Min(0)
  score!: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  feedback?: string;
}
