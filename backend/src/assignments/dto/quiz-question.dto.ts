import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsString,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { QuestionType } from '@prisma/client';

export class QuizOptionDto {
  @IsString()
  @MinLength(1)
  text!: string;

  @IsBoolean()
  isCorrect!: boolean;

  @IsInt()
  @Min(0)
  orderIdx!: number;
}

export class QuizQuestionDto {
  @IsString()
  @MinLength(1)
  text!: string;

  @IsEnum(QuestionType)
  questionType!: QuestionType;

  @IsInt()
  @Min(0)
  orderIdx!: number;

  @IsNumber()
  @Min(0)
  score!: number;

  @IsArray()
  @ArrayMinSize(2)
  @ValidateNested({ each: true })
  @Type(() => QuizOptionDto)
  options!: QuizOptionDto[];
}
