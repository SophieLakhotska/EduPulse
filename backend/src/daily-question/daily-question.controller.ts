import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { DailyQuestionService } from './daily-question.service';
import { AnswerDailyQuestionDto } from './dto/answer.dto';
import { RequestLanguage } from '../common/decorators/request-language';
import type { UiLang } from '../common/decorators/request-language';

@UseGuards(JwtAuthGuard)
@Controller('users/me/daily-question')
export class DailyQuestionController {
  constructor(private readonly service: DailyQuestionService) {}

  @Get()
  today(@CurrentUser('id') userId: string, @RequestLanguage() lang: UiLang) {
    return this.service.getOrGenerateToday(userId, lang);
  }

  @Post('answer')
  answer(
    @CurrentUser('id') userId: string,
    @Body() dto: AnswerDailyQuestionDto,
  ) {
    return this.service.answer(userId, dto.selectedOptionIdx);
  }

  @Post('regenerate')
  regenerate(
    @CurrentUser('id') userId: string,
    @RequestLanguage() lang: UiLang,
  ) {
    return this.service.regenerateToday(userId, lang);
  }

  @Get('history')
  history(@CurrentUser('id') userId: string) {
    return this.service.history(userId);
  }
}
