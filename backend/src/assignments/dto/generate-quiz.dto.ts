import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class GenerateQuizDto {
  @IsString()
  @MinLength(50)
  @MaxLength(3000)
  text!: string;

  // Group the quiz is being built for: its language drives the language of the
  // generated questions. Optional for backward compatibility — without it the
  // caller's UI language is used.
  @IsOptional()
  @IsString()
  groupId?: string;

  @IsInt()
  @Min(1)
  @Max(10)
  count!: number;

  @IsIn(['easy', 'medium', 'hard'])
  difficulty!: 'easy' | 'medium' | 'hard';
}
