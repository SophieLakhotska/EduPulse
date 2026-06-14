import { createTestApp, resetDb, TestApp } from '../../test/helpers/test-app';
import {
  addMember,
  createAssignment,
  createGroup,
  createStudent,
  createSubmission,
  createTeacher,
} from '../../test/helpers/factories';
import { AnalyticsService } from './analytics.service';

describe('AnalyticsService', () => {
  let ctx: TestApp;
  let service: AnalyticsService;

  beforeAll(async () => {
    ctx = await createTestApp();
    service = ctx.app.get(AnalyticsService);
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
  });

  describe('getGroupReportData', () => {
    it('counts only active student memberships', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const s1 = await createStudent(ctx.prisma);
      const s2 = await createStudent(ctx.prisma);
      const inactive = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, s1.id, 'STUDENT', true);
      await addMember(ctx.prisma, group.id, s2.id, 'STUDENT', true);
      await addMember(ctx.prisma, group.id, inactive.id, 'STUDENT', false);

      const report = await service.getGroupReportData(group.id);
      expect(report.studentCount).toBe(2);
    });

    it('normalizes scores to percentages', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const a = await createAssignment(ctx.prisma, group.id, teacher.id, {
        maxScore: 50,
      });
      await createSubmission(ctx.prisma, a.id, student.id, { score: 25 });

      const report = await service.getGroupReportData(group.id);
      expect(report.avgScorePct).toBe(50);
    });

    it('flags topics with avg < 60% as problem', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');

      const easy = await createAssignment(ctx.prisma, group.id, teacher.id, {
        topic: 'Easy',
        maxScore: 100,
      });
      const hard = await createAssignment(ctx.prisma, group.id, teacher.id, {
        topic: 'Hard',
        maxScore: 100,
      });
      await createSubmission(ctx.prisma, easy.id, student.id, { score: 90 });
      await createSubmission(ctx.prisma, hard.id, student.id, { score: 40 });

      const report = await service.getGroupReportData(group.id);
      const easyT = report.topics.find((t) => t.topic === 'Easy');
      const hardT = report.topics.find((t) => t.topic === 'Hard');
      expect(easyT!.isProblem).toBe(false);
      expect(hardT!.isProblem).toBe(true);
    });

    it('identifies lagging students (avg < 60%)', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const top = await createStudent(ctx.prisma, { fullName: 'Top' });
      const bottom = await createStudent(ctx.prisma, { fullName: 'Bottom' });
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, top.id, 'STUDENT');
      await addMember(ctx.prisma, group.id, bottom.id, 'STUDENT');
      const a = await createAssignment(ctx.prisma, group.id, teacher.id, {
        maxScore: 100,
      });
      await createSubmission(ctx.prisma, a.id, top.id, { score: 95 });
      await createSubmission(ctx.prisma, a.id, bottom.id, { score: 30 });

      const report = await service.getGroupReportData(group.id);
      const names = report.laggingStudents.map((s) => s.fullName);
      expect(names).toContain('Bottom');
      expect(names).not.toContain('Top');
    });

    it('identifies lagging students by missing > 30%', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const lazy = await createStudent(ctx.prisma, { fullName: 'Lazy' });
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, lazy.id, 'STUDENT');

      const a1 = await createAssignment(ctx.prisma, group.id, teacher.id);
      const a2 = await createAssignment(ctx.prisma, group.id, teacher.id);
      const a3 = await createAssignment(ctx.prisma, group.id, teacher.id);
      // Only submitted 1 of 3 (66% missing)
      await createSubmission(ctx.prisma, a1.id, lazy.id, { score: 90 });

      const report = await service.getGroupReportData(group.id);
      const lazyEntry = report.laggingStudents.find(
        (s) => s.fullName === 'Lazy',
      );
      expect(lazyEntry).toBeDefined();
      expect(lazyEntry!.missingPct).toBeGreaterThan(30);
    });

    it('excludes inactive-student submissions from analytics', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const left = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, left.id, 'STUDENT', false);
      const a = await createAssignment(ctx.prisma, group.id, teacher.id);
      await createSubmission(ctx.prisma, a.id, left.id, { score: 10 });

      const report = await service.getGroupReportData(group.id);
      expect(report.studentCount).toBe(0);
      // Either zero or considers 0 valid grades — not the 10
      expect(report.avgScorePct).toBe(0);
    });

    it('builds grade distribution buckets', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      for (let i = 0; i < 4; i++) {
        const s = await createStudent(ctx.prisma);
        await addMember(ctx.prisma, group.id, s.id, 'STUDENT');
        const a = await createAssignment(ctx.prisma, group.id, teacher.id, {
          maxScore: 100,
        });
        await createSubmission(ctx.prisma, a.id, s.id, {
          score: [40, 65, 80, 95][i],
        });
      }

      const report = await service.getGroupReportData(group.id);
      const dist = report.gradeDistribution;
      expect(dist).toHaveLength(4);
      expect(dist[0].count).toBe(1); // 40 in 0-59%
      expect(dist[1].count).toBe(1); // 65 in 60-74%
      expect(dist[2].count).toBe(1); // 80 in 75-89%
      expect(dist[3].count).toBe(1); // 95 in 90-100%
    });
  });

  describe('getStudentReportData', () => {
    it('aggregates topics with weak/strong tagging', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');

      const weak = await createAssignment(ctx.prisma, group.id, teacher.id, {
        topic: 'Weak',
      });
      const strong = await createAssignment(ctx.prisma, group.id, teacher.id, {
        topic: 'Strong',
      });
      await createSubmission(ctx.prisma, weak.id, student.id, { score: 40 });
      await createSubmission(ctx.prisma, strong.id, student.id, { score: 90 });

      const r = await service.getStudentReportData(student.id);
      expect(r.weakTopics.map((t) => t.topic)).toContain('Weak');
      expect(r.strongTopics.map((t) => t.topic)).toContain('Strong');
    });

    it('filters by groupId when provided', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const g1 = await createGroup(ctx.prisma, teacher.id);
      const g2 = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, g1.id, student.id, 'STUDENT');
      await addMember(ctx.prisma, g2.id, student.id, 'STUDENT');
      const a1 = await createAssignment(ctx.prisma, g1.id, teacher.id);
      const a2 = await createAssignment(ctx.prisma, g2.id, teacher.id);
      await createSubmission(ctx.prisma, a1.id, student.id, { score: 50 });
      await createSubmission(ctx.prisma, a2.id, student.id, { score: 80 });

      const all = await service.getStudentReportData(student.id);
      expect(all.submissionCount).toBe(2);

      const g1Only = await service.getStudentReportData(student.id, g1.id);
      expect(g1Only.submissionCount).toBe(1);
    });
  });
});
