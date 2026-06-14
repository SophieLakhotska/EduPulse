import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { GroupsService } from './groups.service';
import { CreateGroupDto } from './dto/create-group.dto';
import { UpdateGroupDto } from './dto/update-group.dto';
import { JoinGroupDto } from './dto/join-group.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { GlobalRole } from '@prisma/client';

@Controller('groups')
export class GroupsController {
  constructor(private readonly groupsService: GroupsService) {}

  @Post()
  create(
    @CurrentUser('id') userId: string,
    @CurrentUser('globalRole') globalRole: GlobalRole,
    @Body() dto: CreateGroupDto,
  ) {
    return this.groupsService.create(userId, globalRole, dto);
  }

  @Get()
  list(@CurrentUser('id') userId: string) {
    return this.groupsService.listForUser(userId);
  }

  @Post('join')
  join(
    @CurrentUser('id') userId: string,
    @CurrentUser('globalRole') globalRole: GlobalRole,
    @Body() dto: JoinGroupDto,
  ) {
    return this.groupsService.joinByCode(userId, globalRole, dto.code);
  }

  @Get(':id')
  getDetails(
    @CurrentUser('id') userId: string,
    @Param('id') groupId: string,
  ) {
    return this.groupsService.getDetails(userId, groupId);
  }

  @Patch(':id')
  update(
    @CurrentUser('id') userId: string,
    @Param('id') groupId: string,
    @Body() dto: UpdateGroupDto,
  ) {
    return this.groupsService.update(userId, groupId, dto);
  }

  @Delete(':id')
  archive(
    @CurrentUser('id') userId: string,
    @Param('id') groupId: string,
  ) {
    return this.groupsService.archive(userId, groupId);
  }

  @Post(':id/regenerate-codes')
  regenerateCodes(
    @CurrentUser('id') userId: string,
    @Param('id') groupId: string,
  ) {
    return this.groupsService.regenerateCodes(userId, groupId);
  }

  @Get(':id/members')
  listMembers(
    @CurrentUser('id') userId: string,
    @Param('id') groupId: string,
  ) {
    return this.groupsService.listMembers(userId, groupId);
  }

  @Delete(':id/members/:userId')
  removeMember(
    @CurrentUser('id') actorId: string,
    @Param('id') groupId: string,
    @Param('userId') targetUserId: string,
  ) {
    return this.groupsService.removeMember(actorId, groupId, targetUserId);
  }

  @Post(':id/leave')
  leave(
    @CurrentUser('id') userId: string,
    @Param('id') groupId: string,
  ) {
    return this.groupsService.leave(userId, groupId);
  }
}
