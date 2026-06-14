import { NotFoundException } from '@nestjs/common';
import { createTestApp, resetDb, TestApp } from '../../test/helpers/test-app';
import { createStudent } from '../../test/helpers/factories';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let ctx: TestApp;
  let service: UsersService;

  beforeAll(async () => {
    ctx = await createTestApp();
    service = ctx.app.get(UsersService);
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
  });

  it('getById returns sanitized user (no passwordHash)', async () => {
    const user = await createStudent(ctx.prisma, { email: 'p@test.com' });
    const result = await service.getById(user.id);
    expect(result).toMatchObject({
      id: user.id,
      email: 'p@test.com',
      fullName: 'Test User',
      globalRole: 'STUDENT',
    });
    expect((result as any).passwordHash).toBeUndefined();
  });

  it('getById throws NotFound for missing user', async () => {
    await expect(
      service.getById('00000000-0000-0000-0000-000000000000'),
    ).rejects.toThrow(NotFoundException);
  });

  it('updateProfile changes fullName', async () => {
    const user = await createStudent(ctx.prisma);
    const result = await service.updateProfile(user.id, {
      fullName: 'New Name',
    });
    expect(result.fullName).toBe('New Name');
  });

  it('updateProfile ignores undefined fields', async () => {
    const user = await createStudent(ctx.prisma, { fullName: 'Original' });
    const result = await service.updateProfile(user.id, {});
    expect(result.fullName).toBe('Original');
  });
});
