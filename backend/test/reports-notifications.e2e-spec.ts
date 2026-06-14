import { createTestApp, resetDb, TestApp } from './helpers/test-app';
import { api, authHeader, signTokenFor } from './helpers/http';
import {
  addMember,
  createGroup,
  createStudent,
  createTeacher,
} from './helpers/factories';

describe('Reports + Notifications (e2e)', () => {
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

  // Report generation is async (enqueue -> jobId -> poll). Waiting for the job
  // inside each test also prevents a stray closure from racing the next test's
  // resetDb transaction.
  async function waitForJob(token: string, jobId: string): Promise<any> {
    for (let i = 0; i < 100; i++) {
      const res = await api(ctx.app)
        .get(`/api/v1/reports/jobs/${jobId}`)
        .set(authHeader(token));
      if (res.body.status === 'completed') return res.body.result;
      if (res.body.status === 'failed') {
        throw new Error(`job failed: ${res.body.error}`);
      }
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('job did not finish in time');
  }

  describe('Reports', () => {
    it('teacher generates group report (async job)', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      const token = await signTokenFor(ctx.app, teacher);

      const res = await api(ctx.app)
        .post(`/api/v1/groups/${group.id}/reports`)
        .set(authHeader(token));
      expect(res.status).toBe(201);
      expect(res.body.jobId).toBeDefined();

      const result = await waitForJob(token, res.body.jobId);
      expect(result.reportData).toBeDefined();
      expect(result.llmResponse).toBeDefined();
    });

    it('student cannot generate group report', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const token = await signTokenFor(ctx.app, student);

      const res = await api(ctx.app)
        .post(`/api/v1/groups/${group.id}/reports`)
        .set(authHeader(token));
      expect(res.status).toBe(403);
    });

    it('second call hits cache', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      const token = await signTokenFor(ctx.app, teacher);

      const first = await api(ctx.app)
        .post(`/api/v1/groups/${group.id}/reports`)
        .set(authHeader(token));
      await waitForJob(token, first.body.jobId);

      const second = await api(ctx.app)
        .post(`/api/v1/groups/${group.id}/reports`)
        .set(authHeader(token));
      const result = await waitForJob(token, second.body.jobId);
      expect(result.cacheHit).toBe(true);
    });

    it('student generates personal report', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const token = await signTokenFor(ctx.app, student);

      const res = await api(ctx.app)
        .post('/api/v1/students/me/reports')
        .set(authHeader(token))
        .send({ groupId: group.id });
      expect(res.status).toBe(201);

      const result = await waitForJob(token, res.body.jobId);
      expect(result.reportData.studentId).toBe(student.id);
    });

    it('list reports requires membership', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const outsider = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      const token = await signTokenFor(ctx.app, outsider);

      const res = await api(ctx.app)
        .get(`/api/v1/groups/${group.id}/reports`)
        .set(authHeader(token));
      expect(res.status).toBe(403);
    });
  });

  describe('Notifications', () => {
    it('list returns own notifications', async () => {
      const user = await createStudent(ctx.prisma);
      await ctx.prisma.notification.createMany({
        data: [
          { userId: user.id, type: 'GRADED', payload: { a: 1 } },
          { userId: user.id, type: 'NEW_ASSIGNMENT', payload: { b: 2 } },
        ],
      });
      const token = await signTokenFor(ctx.app, user);

      const res = await api(ctx.app)
        .get('/api/v1/notifications')
        .set(authHeader(token));
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(2);
    });

    it('unread-count', async () => {
      const user = await createStudent(ctx.prisma);
      await ctx.prisma.notification.create({
        data: { userId: user.id, type: 'GRADED', payload: {} },
      });
      const token = await signTokenFor(ctx.app, user);

      const res = await api(ctx.app)
        .get('/api/v1/notifications/unread-count')
        .set(authHeader(token));
      expect(res.body.count).toBe(1);
    });

    it('mark-all-read clears count', async () => {
      const user = await createStudent(ctx.prisma);
      await ctx.prisma.notification.createMany({
        data: [
          { userId: user.id, type: 'GRADED', payload: {} },
          { userId: user.id, type: 'GRADED', payload: {} },
        ],
      });
      const token = await signTokenFor(ctx.app, user);

      await api(ctx.app)
        .patch('/api/v1/notifications/mark-all-read')
        .set(authHeader(token));

      const after = await api(ctx.app)
        .get('/api/v1/notifications/unread-count')
        .set(authHeader(token));
      expect(after.body.count).toBe(0);
    });
  });

  describe('Dashboard', () => {
    it('student dashboard returns shape', async () => {
      const student = await createStudent(ctx.prisma);
      const token = await signTokenFor(ctx.app, student);

      const res = await api(ctx.app)
        .get('/api/v1/users/me/dashboard')
        .set(authHeader(token));
      expect(res.status).toBe(200);
      expect(res.body.type).toBe('STUDENT');
      expect(res.body.upcoming).toEqual([]);
      expect(res.body.recentGrades).toEqual([]);
    });

    it('teacher dashboard returns shape', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const token = await signTokenFor(ctx.app, teacher);

      const res = await api(ctx.app)
        .get('/api/v1/users/me/dashboard')
        .set(authHeader(token));
      expect(res.body.type).toBe('TEACHER');
      expect(res.body.groups).toEqual([]);
    });
  });
});
