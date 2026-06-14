import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { createTestApp, resetDb, TestApp } from '../../test/helpers/test-app';
import {
  addMember,
  createGroup,
  createStudent,
  createTeacher,
} from '../../test/helpers/factories';
import { ReportsService } from './reports.service';

describe('ReportsService', () => {
  let ctx: TestApp;
  let service: ReportsService;

  beforeAll(async () => {
    ctx = await createTestApp();
    service = ctx.app.get(ReportsService);
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.llm.generateGroupReport.mockClear();
    ctx.llm.generateStudentReport.mockClear();
  });

  describe('generateGroupReport', () => {
    it('returns combined report with LLM response', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);

      const result = await service.generateGroupReport(teacher.id, group.id);
      expect(result.reportData).toBeDefined();
      expect(result.llmResponse).toMatchObject({
        summary: expect.any(String),
        problems: expect.any(Array),
        recommendations: expect.any(Array),
      });
      expect(ctx.llm.generateGroupReport).toHaveBeenCalled();
    });

    it('persists report row', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);

      await service.generateGroupReport(teacher.id, group.id);
      const reports = await ctx.prisma.report.findMany({
        where: { groupId: group.id },
      });
      expect(reports).toHaveLength(1);
    });

    it('returns cached report on identical input', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);

      await service.generateGroupReport(teacher.id, group.id);
      const second = await service.generateGroupReport(teacher.id, group.id);
      expect((second as any).cacheHit).toBe(true);
      expect(ctx.llm.generateGroupReport).toHaveBeenCalledTimes(1);
    });

    it('handles LLM null (fallback)', async () => {
      ctx.llm.generateGroupReport.mockResolvedValueOnce(null as any);
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);

      const result = await service.generateGroupReport(teacher.id, group.id);
      expect(result.reportData).toBeDefined();
      expect(result.llmResponse).toBeNull();
    });

    it('forbids students from generating group reports', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');

      await expect(
        service.generateGroupReport(student.id, group.id),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('generateStudentReport', () => {
    it('generates personal report', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');

      const result = await service.generateStudentReport(student.id, group.id);
      expect(result.reportData.studentId).toBe(student.id);
      expect(result.llmResponse).toBeDefined();
    });

    it('requires membership when groupId provided', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);

      await expect(
        service.generateStudentReport(student.id, group.id),
      ).rejects.toThrow(ForbiddenException);
    });

    it('works without groupId (across all groups)', async () => {
      const student = await createStudent(ctx.prisma);
      const result = await service.generateStudentReport(student.id);
      expect(result.reportData.groupId).toBeNull();
    });
  });

  describe('language routing', () => {
    it('group report always uses the group language', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id, {
        language: 'UK',
      });

      await service.generateGroupReport(teacher.id, group.id);
      expect(ctx.llm.generateGroupReport).toHaveBeenCalledWith(
        expect.anything(),
        'UK',
      );
    });

    it('group-scoped student report uses the group language, not the UI one', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id, {
        language: 'UK',
      });
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');

      await service.generateStudentReport(student.id, group.id, 'en');
      expect(ctx.llm.generateStudentReport).toHaveBeenCalledWith(
        expect.anything(),
        'UK',
      );
    });

    it('cross-group student report follows the UI language', async () => {
      const student = await createStudent(ctx.prisma);

      await service.generateStudentReport(student.id, undefined, 'uk');
      expect(ctx.llm.generateStudentReport).toHaveBeenCalledWith(
        expect.anything(),
        'UK',
      );

      await service.generateStudentReport(student.id);
      expect(ctx.llm.generateStudentReport).toHaveBeenLastCalledWith(
        expect.anything(),
        'EN',
      );
    });
  });

  describe('listForGroup / getById', () => {
    it('lists reports for active members', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await service.generateGroupReport(teacher.id, group.id);

      const list = await service.listForGroup(teacher.id, group.id);
      expect(list).toHaveLength(1);
    });

    it('getById returns the report', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      const report = (await service.generateGroupReport(
        teacher.id,
        group.id,
      )) as { id: string };

      const fetched = await service.getById(teacher.id, report.id);
      expect(fetched.id).toBe(report.id);
    });

    it('getById throws NotFound for missing', async () => {
      const teacher = await createTeacher(ctx.prisma);
      await expect(
        service.getById(teacher.id, '00000000-0000-0000-0000-000000000000'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('invalidateGroupCache', () => {
    it('removes all reports for the group', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await service.generateGroupReport(teacher.id, group.id);

      await service.invalidateGroupCache(group.id);
      const remaining = await ctx.prisma.report.findMany({
        where: { groupId: group.id },
      });
      expect(remaining).toHaveLength(0);
    });
  });
});
