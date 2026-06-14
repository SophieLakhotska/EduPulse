import {
  AssignmentType,
  GlobalRole,
  GroupRole,
  Language,
  PrismaClient,
  QuestionType,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';

let counter = 0;

function uniqueSuffix() {
  counter++;
  return `${Date.now()}-${counter}-${randomBytes(2).toString('hex')}`;
}

export async function createUser(
  prisma: PrismaClient,
  overrides: Partial<{
    email: string;
    password: string;
    fullName: string;
    globalRole: GlobalRole;
    isDeleted: boolean;
  }> = {},
) {
  const password = overrides.password ?? 'password123';
  const passwordHash = await bcrypt.hash(password, 4);
  return prisma.user.create({
    data: {
      email: overrides.email ?? `user-${uniqueSuffix()}@test.com`,
      passwordHash,
      fullName: overrides.fullName ?? 'Test User',
      globalRole: overrides.globalRole ?? 'STUDENT',
      isDeleted: overrides.isDeleted ?? false,
    },
  });
}

export async function createTeacher(prisma: PrismaClient, overrides = {}) {
  return createUser(prisma, { ...overrides, globalRole: 'TEACHER' });
}

export async function createStudent(prisma: PrismaClient, overrides = {}) {
  return createUser(prisma, { ...overrides, globalRole: 'STUDENT' });
}

export async function createGroup(
  prisma: PrismaClient,
  ownerId: string,
  overrides: Partial<{
    name: string;
    description: string;
    language: Language;
  }> = {},
) {
  return prisma.group.create({
    data: {
      name: overrides.name ?? `Group ${uniqueSuffix()}`,
      description: overrides.description,
      language: overrides.language ?? 'EN',
      ownerId,
      studentCode: randomBytes(4).toString('hex').toUpperCase(),
      teacherCode: randomBytes(4).toString('hex').toUpperCase(),
      members: {
        create: { userId: ownerId, roleInGroup: 'OWNER', isActive: true },
      },
    },
  });
}

export async function addMember(
  prisma: PrismaClient,
  groupId: string,
  userId: string,
  role: GroupRole = 'STUDENT',
  isActive = true,
) {
  return prisma.groupMember.create({
    data: { groupId, userId, roleInGroup: role, isActive },
  });
}

export async function createAssignment(
  prisma: PrismaClient,
  groupId: string,
  creatorId: string,
  overrides: Partial<{
    type: AssignmentType;
    title: string;
    description: string;
    topic: string;
    maxScore: number;
    dueDate: Date | null;
  }> = {},
) {
  return prisma.assignment.create({
    data: {
      groupId,
      type: overrides.type ?? 'TEXT',
      title: overrides.title ?? `Assignment ${uniqueSuffix()}`,
      description: overrides.description,
      topic: overrides.topic ?? 'Topic',
      maxScore: overrides.maxScore ?? 100,
      dueDate: overrides.dueDate === undefined ? null : overrides.dueDate,
      createdBy: creatorId,
    },
  });
}

export async function createQuizAssignment(
  prisma: PrismaClient,
  groupId: string,
  creatorId: string,
  overrides: { questions?: number } = {},
) {
  const numQuestions = overrides.questions ?? 2;
  const assignment = await prisma.assignment.create({
    data: {
      groupId,
      type: 'QUIZ',
      title: `Quiz ${uniqueSuffix()}`,
      topic: 'Quiz Topic',
      maxScore: numQuestions * 5,
      createdBy: creatorId,
      questions: {
        create: Array.from({ length: numQuestions }, (_, qi) => ({
          text: `Question ${qi + 1}`,
          questionType: QuestionType.SINGLE_CHOICE,
          orderIdx: qi,
          score: 5,
          options: {
            create: [
              { text: 'A', isCorrect: true, orderIdx: 0 },
              { text: 'B', isCorrect: false, orderIdx: 1 },
              { text: 'C', isCorrect: false, orderIdx: 2 },
            ],
          },
        })),
      },
    },
    include: { questions: { include: { options: true } } },
  });
  return assignment;
}

export async function createSubmission(
  prisma: PrismaClient,
  assignmentId: string,
  studentId: string,
  overrides: Partial<{
    contentText: string | null;
    filePath: string | null;
    isLate: boolean;
    score: number | null;
  }> = {},
) {
  const submission = await prisma.submission.create({
    data: {
      assignmentId,
      studentId,
      contentText: overrides.contentText ?? 'Submitted text',
      filePath: overrides.filePath ?? null,
      isLate: overrides.isLate ?? false,
    },
  });
  if (overrides.score !== undefined && overrides.score !== null) {
    await prisma.grade.create({
      data: {
        submissionId: submission.id,
        score: overrides.score,
        gradedBy: studentId,
      },
    });
  }
  return submission;
}
