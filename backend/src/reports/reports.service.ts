import { Injectable, NotFoundException } from '@nestjs/common';
import { Language, Prisma } from '@prisma/client';
import { createHash } from 'crypto';
import { toPrismaLang, UiLang } from '../common/decorators/request-language';
import { PrismaService } from '../prisma/prisma.service';
import { GroupsService } from '../groups/groups.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { LlmService } from '../llm/llm.service';
import { JobState, ReportJobsService } from './report-jobs.service';

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly groupsService: GroupsService,
    private readonly analytics: AnalyticsService,
    private readonly llm: LlmService,
    private readonly jobs: ReportJobsService,
  ) {}

  // Controller-facing: returns immediately with a jobId. Heavy work runs off
  // the request thread so the HTTP call doesn't hang for minutes.
  async enqueueGroupReport(
    userId: string,
    groupId: string,
  ): Promise<{ jobId: string }> {
    await this.groupsService.requireAdminOrOwner(userId, groupId);
    const jobId = this.jobs.enqueue(userId, 'group', () =>
      this.generateGroupReport(userId, groupId),
    );
    return { jobId };
  }

  async enqueueStudentReport(
    userId: string,
    groupId?: string,
    uiLang: UiLang = 'en',
  ): Promise<{ jobId: string }> {
    if (groupId) {
      await this.groupsService.requireActiveMembership(userId, groupId);
    }
    const jobId = this.jobs.enqueue(userId, 'student', () =>
      this.generateStudentReport(userId, groupId, uiLang),
    );
    return { jobId };
  }

  getJob(userId: string, jobId: string): JobState {
    return this.jobs.get(userId, jobId);
  }

  async generateGroupReport(userId: string, groupId: string) {
    await this.groupsService.requireAdminOrOwner(userId, groupId);

    // Group-bound AI content is always written in the group's own language.
    const group = await this.prisma.group.findUniqueOrThrow({
      where: { id: groupId },
      select: { language: true },
    });

    const reportData = await this.analytics.getGroupReportData(groupId);
    // language is immutable, but keeping it in the hash makes the cache
    // self-invalidating if that ever changes.
    const paramsHash = this.hashParams({
      groupId,
      kind: 'group',
      lang: group.language,
      data: reportData,
    });

    const cached = await this.prisma.report.findFirst({
      where: { groupId, paramsHash, llmResponse: { not: Prisma.AnyNull } },
      orderBy: { createdAt: 'desc' },
    });
    if (cached) {
      return {
        ...cached,
        cacheHit: true,
      };
    }

    const llmResponse = await this.llm.generateGroupReport(
      reportData,
      group.language,
    );

    if (!llmResponse) {
      return {
        groupId,
        generatedBy: userId,
        paramsHash,
        reportData,
        llmResponse: null,
        createdAt: new Date(),
        cacheHit: false,
      };
    }

    return this.prisma.report.create({
      data: {
        groupId,
        generatedBy: userId,
        paramsHash,
        reportData: reportData as object,
        llmResponse: llmResponse as object,
      },
    });
  }

  async generateStudentReport(
    userId: string,
    groupId?: string,
    uiLang: UiLang = 'en',
  ) {
    // Scoped to one group -> that group's language; cross-group -> the UI
    // language the student is currently using.
    let lang: Language = toPrismaLang(uiLang);
    if (groupId) {
      await this.groupsService.requireActiveMembership(userId, groupId);
      const group = await this.prisma.group.findUniqueOrThrow({
        where: { id: groupId },
        select: { language: true },
      });
      lang = group.language;
    }

    const reportData = await this.analytics.getStudentReportData(userId, groupId);
    const llmResponse = await this.llm.generateStudentReport(reportData, lang);

    return {
      reportData,
      llmResponse,
      generatedAt: new Date().toISOString(),
    };
  }

  async listForGroup(userId: string, groupId: string) {
    await this.groupsService.requireActiveMembership(userId, groupId);
    return this.prisma.report.findMany({
      where: { groupId },
      include: {
        generator: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getById(userId: string, reportId: string) {
    const report = await this.prisma.report.findUnique({
      where: { id: reportId },
      include: {
        generator: { select: { id: true, fullName: true } },
      },
    });
    if (!report) throw new NotFoundException('Report not found');
    await this.groupsService.requireActiveMembership(userId, report.groupId);
    return report;
  }

  async invalidateGroupCache(groupId: string) {
    await this.prisma.report.deleteMany({ where: { groupId } });
  }

  private hashParams(input: unknown): string {
    return createHash('sha256').update(JSON.stringify(input)).digest('hex');
  }
}
