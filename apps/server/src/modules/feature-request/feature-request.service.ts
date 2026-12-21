import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { FeatureRequest } from './entities/feature-request.entity';
import { FeatureRequestVote } from './entities/feature-request-vote.entity';
import {
  CreateFeatureRequestDto,
  FEATURE_STATUSES,
  FeatureStatus,
  UpdateFeatureRequestDto,
} from './feature-request.dto';
import { SystemSettingsService } from '../system-settings/system-settings.service';
import { ContentSecurityService } from '../content-security/content-security.service';
import { RateLimitService } from '../../common/rate-limit.service';

const PUBLIC_STATUSES: FeatureStatus[] = [
  'evaluating',
  'planned',
  'in_progress',
  'shipped',
  'not_planned',
];

@Injectable()
export class FeatureRequestService {
  constructor(
    @InjectRepository(FeatureRequest)
    private readonly requests: Repository<FeatureRequest>,
    @InjectRepository(FeatureRequestVote)
    private readonly votes: Repository<FeatureRequestVote>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly systemSettings: SystemSettingsService,
    private readonly contentSecurity: ContentSecurityService,
    private readonly rateLimit: RateLimitService,
  ) {}

  private async ensureEnabled() {
    if (!(await this.systemSettings.isEnabled('featureRequest.enabled'))) {
      throw new ForbiddenException('需求征集暂未开放');
    }
  }

  private publicStatus(value?: string): FeatureStatus | undefined {
    if (!value || value === 'all') return undefined;
    if (!PUBLIC_STATUSES.includes(value as FeatureStatus)) {
      throw new BadRequestException('需求状态筛选不正确');
    }
    return value as FeatureStatus;
  }

  private toItem(row: any) {
    return {
      id: row.id,
      category: row.category,
      title: row.title,
      content: row.content,
      status: row.status,
      officialReply: row.officialReply || null,
      replyUpdatedAt: row.replyUpdatedAt || null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      author: {
        nickname: row.nickname || '微信用户',
        avatar: row.avatar || null,
      },
      voteCount: Number(row.voteCount || 0),
      votedByMe: Number(row.votedByMe) === 1,
    };
  }

  private async selectRows(
    where: string,
    params: { viewerId?: string; values: any[] },
    order: string,
    limit: number,
    offset: number,
  ) {
    return this.dataSource.query(
      `SELECT fr.id, fr.category, fr.title, fr.content, fr.status,
              fr.official_reply AS officialReply, fr.reply_updated_at AS replyUpdatedAt,
              fr.created_at AS createdAt, fr.updated_at AS updatedAt,
              CASE WHEN fr.author_user_id = 'historical-feedback'
                   THEN '用户反馈（历史整理）' ELSE u.nickname END AS nickname,
              u.avatar,
              (SELECT COUNT(*) FROM feature_request_votes v WHERE v.request_id = fr.id) AS voteCount,
              EXISTS(SELECT 1 FROM feature_request_votes v WHERE v.request_id = fr.id AND v.user_id = ?) AS votedByMe
       FROM feature_requests fr LEFT JOIN users u ON u.id = fr.author_user_id
       WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`,
      [params.viewerId || '', ...params.values, limit, offset],
    );
  }

  async list(
    viewerId: string | undefined,
    pageInput: unknown,
    pageSizeInput: unknown,
    statusInput?: string,
    sortInput?: string,
  ) {
    await this.ensureEnabled();
    const page = Math.max(1, Math.floor(Number(pageInput)) || 1);
    const pageSize = Math.min(
      Math.max(Math.floor(Number(pageSizeInput)) || 10, 1),
      20,
    );
    const status = this.publicStatus(statusInput);
    const sort =
      sortInput === 'popular'
        ? 'voteCount DESC, fr.created_at DESC, fr.id DESC'
        : 'fr.created_at DESC, fr.id DESC';
    const statusSql = status ? 'fr.status = ?' : "fr.status <> 'hidden'";
    const values = status ? [status] : [];
    const [countRow] = await this.dataSource.query(
      `SELECT COUNT(*) AS total FROM feature_requests fr WHERE ${statusSql}`,
      values,
    );
    const total = Number(countRow.total);
    const rows = await this.selectRows(
      statusSql,
      { viewerId, values },
      sort,
      pageSize,
      (page - 1) * pageSize,
    );
    return {
      items: rows.map((row) => this.toItem(row)),
      total,
      page,
      pageSize,
      hasMore: page * pageSize < total,
    };
  }

  async detail(viewerId: string | undefined, id: string) {
    await this.ensureEnabled();
    const rows = await this.selectRows(
      "fr.id = ? AND fr.status <> 'hidden'",
      { viewerId, values: [id] },
      'fr.id',
      1,
      0,
    );
    if (!rows[0]) throw new NotFoundException('需求不存在或暂未公开');
    return this.toItem(rows[0]);
  }

  async create(userId: string, dto: CreateFeatureRequestDto) {
    await this.ensureEnabled();
    this.rateLimit.assert('feature-request-create', userId);
    const title = dto.title.trim();
    const content = dto.content.trim();
    if (title.length < 4 || content.length < 10)
      throw new BadRequestException('请补充完整的需求说明');
    await this.contentSecurity.checkUserTexts(userId, [title, content]);
    const saved = await this.requests.save(
      this.requests.create({
        authorUserId: userId,
        category: dto.category,
        title,
        content,
        status: 'evaluating',
      }),
    );
    return this.detail(userId, saved.id);
  }

  private async ensurePublic(id: string) {
    const request = await this.requests.findOne({ where: { id } });
    if (!request || request.status === 'hidden')
      throw new NotFoundException('需求不存在或暂未公开');
  }

  async setVote(userId: string, id: string, vote: boolean) {
    await this.ensureEnabled();
    await this.ensurePublic(id);
    this.rateLimit.assert('feature-request-vote', userId);
    if (vote) {
      await this.votes.query(
        'INSERT IGNORE INTO feature_request_votes (id, request_id, user_id) VALUES (UUID(), ?, ?)',
        [id, userId],
      );
    } else {
      await this.votes.delete({ requestId: id, userId });
    }
    return {
      voted: vote,
      voteCount: await this.votes.count({ where: { requestId: id } }),
    };
  }

  async adminList(
    pageInput: unknown,
    pageSizeInput: unknown,
    statusInput?: string,
    keywordInput?: string,
  ) {
    const page = Math.max(1, Math.floor(Number(pageInput)) || 1);
    const pageSize = Math.min(
      Math.max(Math.floor(Number(pageSizeInput)) || 20, 1),
      50,
    );
    const values: any[] = [];
    const filters: string[] = [];
    if (statusInput && statusInput !== 'all') {
      if (!FEATURE_STATUSES.includes(statusInput as FeatureStatus))
        throw new BadRequestException('需求状态不正确');
      filters.push('fr.status = ?');
      values.push(statusInput);
    }
    const keyword = String(keywordInput || '')
      .trim()
      .slice(0, 60);
    if (keyword) {
      filters.push('(fr.title LIKE ? OR fr.content LIKE ?)');
      values.push(`%${keyword}%`, `%${keyword}%`);
    }
    const where = filters.length ? filters.join(' AND ') : '1 = 1';
    const [countRow] = await this.dataSource.query(
      `SELECT COUNT(*) AS total FROM feature_requests fr WHERE ${where}`,
      values,
    );
    const rows = await this.selectRows(
      where,
      { viewerId: '', values },
      'fr.created_at DESC, fr.id DESC',
      pageSize,
      (page - 1) * pageSize,
    );
    return {
      items: rows.map((row) => this.toItem(row)),
      total: Number(countRow.total),
      page,
      pageSize,
      hasMore: page * pageSize < Number(countRow.total),
    };
  }

  async adminUpdate(
    id: string,
    dto: UpdateFeatureRequestDto,
    actor: string,
    clientIp: string | null,
  ) {
    if (dto.status === undefined && dto.officialReply === undefined)
      throw new BadRequestException('没有需要更新的内容');
    const previous = await this.requests.findOne({ where: { id } });
    if (!previous) throw new NotFoundException('需求不存在');
    const reply =
      dto.officialReply === undefined
        ? undefined
        : dto.officialReply.trim() || null;
    await this.dataSource.transaction(async (manager) => {
      const changes: Partial<FeatureRequest> = {};
      if (dto.status !== undefined) changes.status = dto.status;
      if (reply !== undefined) {
        changes.officialReply = reply;
        changes.replyUpdatedAt = new Date();
      }
      await manager.update(FeatureRequest, id, changes);
      await manager.query(
        `INSERT INTO admin_audit_logs (id, admin_username, action, target_type, target_id, detail, client_ip, created_at)
         VALUES (UUID(), ?, ?, ?, ?, ?, ?, NOW())`,
        [
          actor,
          'update_feature_request',
          'feature_request',
          id,
          JSON.stringify({
            from: {
              status: previous.status,
              officialReply: previous.officialReply,
            },
            to: {
              status: dto.status ?? previous.status,
              officialReply: reply ?? previous.officialReply,
            },
          }),
          clientIp,
        ],
      );
    });
    return this.requests.findOne({ where: { id } });
  }
}
