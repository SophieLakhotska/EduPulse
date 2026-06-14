import { Injectable } from '@nestjs/common';
import { GlobalRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const UPCOMING_DAYS = 7;

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getForUser(userId: string, globalRole: GlobalRole) {
    if (globalRole === 'STUDENT') {
      return this.getStudentDashboard(userId);
    }
    return this.getTeacherDashboard(userId);
  }

  private async getStudentDashboard(userId: string) {
    const now = new Date();
    const horizon = new Date(now.getTime() + UPCOMING_DAYS * 24 * 60 * 60 * 1000);

    const memberships = await this.prisma.groupMember.findMany({
      where: {
        userId,
        isActive: true,
        roleInGroup: 'STUDENT',
        group: { isArchived: false },
      },
      select: { groupId: true },
    });
    const groupIds = memberships.map((m) => m.groupId);

    const submittedSet = await this.prisma.submission.findMany({
      where: { studentId: userId, assignment: { groupId: { in: groupIds } } },
      select: { assignmentId: true },
    });
    const submittedIds = new Set(submittedSet.map((s) => s.assignmentId));

    const upcoming = await this.prisma.assignment.findMany({
      where: {
        groupId: { in: groupIds },
        dueDate: { gte: now, lte: horizon },
        id: { notIn: Array.from(submittedIds) },
      },
      include: {
        group: { select: { id: true, name: true } },
      },
      orderBy: { dueDate: 'asc' },
      take: 10,
    });

    const recentGrades = await this.prisma.grade.findMany({
      where: {
        submission: {
          studentId: userId,
        },
      },
      include: {
        submission: {
          include: {
            assignment: {
              select: {
                id: true,
                title: true,
                maxScore: true,
                group: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
      orderBy: { gradedAt: 'desc' },
      take: 5,
    });

    return {
      type: 'STUDENT' as const,
      groupCount: groupIds.length,
      upcoming: upcoming.map((a) => ({
        id: a.id,
        title: a.title,
        dueDate: a.dueDate,
        groupName: a.group.name,
        groupId: a.groupId,
      })),
      recentGrades: recentGrades.map((g) => ({
        id: g.id,
        score: g.score,
        maxScore: g.submission.assignment.maxScore,
        assignmentId: g.submission.assignmentId,
        assignmentTitle: g.submission.assignment.title,
        groupName: g.submission.assignment.group.name,
        gradedAt: g.gradedAt,
      })),
    };
  }

  private async getTeacherDashboard(userId: string) {
    const memberships = await this.prisma.groupMember.findMany({
      where: {
        userId,
        isActive: true,
        roleInGroup: { in: ['ADMIN', 'OWNER'] },
        group: { isArchived: false },
      },
      include: { group: { select: { id: true, name: true } } },
    });

    const groupIds = memberships.map((m) => m.groupId);

    const pendingByAssignment = await this.prisma.submission.findMany({
      where: {
        grade: null,
        assignment: { type: { not: 'QUIZ' }, groupId: { in: groupIds } },
      },
      include: {
        assignment: {
          select: {
            id: true,
            title: true,
            type: true,
            group: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { submittedAt: 'desc' },
      take: 20,
    });

    const pendingMap = new Map<string, {
      assignmentId: string;
      title: string;
      groupName: string;
      groupId: string;
      count: number;
    }>();
    for (const s of pendingByAssignment) {
      const key = s.assignmentId;
      const existing = pendingMap.get(key);
      if (existing) {
        existing.count++;
      } else {
        pendingMap.set(key, {
          assignmentId: s.assignmentId,
          title: s.assignment.title,
          groupName: s.assignment.group.name,
          groupId: s.assignment.group.id,
          count: 1,
        });
      }
    }

    return {
      type: 'TEACHER' as const,
      groups: memberships.map((m) => ({
        id: m.groupId,
        name: m.group.name,
        role: m.roleInGroup,
      })),
      pendingReviews: Array.from(pendingMap.values()),
    };
  }
}
