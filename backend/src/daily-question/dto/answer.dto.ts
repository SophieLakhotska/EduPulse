import { IsInt, Max, Min } from 'class-validator';

export class AnswerDailyQuestionDto {
  @IsInt()
  @Min(0)
  @Max(3)
  selectedOptionIdx!: number;
}
