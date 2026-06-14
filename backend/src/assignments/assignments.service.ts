import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AssignmentType, Language, QuestionType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { GroupsService } from '../groups/groups.service';
import { CreateAssignmentDto } from './dto/create-assignment.dto';
import { UpdateAssignmentDto } from './dto/update-assignment.dto';
import { QuizQuestionDto } from './dto/quiz-question.dto';
import { NotificationsService } from '../notifications/notifications.service';
import { LlmService } from '../llm/llm.service';
import { toPrismaLang, UiLang } from '../common/decorators/request-language';

@Injectable()
export class AssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly groupsService: GroupsService,
    private readonly notifications: NotificationsService,
    private readonly llm: LlmService,
  ) {}

  async generateQuizFromText(
    userId: string,
    text: string,
    count: number,
    difficulty: 'easy' | 'medium' | 'hard',
    groupId?: string,
    uiLang: UiLang = 'en',
  ): Promise<QuizQuestionDto[]> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.globalRole !== 'TEACHER') {
      throw new ForbiddenException('Only teachers can generate quizzes');
    }
    // Quiz content is read by the group's students -> use the group language;
    // when no group is supplied, fall back to the teacher's UI language.
    let lang: Language = toPrismaLang(uiLang);
    if (groupId) {
      await this.groupsService.requireAdminOrOwner(userId, groupId);
      const group = await this.prisma.group.findUniqueOrThrow({
        where: { id: groupId },
        select: { language: true },
      });
      lang = group.language;
    }
    const result = await this.llm.generateQuizFromText(
      text,
      count,
      difficulty,
      lang,
    );
    if (!result) {
      throw new BadRequestException(
        'AI could not generate the quiz. Try rephrasing the text or reducing the number of questions.',
      );
    }
    return result.questions.map((q, qi) => ({
      text: q.text,
      questionType: q.questionType as QuestionType,
      orderIdx: qi,
      score: q.score ?? 1,
      options: q.options.map((o, oi) => ({
        text: o.text,
        isCorrect: o.isCorrect,
        orderIdx: oi,
      })),
    }));
  }

  async create(userId: string, groupId: string, dto: CreateAssignmentDto) {
    await this.groupsService.requireAdminOrOwner(userId, groupId);

    if (dto.type === AssignmentType.QUIZ) {
      if (!dto.questions || dto.questions.length === 0) {
        throw new BadRequestException('Quiz must have at least one question');
      }
      this.validateQuizQuestions(dto.questions);
    } else if (dto.questions && dto.questions.length > 0) {
      throw new BadRequestException(
        'Questions are only allowed for QUIZ assignments',
      );
    }

    const assignment = await this.prisma.assignment.create({
      data: {
        groupId,
        type: dto.type,
        title: dto.title,
        description: dto.description,
        topic: dto.topic,
        maxScore: dto.maxScore,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        createdBy: userId,
        questions:
          dto.type === AssignmentType.QUIZ && dto.questions
            ? {
                create: dto.questions.map((q) => ({
                  text: q.text,
                  questionType: q.questionType,
                  orderIdx: q.orderIdx,
                  score: q.score,
                  options: {
                    create: q.options.map((o) => ({
                      text: o.text,
                      isCorrect: o.isCorrect,
                      orderIdx: o.orderIdx,
                    })),
                  },
                })),
              }
            : undefined,
      },
      include: this.fullInclude(),
    });

    const studentMemberships = await this.prisma.groupMember.findMany({
      where: { groupId, isActive: true, roleInGroup: 'STUDENT' },
      select: { userId: true },
    });
    const group = await this.prisma.group.findUniqueOrThrow({
      where: { id: groupId },
      select: { language: true },
    });
    const template =
      group.language === 'UK'
        ? `У групі опубліковано нове завдання «${assignment.title}».`
        : `New assignment "${assignment.title}" was published in the group.`;
    await this.notifications.notifyMany(
      studentMemberships.map((m) => m.userId),
      'NEW_ASSIGNMENT',
      {
        assignmentId: assignment.id,
        title: assignment.title,
        groupId,
      },
      template,
      group.language,
    );

    return assignment;
  }

  async listForGroup(userId: string, groupId: string) {
    await this.groupsService.requireActiveMembership(userId, groupId);

    return this.prisma.assignment.findMany({
      where: { groupId },
      include: {
        creator: { select: { id: true, fullName: true } },
        _count: { select: { submissions: true, questions: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getById(userId: string, assignmentId: string) {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: this.fullInclude(),
    });
    if (!assignment) throw new NotFoundException('Assignment not found');

    const membership = await this.groupsService.requireActiveMembership(
      userId,
      assignment.groupId,
    );

    const isStudent = membership.roleInGroup === 'STUDENT';
    const dueDate = assignment.dueDate;
    const deadlinePassed = dueDate ? dueDate <= new Date() : false;

    if (
      isStudent &&
      assignment.type === 'QUIZ' &&
      !deadlinePassed
    ) {
      return {
        ...assignment,
        questions: assignment.questions.map((q) => ({
          ...q,
          options: q.options.map(({ isCorrect, ...rest }) => rest),
        })),
      };
    }

    return assignment;
  }

  async update(userId: string, assignmentId: string, dto: UpdateAssignmentDto) {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
    });
    if (!assignment) throw new NotFoundException('Assignment not found');
    await this.groupsService.requireAdminOrOwner(userId, assignment.groupId);

    return this.prisma.assignment.update({
      where: { id: assignmentId },
      data: {
        ...dto,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
      },
    });
  }

  async remove(userId: string, assignmentId: string) {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
    });
    if (!assignment) throw new NotFoundException('Assignment not found');
    await this.groupsService.requireAdminOrOwner(userId, assignment.groupId);

    await this.prisma.assignment.delete({ where: { id: assignmentId } });
    return { success: true };
  }

  async replaceQuestions(
    userId: string,
    assignmentId: string,
    questions: QuizQuestionDto[],
  ) {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
    });
    if (!assignment) throw new NotFoundException('Assignment not found');
    if (assignment.type !== AssignmentType.QUIZ) {
      throw new BadRequestException('Not a quiz assignment');
    }
    await this.groupsService.requireAdminOrOwner(userId, assignment.groupId);

    this.validateQuizQuestions(questions);

    return this.prisma.$transaction(async (tx) => {
      await tx.quizQuestion.deleteMany({ where: { assignmentId } });
      await tx.assignment.update({
        where: { id: assignmentId },
        data: {
          questions: {
            create: questions.map((q) => ({
              text: q.text,
              questionType: q.questionType,
              orderIdx: q.orderIdx,
              score: q.score,
              options: {
                create: q.options.map((o) => ({
                  text: o.text,
                  isCorrect: o.isCorrect,
                  orderIdx: o.orderIdx,
                })),
              },
            })),
          },
        },
      });

      return tx.assignment.findUniqueOrThrow({
        where: { id: assignmentId },
        include: this.fullInclude(),
      });
    });
  }

  private validateQuizQuestions(questions: QuizQuestionDto[]) {
    for (const q of questions) {
      const correctCount = q.options.filter((o) => o.isCorrect).length;
      if (q.questionType === QuestionType.SINGLE_CHOICE && correctCount !== 1) {
        throw new BadRequestException(
          `Single choice question "${q.text}" must have exactly one correct option`,
        );
      }
      if (q.questionType === QuestionType.TRUE_FALSE && q.options.length !== 2) {
        throw new BadRequestException(
          `True/false question "${q.text}" must have exactly two options`,
        );
      }
      if (
        q.questionType === QuestionType.MULTIPLE_CHOICE &&
        correctCount < 1
      ) {
        throw new BadRequestException(
          `Multiple choice question "${q.text}" must have at least one correct option`,
        );
      }
    }
  }

  private fullInclude() {
    return {
      creator: { select: { id: true, fullName: true } },
      questions: {
        include: { options: { orderBy: { orderIdx: 'asc' as const } } },
        orderBy: { orderIdx: 'asc' as const },
      },
      _count: { select: { submissions: true, questions: true } },
    };
  }
}
