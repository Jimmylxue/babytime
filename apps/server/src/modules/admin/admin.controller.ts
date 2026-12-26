import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Request,
  ServiceUnavailableException,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { AdminAnnouncementService } from './admin-announcement.service';
import { AdminAuthService } from './admin-auth.service';
import { AdminBabyService } from './admin-baby.service';
import { AdminStatsService } from './admin-stats.service';
import { OpsHealthService } from './ops-health.service';
import { AdminLoginDto } from './dto/admin-login.dto';
import { CreateAnnouncementDto } from './dto/create-announcement.dto';
import { UpdateAnnouncementDto } from './dto/update-announcement.dto';
import { UpdateSystemSettingsDto } from './dto/update-system-settings.dto';
import { HandleCommunityReportDto } from './dto/handle-community-report.dto';
import { AdminJwtGuard } from './guards/admin-jwt.guard';
import { NotificationService } from '../notification/notification.service';
import { UserDeletionService } from '../user-deletion/user-deletion.service';
import { SystemSettingsService } from '../system-settings/system-settings.service';
import { CommunityService } from '../community/community.service';
import { FeatureRequestService } from '../feature-request/feature-request.service';
import { UpdateFeatureRequestDto } from '../feature-request/feature-request.dto';
import { secretsEqual } from '../../common/secrets';
import { clientIpOf } from '../../common/client-ip';

@Controller('admin')
export class AdminController {
  constructor(
    private readonly adminAuthService: AdminAuthService,
    private readonly adminStatsService: AdminStatsService,
    private readonly adminAnnouncementService: AdminAnnouncementService,
    private readonly adminBabyService: AdminBabyService,
    private readonly userDeletionService: UserDeletionService,
    private readonly notificationService: NotificationService,
    private readonly opsHealthService: OpsHealthService,
    private readonly systemSettingsService: SystemSettingsService,
    private readonly communityService: CommunityService,
    private readonly featureRequestService: FeatureRequestService,
  ) {}

  @Post('auth/login')
  async login(@Body() dto: AdminLoginDto) {
    const data = await this.adminAuthService.login(dto.username, dto.password);
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('stats/overview')
  async getOverview() {
    const data = await this.adminStatsService.getOverview();
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('stats/trends')
  async getTrends(@Query('days') days?: string) {
    const data = await this.adminStatsService.getTrends(Number(days) || 30);
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('stats/distribution')
  async getDistribution() {
    const data = await this.adminStatsService.getDistribution();
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('stats/funnel')
  async getFunnel() {
    const data = await this.adminStatsService.getFunnel();
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('stats/retention')
  async getRetention(@Query('days') days?: string) {
    const data = await this.adminStatsService.getRetention(Number(days) || 90);
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('stats/engagement')
  async getEngagement() {
    const data = await this.adminStatsService.getEngagement();
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('stats/vaccine-funnel')
  async getVaccineFunnel() {
    const data = await this.adminStatsService.getVaccineFunnel();
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('stats/album')
  async getAlbumMetrics() {
    const data = await this.adminStatsService.getAlbumMetrics();
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('stats/active-users')
  async getActiveUsers(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('keyword') keyword?: string,
  ) {
    const data = await this.adminStatsService.getActiveUsers(
      Number(page) || 1,
      Number(pageSize) || 20,
      keyword?.trim() || undefined,
    );
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('stats/records')
  async getRecords(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('keyword') keyword?: string,
    @Query('type') type?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const data = await this.adminStatsService.getRecords(
      Number(page) || 1,
      Number(pageSize) || 20,
      { keyword: keyword?.trim() || undefined, type: type || undefined, from, to },
    );
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('stats/photos')
  async getPhotos(
    @Request() req,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('keyword') keyword?: string,
  ) {
    const data = await this.adminStatsService.getPhotos(
      Number(page) || 1,
      Number(pageSize) || 48,
      keyword?.trim() || undefined,
      req.user?.username || 'admin',
      clientIpOf(req),
    );
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('stats/tools')
  async getToolsMetrics() {
    const data = await this.adminStatsService.getToolsMetrics();
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('stats/expense')
  async getExpenseMetrics() {
    const data = await this.adminStatsService.getExpenseMetrics();
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('stats/milestones')
  async getMilestoneMetrics(@Query('days') days?: string) {
    const data = await this.adminStatsService.getMilestoneMetrics(Number(days) || 30);
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('milestones/usage')
  async getMilestoneUsage(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('keyword') keyword?: string,
    @Query('sort') sort?: string,
  ) {
    const data = await this.adminStatsService.getMilestoneUsage(
      Number(page) || 1,
      Number(pageSize) || 20,
      keyword,
      sort,
    );
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('ops/https')
  async getHttpsHealth(@Query('refresh') refresh?: string) {
    const data = await this.opsHealthService.getHttpsStatus(refresh === '1');
    return data;
  }

  /**
   * 供服务器 crontab 每天调用，没有登录态所以不走 AdminJwtGuard，
   * 用 .env 里的 OPS_ALERT_TOKEN 做单一凭据；未配置时直接禁用（宁可漏报，不敞开一个公网写接口）。
   */
  @Post('ops/alert-check')
  async alertCheck(@Body() body: { token?: string }) {
    const expected = process.env.OPS_ALERT_TOKEN;
    if (!expected) throw new ServiceUnavailableException('OPS_ALERT_TOKEN 未配置，告警接口已禁用');
    if (!secretsEqual(body?.token, expected)) throw new UnauthorizedException('token 不正确');

    const data = await this.opsHealthService.runAlertCheck();
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('system/settings')
  async getSystemSettings() {
    return this.systemSettingsService.getAdminSettings();
  }

  @UseGuards(AdminJwtGuard)
  @Put('system/settings')
  async updateSystemSettings(
    @Body() dto: UpdateSystemSettingsDto,
    @Request() req,
  ) {
    return this.systemSettingsService.updateSettings(
      req.user?.username || 'admin',
      clientIpOf(req),
      dto.settings,
    );
  }

  @UseGuards(AdminJwtGuard)
  @Get('feature-requests')
  async getFeatureRequests(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('status') status?: string,
    @Query('keyword') keyword?: string,
  ) {
    return this.featureRequestService.adminList(page, pageSize, status, keyword);
  }

  @UseGuards(AdminJwtGuard)
  @Put('feature-requests/:id')
  async updateFeatureRequest(
    @Param('id') id: string,
    @Body() dto: UpdateFeatureRequestDto,
    @Request() req,
  ) {
    return this.featureRequestService.adminUpdate(
      id,
      dto,
      req.user?.username || 'admin',
      clientIpOf(req),
    );
  }

  @UseGuards(AdminJwtGuard)
  @Delete('feature-requests/:id')
  deleteFeatureRequest(@Param('id') id: string, @Request() req) {
    return this.featureRequestService.remove(id, {
      kind: 'admin',
      username: req.user.username,
      clientIp: clientIpOf(req),
    });
  }

  @UseGuards(AdminJwtGuard)
  @Get('community/posts')
  async getCommunityPosts(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.communityService.getAdminPosts(
      Number(page) || 1,
      Number(pageSize) || 20,
    );
  }

  @UseGuards(AdminJwtGuard)
  @Get('community/posts/:id/interactions')
  async getCommunityInteractions(@Param('id') id: string) {
    return this.communityService.getAdminInteractions(id);
  }

  @UseGuards(AdminJwtGuard)
  @Post('community/posts/:id/hide')
  @HttpCode(200)
  async hideCommunityPost(@Param('id') id: string, @Request() req) {
    return this.communityService.hidePostByAdmin(
      id,
      req.user?.username || 'admin',
      clientIpOf(req),
    );
  }

  @UseGuards(AdminJwtGuard)
  @Get('community/reports')
  async getCommunityReports(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('status') status?: string,
  ) {
    return this.communityService.getAdminReports(
      Number(page) || 1,
      Number(pageSize) || 20,
      status,
    );
  }

  @UseGuards(AdminJwtGuard)
  @Post('community/reports/:id/handle')
  @HttpCode(200)
  async handleCommunityReport(
    @Param('id') id: string,
    @Body() dto: HandleCommunityReportDto,
    @Request() req,
  ) {
    return this.communityService.handleReport(
      id,
      dto.action,
      req.user?.username || 'admin',
      clientIpOf(req),
    );
  }

  @UseGuards(AdminJwtGuard)
  @Get('babies')
  async getBabies(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('keyword') keyword?: string,
    @Query('sort') sort?: string,
    @Query('created') created?: string,
  ) {
    const data = await this.adminBabyService.getBabies(
      Number(page) || 1,
      Number(pageSize) || 20,
      keyword?.trim() || undefined,
      sort || 'active',
      created,
    );
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('babies/:id')
  async getBabyDetail(@Param('id') id: string) {
    const data = await this.adminBabyService.getBabyDetail(id);
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('babies/:id/photos')
  async getBabyPhotos(
    @Request() req,
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const data = await this.adminBabyService.getBabyPhotos(
      id,
      Number(page) || 1,
      Number(pageSize) || 24,
      req.user?.username || 'admin',
      clientIpOf(req),
    );
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('users')
  async getUsers(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('keyword') keyword?: string,
    @Query('created') created?: string,
  ) {
    const data = await this.adminStatsService.getUsers(
      Number(page) || 1,
      Number(pageSize) || 20,
      keyword?.trim() || undefined,
      created,
    );
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('users/:userId')
  async getUserDetail(@Param('userId') userId: string) {
    return this.adminStatsService.getUserDetail(userId);
  }

  @UseGuards(AdminJwtGuard)
  @Get('users/:userId/babies')
  async getUserBabies(@Param('userId') userId: string) {
    const data = await this.adminStatsService.getUserBabies(userId);
    return data;
  }

  /** 注销预览：列出会删掉多少条数据、会牵连到哪些家庭，不可逆操作先看这个再决定 */
  @UseGuards(AdminJwtGuard)
  @Get('users/:userId/deletion-preview')
  async getUserDeletionPreview(@Param('userId') userId: string) {
    const data = await this.userDeletionService.getPlan(userId);
    return data;
  }

  /** 注销账号：删掉他名下的全部数据（含又拍云图片），仅用于用户主动申请，每次执行落审计日志 */
  @UseGuards(AdminJwtGuard)
  @Post('users/:userId/delete')
  async deleteUser(
    @Request() req,
    @Param('userId') userId: string,
    @Body() body: { confirm?: string },
  ) {
    const data = await this.userDeletionService.delete(
      userId,
      req.user?.username || 'admin',
      clientIpOf(req),
      body?.confirm,
    );
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('announcements')
  async listAnnouncements() {
    const data = await this.adminAnnouncementService.list();
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Post('announcements')
  async createAnnouncement(@Body() dto: CreateAnnouncementDto) {
    const data = await this.adminAnnouncementService.create(dto);
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Put('announcements/:id')
  async updateAnnouncement(@Param('id') id: string, @Body() dto: UpdateAnnouncementDto) {
    const data = await this.adminAnnouncementService.update(id, dto);
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Get('notifications/subscriptions')
  async listNotificationSubscriptions(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('keyword') keyword?: string,
    @Query('template') template?: string,
  ) {
    const kind = template === 'review' ? 'review' : 'vaccine';
    const data = await this.notificationService.listSubscribedUsers(
      Number(page) || 1,
      Number(pageSize) || 20,
      keyword?.trim() || undefined,
      kind,
    );
    return data;
  }

  @UseGuards(AdminJwtGuard)
  @Post('notifications/test')
  async sendNotificationTest(
    @Request() req,
    @Body() body: { userId?: string; babyId?: string; template?: 'vaccine' | 'review' },
  ) {
    if (!body?.userId) throw new BadRequestException('请选择已订阅用户');
    const triggeredBy = req.user?.username || 'admin';
    // template=review 走每日回顾模板（字段格式与疫苗不同，各自独立的额度）
    const data = body.template === 'review'
      ? await this.notificationService.sendManualReview(body.userId, triggeredBy)
      : await this.notificationService.sendManualVaccine(body.userId, body.babyId, triggeredBy);
    return data;
  }
}
