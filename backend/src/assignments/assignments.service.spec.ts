import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { createTestApp, resetDb, TestApp } from '../../test/helpers/test-app';
import {
  addMember,
  createAssignment,
  createGroup,
  createQuizAssignment,
  createStudent,
  createTeacher,
} from '../../test/helpers/factories';
import { AssignmentsService } from './assignments.service';

describe('AssignmentsService', () => {
  let ctx: TestApp;
  let service: AssignmentsService;

  beforeAll(async () => {
    ctx = await createTestApp();
    service = ctx.app.get(AssignmentsService);
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
  });

  describe('create', () => {
    it('creates a TEXT assignment', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);

      const result = await service.create(teacher.id, group.id, {
        type: 'TEXT',
        title: 'Essay',
        maxScore: 100,
      });
      expect(result.type).toBe('TEXT');
      expect(result.title).toBe('Essay');
      expect(result.questions).toEqual([]);
    });

    it('forbids students from creating', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');

      await expect(
        service.create(student.id, group.id, {
          type: 'TEXT',
          title: 'X',
          maxScore: 10,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects QUIZ with no questions', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await expect(
        service.create(teacher.id, group.id, {
          type: 'QUIZ',
          title: 'Quiz',
          maxScore: 10,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects SINGLE_CHOICE quiz without exactly one correct option', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await expect(
        service.create(teacher.id, group.id, {
          type: 'QUIZ',
          title: 'Q',
          maxScore: 5,
          questions: [
            {
              text: 'Q1',
              questionType: 'SINGLE_CHOICE',
              orderIdx: 0,
              score: 5,
              options: [
                { text: 'A', isCorrect: true, orderIdx: 0 },
                { text: 'B', isCorrect: true, orderIdx: 1 },
              ],
            },
          ],
        }),
      ).rejects.toThrow(/exactly one correct/);
    });

    it('rejects TRUE_FALSE with != 2 options', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await expect(
        service.create(teacher.id, group.id, {
          type: 'QUIZ',
          title: 'Q',
          maxScore: 5,
          questions: [
            {
              text: 'Q1',
              questionType: 'TRUE_FALSE',
              orderIdx: 0,
              score: 5,
              options: [
                { text: 'A', isCorrect: true, orderIdx: 0 },
                { text: 'B', isCorrect: false, orderIdx: 1 },
                { text: 'C', isCorrect: false, orderIdx: 2 },
              ],
            },
          ],
        }),
      ).rejects.toThrow(/exactly two options/);
    });

    it('rejects MULTIPLE_CHOICE without any correct options', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await expect(
        service.create(teacher.id, group.id, {
          type: 'QUIZ',
          title: 'Q',
          maxScore: 5,
          questions: [
            {
              text: 'Q1',
              questionType: 'MULTIPLE_CHOICE',
              orderIdx: 0,
              score: 5,
              options: [
                { text: 'A', isCorrect: false, orderIdx: 0 },
                { text: 'B', isCorrect: false, orderIdx: 1 },
              ],
            },
          ],
        }),
      ).rejects.toThrow(/at least one correct/);
    });

    it('rejects non-QUIZ with questions', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await expect(
        service.create(teacher.id, group.id, {
          type: 'TEXT',
          title: 'T',
          maxScore: 10,
          questions: [
            {
              text: 'Q',
              questionType: 'SINGLE_CHOICE',
              orderIdx: 0,
              score: 1,
              options: [
                { text: 'A', isCorrect: true, orderIdx: 0 },
                { text: 'B', isCorrect: false, orderIdx: 1 },
              ],
            },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('listForGroup', () => {
    it('returns all assignments to active members', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      await createAssignment(ctx.prisma, group.id, teacher.id, { title: 'A' });
      await createAssignment(ctx.prisma, group.id, teacher.id, { title: 'B' });

      const result = await service.listForGroup(student.id, group.id);
      expect(result).toHaveLength(2);
    });

    it('forbids non-members', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const outsider = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await expect(
        service.listForGroup(outsider.id, group.id),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('getById', () => {
    it('strips isCorrect from quiz options for students before deadline', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const quiz = await createQuizAssignment(ctx.prisma, group.id, teacher.id);
      await ctx.prisma.assignment.update({
        where: { id: quiz.id },
        data: { dueDate: new Date(Date.now() + 24 * 60 * 60 * 1000) },
      });

      const result = await service.getById(student.id, quiz.id);
      for (const q of (result as any).questions) {
        for (const o of q.options) {
          expect(o.isCorrect).toBeUndefined();
        }
      }
    });

    it('keeps isCorrect for students after deadline passed', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const quiz = await createQuizAssignment(ctx.prisma, group.id, teacher.id);
      await ctx.prisma.assignment.update({
        where: { id: quiz.id },
        data: { dueDate: new Date(Date.now() - 60_000) },
      });

      const result = await service.getById(student.id, quiz.id);
      const hasCorrectFlag = (result as any).questions[0].options.some(
        (o: any) => typeof o.isCorrect === 'boolean',
      );
      expect(hasCorrectFlag).toBe(true);
    });

    it('keeps isCorrect for teachers always', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      const quiz = await createQuizAssignment(ctx.prisma, group.id, teacher.id);
      await ctx.prisma.assignment.update({
        where: { id: quiz.id },
        data: { dueDate: new Date(Date.now() + 60_000) },
      });

      const result = await service.getById(teacher.id, quiz.id);
      const hasCorrectFlag = (result as any).questions[0].options.some(
        (o: any) => typeof o.isCorrect === 'boolean',
      );
      expect(hasCorrectFlag).toBe(true);
    });

    it('throws NotFound for missing assignment', async () => {
      const teacher = await createTeacher(ctx.prisma);
      await expect(
        service.getById(teacher.id, '00000000-0000-0000-0000-000000000000'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('update', () => {
    it('admin/owner can update', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      const a = await createAssignment(ctx.prisma, group.id, teacher.id);

      const result = await service.update(teacher.id, a.id, {
        title: 'Updated',
        maxScore: 50,
      });
      expect(result.title).toBe('Updated');
      expect(result.maxScore).toBe(50);
    });

    it('students cannot update', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const a = await createAssignment(ctx.prisma, group.id, teacher.id);

      await expect(
        service.update(student.id, a.id, { title: 'X' }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('remove', () => {
    it('deletes the assignment', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      const a = await createAssignment(ctx.prisma, group.id, teacher.id);

      await service.remove(teacher.id, a.id);
      const after = await ctx.prisma.assignment.findUnique({
        where: { id: a.id },
      });
      expect(after).toBeNull();
    });
  });

  describe('replaceQuestions', () => {
    it('replaces all questions of a quiz', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      const quiz = await createQuizAssignment(ctx.prisma, group.id, teacher.id);

      const result = await service.replaceQuestions(teacher.id, quiz.id, [
        {
          text: 'New Q1',
          questionType: 'SINGLE_CHOICE',
          orderIdx: 0,
          score: 10,
          options: [
            { text: 'A', isCorrect: true, orderIdx: 0 },
            { text: 'B', isCorrect: false, orderIdx: 1 },
          ],
        },
      ]);
      expect(result.questions).toHaveLength(1);
      expect(result.questions[0].text).toBe('New Q1');
    });

    it('rejects on non-quiz assignment', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      const text = await createAssignment(ctx.prisma, group.id, teacher.id, {
        type: 'TEXT',
      });

      await expect(
        service.replaceQuestions(teacher.id, text.id, []),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('generateQuizFromText', () => {
    it('returns DTO array on success', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const result = await service.generateQuizFromText(
        teacher.id,
        'Some lesson text long enough to satisfy validation '.repeat(3),
        3,
        'medium',
      );
      expect(result).toHaveLength(1);
      expect(result[0].text).toContain('Generated');
      expect(result[0].options).toHaveLength(3);
      expect(result[0].orderIdx).toBe(0);
    });

    it('rejects students', async () => {
      const student = await createStudent(ctx.prisma);
      await expect(
        service.generateQuizFromText(student.id, 'text', 1, 'easy'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('throws when LLM returns null', async () => {
      (ctx.llm.generateQuizFromText as jest.Mock).mockResolvedValueOnce(null);
      const teacher = await createTeacher(ctx.prisma);
      await expect(
        service.generateQuizFromText(teacher.id, 'text', 1, 'easy'),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
