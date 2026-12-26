import { Injectable, NotFoundException, ForbiddenException, ConflictException, BadRequestException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, In, DataSource } from 'typeorm';
import { Baby } from './entities/baby.entity';
import { User } from '../user/entities/user.entity';
import {
  FamilyMember,
  InviteStatus,
  MemberAccess,
} from '../family/entities/family-member.entity';
import { FamilyInvite } from '../family/entities/family-invite.entity';
import { Record } from '../record/entities/record.entity';
import { Photo } from '../photo/entities/photo.entity';
import { Moment } from '../photo/entities/moment.entity';
import { Milestone } from '../milestone/entities/milestone.entity';
import { VaccinePlan } from '../notification/entities/vaccine-plan.entity';
import { Expense } from '../expense/entities/expense.entity';
import { ExpenseBudget } from '../expense/entities/expense-budget.entity';
import { CreateBabyDto, UpdateBabyDto } from './dto/create-baby.dto';
import { ContentSecurityService } from '../content-security/content-security.service';
import { CdnCleanupService } from '../upload/cdn-cleanup.service';
import { CareGuide } from './entities/care-guide.entity';
import { CareGuideDto } from './dto/care-guide.dto';
import { CareItem } from './entities/care-item.entity';
import { CreateCareItemDto } from './dto/care-item.dto';
import { SystemSettingsService } from '../system-settings/system-settings.service';

@Injectable()
export class BabyService {
  constructor(
    @InjectRepository(Baby)
    private babyRepository: Repository<Baby>,
    @InjectRepository(FamilyMember)
    private familyRepository: Repository<FamilyMember>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private contentSecurity: ContentSecurityService,
    private cleanup: CdnCleanupService,
    private systemSettings: SystemSettingsService,
  ) {}

  /** 一键提审模式：家庭成员间共享的自由文本属于审核点名的 UGC 面，提审期间整块关闭 */
  private async assertReviewAvailable(message: string) {
    if (await this.systemSettings.isEnabled('app.reviewMode')) {
      throw new ForbiddenException(message);
    }
  }

  async getCareGuide(babyId: string, userId: string) {
    await this.assertReviewAvailable('照护说明暂未开放');
    await this.findOne(babyId, userId);
    const guide = await this.dataSource.getRepository(CareGuide).findOne({ where: { babyId } });
    const access = await this.resolveAccessLevel(babyId, userId);
    return { content: guide?.content || '', version: guide?.version || 0,
      updatedAt: guide?.updatedAt || null, canWrite: access !== MemberAccess.VIEWER };
  }

  async getCareItems(babyId: string, userId: string) {
    await this.assertReviewAvailable('家庭待办暂未开放');
    const access = await this.resolveAccessLevel(babyId, userId);
    const items = await this.dataSource.getRepository(CareItem).find({ where: { babyId }, order: { createdAt: 'DESC' }, take: 500 });
    return { items, canWrite: access !== MemberAccess.VIEWER };
  }

  async createCareItem(babyId: string, userId: string, dto: CreateCareItemDto) {
    await this.assertReviewAvailable('家庭待办暂未开放');
    await this.assertCanWrite(babyId, userId);
    const title = dto.title.trim();
    if (!title) throw new BadRequestException('请输入内容');
    const repo = this.dataSource.getRepository(CareItem);
    if (await repo.count({ where: { babyId, kind: dto.kind } }) >= 200) throw new BadRequestException('清单已满，请先删除一些项目');
    await this.contentSecurity.checkUserTexts(userId, [title]);
    return repo.save(repo.create({ babyId, kind: dto.kind, title, done: false }));
  }

  async updateCareItem(babyId: string, itemId: string, userId: string, done: boolean) {
    await this.assertReviewAvailable('家庭待办暂未开放');
    await this.assertCanWrite(babyId, userId);
    const repo = this.dataSource.getRepository(CareItem);
    const result = await repo.update({ id: itemId, babyId }, { done });
    if (!result.affected) throw new NotFoundException('项目不存在');
    return repo.findOne({ where: { id: itemId, babyId } });
  }

  async deleteCareItem(babyId: string, itemId: string, userId: string) {
    await this.assertReviewAvailable('家庭待办暂未开放');
    await this.assertCanWrite(babyId, userId);
    const result = await this.dataSource.getRepository(CareItem).delete({ id: itemId, babyId });
    if (!result.affected) throw new NotFoundException('项目不存在');
  }

  async updateCareGuide(babyId: string, userId: string, dto: CareGuideDto) {
    await this.assertReviewAvailable('照护说明暂未开放');
    await this.assertCanWrite(babyId, userId);
    await this.contentSecurity.checkUserTexts(userId, [dto.content]);
    const result = dto.version === 0
      ? await this.dataSource.query(
          'INSERT IGNORE INTO baby_care_guides (baby_id, content, version) VALUES (?, ?, 1)',
          [babyId, dto.content])
      : await this.dataSource.query(
          'UPDATE baby_care_guides SET content = ?, version = version + 1 WHERE baby_id = ? AND version = ?',
          [dto.content, babyId, dto.version]);
    if (result.affectedRows !== 1) throw new ConflictException('家人刚刚更新了说明，请重新加载后再修改');
    return this.getCareGuide(babyId, userId);
  }

  async create(userId: string, createBabyDto: CreateBabyDto) {
    const { gender, birthday, avatar } = createBabyDto;
    const name = createBabyDto.name.trim();
    if (!name) throw new BadRequestException('宝宝名字不能为空');
    await this.contentSecurity.checkUserTexts(userId, [name], 1);
    return this.dataSource.transaction(async manager => {
      // 首次建档时还没有宝宝行可锁，锁定创建者，串行执行同一账号的查重和写入。
      const user = await manager.getRepository(User).findOne({
        select: { id: true },
        where: { id: userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) throw new NotFoundException('用户不存在');
      const babies = manager.getRepository(Baby);
      const matches = await babies.find({
        select: { name: true },
        where: { userId, gender, birthday },
      });
      if (matches.some(baby => baby.name.trim() === name)) {
        // 现有小程序收到成功响应会继续写入出生测量，不能将已有档案当作新建成功返回。
        throw new ConflictException('档案已存在，另一位宝宝请换昵称');
      }
      return babies.save(babies.create({ name, gender, birthday, avatar, userId }));
    });
  }

  async findAllByUser(userId: string) {
    // 自己创建的宝贝
    const myBabies = await this.babyRepository.find({
      where: { userId },
      order: { createdAt: 'DESC' },
    });

    // 作为家庭成员关联的宝贝
    const memberRecords = await this.familyRepository.find({
      where: { userId, status: InviteStatus.ACCEPTED },
      relations: ['baby'],
    });

    // 合并去重，标记是否为创建者
    const allIds = new Set(myBabies.map(b => b.id));
    const merged = myBabies.map(baby => ({ ...baby, isOwner: true, canWrite: true }));
    for (const { baby, accessLevel } of memberRecords) {
      if (baby && !allIds.has(baby.id)) {
        merged.push({ ...baby, isOwner: false, canWrite: accessLevel !== MemberAccess.VIEWER });
        allIds.add(baby.id);
      }
    }

    return merged;
  }

  // 仅按 ID 查找，不做权限检查（供内部服务调用）
  async findById(id: string) {
    const baby = await this.babyRepository.findOne({
      where: { id },
      relations: ['user'],
    });
    if (!baby) {
      throw new NotFoundException('宝贝不存在');
    }
    return baby;
  }

  // 获取创建者的用户信息
  async findOwnerUser(userId: string) {
    const baby = await this.babyRepository.findOne({
      where: { userId },
      relations: ['user'],
      order: { createdAt: 'ASC' },
    });
    return baby?.user || { id: userId };
  }

  // 允许创建者或家庭成员访问
  async findOne(id: string, userId: string) {
    const baby = await this.babyRepository.findOne({
      where: { id },
    });

    if (!baby) {
      throw new NotFoundException('宝贝不存在');
    }

    // 是创建者，直接放行
    if (baby.userId === userId) {
      return baby;
    }

    // 检查是否是家庭成员
    const member = await this.familyRepository.findOne({
      where: { userId, babyId: id, status: InviteStatus.ACCEPTED },
    });

    if (!member) {
      throw new ForbiddenException('无权访问');
    }

    return baby;
  }

  /**
   * 解析当前用户对这个宝宝的权限级别。
   * - 创建者 → owner
   * - 已加入成员 → 其 accessLevel（老数据默认 editor）
   * - 其他 → 抛 403
   *
   * 这是**读权限**的判定；写权限再加一层 assertCanWrite()。
   * 所有需要区分读写的入口都应该走这里，避免每个 service 各写一份 if。
   */
  async resolveAccessLevel(babyId: string, userId: string): Promise<MemberAccess> {
    const baby = await this.babyRepository.findOne({ where: { id: babyId } });
    if (!baby) {
      throw new NotFoundException('宝贝不存在');
    }
    if (baby.userId === userId) {
      return MemberAccess.OWNER;
    }
    const member = await this.familyRepository.findOne({
      where: { userId, babyId, status: InviteStatus.ACCEPTED },
    });
    if (!member) {
      throw new ForbiddenException('无权访问');
    }
    // 线上加列前的历史行可能读出 null（列刚加上、默认值还没回填），按最宽松的 editor 处理，
    // 与「上线不降权」的前提一致
    return (member.accessLevel as MemberAccess) || MemberAccess.EDITOR;
  }

  /**
   * 写操作闸门：只读成员（viewer）不能增删改任何数据。
   *
   * 调用点必须是**所有写入口**：新增/编辑/删除记录、照片、里程碑。
   * 读接口（统计、明细、列表）不调用，viewer 照样能看。
   */
  async assertCanWrite(babyId: string, userId: string): Promise<void> {
    const level = await this.resolveAccessLevel(babyId, userId);
    if (level === MemberAccess.VIEWER) {
      throw new ForbiddenException('你是「只读」成员，不能修改记录');
    }
  }

  /** 仅创建者可访问（用于删除宝贝、管理成员等敏感操作） */
  async creatorOnlyFindOne(id: string, userId: string) {
    const baby = await this.babyRepository.findOne({
      where: { id },
    });

    if (!baby) {
      throw new NotFoundException('宝贝不存在');
    }

    if (baby.userId !== userId) {
      throw new ForbiddenException('仅创建者可操作');
    }

    return baby;
  }

  async update(id: string, userId: string, updateBabyDto: UpdateBabyDto) {
    const baby = await this.findOne(id, userId);
    await this.contentSecurity.checkUserTexts(userId, [updateBabyDto.name], 1);
    const previousAvatar = baby.avatar;
    Object.assign(baby, updateBabyDto);
    const saved = await this.babyRepository.save(baby);
    if (saved.avatar !== previousAvatar) this.cleanup.scheduleDelete([previousAvatar]);
    return saved;
  }

  async remove(id: string, userId: string) {
    const baby = await this.creatorOnlyFindOne(id, userId);

    // 连带要删的图先取出来：事务提交后再交给清理任务，此时回查引用才判得准
    const [photos, milestones, diaperRecords] = await Promise.all([
      this.dataSource.getRepository(Photo).find({ where: { babyId: id }, select: ['url', 'thumbnail'] }),
      this.dataSource.getRepository(Milestone).find({ where: { babyId: id }, select: ['photoUrl'] }),
      this.dataSource.getRepository(Record).find({ where: { babyId: id }, select: ['diaperImage'] }),
    ]);

    // records/photos/family_* 的外键是 RESTRICT，须在同一事务内先清子表再删宝宝；
    // vaccine_plans 虽有 DB 级 CASCADE，也一并显式删除保证幂等
    await this.dataSource.transaction(async (manager) => {
      await manager.delete(Record, { babyId: id });
      await manager.delete(Photo, { babyId: id });
      // moments 也要在 babies 之前删；顺序与注销账号链路保持一致
      await manager.delete(Moment, { babyId: id });
      await manager.delete(Milestone, { babyId: id });
      await manager.delete(VaccinePlan, { babyId: id });
      await manager.delete(Expense, { babyId: id });
      await manager.delete(ExpenseBudget, { babyId: id });
      await manager.delete(CareGuide, { babyId: id });
      await manager.delete(CareItem, { babyId: id });
      await manager.delete(FamilyInvite, { babyId: id });
      await manager.delete(FamilyMember, { babyId: id });
      await manager.delete(Baby, { id });
    });
    this.cleanup.scheduleDelete([
      baby.avatar,
      ...photos.flatMap((photo) => [photo.url, photo.thumbnail]),
      ...milestones.map((milestone) => milestone.photoUrl),
      ...diaperRecords.map((record) => record.diaperImage),
    ]);
    return { success: true };
  }
}
