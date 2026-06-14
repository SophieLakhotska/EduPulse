import { createTestApp, resetDb, TestApp } from '../../test/helpers/test-app';
import {
  addMember,
  createAssignment,
  createGroup,
  createStudent,
  createSubmission,
  createTeacher,
} from '../../test/helpers/factories';
import { DashboardService } from './dashboard.service';

describe('DashboardService', () => {
  let ctx: TestApp;
  let service: DashboardService;

  beforeAll(async () => {
    ctx = await createTestApp();
    service = ctx.app.get(DashboardService);
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
  });

  describe('student dashboard', () => {
    it('returns count of active groups', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const g1 = await createGroup(ctx.prisma, teacher.id);
      const g2 = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, g1.id, student.id, 'STUDENT', true);
      await addMember(ctx.prisma, g2.id, student.id, 'STUDENT', false);

      const d = await service.getForUser(student.id, 'STUDENT');
      expect(d.type).toBe('STUDENT');
      if (d.type !== 'STUDENT') throw new Error();
      expect(d.groupCount).toBe(1);
    });

    it('shows upcoming non-submitted assignments within 7 days', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');

      const soon = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
      const farFuture = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      const past = new Date(Date.now() - 24 * 60 * 60 * 1000);
      await createAssignment(ctx.prisma, group.id, teacher.id, {
        title: 'soon',
        dueDate: soon,
      });
      await createAssignment(ctx.prisma, group.id, teacher.id, {
        title: 'far',
        dueDate: farFuture,
      });
      await createAssignment(ctx.prisma, group.id, teacher.id, {
        title: 'past',
        dueDate: past,
      });

      const d = await service.getForUser(student.id, 'STUDENT');
      if (d.type !== 'STUDENT') throw new Error();
      const titles = d.upcoming.map((u) => u.title);
      expect(titles).toContain('soon');
      expect(titles).not.toContain('far');
      expect(titles).not.toContain('past');
    });

    it('excludes already-submitted from upcoming', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const a = await createAssignment(ctx.prisma, group.id, teacher.id, {
        title: 'done',
        dueDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      });
      await createSubmission(ctx.prisma, a.id, student.id);

      const d = await service.getForUser(student.id, 'STUDENT');
      if (d.type !== 'STUDENT') throw new Error();
      expect(d.upcoming.map((u) => u.title)).not.toContain('done');
    });

    it('includes recent grades', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const a = await createAssignment(ctx.prisma, group.id, teacher.id, {
        title: 'graded',
      });
      const sub = await createSubmission(ctx.prisma, a.id, student.id);
      await ctx.prisma.grade.create({
        data: { submissionId: sub.id, score: 85, gradedBy: teacher.id },
      });

      const d = await service.getForUser(student.id, 'STUDENT');
      if (d.type !== 'STUDENT') throw new Error();
      expect(d.recentGrades).toHaveLength(1);
      expect(d.recentGrades[0]).toMatchObject({
        score: 85,
        assignmentTitle: 'graded',
      });
    });
  });

  describe('teacher dashboard', () => {
    it('returns groups the teacher manages', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const other = await createTeacher(ctx.prisma);
      const own = await createGroup(ctx.prisma, teacher.id, { name: 'Own' });
      const adminOf = await createGroup(ctx.prisma, other.id, { name: 'Admin' });
      await addMember(ctx.prisma, adminOf.id, teacher.id, 'ADMIN');
      await createGroup(ctx.prisma, other.id, { name: 'NotMine' });

      const d = await service.getForUser(teacher.id, 'TEACHER');
      if (d.type !== 'TEACHER') throw new Error();
      const names = d.groups.map((g) => g.name);
      expect(names).toContain('Own');
      expect(names).toContain('Admin');
      expect(names).not.toContain('NotMine');
    });

    it('counts pending non-quiz submissions per assignment', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const s1 = await createStudent(ctx.prisma);
      const s2 = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, s1.id, 'STUDENT');
      await addMember(ctx.prisma, group.id, s2.id, 'STUDENT');

      const text = await createAssignment(ctx.prisma, group.id, teacher.id, {
        type: 'TEXT',
        title: 'Text A',
      });
      await createSubmission(ctx.prisma, text.id, s1.id);
      await createSubmission(ctx.prisma, text.id, s2.id);

      const d = await service.getForUser(teacher.id, 'TEACHER');
      if (d.type !== 'TEACHER') throw new Error();
      const pending = d.pendingReviews.find(
        (p) => p.assignmentId === text.id,
      );
      expect(pending).toBeDefined();
      expect(pending!.count).toBe(2);
    });
  });
});
