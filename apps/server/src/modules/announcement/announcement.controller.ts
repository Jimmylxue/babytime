import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AnnouncementService } from './announcement.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../common/guards/optional-jwt-auth.guard';

@Controller('announcement')
export class AnnouncementController {
  constructor(private readonly announcementService: AnnouncementService) {}

  // 可选登录：带 token 时返回 readByMe，游客按未读返回（客户端用本机记录兜底）
  @UseGuards(OptionalJwtAuthGuard)
  @Get('current')
  async findCurrent(@Request() req) {
    const announcement = await this.announcementService.findCurrent(req.user?.id);
    return announcement;
  }

  // 首页弹窗候选（唯一的强提醒公告）；current 仅留给老版本小程序兼容
  @UseGuards(OptionalJwtAuthGuard)
  @Get('popup')
  async findPopup(@Request() req) {
    return this.announcementService.findPopup(req.user?.id);
  }

  @UseGuards(OptionalJwtAuthGuard)
  @Get('list')
  async list(
    @Query('page') page: string,
    @Query('pageSize') pageSize: string,
    @Request() req,
  ) {
    return this.announcementService.list(
      page ? parseInt(page) : 1,
      pageSize ? parseInt(pageSize) : 10,
      req.user?.id,
    );
  }

  @UseGuards(JwtAuthGuard)
  @Get('unread-count')
  async getUnreadCount(@Request() req) {
    return this.announcementService.getUnreadCount(req.user.id);
  }

  @UseGuards(OptionalJwtAuthGuard)
  @Get(':id')
  async getDetail(@Param('id') id: string, @Request() req) {
    return this.announcementService.getDetail(id, req.user?.id);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/read')
  @HttpCode(200)
  async markRead(@Param('id') id: string, @Request() req) {
    return this.announcementService.markRead(req.user.id, id);
  }
}
