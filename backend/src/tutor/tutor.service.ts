import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Language, TutorRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { GroupsService } from '../groups/groups.service';
import { LlmService } from '../llm/llm.service';

const HISTORY_LIMIT = 10;

@Injectable()
export class TutorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly groupsService: GroupsService,
    private readonly llm: LlmService,
  ) {}

  async listMessages(studentId: string, assignmentId: string) {
    await this.requireStudentAccess(studentId, assignmentId);
    return this.prisma.tutorMessage.findMany({
      where: { studentId, assignmentId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async sendMessage(
    studentId: string,
    assignmentId: string,
    content: string,
  ) {
    const assignment = await this.requireStudentAccess(studentId, assignmentId);

    const userMsg = await this.prisma.tutorMessage.create({
      data: {
        studentId,
        assignmentId,
        role: TutorRole.USER,
        content,
      },
    });

    const history = await this.prisma.tutorMessage.findMany({
      where: { studentId, assignmentId, id: { not: userMsg.id } },
      orderBy: { createdAt: 'desc' },
      take: HISTORY_LIMIT,
    });
    const historyAsc = history.reverse().map((m) => ({
      role: (m.role === TutorRole.USER ? 'user' : 'assistant') as
        | 'user'
        | 'assistant',
      content: m.content,
    }));

    // The tutor speaks the language of the assignment's group.
    const lang = assignment.group.language;
    const systemPrompt = this.buildSystemPrompt(
      {
        title: assignment.title,
        topic: assignment.topic,
        description: assignment.description,
      },
      lang,
    );

    const reply = await this.llm.chatTutor(systemPrompt, historyAsc, content);
    const fallback =
      lang === 'UK'
        ? 'Вибач, AI-тьютор зараз недоступний. Спробуй ще раз за хвилину.'
        : 'Sorry, the AI tutor is currently unavailable. Please try again in a minute.';

    const assistantMsg = await this.prisma.tutorMessage.create({
      data: {
        studentId,
        assignmentId,
        role: TutorRole.ASSISTANT,
        content: reply ?? fallback,
      },
    });

    return { userMsg, assistantMsg, fallback: reply === null };
  }

  async clearHistory(studentId: string, assignmentId: string) {
    await this.requireStudentAccess(studentId, assignmentId);
    await this.prisma.tutorMessage.deleteMany({
      where: { studentId, assignmentId },
    });
    return { success: true };
  }

  private async requireStudentAccess(studentId: string, assignmentId: string) {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: { group: { select: { language: true } } },
    });
    if (!assignment) throw new NotFoundException('Assignment not found');

    const membership = await this.groupsService.requireActiveMembership(
      studentId,
      assignment.groupId,
    );
    if (membership.roleInGroup !== 'STUDENT') {
      throw new ForbiddenException('Tutor chat is available to students only');
    }
    return assignment;
  }

  private buildSystemPrompt(
    input: {
      title: string;
      topic: string | null;
      description: string | null;
    },
    lang: Language = 'EN',
  ): string {
    const languageLine =
      lang === 'UK'
        ? 'Respond in Ukrainian (українською мовою).'
        : 'Respond in English.';
    return `You are EduPulse Tutor — a friendly, patient tutor inside an academic LMS.

CONTEXT:
- The student is working on an assignment titled: "${input.title}"
- Topic: "${input.topic ?? 'general'}"
- Brief description: "${input.description ?? '(no description provided)'}"

YOUR ROLE:
- Help the student UNDERSTAND the underlying topic.
- Use the Socratic method: ask guiding questions, give analogies, walk through DIFFERENT example problems.
- Explain definitions, terminology, and reasoning.
- Encourage the student; never be condescending.

STRICT RULES — DO NOT VIOLATE:
- DO NOT solve the assignment for the student.
- DO NOT reveal which multiple-choice option is correct.
- DO NOT write text, code, or answers that the student could submit as their own work.
- If asked directly for "the answer", politely refuse and redirect to explaining the concept.
- If the student's question is unrelated to the assignment topic or general academic learning, politely decline.

LANGUAGE: ${languageLine}
TONE: Encouraging, supportive, conversational. Address the student as "you".
LENGTH: Keep replies focused — usually 2-5 sentences. Use a short list only when listing distinct steps or concepts.
FORMAT: Plain text or simple markdown. No code blocks unless explaining a general algorithm on a different example.`;
  }
}
