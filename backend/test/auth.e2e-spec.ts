import { createTestApp, resetDb, TestApp } from './helpers/test-app';
import { api, authHeader, signTokenFor } from './helpers/http';
import { createUser } from './helpers/factories';

describe('Auth API (e2e)', () => {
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

  describe('POST /auth/register', () => {
    it('201 with tokens', async () => {
      const res = await api(ctx.app)
        .post('/api/v1/auth/register')
        .send({
          email: 'e2e@test.com',
          password: 'password123',
          fullName: 'E2E User',
          globalRole: 'STUDENT',
        });
      expect(res.status).toBe(201);
      expect(res.body.accessToken).toBeDefined();
    });

    it('400 on invalid email', async () => {
      const res = await api(ctx.app)
        .post('/api/v1/auth/register')
        .send({
          email: 'not-an-email',
          password: 'password123',
          fullName: 'E2E',
          globalRole: 'STUDENT',
        });
      expect(res.status).toBe(400);
    });

    it('400 on short password', async () => {
      const res = await api(ctx.app)
        .post('/api/v1/auth/register')
        .send({
          email: 'e2e@test.com',
          password: 'short',
          fullName: 'E2E',
          globalRole: 'STUDENT',
        });
      expect(res.status).toBe(400);
    });

    it('400 on invalid role enum', async () => {
      const res = await api(ctx.app)
        .post('/api/v1/auth/register')
        .send({
          email: 'e2e@test.com',
          password: 'password123',
          fullName: 'E2E',
          globalRole: 'WIZARD',
        });
      expect(res.status).toBe(400);
    });

    it('409 on duplicate email', async () => {
      await createUser(ctx.prisma, { email: 'dup@test.com' });
      const res = await api(ctx.app)
        .post('/api/v1/auth/register')
        .send({
          email: 'dup@test.com',
          password: 'password123',
          fullName: 'Valid Name',
          globalRole: 'STUDENT',
        });
      expect(res.status).toBe(409);
    });
  });

  describe('POST /auth/login', () => {
    it('200 with valid credentials', async () => {
      await createUser(ctx.prisma, {
        email: 'login@test.com',
        password: 'password123',
      });
      const res = await api(ctx.app)
        .post('/api/v1/auth/login')
        .send({ email: 'login@test.com', password: 'password123' });
      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBeDefined();
    });

    it('401 on wrong password', async () => {
      await createUser(ctx.prisma, {
        email: 'login@test.com',
        password: 'password123',
      });
      const res = await api(ctx.app)
        .post('/api/v1/auth/login')
        .send({ email: 'login@test.com', password: 'wrong' });
      expect(res.status).toBe(401);
    });

    it('401 on unknown email', async () => {
      const res = await api(ctx.app)
        .post('/api/v1/auth/login')
        .send({ email: 'nobody@test.com', password: 'any' });
      expect(res.status).toBe(401);
    });
  });

  describe('POST /auth/refresh', () => {
    it('200 with valid refresh token', async () => {
      await createUser(ctx.prisma, {
        email: 'r@test.com',
        password: 'password123',
      });
      const login = await api(ctx.app)
        .post('/api/v1/auth/login')
        .send({ email: 'r@test.com', password: 'password123' });

      const res = await api(ctx.app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: login.body.refreshToken });
      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBeDefined();
    });

    it('401 on invalid refresh token', async () => {
      const res = await api(ctx.app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: 'invalid.jwt.here' });
      expect(res.status).toBe(401);
    });
  });

  describe('GET /users/me (guard)', () => {
    it('401 without token', async () => {
      const res = await api(ctx.app).get('/api/v1/users/me');
      expect(res.status).toBe(401);
    });

    it('401 with invalid token', async () => {
      const res = await api(ctx.app)
        .get('/api/v1/users/me')
        .set('Authorization', 'Bearer not.a.real.jwt');
      expect(res.status).toBe(401);
    });

    it('200 with valid token', async () => {
      const user = await createUser(ctx.prisma, { email: 'me@test.com' });
      const token = await signTokenFor(ctx.app, user);
      const res = await api(ctx.app)
        .get('/api/v1/users/me')
        .set(authHeader(token));
      expect(res.status).toBe(200);
      expect(res.body.email).toBe('me@test.com');
    });
  });

  describe('PATCH /users/me', () => {
    it('updates fullName', async () => {
      const user = await createUser(ctx.prisma);
      const token = await signTokenFor(ctx.app, user);
      const res = await api(ctx.app)
        .patch('/api/v1/users/me')
        .set(authHeader(token))
        .send({ fullName: 'Renamed' });
      expect(res.status).toBe(200);
      expect(res.body.fullName).toBe('Renamed');
    });

    it('400 on too-short name', async () => {
      const user = await createUser(ctx.prisma);
      const token = await signTokenFor(ctx.app, user);
      const res = await api(ctx.app)
        .patch('/api/v1/users/me')
        .set(authHeader(token))
        .send({ fullName: 'X' });
      expect(res.status).toBe(400);
    });
  });

  describe('GET /health', () => {
    it('public endpoint returns ok', async () => {
      const res = await api(ctx.app).get('/api/v1/health');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
    });
  });
});
