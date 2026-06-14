import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ReportsService } from './reports.service';
import { GenerateStudentReportDto } from './dto/generate-report.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequestLanguage } from '../common/decorators/request-language';
import type { UiLang } from '../common/decorators/request-language';

@Controller()
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Throttle({ medium: { ttl: 60_000, limit: 5 } })
  @Post('groups/:id/reports')
  generateGroupReport(
    @CurrentUser('id') userId: string,
    @Param('id') groupId: string,
  ) {
    return this.reportsService.enqueueGroupReport(userId, groupId);
  }

  @Get('groups/:id/reports')
  listGroupReports(
    @CurrentUser('id') userId: string,
    @Param('id') groupId: string,
  ) {
    return this.reportsService.listForGroup(userId, groupId);
  }

  @Get('reports/jobs/:jobId')
  getJob(
    @CurrentUser('id') userId: string,
    @Param('jobId') jobId: string,
  ) {
    return this.reportsService.getJob(userId, jobId);
  }

  @Get('reports/:id')
  getById(
    @CurrentUser('id') userId: string,
    @Param('id') reportId: string,
  ) {
    return this.reportsService.getById(userId, reportId);
  }

  @Throttle({ medium: { ttl: 60_000, limit: 5 } })
  @Post('students/me/reports')
  generateStudentReport(
    @CurrentUser('id') userId: string,
    @Body() dto: GenerateStudentReportDto,
    @RequestLanguage() lang: UiLang,
  ) {
    return this.reportsService.enqueueStudentReport(userId, dto.groupId, lang);
  }
}
