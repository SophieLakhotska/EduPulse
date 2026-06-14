import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { createTestApp, resetDb, TestApp } from '../../test/helpers/test-app';
import {
  addMember,
  createGroup,
  createStudent,
  createTeacher,
} from '../../test/helpers/factories';
import { DailyQuestionService } from './daily-question.service';

describe('DailyQuestionService', () => {
  let ctx: TestApp;
  let service: DailyQuestionService;

  beforeAll(async () => {
    ctx = await createTestApp();
    service = ctx.app.get(DailyQuestionService);
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.llm.generateDailyQuestion.mockClear();
  });

  it('generates a question for student on first call', async () => {
    const teacher = await createTeacher(ctx.prisma);
    const student = await createStudent(ctx.prisma);
    const group = await createGroup(ctx.prisma, teacher.id);
    await addMember(ctx.prisma, group.id, student.id, 'STUDENT');

    const q = await service.getOrGenerateToday(student.id);
    expect(q.question).toBe('What is 2 + 2?');
    expect(q.options).toHaveLength(4);
    expect(q.options[0].isCorrect).toBeUndefined();
    expect(q.selectedOptionIdx).toBeNull();
    expect(q.explanation).toBeNull();
    expect(ctx.llm.generateDailyQuestion).toHaveBeenCalledTimes(1);
  });

  it('passes the UI language through to the LLM', async () => {
    const student = await createStudent(ctx.prisma);
    await service.getOrGenerateToday(student.id, 'uk');
    expect(ctx.llm.generateDailyQuestion).toHaveBeenCalledWith(
      expect.any(String),
      'UK',
    );
  });

  it('defaults to English when no language is supplied', async () => {
    const student = await createStudent(ctx.prisma);
    await service.getOrGenerateToday(student.id);
    expect(ctx.llm.generateDailyQuestion).toHaveBeenCalledWith(
      expect.any(String),
      'EN',
    );
  });

  it('returns the same question on second call same day', async () => {
    const student = await createStudent(ctx.prisma);

    const a = await service.getOrGenerateToday(student.id);
    const b = await service.getOrGenerateToday(student.id);
    expect(a.id).toBe(b.id);
    expect(ctx.llm.generateDailyQuestion).toHaveBeenCalledTimes(1);
  });

  it('answer marks correct/incorrect and reveals explanation', async () => {
    const student = await createStudent(ctx.prisma);
    await service.getOrGenerateToday(student.id);

    const result = await service.answer(student.id, 1);
    expect(result.isCorrect).toBe(true);
    expect(result.explanation).toBe('Classic arithmetic.');
    expect(result.options[1].isCorrect).toBe(true);
  });

  it('answer marks a wrong selection incorrect and still reveals the true answer', async () => {
    const student = await createStudent(ctx.prisma);
    await service.getOrGenerateToday(student.id);

    // Option 0 ("3") is wrong; the genuinely correct option is index 1 ("4").
    const result = await service.answer(student.id, 0);
    expect(result.isCorrect).toBe(false);
    expect(result.selectedOptionIdx).toBe(0);
    expect(result.options[0].isCorrect).toBe(false);
    expect(result.options[1].isCorrect).toBe(true);
    expect(result.explanation).toBe('Classic arithmetic.');
  });

  it('answer rejects second submission', async () => {
    const student = await createStudent(ctx.prisma);
    await service.getOrGenerateToday(student.id);
    await service.answer(student.id, 1);

    await expect(service.answer(student.id, 0)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('forbids teachers', async () => {
    const teacher = await createTeacher(ctx.prisma);
    await expect(service.getOrGenerateToday(teacher.id)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('throws when LLM returns null', async () => {
    ctx.llm.generateDailyQuestion.mockResolvedValueOnce(null as any);
    const student = await createStudent(ctx.prisma);
    await expect(service.getOrGenerateToday(student.id)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('history returns previous days in reverse order', async () => {
    const student = await createStudent(ctx.prisma);
    await service.getOrGenerateToday(student.id);
    const list = await service.history(student.id);
    expect(list).toHaveLength(1);
  });
});
