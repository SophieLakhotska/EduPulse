import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { createTestApp, resetDb, TestApp } from '../../test/helpers/test-app';
import {
  addMember,
  createAssignment,
  createGroup,
  createStudent,
  createTeacher,
} from '../../test/helpers/factories';
import { TutorService } from './tutor.service';

describe('TutorService', () => {
  let ctx: TestApp;
  let service: TutorService;

  beforeAll(async () => {
    ctx = await createTestApp();
    service = ctx.app.get(TutorService);
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.llm.chatTutor.mockClear();
    ctx.llm.chatTutor.mockResolvedValue(
      'Great question! Try breaking the problem into smaller steps.',
    );
  });

  describe('sendMessage', () => {
    it('records user + assistant messages and returns both', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const assignment = await createAssignment(ctx.prisma, group.id, teacher.id, {
        topic: 'Integrals',
      });

      const result = await service.sendMessage(
        student.id,
        assignment.id,
        'What is an indefinite integral?',
      );

      expect(result.userMsg.role).toBe('USER');
      expect(result.userMsg.content).toContain('indefinite integral');
      expect(result.assistantMsg.role).toBe('ASSISTANT');
      expect(result.fallback).toBe(false);

      const stored = await ctx.prisma.tutorMessage.findMany({
        where: { studentId: student.id, assignmentId: assignment.id },
      });
      expect(stored).toHaveLength(2);
    });

    it('passes prior history to LLM in chronological order', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const assignment = await createAssignment(ctx.prisma, group.id, teacher.id);

      await service.sendMessage(student.id, assignment.id, 'First');
      await service.sendMessage(student.id, assignment.id, 'Second');

      const callArgs = ctx.llm.chatTutor.mock.calls[1];
      const history = callArgs[1] as Array<{ role: string; content: string }>;
      expect(history.map((m) => m.content)).toEqual([
        'First',
        'Great question! Try breaking the problem into smaller steps.',
      ]);
    });

    it('writes fallback assistant message when LLM returns null', async () => {
      ctx.llm.chatTutor.mockResolvedValueOnce(null as any);
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const assignment = await createAssignment(ctx.prisma, group.id, teacher.id);

      const result = await service.sendMessage(
        student.id,
        assignment.id,
        'Question',
      );

      expect(result.fallback).toBe(true);
      expect(result.assistantMsg.content).toContain('unavailable');
    });

    it('speaks the group language: UK group gets Ukrainian prompt and fallback', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id, {
        language: 'UK',
      });
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const assignment = await createAssignment(ctx.prisma, group.id, teacher.id);

      await service.sendMessage(student.id, assignment.id, 'Поясни тему');
      const systemPrompt = ctx.llm.chatTutor.mock.calls[0][0] as string;
      expect(systemPrompt).toContain('Respond in Ukrainian');

      ctx.llm.chatTutor.mockResolvedValueOnce(null as any);
      const r = await service.sendMessage(student.id, assignment.id, 'Ще раз');
      expect(r.fallback).toBe(true);
      expect(r.assistantMsg.content).toContain('тьютор');
    });

    it('EN group gets an English prompt', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const assignment = await createAssignment(ctx.prisma, group.id, teacher.id);

      await service.sendMessage(student.id, assignment.id, 'Explain');
      const systemPrompt = ctx.llm.chatTutor.mock.calls[0][0] as string;
      expect(systemPrompt).toContain('Respond in English.');
    });

    it('forbids non-students from chatting (teacher tries)', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      const assignment = await createAssignment(ctx.prisma, group.id, teacher.id);

      await expect(
        service.sendMessage(teacher.id, assignment.id, 'hello'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('forbids non-members', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const outsider = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      const assignment = await createAssignment(ctx.prisma, group.id, teacher.id);

      await expect(
        service.sendMessage(outsider.id, assignment.id, 'hello'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('throws NotFound for missing assignment', async () => {
      const student = await createStudent(ctx.prisma);
      await expect(
        service.sendMessage(
          student.id,
          '00000000-0000-0000-0000-000000000000',
          'hello',
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('listMessages / clearHistory', () => {
    it('lists messages in chronological order', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const assignment = await createAssignment(ctx.prisma, group.id, teacher.id);

      await service.sendMessage(student.id, assignment.id, 'A');
      await service.sendMessage(student.id, assignment.id, 'B');

      const list = await service.listMessages(student.id, assignment.id);
      expect(list).toHaveLength(4);
      expect(list[0].content).toBe('A');
    });

    it('clearHistory deletes all messages for this student+assignment', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const student = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, student.id, 'STUDENT');
      const assignment = await createAssignment(ctx.prisma, group.id, teacher.id);
      await service.sendMessage(student.id, assignment.id, 'First');

      await service.clearHistory(student.id, assignment.id);
      const list = await service.listMessages(student.id, assignment.id);
      expect(list).toHaveLength(0);
    });

    it('clearHistory only affects current student, not others', async () => {
      const teacher = await createTeacher(ctx.prisma);
      const s1 = await createStudent(ctx.prisma);
      const s2 = await createStudent(ctx.prisma);
      const group = await createGroup(ctx.prisma, teacher.id);
      await addMember(ctx.prisma, group.id, s1.id, 'STUDENT');
      await addMember(ctx.prisma, group.id, s2.id, 'STUDENT');
      const assignment = await createAssignment(ctx.prisma, group.id, teacher.id);
      await service.sendMessage(s1.id, assignment.id, 'mine');
      await service.sendMessage(s2.id, assignment.id, 'mine');

      await service.clearHistory(s1.id, assignment.id);
      const s1List = await service.listMessages(s1.id, assignment.id);
      const s2List = await service.listMessages(s2.id, assignment.id);
      expect(s1List).toHaveLength(0);
      expect(s2List).toHaveLength(2);
    });
  });
});
