import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'crypto';
import { Repository } from 'typeorm';
import { Announcement } from '../announcement/entities/announcement.entity';
import { CreateAnnouncementDto } from './dto/create-announcement.dto';
import { UpdateAnnouncementDto } from './dto/update-announcement.dto';

@Injectable()
export class AdminAnnouncementService {
  constructor(
    @InjectRepository(Announcement)
    private readonly announcementRepository: Repository<Announcement>,
  ) {}

  list() {
    return this.announcementRepository.find({ order: { createdAt: 'DESC' } });
  }

  async create(dto: CreateAnnouncementDto) {
    const announcement = this.announcementRepository.create({
      id: `admin-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`,
      title: dto.title,
      content: dto.content,
      isActive: dto.isActive ?? true,
      forcePopup: dto.forcePopup ?? true,
      publishedAt: new Date(),
    });
    const saved = await this.announcementRepository.save(announcement);
    await this.demoteOtherPopups(saved);
    return saved;
  }

  async update(id: string, dto: UpdateAnnouncementDto) {
    const announcement = await this.announcementRepository.findOneBy({ id });
    if (!announcement) {
      throw new NotFoundException('公告不存在');
    }

    Object.assign(announcement, dto);
    const saved = await this.announcementRepository.save(announcement);
    await this.demoteOtherPopups(saved);
    return saved;
  }

  /**
   * 弹窗强提醒全局互斥：强提醒位只有一个，开启某条（且启用）后自动关掉其它条，
   * 避免多条强提醒排队轰炸用户。停用/仅列表保存时不处理，弹窗位等管理员显式转移。
   */
  private async demoteOtherPopups(kept: Announcement) {
    if (!kept.forcePopup || !kept.isActive) return;
    await this.announcementRepository
      .createQueryBuilder()
      .update(Announcement)
      .set({ forcePopup: false })
      .where('id != :id', { id: kept.id })
      .andWhere('force_popup = 1')
      .execute();
  }
}
