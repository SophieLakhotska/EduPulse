import { BadRequestException, NotFoundException } from '@nestjs/common';
import { createTestApp, resetDb, TestApp } from '../../test/helpers/test-app';
import {
  addMember,
  createAssignment,
  createGroup,
  createStudent,
  createSubmission,
  createTeacher,
} from '../../test/helpers/factories';
import { GradesService } from './grades.service';
import { ReportsService } from '../reports/reports.service';

describe('GradesService', () => {
  let ctx: TestApp;
  let service: GradesService;
  let reportsService: ReportsService;

  beforeAll(async () => {
    ctx = await createTestApp();
    service = ctx.app.get(GradesService);
    reportsService = ctx.app.get(ReportsService);
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
  });

  it('creates a new grade for a submission', async () => {
    const teacher = await createTeacher(ctx.prisma);
    const student = await createStudent(ctx.prisma);
    const group = await createGroup(ctx.prisma, teacher.id);
    await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
    const a = await createAssignment(ctx.prisma, group.id, teacher.id, {
      maxScore: 100,
    });
    const sub = await createSubmission(ctx.prisma, a.id, student.id);

    const result = await service.upsert(teacher.id, sub.id, {
      score: 85,
      feedback: 'Good work',
    });

    expect(result.score).toBe(85);
    expect(result.feedback).toBe('Good work');
    expect(result.gradedBy).toBe(teacher.id);
  });

  it('updates an existing grade (re-grade)', async () => {
    const teacher = await createTeacher(ctx.prisma);
    const student = await createStudent(ctx.prisma);
    const group = await createGroup(ctx.prisma, teacher.id);
    await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
    const a = await createAssignment(ctx.prisma, group.id, teacher.id);
    const sub = await createSubmission(ctx.prisma, a.id, student.id);

    await service.upsert(teacher.id, sub.id, { score: 50 });
    const updated = await service.upsert(teacher.id, sub.id, {
      score: 70,
      feedback: 'Better',
    });

    expect(updated.score).toBe(70);
    expect(updated.feedback).toBe('Better');
  });

  it('rejects score above max', async () => {
    const teacher = await createTeacher(ctx.prisma);
    const student = await createStudent(ctx.prisma);
    const group = await createGroup(ctx.prisma, teacher.id);
    await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
    const a = await createAssignment(ctx.prisma, group.id, teacher.id, {
      maxScore: 50,
    });
    const sub = await createSubmission(ctx.prisma, a.id, student.id);

    await expect(
      service.upsert(teacher.id, sub.id, { score: 100 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('invalidates group reports cache on grade change', async () => {
    const teacher = await createTeacher(ctx.prisma);
    const student = await createStudent(ctx.prisma);
    const group = await createGroup(ctx.prisma, teacher.id);
    await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
    const a = await createAssignment(ctx.prisma, group.id, teacher.id);
    const sub = await createSubmission(ctx.prisma, a.id, student.id);

    // Pre-existing report (cached)
    await reportsService.generateGroupReport(teacher.id, group.id);
    const before = await ctx.prisma.report.count({
      where: { groupId: group.id },
    });
    expect(before).toBe(1);

    await service.upsert(teacher.id, sub.id, { score: 90 });

    const after = await ctx.prisma.report.count({
      where: { groupId: group.id },
    });
    expect(after).toBe(0);
  });

  it('creates notification for student on grade', async () => {
    const teacher = await createTeacher(ctx.prisma);
    const student = await createStudent(ctx.prisma);
    const group = await createGroup(ctx.prisma, teacher.id);
    await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
    const a = await createAssignment(ctx.prisma, group.id, teacher.id);
    const sub = await createSubmission(ctx.prisma, a.id, student.id);

    await service.upsert(teacher.id, sub.id, { score: 75 });

    const notifications = await ctx.prisma.notification.findMany({
      where: { userId: student.id, type: 'GRADED' },
    });
    expect(notifications).toHaveLength(1);
    expect(notifications[0].payload).toMatchObject({
      score: 75,
      maxScore: 100,
    });
  });

  it('throws NotFound for missing submission', async () => {
    const teacher = await createTeacher(ctx.prisma);
    await expect(
      service.upsert(teacher.id, '00000000-0000-0000-0000-000000000000', {
        score: 10,
      }),
    ).rejects.toThrow(NotFoundException);
  });
});
