import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface ReportData {
  groupId: string;
  groupName: string;
  studentCount: number;
  assignmentCount: number;
  avgScorePct: number;
  submissionRate: number;
  topics: Array<{
    topic: string;
    avgScorePct: number;
    isProblem: boolean;
    assignmentCount: number;
  }>;
  laggingStudents: Array<{
    studentId: string;
    fullName: string;
    avgScorePct: number;
    missingPct: number;
  }>;
  gradeDistribution: Array<{ bucket: string; count: number }>;
  assignmentStats: Array<{
    assignmentId: string;
    title: string;
    type: string;
    topic: string | null;
    avgScorePct: number;
    submissionCount: number;
    totalStudents: number;
  }>;
}

const PROBLEM_THRESHOLD_PCT = 60;
const LAGGING_AVG_THRESHOLD_PCT = 60;
const LAGGING_MISSING_THRESHOLD_PCT = 30;

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getGroupReportData(groupId: string): Promise<ReportData> {
    const group = await this.prisma.group.findUniqueOrThrow({
      where: { id: groupId },
    });

    const activeStudents = await this.prisma.groupMember.findMany({
      where: { groupId, isActive: true, roleInGroup: 'STUDENT' },
      include: { user: { select: { id: true, fullName: true } } },
    });
    const activeStudentIds = activeStudents.map((m) => m.userId);

    const assignments = await this.prisma.assignment.findMany({
      where: { groupId },
      include: {
        submissions: {
          where: { studentId: { in: activeStudentIds } },
          include: { grade: true },
        },
      },
    });

    let totalScorePct = 0;
    let totalGradedCount = 0;
    const assignmentStats: ReportData['assignmentStats'] = [];

    for (const a of assignments) {
      const graded = a.submissions.filter((s) => s.grade);
      const sumPct = graded.reduce(
        (acc, s) => acc + (s.grade!.score / a.maxScore) * 100,
        0,
      );
      const avgPct = graded.length > 0 ? sumPct / graded.length : 0;

      assignmentStats.push({
        assignmentId: a.id,
        title: a.title,
        type: a.type,
        topic: a.topic,
        avgScorePct: round2(avgPct),
        submissionCount: a.submissions.length,
        totalStudents: activeStudentIds.length,
      });

      totalScorePct += sumPct;
      totalGradedCount += graded.length;
    }

    const avgScorePct = totalGradedCount > 0 ? totalScorePct / totalGradedCount : 0;

    const totalPossibleSubmissions = assignments.length * activeStudentIds.length;
    const totalActualSubmissions = assignments.reduce(
      (acc, a) => acc + a.submissions.length,
      0,
    );
    const submissionRate = totalPossibleSubmissions > 0
      ? (totalActualSubmissions / totalPossibleSubmissions) * 100
      : 0;

    const topicMap = new Map<string, { sumPct: number; count: number; assignments: number }>();
    for (const a of assignmentStats) {
      const t = a.topic || 'No topic';
      const existing = topicMap.get(t) || { sumPct: 0, count: 0, assignments: 0 };
      existing.assignments++;
      if (a.submissionCount > 0) {
        existing.sumPct += a.avgScorePct;
        existing.count++;
      }
      topicMap.set(t, existing);
    }
    const topics = Array.from(topicMap.entries()).map(([topic, v]) => ({
      topic,
      avgScorePct: v.count > 0 ? round2(v.sumPct / v.count) : 0,
      isProblem: v.count > 0 && v.sumPct / v.count < PROBLEM_THRESHOLD_PCT,
      assignmentCount: v.assignments,
    }));

    const laggingStudents: ReportData['laggingStudents'] = [];
    for (const member of activeStudents) {
      const sid = member.userId;
      let sumPct = 0;
      let gradedCount = 0;
      let submittedCount = 0;

      for (const a of assignments) {
        const sub = a.submissions.find((s) => s.studentId === sid);
        if (sub) submittedCount++;
        if (sub?.grade) {
          sumPct += (sub.grade.score / a.maxScore) * 100;
          gradedCount++;
        }
      }

      const studentAvg = gradedCount > 0 ? sumPct / gradedCount : 0;
      const missingPct = assignments.length > 0
        ? ((assignments.length - submittedCount) / assignments.length) * 100
        : 0;

      const isLagging =
        (gradedCount > 0 && studentAvg < LAGGING_AVG_THRESHOLD_PCT) ||
        missingPct > LAGGING_MISSING_THRESHOLD_PCT;

      if (isLagging) {
        laggingStudents.push({
          studentId: sid,
          fullName: member.user.fullName,
          avgScorePct: round2(studentAvg),
          missingPct: round2(missingPct),
        });
      }
    }

    const buckets = [0, 60, 75, 90, 101];
    const bucketLabels = ['0-59%', '60-74%', '75-89%', '90-100%'];
    const gradeDistribution = bucketLabels.map((bucket) => ({ bucket, count: 0 }));

    for (const a of assignments) {
      for (const sub of a.submissions) {
        if (!sub.grade) continue;
        const pct = (sub.grade.score / a.maxScore) * 100;
        for (let i = 0; i < buckets.length - 1; i++) {
          if (pct >= buckets[i] && pct < buckets[i + 1]) {
            gradeDistribution[i].count++;
            break;
          }
        }
      }
    }

    return {
      groupId,
      groupName: group.name,
      studentCount: activeStudentIds.length,
      assignmentCount: assignments.length,
      avgScorePct: round2(avgScorePct),
      submissionRate: round2(submissionRate),
      topics,
      laggingStudents,
      gradeDistribution,
      assignmentStats,
    };
  }

  async getStudentReportData(studentId: string, groupId?: string) {
    const submissions = await this.prisma.submission.findMany({
      where: {
        studentId,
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
            group: { select: { name: true } },
          },
        },
        grade: true,
      },
    });

    const groupedByTopic = new Map<string, { sumPct: number; count: number }>();
    let totalSumPct = 0;
    let totalCount = 0;

    for (const s of submissions) {
      if (!s.grade) continue;
      const pct = (s.grade.score / s.assignment.maxScore) * 100;
      const topic = s.assignment.topic || 'No topic';
      const existing = groupedByTopic.get(topic) || { sumPct: 0, count: 0 };
      existing.sumPct += pct;
      existing.count++;
      groupedByTopic.set(topic, existing);

      totalSumPct += pct;
      totalCount++;
    }

    const topics = Array.from(groupedByTopic.entries()).map(([topic, v]) => ({
      topic,
      avgScorePct: round2(v.sumPct / v.count),
      isWeak: v.sumPct / v.count < PROBLEM_THRESHOLD_PCT,
      assignmentCount: v.count,
    }));

    return {
      studentId,
      groupId: groupId || null,
      submissionCount: submissions.length,
      gradedCount: totalCount,
      avgScorePct: totalCount > 0 ? round2(totalSumPct / totalCount) : 0,
      topics,
      weakTopics: topics.filter((t) => t.isWeak),
      strongTopics: topics.filter((t) => t.avgScorePct >= 80),
    };
  }
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}
