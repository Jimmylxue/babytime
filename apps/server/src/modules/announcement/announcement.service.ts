import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Announcement } from './entities/announcement.entity';
import { UserAnnouncementRead } from './entities/user-announcement-read.entity';

@Injectable()
export class AnnouncementService {
  constructor(
    @InjectRepository(Announcement)
    private readonly announcementRepository: Repository<Announcement>,
    @InjectRepository(UserAnnouncementRead)
    private readonly readRepository: Repository<UserAnnouncementRead>,
  ) {}

  async findCurrent(userId?: string) {
    const announcement = await this.announcementRepository.findOne({
      where: { isActive: true },
      order: { publishedAt: 'DESC' },
    });
    if (!announcement) return announcement;
    const readIds = await this.getReadIdSet(userId, [announcement.id]);
    return { ...announcement, readByMe: readIds.has(announcement.id) };
  }

  /**
   * 首页弹窗候选：全局强提醒位只有一条（后台开强提醒会互斥替换），
   * 这里再按发布时间倒序取一条，兜底存量数据里可能存在的多条 force_popup=1。
   */
  async findPopup(userId?: string) {
    const announcement = await this.announcementRepository.findOne({
      where: { isActive: true, forcePopup: true },
      order: { publishedAt: 'DESC' },
    });
    if (!announcement) return announcement;
    const readIds = await this.getReadIdSet(userId, [announcement.id]);
    return { ...announcement, readByMe: readIds.has(announcement.id) };
  }

  async list(page = 1, pageSize = 10, userId?: string) {
    const safePage = Math.max(Math.floor(page) || 1, 1);
    const safePageSize = Math.min(Math.max(Math.floor(pageSize) || 10, 1), 20);
    const [rows, total] = await this.announcementRepository.findAndCount({
      where: { isActive: true },
      order: { publishedAt: 'DESC' },
      skip: (safePage - 1) * safePageSize,
      take: safePageSize,
    });
    const readIds = await this.getReadIdSet(userId, rows.map((row) => row.id));
    return {
      items: rows.map((row) => ({ ...row, readByMe: readIds.has(row.id) })),
      total,
      page: safePage,
      pageSize: safePageSize,
      hasMore: safePage * safePageSize < total,
    };
  }

  async getDetail(id: string, userId?: string) {
    const announcement = await this.announcementRepository.findOneBy({ id });
    if (!announcement) {
      throw new NotFoundException('公告不存在');
    }
    const readIds = await this.getReadIdSet(userId, [id]);
    return { ...announcement, readByMe: readIds.has(id) };
  }

  async markRead(userId: string, id: string) {
    const announcement = await this.announcementRepository.findOneBy({ id });
    if (!announcement) {
      throw new NotFoundException('公告不存在');
    }
    // 幂等：靠唯一键去重。不能用 queryBuilder.orIgnore() —— 命中重复行时 insertId=0，
    // TypeORM 回写实体 ID 会抛 "entity id is not set"
    await this.readRepository.query(
      'INSERT IGNORE INTO user_announcement_reads (user_id, announcement_id) VALUES (?, ?)',
      [userId, id],
    );
    return { success: true };
  }

  async getUnreadCount(userId: string) {
    const count = await this.announcementRepository
      .createQueryBuilder('a')
      .leftJoin(
        UserAnnouncementRead,
        'r',
        'r.announcement_id = a.id AND r.user_id = :userId',
        { userId },
      )
      .where('a.is_active = 1')
      .andWhere('r.id IS NULL')
      .getCount();
    return { count };
  }

  private async getReadIdSet(userId: string | undefined, announcementIds: string[]) {
    if (!userId || announcementIds.length === 0) return new Set<string>();
    const rows = await this.readRepository.find({
      where: { userId, announcementId: In(announcementIds) },
    });
    return new Set(rows.map((row) => row.announcementId));
  }
}
