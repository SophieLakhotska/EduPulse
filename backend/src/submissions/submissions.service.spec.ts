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
  createSubmission,
  createTeacher,
} from '../../test/helpers/factories';
import { SubmissionsService } from './submissions.service';

describe('SubmissionsService', () => {
  let ctx: TestApp;
  let service: SubmissionsService;

  beforeAll(async () => {
    ctx = await createTestApp();
    service = ctx.app.get(SubmissionsService);
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
  });

  describe('submitText', () => {
    async function setup() {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const assignment = await createAssignment(
        ctx.prisma,
        group.id,
        teacher.id,
        { type: 'TEXT' },
      );
      return { teacher, student, group, assignment };
    }

    it('creates a text submission', async () => {
      const { student, assignment } = await setup();
      const result = await service.submitText(student.id, assignment.id, {
        contentText: 'My answer',
      });
      expect(result.contentText).toBe('My answer');
      expect(result.isLate).toBe(false);
    });

    it('marks submission as late after due date', async () => {
      const { teacher, student, group } = await setup();
      const a = await createAssignment(ctx.prisma, group.id, teacher.id, {
        type: 'TEXT',
        dueDate: new Date(Date.now() - 60_000),
      });
      const result = await service.submitText(student.id, a.id, {
        contentText: 'late answer',
      });
      expect(result.isLate).toBe(true);
    });

    it('rejects second submission (one attempt only)', async () => {
      const { student, assignment } = await setup();
      await service.submitText(student.id, assignment.id, {
        contentText: 'first',
      });
      await expect(
        service.submitText(student.id, assignment.id, {
          contentText: 'second',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects non-student (teacher/admin) submission', async () => {
      const { teacher, assignment } = await setup();
      await expect(
        service.submitText(teacher.id, assignment.id, {
          contentText: 'x',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects wrong assignment type', async () => {
      const { teacher, student, group } = await setup();
      const file = await createAssignment(ctx.prisma, group.id, teacher.id, {
        type: 'FILE',
      });
      await expect(
        service.submitText(student.id, file.id, { contentText: 'x' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects non-member', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      const a = await createAssignment(ctx.prisma, group.id, teacher.id, {
        type: 'TEXT',
      });
      await expect(
        service.submitText(student.id, a.id, { contentText: 'x' }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('submitFile', () => {
    it('uploads to storage and saves filePath', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const a = await createAssignment(ctx.prisma, group.id, teacher.id, {
        type: 'FILE',
      });

      const result = await service.submitFile(
        student.id,
        a.id,
        {
          originalname: 'test.pdf',
          buffer: Buffer.from('data'),
          size: 4,
          mimetype: 'application/pdf',
        } as any,
      );
      expect(result.filePath).toBeTruthy();
      expect(ctx.storage.upload).toHaveBeenCalled();
    });

    it('rejects missing file', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const a = await createAssignment(ctx.prisma, group.id, teacher.id, {
        type: 'FILE',
      });
      await expect(
        service.submitFile(student.id, a.id, undefined as any),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('submitQuiz', () => {
    async function setup() {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const quiz = await createQuizAssignment(ctx.prisma, group.id, teacher.id, {
        questions: 2,
      });
      const questions = quiz.questions;
      return { teacher, student, group, quiz, questions };
    }

    it('all correct answers give full score', async () => {
      const { student, quiz, questions } = await setup();
      const correctAnswers = questions.map((q) => ({
        questionId: q.id,
        selectedOptionIds: [q.options.find((o) => o.isCorrect)!.id],
      }));
      const result = await service.submitQuiz(student.id, quiz.id, {
        answers: correctAnswers,
      });
      expect((result as any).grade.score).toBe(quiz.maxScore);
    });

    it('all wrong answers give zero', async () => {
      const { student, quiz, questions } = await setup();
      const wrongAnswers = questions.map((q) => ({
        questionId: q.id,
        selectedOptionIds: [q.options.find((o) => !o.isCorrect)!.id],
      }));
      const result = await service.submitQuiz(student.id, quiz.id, {
        answers: wrongAnswers,
      });
      expect((result as any).grade.score).toBe(0);
    });

    it('automatically creates a Grade row', async () => {
      const { student, quiz, questions } = await setup();
      const result = await service.submitQuiz(student.id, quiz.id, {
        answers: questions.map((q) => ({
          questionId: q.id,
          selectedOptionIds: [q.options[0].id],
        })),
      });
      const grade = await ctx.prisma.grade.findUnique({
        where: { submissionId: result.id },
      });
      expect(grade).not.toBeNull();
    });

    it('proportional scoring for MULTIPLE_CHOICE', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const a = await ctx.prisma.assignment.create({
        data: {
          groupId: group.id,
          type: 'QUIZ',
          title: 'MC',
          maxScore: 10,
          createdBy: teacher.id,
          questions: {
            create: {
              text: 'Q',
              questionType: 'MULTIPLE_CHOICE',
              orderIdx: 0,
              score: 10,
              options: {
                create: [
                  { text: 'A', isCorrect: true, orderIdx: 0 },
                  { text: 'B', isCorrect: true, orderIdx: 1 },
                  { text: 'C', isCorrect: false, orderIdx: 2 },
                  { text: 'D', isCorrect: false, orderIdx: 3 },
                ],
              },
            },
          },
        },
        include: { questions: { include: { options: true } } },
      });
      const q = a.questions[0];
      const correct = q.options.filter((o) => o.isCorrect);

      // select only one of two correct = 1/2 ratio = 5 points
      const result = await service.submitQuiz(student.id, a.id, {
        answers: [
          { questionId: q.id, selectedOptionIds: [correct[0].id] },
        ],
      });
      expect((result as any).grade.score).toBe(5);
    });

    it('proportional MC penalizes wrong picks', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const a = await ctx.prisma.assignment.create({
        data: {
          groupId: group.id,
          type: 'QUIZ',
          title: 'MC2',
          maxScore: 10,
          createdBy: teacher.id,
          questions: {
            create: {
              text: 'Q',
              questionType: 'MULTIPLE_CHOICE',
              orderIdx: 0,
              score: 10,
              options: {
                create: [
                  { text: 'A', isCorrect: true, orderIdx: 0 },
                  { text: 'B', isCorrect: true, orderIdx: 1 },
                  { text: 'C', isCorrect: false, orderIdx: 2 },
                ],
              },
            },
          },
        },
        include: { questions: { include: { options: true } } },
      });
      const q = a.questions[0];
      const allIds = q.options.map((o) => o.id);

      // selecting ALL options: 2 correct - 1 wrong = 1, divided by 2 correct = 0.5 ratio = 5
      const result = await service.submitQuiz(student.id, a.id, {
        answers: [{ questionId: q.id, selectedOptionIds: allIds }],
      });
      expect((result as any).grade.score).toBe(5);
    });

    it('rejects wrong assignment type', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const text = await createAssignment(ctx.prisma, group.id, teacher.id, {
        type: 'TEXT',
      });
      await expect(
        service.submitQuiz(student.id, text.id, { answers: [] }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('listMyGrades', () => {
    it('returns submissions for the student, optionally filtered by group', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const g1 = await createGroup(ctx.prisma, teacher.id);
      const g2 = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, g1.id, student.id, 'STUDENT');
      await addMember(ctx.prisma, g2.id, student.id, 'STUDENT');
      const a1 = await createAssignment(ctx.prisma, g1.id, teacher.id);
      const a2 = await createAssignment(ctx.prisma, g2.id, teacher.id);
      await createSubmission(ctx.prisma, a1.id, student.id);
      await createSubmission(ctx.prisma, a2.id, student.id);

      const all = await service.listMyGrades(student.id);
      expect(all).toHaveLength(2);

      const filtered = await service.listMyGrades(student.id, g1.id);
      expect(filtered).toHaveLength(1);
      expect(filtered[0].assignment.groupId).toBe(g1.id);
    });
  });

  describe('listForAssignment', () => {
    it('returns submissions to admin/owner', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const s1 = await createStudent(ctx.prisma);
      const s2 = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, s1.id, 'STUDENT');
      await addMember(ctx.prisma, group.id, s2.id, 'STUDENT');
      const a = await createAssignment(ctx.prisma, group.id, teacher.id);
      await createSubmission(ctx.prisma, a.id, s1.id);
      await createSubmission(ctx.prisma, a.id, s2.id);

      const result = await service.listForAssignment(teacher.id, a.id);
      expect(result).toHaveLength(2);
    });

    it('forbids students', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const a = await createAssignment(ctx.prisma, group.id, teacher.id);

      await expect(
        service.listForAssignment(student.id, a.id),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('getById', () => {
    it('students can only see their own submission', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const s1 = await createStudent(ctx.prisma);
      const s2 = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, s1.id, 'STUDENT');
      await addMember(ctx.prisma, group.id, s2.id, 'STUDENT');
      const a = await createAssignment(ctx.prisma, group.id, teacher.id);
      const sub = await createSubmission(ctx.prisma, a.id, s2.id);

      await expect(service.getById(s1.id, sub.id)).rejects.toThrow(
        ForbiddenException,
      );
      const own = await service.getById(s2.id, sub.id);
      expect(own.id).toBe(sub.id);
    });

    it('throws NotFound for missing submission', async () => {
      const teacher = await createTeacher(ctx.prisma);
      await expect(
        service.getById(teacher.id, '00000000-0000-0000-0000-000000000000'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
