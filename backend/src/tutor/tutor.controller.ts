import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { TutorService } from './tutor.service';
import { SendMessageDto } from './dto/send-message.dto';

@UseGuards(JwtAuthGuard)
@Controller('tutor/assignments/:assignmentId/messages')
export class TutorController {
  constructor(private readonly service: TutorService) {}

  @Get()
  list(
    @CurrentUser('id') userId: string,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
  ) {
    return this.service.listMessages(userId, assignmentId);
  }

  @Throttle({ medium: { ttl: 60_000, limit: 15 } })
  @Post()
  send(
    @CurrentUser('id') userId: string,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.service.sendMessage(userId, assignmentId, dto.content);
  }

  @Delete()
  clear(
    @CurrentUser('id') userId: string,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
  ) {
    return this.service.clearHistory(userId, assignmentId);
  }
}
