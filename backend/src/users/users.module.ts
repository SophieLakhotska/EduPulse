import { Module } from '@nestjs/common';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { DashboardService } from './dashboard.service';

@Module({
  controllers: [UsersController],
  providers: [UsersService, DashboardService],
  exports: [UsersService],
})
export class UsersModule {}
