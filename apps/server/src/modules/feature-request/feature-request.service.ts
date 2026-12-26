import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { FeatureRequest } from './entities/feature-request.entity';
import { FeatureRequestReplyRead } from './entities/feature-request-reply-read.entity';
import { FeatureRequestVote } from './entities/feature-request-vote.entity';
import { AdminAuditLog } from '../admin/entities/admin-audit-log.entity';
import {
  CreateFeatureRequestDto,
  FEATURE_STATUSES,
  FeatureStatus,
  UpdateFeatureRequestDto,
} from './feature-request.dto';
import { SystemSettingsService } from '../system-settings/system-settings.service';
import { ContentSecurityService } from '../content-security/content-security.service';
import { RateLimitService } from '../../common/rate-limit.service';

// 保留微秒，避免 JS Date 截断后误把新回复标为已读。
const REPLY_VERSION = "DATE_FORMAT(fr.reply_updated_at, '%Y%m%d%H%i%s%f')";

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
              fr.author_user_id AS authorUserId,
              fr.official_reply AS officialReply, fr.reply_updated_at AS replyUpdatedAt,
              ${REPLY_VERSION} AS replyVersion, fr.created_at AS createdAt, fr.updated_at AS updatedAt,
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
    return {
      ...this.toItem(rows[0]),
      replyVersion: rows[0].replyVersion,
      canDelete: !!viewerId && rows[0].authorUserId === viewerId,
    };
  }

  async unreadReplies(userId: string, pageInput: unknown, sizeInput?: string) {
    if (!(await this.systemSettings.isEnabled('featureRequest.enabled'))) {
      return { items: [], total: 0, hasMore: false };
    }
    const page = Math.max(1, Math.floor(Number(pageInput)) || 1);
    // 我的只取数量，首页只取最新一条，消息中心按 20 条分页。
    const pageSize = sizeInput === '0' ? 0 : sizeInput === '1' ? 1 : 20;
    // 按参与者索引找候选需求，作者自己附议时 UNION 去重。
    const from = `FROM (
        SELECT id FROM feature_requests WHERE author_user_id = ?
        UNION
        SELECT v.request_id FROM feature_request_votes v
        JOIN feature_requests f ON f.id = v.request_id
        WHERE v.user_id = ? AND v.created_at <= f.reply_updated_at
      ) mine
      JOIN feature_requests fr ON fr.id = mine.id
      LEFT JOIN feature_request_reply_reads r ON r.request_id = fr.id AND r.user_id = ?
      WHERE fr.status <> 'hidden' AND fr.official_reply IS NOT NULL
        AND fr.official_reply <> '' AND fr.reply_updated_at IS NOT NULL
        AND (r.reply_updated_at IS NULL OR r.reply_updated_at < fr.reply_updated_at)`;
    const args = [userId, userId, userId];
    const [count] = await this.dataSource.query(`SELECT COUNT(*) AS total ${from}`, args);
    const total = Number(count.total);
    const offset = (page - 1) * pageSize;
    if (!pageSize || offset >= total) return { items: [], total, hasMore: false };
    const items = await this.dataSource.query(
      `SELECT fr.id, fr.title, fr.reply_updated_at AS replyUpdatedAt ${from}
       ORDER BY fr.reply_updated_at DESC, fr.id DESC LIMIT ? OFFSET ?`,
      [...args, pageSize, offset],
    );
    return { items, total, hasMore: offset + pageSize < total };
  }

  async markReplyRead(userId: string, id: string, version: string) {
    await this.ensureEnabled();
    await this.dataSource.transaction(async (manager) => {
      await this.lockRequest(manager, id);
      await manager.query(
        `INSERT INTO feature_request_reply_reads (user_id, request_id, reply_updated_at)
         SELECT ?, fr.id, fr.reply_updated_at FROM feature_requests fr
         WHERE fr.id = ? AND fr.official_reply IS NOT NULL
           AND ${REPLY_VERSION} = ?
           AND (fr.author_user_id = ? OR EXISTS (
             SELECT 1 FROM feature_request_votes v WHERE v.request_id = fr.id
               AND v.user_id = ? AND v.created_at <= fr.reply_updated_at
           ))
         ON DUPLICATE KEY UPDATE reply_updated_at = fr.reply_updated_at`,
        [userId, id, version, userId, userId],
      );
    });
    return { success: true };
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

  // 附议、已读、后台处理和删除先锁同一条需求，避免删除后并发写入孤立记录。
  private async lockRequest(manager: EntityManager, id: string, includeHidden = false) {
    const request = await manager.findOne(FeatureRequest, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!request || (!includeHidden && request.status === 'hidden'))
      throw new NotFoundException('需求不存在或暂未公开');
    return request;
  }

  async remove(
    id: string,
    actor:
      | { kind: 'author'; userId: string }
      | { kind: 'admin'; username: string; clientIp: string | null },
  ) {
    if (actor.kind === 'author') await this.ensureEnabled();
    await this.dataSource.transaction(async (manager) => {
      const request = await this.lockRequest(manager, id, actor.kind === 'admin');
      if (actor.kind === 'author' && request.authorUserId !== actor.userId)
        throw new ForbiddenException('只能删除自己提交的需求');

      await manager.delete(FeatureRequestReplyRead, { requestId: request.id });
      await manager.delete(FeatureRequestVote, { requestId: request.id });
      await manager.delete(FeatureRequest, request.id);
      if (actor.kind === 'admin') {
        await manager.insert(AdminAuditLog, {
          adminUsername: actor.username,
          action: 'delete_feature_request',
          targetType: 'feature_request',
          targetId: request.id,
          detail: JSON.stringify({ status: request.status }),
          clientIp: actor.clientIp,
        });
      }
    });
    return { success: true };
  }

  async setVote(userId: string, id: string, vote: boolean) {
    await this.ensureEnabled();
    this.rateLimit.assert('feature-request-vote', userId);
    return this.dataSource.transaction(async (manager) => {
      await this.lockRequest(manager, id);
      const votes = manager.getRepository(FeatureRequestVote);
      if (vote) {
        await votes.query(
          'INSERT IGNORE INTO feature_request_votes (id, request_id, user_id) VALUES (UUID(), ?, ?)',
          [id, userId],
        );
      } else {
        await votes.delete({ requestId: id, userId });
      }
      return {
        voted: vote,
        voteCount: await votes.count({ where: { requestId: id } }),
      };
    });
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
    const reply =
      dto.officialReply === undefined
        ? undefined
        : dto.officialReply.trim() || null;
    await this.dataSource.transaction(async (manager) => {
      const previous = await this.lockRequest(manager, id, true);
      const status = dto.status ?? previous.status;
      if (reply !== undefined && reply !== previous.officialReply) {
        await manager.update(FeatureRequest, id, {
          status,
          officialReply: reply,
          replyUpdatedAt: reply ? () => 'NOW(6)' : null,
        });
      } else if (status !== previous.status) {
        await manager.update(FeatureRequest, id, { status });
      }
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
              officialReply: reply === undefined ? previous.officialReply : reply,
            },
          }),
          clientIp,
        ],
      );
    });
    return this.requests.findOne({ where: { id } });
  }
}
