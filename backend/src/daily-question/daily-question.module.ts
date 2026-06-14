import { Module } from '@nestjs/common';
import { DailyQuestionService } from './daily-question.service';
import { DailyQuestionController } from './daily-question.controller';

@Module({
  providers: [DailyQuestionService],
  controllers: [DailyQuestionController],
})
export class DailyQuestionModule {}
