import { Body, Controller, Get, Patch } from '@nestjs/common';
import { GlobalRole } from '@prisma/client';
import { UsersService } from './users.service';
import { DashboardService } from './dashboard.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly dashboardService: DashboardService,
  ) {}

  @Get('me')
  getMe(@CurrentUser('id') userId: string) {
    return this.usersService.getById(userId);
  }

  @Patch('me')
  updateMe(
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.usersService.updateProfile(userId, dto);
  }

  @Get('me/dashboard')
  getDashboard(
    @CurrentUser('id') userId: string,
    @CurrentUser('globalRole') globalRole: GlobalRole,
  ) {
    return this.dashboardService.getForUser(userId, globalRole);
  }
}
