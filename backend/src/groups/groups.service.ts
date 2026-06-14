import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { GlobalRole, GroupRole, Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateGroupDto } from './dto/create-group.dto';
import { UpdateGroupDto } from './dto/update-group.dto';

@Injectable()
export class GroupsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, globalRole: GlobalRole, dto: CreateGroupDto) {
    if (globalRole !== 'TEACHER') {
      throw new ForbiddenException('Only teachers can create groups');
    }

    return this.prisma.group.create({
      data: {
        name: dto.name,
        description: dto.description,
        language: dto.language ?? 'EN',
        ownerId: userId,
        studentCode: await this.generateUniqueCode('student'),
        teacherCode: await this.generateUniqueCode('teacher'),
        members: {
          create: {
            userId,
            roleInGroup: 'OWNER',
            isActive: true,
          },
        },
      },
    });
  }

  async listForUser(userId: string) {
    const memberships = await this.prisma.groupMember.findMany({
      where: { userId, isActive: true, group: { isArchived: false } },
      include: {
        group: {
          include: {
            _count: { select: { members: { where: { isActive: true } } } },
          },
        },
      },
      orderBy: { joinedAt: 'desc' },
    });

    return memberships.map((m) => ({
      id: m.group.id,
      name: m.group.name,
      description: m.group.description,
      language: m.group.language,
      myRole: m.roleInGroup,
      memberCount: m.group._count.members,
      createdAt: m.group.createdAt,
    }));
  }

  async getDetails(userId: string, groupId: string) {
    const membership = await this.requireActiveMembership(userId, groupId);
    const group = await this.prisma.group.findUniqueOrThrow({
      where: { id: groupId },
      include: {
        owner: { select: { id: true, fullName: true, email: true } },
      },
    });

    const showCodes =
      membership.roleInGroup === 'OWNER' || membership.roleInGroup === 'ADMIN';

    return {
      id: group.id,
      name: group.name,
      description: group.description,
      language: group.language,
      isArchived: group.isArchived,
      owner: group.owner,
      myRole: membership.roleInGroup,
      studentCode: showCodes ? group.studentCode : null,
      teacherCode: showCodes ? group.teacherCode : null,
      createdAt: group.createdAt,
    };
  }

  async update(userId: string, groupId: string, dto: UpdateGroupDto) {
    await this.requireAdminOrOwner(userId, groupId);
    return this.prisma.group.update({
      where: { id: groupId },
      data: dto,
    });
  }

  async archive(userId: string, groupId: string) {
    await this.requireOwner(userId, groupId);
    return this.prisma.group.update({
      where: { id: groupId },
      data: { isArchived: true },
    });
  }

  async regenerateCodes(userId: string, groupId: string) {
    await this.requireAdminOrOwner(userId, groupId);
    return this.prisma.group.update({
      where: { id: groupId },
      data: {
        studentCode: await this.generateUniqueCode('student'),
        teacherCode: await this.generateUniqueCode('teacher'),
      },
      select: { studentCode: true, teacherCode: true },
    });
  }

  async joinByCode(userId: string, globalRole: GlobalRole, code: string) {
    const group = await this.prisma.group.findFirst({
      where: {
        OR: [{ studentCode: code }, { teacherCode: code }],
        isArchived: false,
      },
    });
    if (!group) throw new NotFoundException('Invalid code');

    const isStudentCode = group.studentCode === code;
    const requestedRole: GroupRole = isStudentCode ? 'STUDENT' : 'ADMIN';

    if (requestedRole === 'ADMIN' && globalRole !== 'TEACHER') {
      throw new ForbiddenException(
        'Only teachers can join with teacher code',
      );
    }
    if (requestedRole === 'STUDENT' && globalRole !== 'STUDENT') {
      throw new ForbiddenException(
        'Only students can join with student code',
      );
    }

    const existing = await this.prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId: group.id, userId } },
    });

    if (existing) {
      if (existing.isActive) {
        throw new BadRequestException('Already a member of this group');
      }
      return this.prisma.groupMember.update({
        where: { id: existing.id },
        data: { isActive: true, leftAt: null, roleInGroup: requestedRole },
        include: { group: true },
      });
    }

    return this.prisma.groupMember.create({
      data: {
        groupId: group.id,
        userId,
        roleInGroup: requestedRole,
        isActive: true,
      },
      include: { group: true },
    });
  }

  async listMembers(userId: string, groupId: string) {
    await this.requireActiveMembership(userId, groupId);
    const members = await this.prisma.groupMember.findMany({
      where: { groupId, isActive: true },
      include: {
        user: { select: { id: true, email: true, fullName: true } },
      },
      orderBy: [{ roleInGroup: 'asc' }, { joinedAt: 'asc' }],
    });
    return members.map((m) => ({
      id: m.id,
      userId: m.userId,
      fullName: m.user.fullName,
      email: m.user.email,
      roleInGroup: m.roleInGroup,
      joinedAt: m.joinedAt,
    }));
  }

  async removeMember(actorId: string, groupId: string, targetUserId: string) {
    const actor = await this.requireActiveMembership(actorId, groupId);
    const target = await this.prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId: targetUserId } },
    });
    if (!target || !target.isActive) {
      throw new NotFoundException('Member not found');
    }
    if (target.roleInGroup === 'OWNER') {
      throw new ForbiddenException('Cannot remove owner');
    }

    if (target.roleInGroup === 'ADMIN' && actor.roleInGroup !== 'OWNER') {
      throw new ForbiddenException('Only owner can remove admins');
    }
    if (
      target.roleInGroup === 'STUDENT' &&
      actor.roleInGroup !== 'OWNER' &&
      actor.roleInGroup !== 'ADMIN'
    ) {
      throw new ForbiddenException('Only admins or owner can remove students');
    }

    return this.prisma.groupMember.update({
      where: { id: target.id },
      data: { isActive: false, leftAt: new Date() },
    });
  }

  async leave(userId: string, groupId: string) {
    const membership = await this.requireActiveMembership(userId, groupId);
    if (membership.roleInGroup === 'OWNER') {
      throw new ForbiddenException('Owner cannot leave the group');
    }
    return this.prisma.groupMember.update({
      where: { id: membership.id },
      data: { isActive: false, leftAt: new Date() },
    });
  }

  async requireActiveMembership(userId: string, groupId: string) {
    const membership = await this.prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId } },
    });
    if (!membership || !membership.isActive) {
      throw new ForbiddenException('Not a member of this group');
    }
    return membership;
  }

  async requireAdminOrOwner(userId: string, groupId: string) {
    const membership = await this.requireActiveMembership(userId, groupId);
    if (membership.roleInGroup === 'STUDENT') {
      throw new ForbiddenException('Admin or owner role required');
    }
    return membership;
  }

  async requireOwner(userId: string, groupId: string) {
    const membership = await this.requireActiveMembership(userId, groupId);
    if (membership.roleInGroup !== 'OWNER') {
      throw new ForbiddenException('Owner role required');
    }
    return membership;
  }

  private async generateUniqueCode(kind: 'student' | 'teacher'): Promise<string> {
    for (let i = 0; i < 10; i++) {
      const code = randomBytes(4).toString('hex').toUpperCase();
      const field: keyof Prisma.GroupWhereInput =
        kind === 'student' ? 'studentCode' : 'teacherCode';
      const existing = await this.prisma.group.findFirst({
        where: { [field]: code } as Prisma.GroupWhereInput,
      });
      if (!existing) return code;
    }
    throw new Error('Failed to generate unique code');
  }
}
