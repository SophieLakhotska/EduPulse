import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { LlmService, DailyQuestion } from '../llm/llm.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { toPrismaLang, UiLang } from '../common/decorators/request-language';

interface StoredQuestionShape extends DailyQuestion {}

@Injectable()
export class DailyQuestionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly llm: LlmService,
    private readonly analytics: AnalyticsService,
  ) {}

  // The daily question is cross-group (weak topics span all of the student's
  // groups), so it follows the student's current UI language, not a group's.
  async getOrGenerateToday(studentId: string, lang: UiLang = 'en') {
    const user = await this.prisma.user.findUnique({
      where: { id: studentId },
    });
    if (!user) throw new NotFoundException('User not found');
    if (user.globalRole !== 'STUDENT') {
      throw new ForbiddenException('Daily question is for students only');
    }

    const dateKey = todayKey();
    const existing = await this.prisma.dailyQuestion.findUnique({
      where: { studentId_dateKey: { studentId, dateKey } },
    });
    if (existing) return this.serialize(existing);

    const topic = await this.pickWeakTopic(studentId);
    const question = await this.llm.generateDailyQuestion(
      topic,
      toPrismaLang(lang),
    );
    if (!question) {
      throw new BadRequestException(
        'AI could not generate today\'s question. Please try again later.',
      );
    }

    const created = await this.prisma.dailyQuestion.create({
      data: {
        studentId,
        dateKey,
        topic,
        question: question as unknown as Prisma.InputJsonValue,
      },
    });
    return this.serialize(created);
  }

  // Discard today's question and generate a fresh one. Lets a student escape a
  // question that still looks wrong (or one cached before generation hardening)
  // instead of being locked out by the per-day unique constraint for 24h.
  // Only allowed while the question is still unanswered.
  async regenerateToday(studentId: string, lang: UiLang = 'en') {
    const dateKey = todayKey();
    const existing = await this.prisma.dailyQuestion.findUnique({
      where: { studentId_dateKey: { studentId, dateKey } },
    });
    if (existing) {
      if (existing.selectedOptionIdx !== null) {
        throw new BadRequestException('Already answered today');
      }
      await this.prisma.dailyQuestion.delete({ where: { id: existing.id } });
    }
    return this.getOrGenerateToday(studentId, lang);
  }

  async answer(studentId: string, selectedOptionIdx: number) {
    const dateKey = todayKey();
    const row = await this.prisma.dailyQuestion.findUnique({
      where: { studentId_dateKey: { studentId, dateKey } },
    });
    if (!row) throw new NotFoundException('No question for today');
    if (row.selectedOptionIdx !== null) {
      throw new BadRequestException('Already answered');
    }

    const stored = row.question as unknown as StoredQuestionShape;
    if (selectedOptionIdx >= stored.options.length) {
      throw new BadRequestException('Invalid option index');
    }
    const isCorrect = stored.options[selectedOptionIdx].isCorrect === true;

    const updated = await this.prisma.dailyQuestion.update({
      where: { id: row.id },
      data: {
        selectedOptionIdx,
        isCorrect,
        answeredAt: new Date(),
      },
    });
    return this.serialize(updated);
  }

  async history(studentId: string, take = 10) {
    const rows = await this.prisma.dailyQuestion.findMany({
      where: { studentId },
      orderBy: { createdAt: 'desc' },
      take,
    });
    return rows.map((r) => this.serialize(r));
  }

  private async pickWeakTopic(studentId: string): Promise<string> {
    const data = await this.analytics.getStudentReportData(studentId);
    if (data.weakTopics.length > 0) {
      return data.weakTopics[0].topic;
    }
    if (data.topics.length > 0) {
      const sorted = [...data.topics].sort((a, b) => a.avgScorePct - b.avgScorePct);
      return sorted[0].topic;
    }
    return 'General knowledge';
  }

  private serialize(row: {
    id: string;
    dateKey: string;
    topic: string;
    question: Prisma.JsonValue;
    selectedOptionIdx: number | null;
    isCorrect: boolean | null;
    createdAt: Date;
    answeredAt: Date | null;
  }) {
    const q = row.question as unknown as StoredQuestionShape;
    const answered = row.selectedOptionIdx !== null;
    return {
      id: row.id,
      dateKey: row.dateKey,
      topic: row.topic,
      question: q.question,
      options: q.options.map((o, i) => ({
        text: o.text,
        // Reveal isCorrect only after answering.
        isCorrect: answered ? o.isCorrect : undefined,
        idx: i,
      })),
      explanation: answered ? q.explanation : null,
      selectedOptionIdx: row.selectedOptionIdx,
      isCorrect: row.isCorrect,
      answeredAt: row.answeredAt,
      createdAt: row.createdAt,
    };
  }
}

function todayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
