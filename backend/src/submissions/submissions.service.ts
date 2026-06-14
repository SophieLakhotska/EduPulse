import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AssignmentType, QuestionType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { GroupsService } from '../groups/groups.service';
import { StorageService } from '../storage/storage.service';
import { SubmitTextDto } from './dto/submit-text.dto';
import { QuizAnswerDto, SubmitQuizDto } from './dto/submit-quiz.dto';

@Injectable()
export class SubmissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly groupsService: GroupsService,
    private readonly storage: StorageService,
  ) {}

  async submitText(userId: string, assignmentId: string, dto: SubmitTextDto) {
    const assignment = await this.requireStudentAccess(userId, assignmentId);
    if (assignment.type !== AssignmentType.TEXT) {
      throw new BadRequestException('Assignment is not a text type');
    }
    await this.ensureNoExisting(assignmentId, userId);

    return this.prisma.submission.create({
      data: {
        assignmentId,
        studentId: userId,
        contentText: dto.contentText,
        isLate: this.isLate(assignment.dueDate),
      },
    });
  }

  async submitFile(
    userId: string,
    assignmentId: string,
    file: Express.Multer.File,
  ) {
    const assignment = await this.requireStudentAccess(userId, assignmentId);
    if (assignment.type !== AssignmentType.FILE) {
      throw new BadRequestException('Assignment is not a file type');
    }
    await this.ensureNoExisting(assignmentId, userId);

    if (!file) throw new BadRequestException('File is required');

    const filePath = await this.storage.upload(file);
    return this.prisma.submission.create({
      data: {
        assignmentId,
        studentId: userId,
        filePath,
        isLate: this.isLate(assignment.dueDate),
      },
    });
  }

  async submitQuiz(userId: string, assignmentId: string, dto: SubmitQuizDto) {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: {
        questions: { include: { options: true } },
      },
    });
    if (!assignment) throw new NotFoundException('Assignment not found');
    if (assignment.type !== AssignmentType.QUIZ) {
      throw new BadRequestException('Assignment is not a quiz type');
    }

    const membership = await this.groupsService.requireActiveMembership(
      userId,
      assignment.groupId,
    );
    if (membership.roleInGroup !== 'STUDENT') {
      throw new ForbiddenException('Only students can submit');
    }

    await this.ensureNoExisting(assignmentId, userId);

    const score = this.calculateQuizScore(assignment.questions, dto.answers);
    const isLate = this.isLate(assignment.dueDate);

    return this.prisma.$transaction(async (tx) => {
      const submission = await tx.submission.create({
        data: {
          assignmentId,
          studentId: userId,
          isLate,
          answers: {
            create: dto.answers.map((a) => ({
              questionId: a.questionId,
              selectedOptionIds: a.selectedOptionIds,
            })),
          },
        },
      });

      await tx.grade.create({
        data: {
          submissionId: submission.id,
          score,
          gradedBy: userId,
          feedback: 'Automatic grade (quiz)',
        },
      });

      return tx.submission.findUniqueOrThrow({
        where: { id: submission.id },
        include: { grade: true, answers: true },
      });
    });
  }

  async getMySubmission(userId: string, assignmentId: string) {
    return this.prisma.submission.findUnique({
      where: { assignmentId_studentId: { assignmentId, studentId: userId } },
      include: { grade: true, answers: true },
    });
  }

  async listForAssignment(userId: string, assignmentId: string) {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
    });
    if (!assignment) throw new NotFoundException('Assignment not found');
    await this.groupsService.requireAdminOrOwner(userId, assignment.groupId);

    const submissions = await this.prisma.submission.findMany({
      where: { assignmentId },
      include: {
        student: { select: { id: true, fullName: true, email: true } },
        grade: true,
      },
      orderBy: { submittedAt: 'desc' },
    });

    return submissions;
  }

  async getById(userId: string, submissionId: string) {
    const submission = await this.prisma.submission.findUnique({
      where: { id: submissionId },
      include: {
        student: { select: { id: true, fullName: true, email: true } },
        assignment: true,
        grade: { include: { grader: { select: { id: true, fullName: true } } } },
        answers: true,
      },
    });
    if (!submission) throw new NotFoundException('Submission not found');

    const membership = await this.groupsService.requireActiveMembership(
      userId,
      submission.assignment.groupId,
    );

    if (
      membership.roleInGroup === 'STUDENT' &&
      submission.studentId !== userId
    ) {
      throw new ForbiddenException('Cannot view other students submissions');
    }

    return submission;
  }

  async listMyGrades(userId: string, groupId?: string) {
    return this.prisma.submission.findMany({
      where: {
        studentId: userId,
        ...(groupId ? { assignment: { groupId } } : {}),
      },
      include: {
        assignment: {
          select: {
            id: true,
            title: true,
            type: true,
            topic: true,
            maxScore: true,
            groupId: true,
            group: { select: { id: true, name: true } },
          },
        },
        grade: true,
      },
      orderBy: { submittedAt: 'desc' },
    });
  }

  private async requireStudentAccess(userId: string, assignmentId: string) {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
    });
    if (!assignment) throw new NotFoundException('Assignment not found');

    const membership = await this.groupsService.requireActiveMembership(
      userId,
      assignment.groupId,
    );
    if (membership.roleInGroup !== 'STUDENT') {
      throw new ForbiddenException('Only students can submit');
    }
    return assignment;
  }

  private async ensureNoExisting(assignmentId: string, studentId: string) {
    const existing = await this.prisma.submission.findUnique({
      where: { assignmentId_studentId: { assignmentId, studentId } },
    });
    if (existing) {
      throw new BadRequestException('Assignment already submitted');
    }
  }

  private isLate(dueDate: Date | null): boolean {
    return dueDate ? new Date() > dueDate : false;
  }

  private calculateQuizScore(
    questions: Array<{
      id: string;
      questionType: QuestionType;
      score: number;
      options: Array<{ id: string; isCorrect: boolean }>;
    }>,
    answers: QuizAnswerDto[],
  ): number {
    let total = 0;
    const answersByQuestion = new Map(
      answers.map((a) => [a.questionId, a.selectedOptionIds]),
    );

    for (const q of questions) {
      const selected = answersByQuestion.get(q.id) || [];
      const correctOptionIds = q.options
        .filter((o) => o.isCorrect)
        .map((o) => o.id);
      const wrongOptionIds = q.options
        .filter((o) => !o.isCorrect)
        .map((o) => o.id);

      if (q.questionType === 'SINGLE_CHOICE' || q.questionType === 'TRUE_FALSE') {
        if (
          selected.length === 1 &&
          correctOptionIds.includes(selected[0])
        ) {
          total += q.score;
        }
      } else {
        const correctSelected = selected.filter((s) =>
          correctOptionIds.includes(s),
        ).length;
        const wrongSelected = selected.filter((s) =>
          wrongOptionIds.includes(s),
        ).length;

        const totalCorrect = correctOptionIds.length;
        if (totalCorrect > 0) {
          const ratio = Math.max(
            0,
            (correctSelected - wrongSelected) / totalCorrect,
          );
          total += q.score * ratio;
        }
      }
    }

    return Math.round(total * 100) / 100;
  }
}
