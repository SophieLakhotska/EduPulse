import { createTestApp, resetDb, TestApp } from './helpers/test-app';
import { api, authHeader, signTokenFor } from './helpers/http';
import {
  addMember,
  createAssignment,
  createGroup,
  createQuizAssignment,
  createStudent,
  createTeacher,
} from './helpers/factories';

describe('Assignments + Submissions + Grades (e2e)', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
  });

  describe('Assignment CRUD', () => {
    it('teacher creates TEXT assignment', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      const token = await signTokenFor(ctx.app, teacher);

      const res = await api(ctx.app)
        .post(`/api/v1/groups/${group.id}/assignments`)
        .set(authHeader(token))
        .send({
          type: 'TEXT',
          title: 'Essay 1',
          maxScore: 100,
          topic: 'Algebra',
        });
      expect(res.status).toBe(201);
      expect(res.body.title).toBe('Essay 1');
    });

    it('student cannot create assignment', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const token = await signTokenFor(ctx.app, student);

      const res = await api(ctx.app)
        .post(`/api/v1/groups/${group.id}/assignments`)
        .set(authHeader(token))
        .send({ type: 'TEXT', title: 'Valid Title', maxScore: 10 });
      expect(res.status).toBe(403);
    });

    it('quiz creation includes questions', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      const token = await signTokenFor(ctx.app, teacher);

      const res = await api(ctx.app)
        .post(`/api/v1/groups/${group.id}/assignments`)
        .set(authHeader(token))
        .send({
          type: 'QUIZ',
          title: 'Quiz 1',
          maxScore: 10,
          questions: [
            {
              text: 'Q1',
              questionType: 'SINGLE_CHOICE',
              orderIdx: 0,
              score: 10,
              options: [
                { text: 'A', isCorrect: true, orderIdx: 0 },
                { text: 'B', isCorrect: false, orderIdx: 1 },
              ],
            },
          ],
        });
      expect(res.status).toBe(201);
      expect(res.body.questions).toHaveLength(1);
    });

    it('list assignments visible to student member', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      await createAssignment(ctx.prisma, group.id, teacher.id);
      const token = await signTokenFor(ctx.app, student);

      const res = await api(ctx.app)
        .get(`/api/v1/groups/${group.id}/assignments`)
        .set(authHeader(token));
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
    });

    it('delete cascades quiz questions', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      const quiz = await createQuizAssignment(ctx.prisma, group.id, teacher.id);
      const token = await signTokenFor(ctx.app, teacher);

      const res = await api(ctx.app)
        .delete(`/api/v1/assignments/${quiz.id}`)
        .set(authHeader(token));
      expect(res.status).toBe(200);

      const questions = await ctx.prisma.quizQuestion.findMany({
        where: { assignmentId: quiz.id },
      });
      expect(questions).toHaveLength(0);
    });
  });

  describe('Submissions + grading', () => {
    it('text submission flow', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const a = await createAssignment(ctx.prisma, group.id, teacher.id, {
        type: 'TEXT',
      });
      const sToken = await signTokenFor(ctx.app, student);
      const tToken = await signTokenFor(ctx.app, teacher);

      const submit = await api(ctx.app)
        .post(`/api/v1/assignments/${a.id}/submissions/text`)
        .set(authHeader(sToken))
        .send({ contentText: 'My answer text' });
      expect(submit.status).toBe(201);

      const list = await api(ctx.app)
        .get(`/api/v1/assignments/${a.id}/submissions`)
        .set(authHeader(tToken));
      expect(list.body).toHaveLength(1);

      const grade = await api(ctx.app)
        .post(`/api/v1/submissions/${submit.body.id}/grade`)
        .set(authHeader(tToken))
        .send({ score: 80, feedback: 'OK' });
      expect(grade.status).toBe(201);
      expect(grade.body.score).toBe(80);
    });

    it('students cannot list submissions of others', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const a = await createAssignment(ctx.prisma, group.id, teacher.id);
      const token = await signTokenFor(ctx.app, student);

      const res = await api(ctx.app)
        .get(`/api/v1/assignments/${a.id}/submissions`)
        .set(authHeader(token));
      expect(res.status).toBe(403);
    });

    it('quiz auto-grades', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const quiz = await createQuizAssignment(ctx.prisma, group.id, teacher.id, {
        questions: 1,
      });
      const correctOptionId = quiz.questions[0].options.find(
        (o) => o.isCorrect,
      )!.id;
      const token = await signTokenFor(ctx.app, student);

      const res = await api(ctx.app)
        .post(`/api/v1/assignments/${quiz.id}/submissions/quiz`)
        .set(authHeader(token))
        .send({
          answers: [
            {
              questionId: quiz.questions[0].id,
              selectedOptionIds: [correctOptionId],
            },
          ],
        });
      expect(res.status).toBe(201);
      expect(res.body.grade.score).toBe(quiz.maxScore);
    });

    it('cannot submit twice', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const a = await createAssignment(ctx.prisma, group.id, teacher.id, {
        type: 'TEXT',
      });
      const token = await signTokenFor(ctx.app, student);

      await api(ctx.app)
        .post(`/api/v1/assignments/${a.id}/submissions/text`)
        .set(authHeader(token))
        .send({ contentText: 'first' });

      const second = await api(ctx.app)
        .post(`/api/v1/assignments/${a.id}/submissions/text`)
        .set(authHeader(token))
        .send({ contentText: 'second' });
      expect(second.status).toBe(400);
    });

    it('my grades endpoint filters by group', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const g1 = await createGroup(ctx.prisma, teacher.id);
      const g2 = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, g1.id, student.id, 'STUDENT');
      await addMember(ctx.prisma, g2.id, student.id, 'STUDENT');
      const a1 = await createAssignment(ctx.prisma, g1.id, teacher.id, {
        type: 'TEXT',
      });
      const a2 = await createAssignment(ctx.prisma, g2.id, teacher.id, {
        type: 'TEXT',
      });
      const token = await signTokenFor(ctx.app, student);

      await api(ctx.app)
        .post(`/api/v1/assignments/${a1.id}/submissions/text`)
        .set(authHeader(token))
        .send({ contentText: 'x' });
      await api(ctx.app)
        .post(`/api/v1/assignments/${a2.id}/submissions/text`)
        .set(authHeader(token))
        .send({ contentText: 'y' });

      const all = await api(ctx.app)
        .get('/api/v1/students/me/grades')
        .set(authHeader(token));
      expect(all.body).toHaveLength(2);

      const filtered = await api(ctx.app)
        .get(`/api/v1/students/me/grades?groupId=${g1.id}`)
        .set(authHeader(token));
      expect(filtered.body).toHaveLength(1);
    });

    it('grade above maxScore is rejected', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const a = await createAssignment(ctx.prisma, group.id, teacher.id, {
        type: 'TEXT',
        maxScore: 10,
      });
      const sToken = await signTokenFor(ctx.app, student);
      const tToken = await signTokenFor(ctx.app, teacher);

      const sub = await api(ctx.app)
        .post(`/api/v1/assignments/${a.id}/submissions/text`)
        .set(authHeader(sToken))
        .send({ contentText: 'x' });

      const grade = await api(ctx.app)
        .post(`/api/v1/submissions/${sub.body.id}/grade`)
        .set(authHeader(tToken))
        .send({ score: 999 });
      expect(grade.status).toBe(400);
    });
  });
});
