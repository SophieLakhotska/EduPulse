import { createTestApp, resetDb, TestApp } from '../../test/helpers/test-app';
import { createStudent } from '../../test/helpers/factories';
import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  let ctx: TestApp;
  let service: NotificationsService;

  beforeAll(async () => {
    ctx = await createTestApp();
    service = ctx.app.get(NotificationsService);
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
  });

  it('create persists notification with payload', async () => {
    const user = await createStudent(ctx.prisma);
    const n = await service.create(user.id, 'GRADED', { score: 80 });
    expect(n.userId).toBe(user.id);
    expect(n.type).toBe('GRADED');
    expect(n.payload).toEqual({ score: 80 });
    expect(n.isRead).toBe(false);
  });

  it('notifyMany creates one per user', async () => {
    const u1 = await createStudent(ctx.prisma);
    const u2 = await createStudent(ctx.prisma);
    await service.notifyMany([u1.id, u2.id], 'NEW_ASSIGNMENT', { title: 'A' });

    const all = await ctx.prisma.notification.findMany();
    expect(all).toHaveLength(2);
  });

  it('notifyMany with empty array is a no-op', async () => {
    await service.notifyMany([], 'NEW_ASSIGNMENT', {});
    const all = await ctx.prisma.notification.findMany();
    expect(all).toHaveLength(0);
  });

  it('list returns user notifications newest first', async () => {
    const user = await createStudent(ctx.prisma);
    await service.create(user.id, 'NEW_ASSIGNMENT', { id: 1 });
    await new Promise((r) => setTimeout(r, 10));
    await service.create(user.id, 'GRADED', { id: 2 });

    const list = await service.list(user.id);
    expect(list).toHaveLength(2);
    expect(list[0].type).toBe('GRADED');
  });

  it('unreadCount counts only unread', async () => {
    const user = await createStudent(ctx.prisma);
    await service.create(user.id, 'GRADED', { a: 1 });
    await service.create(user.id, 'GRADED', { a: 2 });
    expect(await service.unreadCount(user.id)).toBe(2);

    await service.markAllRead(user.id);
    expect(await service.unreadCount(user.id)).toBe(0);
  });

  it('markAsRead only affects own notification', async () => {
    const u1 = await createStudent(ctx.prisma);
    const u2 = await createStudent(ctx.prisma);
    const n = await service.create(u1.id, 'GRADED', {});

    await service.markAsRead(u2.id, n.id);
    const after = await ctx.prisma.notification.findUnique({
      where: { id: n.id },
    });
    expect(after!.isRead).toBe(false);
  });
});
