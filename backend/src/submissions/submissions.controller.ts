import {
  Body,
  Controller,
  Get,
  Param,
  ParseFilePipe,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { SubmissionsService } from './submissions.service';
import { GradesService } from '../grades/grades.service';
import { SubmitTextDto } from './dto/submit-text.dto';
import { SubmitQuizDto } from './dto/submit-quiz.dto';
import { GradeDto } from '../grades/dto/grade.dto';
import { StorageService } from '../storage/storage.service';
import { PrismaService } from '../prisma/prisma.service';
import { GroupsService } from '../groups/groups.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import {
  MAX_SUBMISSION_FILE_SIZE,
  SubmissionFileValidator,
} from './file-validation';

@Controller()
export class SubmissionsController {
  constructor(
    private readonly submissionsService: SubmissionsService,
    private readonly gradesService: GradesService,
    private readonly storage: StorageService,
    private readonly prisma: PrismaService,
    private readonly groupsService: GroupsService,
  ) {}

  @Post('assignments/:id/submissions/text')
  submitText(
    @CurrentUser('id') userId: string,
    @Param('id') assignmentId: string,
    @Body() dto: SubmitTextDto,
  ) {
    return this.submissionsService.submitText(userId, assignmentId, dto);
  }

  @Post('assignments/:id/submissions/file')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_SUBMISSION_FILE_SIZE } }),
  )
  submitFile(
    @CurrentUser('id') userId: string,
    @Param('id') assignmentId: string,
    @UploadedFile(
      new ParseFilePipe({ validators: [new SubmissionFileValidator()] }),
    )
    file: Express.Multer.File,
  ) {
    return this.submissionsService.submitFile(userId, assignmentId, file);
  }

  @Post('assignments/:id/submissions/quiz')
  submitQuiz(
    @CurrentUser('id') userId: string,
    @Param('id') assignmentId: string,
    @Body() dto: SubmitQuizDto,
  ) {
    return this.submissionsService.submitQuiz(userId, assignmentId, dto);
  }

  @Get('assignments/:id/submissions/my')
  getMySubmission(
    @CurrentUser('id') userId: string,
    @Param('id') assignmentId: string,
  ) {
    return this.submissionsService.getMySubmission(userId, assignmentId);
  }

  @Get('assignments/:id/submissions')
  listForAssignment(
    @CurrentUser('id') userId: string,
    @Param('id') assignmentId: string,
  ) {
    return this.submissionsService.listForAssignment(userId, assignmentId);
  }

  @Get('submissions/:id')
  getById(
    @CurrentUser('id') userId: string,
    @Param('id') submissionId: string,
  ) {
    return this.submissionsService.getById(userId, submissionId);
  }

  @Post('submissions/:id/grade')
  grade(
    @CurrentUser('id') userId: string,
    @Param('id') submissionId: string,
    @Body() dto: GradeDto,
  ) {
    return this.gradesService.upsert(userId, submissionId, dto);
  }

  @Get('submissions/:id/file')
  async download(
    @CurrentUser('id') userId: string,
    @Param('id') submissionId: string,
    @Res() res: Response,
  ) {
    const submission = await this.prisma.submission.findUnique({
      where: { id: submissionId },
      include: { assignment: true },
    });
    if (!submission || !submission.filePath) {
      res.status(404).json({ message: 'File not found' });
      return;
    }
    const membership = await this.groupsService.requireActiveMembership(
      userId,
      submission.assignment.groupId,
    );
    if (
      membership.roleInGroup === 'STUDENT' &&
      submission.studentId !== userId
    ) {
      res.status(403).json({ message: 'Forbidden' });
      return;
    }

    const stream = await this.storage.getDownloadStream(submission.filePath);
    const stat = await this.storage.getStat(submission.filePath);
    res.setHeader('Content-Type', stat.metaData['content-type'] || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${submission.filePath.split('/').pop()}"`,
    );
    stream.pipe(res);
  }

  @Get('students/me/grades')
  listMyGrades(
    @CurrentUser('id') userId: string,
    @Query('groupId') groupId?: string,
  ) {
    return this.submissionsService.listMyGrades(userId, groupId);
  }
}
