import { Injectable } from '@nestjs/common';
import { Language, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { LlmService } from '../llm/llm.service';

export type NotificationType =
  | 'NEW_ASSIGNMENT'
  | 'GRADED'
  | 'DEADLINE_SOON'
  | 'NEW_SUBMISSION';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly llm: LlmService,
  ) {}

  async list(userId: string) {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async unreadCount(userId: string) {
    return this.prisma.notification.count({
      where: { userId, isRead: false },
    });
  }

  async markAsRead(userId: string, id: string) {
    return this.prisma.notification.updateMany({
      where: { id, userId },
      data: { isRead: true },
    });
  }

  async markAllRead(userId: string) {
    return this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
  }

  // `lang` is the language of the group the notification originates from —
  // every template-driven notification today is group-bound, so callers that
  // know the group pass its language; 'EN' is only a safety net.
  async create(
    userId: string,
    type: NotificationType,
    payload: Prisma.JsonObject,
    template?: string,
    lang: Language = 'EN',
  ) {
    const created = await this.prisma.notification.create({
      data: { userId, type, payload },
    });
    if (template) {
      void this.personalizeBatch([userId], type, payload, template, lang);
    }
    return created;
  }

  async notifyMany(
    userIds: string[],
    type: NotificationType,
    payload: Prisma.JsonObject,
    template?: string,
    lang: Language = 'EN',
  ) {
    if (userIds.length === 0) return;
    await this.prisma.notification.createMany({
      data: userIds.map((userId) => ({ userId, type, payload })),
    });

    if (template) {
      // Personalize asynchronously so the request returns fast.
      // One LLM call per user, written into ai_text for the just-created rows.
      void this.personalizeBatch(userIds, type, payload, template, lang);
    }
  }

  private async personalizeBatch(
    userIds: string[],
    type: NotificationType,
    payload: Prisma.JsonObject,
    template: string,
    lang: Language,
  ) {
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, fullName: true },
    });

    // Process in small concurrent chunks instead of a strict sequential await.
    // Each call bypasses the LLM service's queue (see personalizeNotification),
    // so two requests can interleave on Ollama (with OLLAMA_NUM_PARALLEL>=2)
    // and the batch finishes ~Nx faster without ever monopolizing the model.
    const CONCURRENCY = 3;
    for (let i = 0; i < users.length; i += CONCURRENCY) {
      const chunk = users.slice(i, i + CONCURRENCY);
      await Promise.all(
        chunk.map(async (user) => {
          const aiText = await this.llm.personalizeNotification(
            template,
            user.fullName,
            lang,
          );
          if (!aiText) return;
          await this.prisma.notification.updateMany({
            where: {
              userId: user.id,
              type,
              aiText: null,
              payload: { equals: payload },
            },
            data: { aiText },
          });
        }),
      );
    }
  }
}
