import { Module } from '@nestjs/common';
import { GroupsModule } from '../groups/groups.module';
import { TutorService } from './tutor.service';
import { TutorController } from './tutor.controller';

@Module({
  imports: [GroupsModule],
  providers: [TutorService],
  controllers: [TutorController],
})
export class TutorModule {}
