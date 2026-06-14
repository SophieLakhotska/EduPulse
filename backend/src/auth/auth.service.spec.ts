import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { createTestApp, resetDb, TestApp } from '../../test/helpers/test-app';
import { createUser } from '../../test/helpers/factories';
import { AuthService } from './auth.service';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';

describe('AuthService', () => {
  let ctx: TestApp;
  let service: AuthService;
  let jwt: JwtService;
  let config: ConfigService;

  beforeAll(async () => {
    ctx = await createTestApp();
    service = ctx.app.get(AuthService);
    jwt = ctx.app.get(JwtService);
    config = ctx.app.get(ConfigService);
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
  });

  describe('register', () => {
    it('creates a new user and returns access + refresh tokens', async () => {
      const result = await service.register({
        email: 'new@test.com',
        password: 'password123',
        fullName: 'New User',
        globalRole: 'STUDENT',
      });

      expect(result).toEqual({
        accessToken: expect.any(String),
        refreshToken: expect.any(String),
      });

      const user = await ctx.prisma.user.findUnique({
        where: { email: 'new@test.com' },
      });
      expect(user).not.toBeNull();
      expect(user!.fullName).toBe('New User');
      expect(user!.globalRole).toBe('STUDENT');
      expect(user!.passwordHash).not.toBe('password123');
    });

    it('rejects duplicate email', async () => {
      await service.register({
        email: 'dup@test.com',
        password: 'password123',
        fullName: 'First',
        globalRole: 'STUDENT',
      });

      await expect(
        service.register({
          email: 'dup@test.com',
          password: 'password123',
          fullName: 'Second',
          globalRole: 'STUDENT',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('persists hashed password (never plaintext)', async () => {
      await service.register({
        email: 'hash@test.com',
        password: 'mysecret',
        fullName: 'X',
        globalRole: 'TEACHER',
      });
      const user = await ctx.prisma.user.findUnique({
        where: { email: 'hash@test.com' },
      });
      expect(user!.passwordHash).not.toBe('mysecret');
      expect(user!.passwordHash).toMatch(/^\$2[aby]\$/);
    });
  });

  describe('login', () => {
    beforeEach(async () => {
      await createUser(ctx.prisma, {
        email: 'log@test.com',
        password: 'correct',
        fullName: 'L User',
      });
    });

    it('returns tokens on correct credentials', async () => {
      const result = await service.login({
        email: 'log@test.com',
        password: 'correct',
      });
      expect(result.accessToken).toEqual(expect.any(String));
      expect(result.refreshToken).toEqual(expect.any(String));
    });

    it('rejects wrong password', async () => {
      await expect(
        service.login({ email: 'log@test.com', password: 'wrong' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects unknown email', async () => {
      await expect(
        service.login({ email: 'nope@test.com', password: 'correct' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects soft-deleted user', async () => {
      await ctx.prisma.user.update({
        where: { email: 'log@test.com' },
        data: { isDeleted: true },
      });
      await expect(
        service.login({ email: 'log@test.com', password: 'correct' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('encodes user id, email and role into the access token', async () => {
      const result = await service.login({
        email: 'log@test.com',
        password: 'correct',
      });
      const payload = await jwt.verifyAsync(result.accessToken, {
        secret: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      });
      expect(payload).toMatchObject({
        email: 'log@test.com',
        globalRole: 'STUDENT',
        sub: expect.any(String),
      });
    });
  });

  describe('refresh', () => {
    let initialTokens: { accessToken: string; refreshToken: string };

    beforeEach(async () => {
      await createUser(ctx.prisma, { email: 'r@test.com', password: 'p1234567' });
      initialTokens = await service.login({
        email: 'r@test.com',
        password: 'p1234567',
      });
    });

    it('issues a new pair of tokens with a valid refresh token', async () => {
      const result = await service.refresh(initialTokens.refreshToken);
      expect(result.accessToken).toEqual(expect.any(String));
      expect(result.refreshToken).toEqual(expect.any(String));
    });

    it('rejects an invalid refresh token', async () => {
      await expect(service.refresh('not.a.valid.jwt')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rejects access token used as a refresh token (wrong secret)', async () => {
      await expect(service.refresh(initialTokens.accessToken)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rejects refresh after user deletion', async () => {
      await ctx.prisma.user.updateMany({ data: { isDeleted: true } });
      await expect(service.refresh(initialTokens.refreshToken)).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });
});
