import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AssignmentsService } from './assignments.service';
import { CreateAssignmentDto } from './dto/create-assignment.dto';
import { UpdateAssignmentDto } from './dto/update-assignment.dto';
import { QuizQuestionDto } from './dto/quiz-question.dto';
import { GenerateQuizDto } from './dto/generate-quiz.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequestLanguage } from '../common/decorators/request-language';
import type { UiLang } from '../common/decorators/request-language';

@Controller()
export class AssignmentsController {
  constructor(private readonly assignmentsService: AssignmentsService) {}

  @Post('groups/:groupId/assignments')
  create(
    @CurrentUser('id') userId: string,
    @Param('groupId') groupId: string,
    @Body() dto: CreateAssignmentDto,
  ) {
    return this.assignmentsService.create(userId, groupId, dto);
  }

  @Get('groups/:groupId/assignments')
  listByGroup(
    @CurrentUser('id') userId: string,
    @Param('groupId') groupId: string,
  ) {
    return this.assignmentsService.listForGroup(userId, groupId);
  }

  @Get('assignments/:id')
  getById(
    @CurrentUser('id') userId: string,
    @Param('id') assignmentId: string,
  ) {
    return this.assignmentsService.getById(userId, assignmentId);
  }

  @Patch('assignments/:id')
  update(
    @CurrentUser('id') userId: string,
    @Param('id') assignmentId: string,
    @Body() dto: UpdateAssignmentDto,
  ) {
    return this.assignmentsService.update(userId, assignmentId, dto);
  }

  @Delete('assignments/:id')
  remove(
    @CurrentUser('id') userId: string,
    @Param('id') assignmentId: string,
  ) {
    return this.assignmentsService.remove(userId, assignmentId);
  }

  @Put('assignments/:id/questions')
  replaceQuestions(
    @CurrentUser('id') userId: string,
    @Param('id') assignmentId: string,
    @Body() body: { questions: QuizQuestionDto[] },
  ) {
    return this.assignmentsService.replaceQuestions(
      userId,
      assignmentId,
      body.questions,
    );
  }

  @Throttle({ medium: { ttl: 60_000, limit: 5 } })
  @Post('assignments/quiz-from-text')
  generateFromText(
    @CurrentUser('id') userId: string,
    @Body() dto: GenerateQuizDto,
    @RequestLanguage() lang: UiLang,
  ) {
    return this.assignmentsService.generateQuizFromText(
      userId,
      dto.text,
      dto.count,
      dto.difficulty,
      dto.groupId,
      lang,
    );
  }
}
