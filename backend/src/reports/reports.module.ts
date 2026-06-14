import { Module } from '@nestjs/common';
import { ReportsService } from './reports.service';
import { ReportsController } from './reports.controller';
import { ReportJobsService } from './report-jobs.service';
import { GroupsModule } from '../groups/groups.module';

@Module({
  imports: [GroupsModule],
  controllers: [ReportsController],
  providers: [ReportsService, ReportJobsService],
  exports: [ReportsService],
})
export class ReportsModule {}
