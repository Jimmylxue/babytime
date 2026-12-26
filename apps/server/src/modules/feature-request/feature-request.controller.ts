import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { FeatureRequestService } from './feature-request.service';
import { CreateFeatureRequestDto } from './feature-request.dto';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';

@Controller('feature-requests')
export class FeatureRequestController {
  constructor(private readonly service: FeatureRequestService) {}

  @UseGuards(OptionalJwtAuthGuard)
  @Get()
  list(
    @Request() req,
    @Query('page') page: string,
    @Query('pageSize') pageSize: string,
    @Query('status') status?: string,
    @Query('sort') sort?: string,
  ) {
    return this.service.list(req.user?.id, page, pageSize, status, sort);
  }

  @UseGuards(JwtAuthGuard)
  @Get('unread-replies')
  unreadReplies(
    @Request() req,
    @Query('page') page: string,
    @Query('pageSize') pageSize: string,
  ) {
    return this.service.unreadReplies(req.user.id, page, pageSize);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/reply-read/:version')
  @HttpCode(200)
  markReplyRead(
    @Request() req,
    @Param('id') id: string,
    @Param('version') version: string,
  ) {
    return this.service.markReplyRead(req.user.id, id, version);
  }

  @UseGuards(OptionalJwtAuthGuard)
  @Get(':id')
  detail(@Request() req, @Param('id') id: string) {
    return this.service.detail(req.user?.id, id);
  }

  @UseGuards(JwtAuthGuard)
  @Post()
  @HttpCode(200)
  create(@Request() req, @Body() dto: CreateFeatureRequestDto) {
    return this.service.create(req.user.id, dto);
  }

  @UseGuards(JwtAuthGuard)
  @Delete(':id')
  remove(@Request() req, @Param('id') id: string) {
    return this.service.remove(id, { kind: 'author', userId: req.user.id });
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/votes')
  @HttpCode(200)
  vote(@Request() req, @Param('id') id: string) {
    return this.service.setVote(req.user.id, id, true);
  }

  @UseGuards(JwtAuthGuard)
  @Delete(':id/votes')
  @HttpCode(200)
  unvote(@Request() req, @Param('id') id: string) {
    return this.service.setVote(req.user.id, id, false);
  }
}
