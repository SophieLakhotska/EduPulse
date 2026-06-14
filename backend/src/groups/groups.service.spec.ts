import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { createTestApp, resetDb, TestApp } from '../../test/helpers/test-app';
import {
  addMember,
  createGroup,
  createStudent,
  createTeacher,
} from '../../test/helpers/factories';
import { GroupsService } from './groups.service';

describe('GroupsService', () => {
  let ctx: TestApp;
  let service: GroupsService;

  beforeAll(async () => {
    ctx = await createTestApp();
    service = ctx.app.get(GroupsService);
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
  });

  describe('create', () => {
    it('creates group with the teacher as OWNER member', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await service.create(teacher.id, 'TEACHER', {
        name: 'IP-31',
        description: 'desc',
      });
      expect(group.name).toBe('IP-31');
      expect(group.ownerId).toBe(teacher.id);
      expect(group.studentCode).toMatch(/^[A-F0-9]{8}$/);
      expect(group.teacherCode).toMatch(/^[A-F0-9]{8}$/);
      expect(group.studentCode).not.toBe(group.teacherCode);

      const membership = await ctx.prisma.groupMember.findUnique({
        where: { groupId_userId: { groupId: group.id, userId: teacher.id } },
      });
      expect(membership!.roleInGroup).toBe('OWNER');
      expect(membership!.isActive).toBe(true);
    });

    it('forbids students from creating groups', async () => {
      const student = await createStudent(ctx.prisma);
      await expect(
        service.create(student.id, 'STUDENT', { name: 'X' }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('listForUser', () => {
    it('returns only active memberships of non-archived groups', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const active = await createGroup(ctx.prisma, teacher.id, { name: 'A' });
      const archived = await createGroup(ctx.prisma, teacher.id, { name: 'B' });
      await ctx.prisma.group.update({
        where: { id: archived.id },
        data: { isArchived: true },
      });

      const result = await service.listForUser(teacher.id);
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        id: active.id,
        myRole: 'OWNER',
        memberCount: 1,
      });
    });

    it('does not return groups where membership is inactive', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT', false);

      const result = await service.listForUser(student.id);
      expect(result).toHaveLength(0);
    });
  });

  describe('getDetails', () => {
    it('returns codes for owner/admin', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      const details = await service.getDetails(teacher.id, group.id);
      expect(details.studentCode).toBe(group.studentCode);
      expect(details.teacherCode).toBe(group.teacherCode);
      expect(details.myRole).toBe('OWNER');
    });

    it('hides codes from students', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');

      const details = await service.getDetails(student.id, group.id);
      expect(details.studentCode).toBeNull();
      expect(details.teacherCode).toBeNull();
    });

    it('rejects non-members', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const outsider = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await expect(
        service.getDetails(outsider.id, group.id),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('update', () => {
    it('allows admin/owner to update', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      const updated = await service.update(teacher.id, group.id, {
        name: 'Renamed',
      });
      expect(updated.name).toBe('Renamed');
    });

    it('forbids students from updating', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      await expect(
        service.update(student.id, group.id, { name: 'X' }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('archive', () => {
    it('soft-archives via isArchived flag (only owner)', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await service.archive(teacher.id, group.id);
      const after = await ctx.prisma.group.findUnique({
        where: { id: group.id },
      });
      expect(after!.isArchived).toBe(true);
    });

    it('forbids non-owner admin from archiving', async () => {
      const owner = await createTeacher(ctx.prisma);
      const admin = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, owner.id);
      await addMember(ctx.prisma, group.id, admin.id, 'ADMIN');
      await expect(service.archive(admin.id, group.id)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('regenerateCodes', () => {
    it('replaces both codes', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      const oldStudent = group.studentCode;
      const oldTeacher = group.teacherCode;

      const result = await service.regenerateCodes(teacher.id, group.id);
      expect(result.studentCode).not.toBe(oldStudent);
      expect(result.teacherCode).not.toBe(oldTeacher);
    });
  });

  describe('joinByCode', () => {
    it('adds student via student-code', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);

      const result = await service.joinByCode(
        student.id,
        'STUDENT',
        group.studentCode,
      );
      expect(result.roleInGroup).toBe('STUDENT');
      expect(result.groupId).toBe(group.id);
    });

    it('adds teacher as ADMIN via teacher-code', async () => {
      const owner = await createTeacher(ctx.prisma);
      const newTeacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, owner.id);

      const result = await service.joinByCode(
        newTeacher.id,
        'TEACHER',
        group.teacherCode,
      );
      expect(result.roleInGroup).toBe('ADMIN');
    });

    it('forbids student joining with teacher code', async () => {
      const owner = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, owner.id);
      await expect(
        service.joinByCode(student.id, 'STUDENT', group.teacherCode),
      ).rejects.toThrow(ForbiddenException);
    });

    it('forbids teacher joining with student code', async () => {
      const owner = await createTeacher(ctx.prisma);
      const otherTeacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, owner.id);
      await expect(
        service.joinByCode(otherTeacher.id, 'TEACHER', group.studentCode),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects invalid code', async () => {
      const student = await createStudent(ctx.prisma);
      await expect(
        service.joinByCode(student.id, 'STUDENT', 'NOTACODE'),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects join into archived group', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await ctx.prisma.group.update({
        where: { id: group.id },
        data: { isArchived: true },
      });
      await expect(
        service.joinByCode(student.id, 'STUDENT', group.studentCode),
      ).rejects.toThrow(NotFoundException);
    });

    it('reactivates membership when previously-left student rejoins', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT', false);

      const result = await service.joinByCode(
        student.id,
        'STUDENT',
        group.studentCode,
      );
      expect(result.isActive).toBe(true);
      expect(result.leftAt).toBeNull();
    });

    it('rejects active member trying to join again', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT', true);
      await expect(
        service.joinByCode(student.id, 'STUDENT', group.studentCode),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('listMembers', () => {
    it('returns only active members', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const s1 = await createStudent(ctx.prisma);
      const s2 = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, s1.id, 'STUDENT', true);
      await addMember(ctx.prisma, group.id, s2.id, 'STUDENT', false);

      const members = await service.listMembers(teacher.id, group.id);
      const ids = members.map((m) => m.userId);
      expect(ids).toContain(s1.id);
      expect(ids).not.toContain(s2.id);
      expect(ids).toContain(teacher.id);
    });
  });

  describe('removeMember', () => {
    it('admin can remove student', async () => {
      const owner = await createTeacher(ctx.prisma);
      const admin = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, owner.id);
      await addMember(ctx.prisma, group.id, admin.id, 'ADMIN');
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');

      await service.removeMember(admin.id, group.id, student.id);
      const m = await ctx.prisma.groupMember.findUnique({
        where: { groupId_userId: { groupId: group.id, userId: student.id } },
      });
      expect(m!.isActive).toBe(false);
      expect(m!.leftAt).not.toBeNull();
    });

    it('admin cannot remove another admin', async () => {
      const owner = await createTeacher(ctx.prisma);
      const a1 = await createTeacher(ctx.prisma);
      const a2 = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, owner.id);
      await addMember(ctx.prisma, group.id, a1.id, 'ADMIN');
      await addMember(ctx.prisma, group.id, a2.id, 'ADMIN');

      await expect(
        service.removeMember(a1.id, group.id, a2.id),
      ).rejects.toThrow(ForbiddenException);
    });

    it('owner can remove admin', async () => {
      const owner = await createTeacher(ctx.prisma);
      const admin = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, owner.id);
      await addMember(ctx.prisma, group.id, admin.id, 'ADMIN');

      await service.removeMember(owner.id, group.id, admin.id);
      const m = await ctx.prisma.groupMember.findUnique({
        where: { groupId_userId: { groupId: group.id, userId: admin.id } },
      });
      expect(m!.isActive).toBe(false);
    });

    it('forbids removing the owner', async () => {
      const owner = await createTeacher(ctx.prisma);
      const admin = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, owner.id);
      await addMember(ctx.prisma, group.id, admin.id, 'ADMIN');

      await expect(
        service.removeMember(admin.id, group.id, owner.id),
      ).rejects.toThrow(ForbiddenException);
    });

    it('students cannot remove anyone', async () => {
      const owner = await createTeacher(ctx.prisma);
      const s1 = await createStudent(ctx.prisma);
      const s2 = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, owner.id);
      await addMember(ctx.prisma, group.id, s1.id, 'STUDENT');
      await addMember(ctx.prisma, group.id, s2.id, 'STUDENT');

      await expect(
        service.removeMember(s1.id, group.id, s2.id),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('leave', () => {
    it('soft-removes the member', async () => {
      const owner = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, owner.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');

      await service.leave(student.id, group.id);
      const m = await ctx.prisma.groupMember.findUnique({
        where: { groupId_userId: { groupId: group.id, userId: student.id } },
      });
      expect(m!.isActive).toBe(false);
    });

    it('forbids owner from leaving', async () => {
      const owner = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, owner.id);
      await expect(service.leave(owner.id, group.id)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });
});
