import { Module } from '@nestjs/common';
import { SubmissionsService } from './submissions.service';
import { SubmissionsController } from './submissions.controller';
import { GradesService } from '../grades/grades.service';
import { GroupsModule } from '../groups/groups.module';

@Module({
  imports: [GroupsModule],
  controllers: [SubmissionsController],
  providers: [SubmissionsService, GradesService],
  exports: [SubmissionsService, GradesService],
})
export class SubmissionsModule {}
