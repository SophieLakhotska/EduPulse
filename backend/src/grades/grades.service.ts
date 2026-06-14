import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { GroupsService } from '../groups/groups.service';
import { GradeDto } from './dto/grade.dto';

import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class GradesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly groupsService: GroupsService,
    private readonly notifications: NotificationsService,
  ) {}

  async upsert(userId: string, submissionId: string, dto: GradeDto) {
    const submission = await this.prisma.submission.findUnique({
      where: { id: submissionId },
      include: {
        assignment: {
          include: { group: { select: { language: true } } },
        },
      },
    });
    if (!submission) throw new NotFoundException('Submission not found');
    await this.groupsService.requireAdminOrOwner(
      userId,
      submission.assignment.groupId,
    );

    if (dto.score > submission.assignment.maxScore) {
      throw new BadRequestException(
        `Score exceeds maximum (${submission.assignment.maxScore})`,
      );
    }

    const grade = await this.prisma.grade.upsert({
      where: { submissionId },
      create: {
        submissionId,
        score: dto.score,
        feedback: dto.feedback,
        gradedBy: userId,
      },
      update: {
        score: dto.score,
        feedback: dto.feedback,
        gradedBy: userId,
      },
      include: { grader: { select: { id: true, fullName: true } } },
    });

    await this.prisma.report.deleteMany({
      where: { groupId: submission.assignment.groupId },
    });

    const lang = submission.assignment.group.language;
    const template =
      lang === 'UK'
        ? `Здачу «${submission.assignment.title}» оцінено: ${dto.score} з ${submission.assignment.maxScore}.`
        : `Submission "${submission.assignment.title}" was graded: ${dto.score} out of ${submission.assignment.maxScore}.`;
    await this.notifications.create(
      submission.studentId,
      'GRADED',
      {
        submissionId: submission.id,
        assignmentId: submission.assignmentId,
        assignmentTitle: submission.assignment.title,
        score: dto.score,
        maxScore: submission.assignment.maxScore,
      },
      template,
      lang,
    );

    return grade;
  }
}
