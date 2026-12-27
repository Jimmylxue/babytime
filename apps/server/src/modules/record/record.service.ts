import { Baby } from '../baby/entities/baby.entity';
import { ConflictException, Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, IsNull, Not, Repository } from 'typeorm';
import { Record, RecordType } from './entities/record.entity';
import { CreateRecordDto } from './dto/create-record.dto';
import { UpdateRecordDto } from './dto/update-record.dto';
import { BabyService } from '../baby/baby.service';
import { ContentSecurityService } from '../content-security/content-security.service';
import { SystemSettingsService } from '../system-settings/system-settings.service';
import { CdnCleanupService } from '../upload/cdn-cleanup.service';
import { RecordQueryService } from './record-query.service';

/** GET /record/baby/:babyId 的单次返回上限，见 findAllByBaby */
const HISTORY_LIMIT = 500;

/**
 * 记录增删改（写路径）。统计/明细查询在 RecordQueryService，这里代理转发，
 * 控制器注入点保持单一 RecordService 不变。
 */
@Injectable()
export class RecordService {
  constructor(
    @InjectRepository(Record)
    private recordRepository: Repository<Record>,
    private babyService: BabyService,
    private contentSecurity: ContentSecurityService,
    private queryService: RecordQueryService,
    private cleanup: CdnCleanupService,
    private systemSettings: SystemSettingsService,
  ) {}

  // 记录里允许用户自由填写的文本字段，创建/更新时统一过内容安全检测
  /**
   * 记录配图：最多 9 张（与微信 chooseImage 单次上限一致），
   * 去空、去重、截断，避免客户端传进超大数组把 json 列撑爆。
   */
  private normalizePhotoUrls(urls?: string[] | null): string[] | null {
    if (!Array.isArray(urls)) return null;
    const cleaned = [...new Set(urls.map((url) => (url || '').trim()).filter(Boolean))];
    if (cleaned.length === 0) return null;
    return cleaned.slice(0, 9);
  }

  private recordTextFields(dto: CreateRecordDto | UpdateRecordDto) {
    return [
      dto.note,
      dto.foodName,
      dto.medicineName,
      dto.medicineDose,
      dto.vaccineName,
      dto.vaccineHospital,
      dto.outdoorLocation,
    ];
  }

  async create(userId: string, createRecordDto: CreateRecordDto, guestId?: string) {
    if (guestId && ![RecordType.FEEDING, RecordType.SLEEP, RecordType.DIAPER].includes(createRecordDto.type)) {
      throw new BadRequestException('不支持导入该类型');
    }
    const imageUploadEnabled = await this.systemSettings.isEnabled(
      'record.imageUploadEnabled',
    );
    // 一键提审模式：尿布专用照片同样是 UGC 图片上传，提审期间不接受新图
    const reviewMode = await this.systemSettings.isEnabled('app.reviewMode');
    if (reviewMode) delete createRecordDto.diaperImage;
    await this.babyService.findOne(createRecordDto.babyId, userId);
    // 只读成员（viewer）不能新增记录
    await this.babyService.assertCanWrite(createRecordDto.babyId, userId);
    this.validateHeightWeightDate(createRecordDto.type, createRecordDto.startTime);
    this.validateHeightWeightValues(
      createRecordDto.type,
      createRecordDto.height,
      createRecordDto.weight,
    );

    // 混合喂养时，若未显式传入总奶量，用母乳量+奶粉量归一化，保持 amount 语义为"总奶量"
    if (
      createRecordDto.type === 'feeding' &&
      createRecordDto.feedingMethod === 'mixed' &&
      createRecordDto.amount == null
    ) {
      const breast = createRecordDto.breastAmount || 0;
      const formula = createRecordDto.formulaAmount || 0;
      if (breast || formula) {
        createRecordDto.amount = breast + formula;
      }
    }

    await this.contentSecurity.checkUserTexts(userId, this.recordTextFields(createRecordDto));

    const record = this.recordRepository.create({
      ...createRecordDto,
      // 配图总闸关闭时静默置空：客户端入口已隐藏，避免在途编辑被 403 卡死
      photoUrls: imageUploadEnabled
        ? (this.normalizePhotoUrls(createRecordDto.photoUrls) as any)
        : null,
      actorUserId: userId,
    });
    if (record.type === RecordType.SLEEP && !record.endTime && record.duration == null) {
      if (guestId) throw new BadRequestException('请先结束睡眠再导入');
      // 锁同一宝宝的档案，避免两位家人同时点入睡时产生两个计时。
      return this.recordRepository.manager.transaction(async manager => {
        await manager.findOneOrFail(Baby, { where: { id: record.babyId }, lock: { mode: 'pessimistic_write' } });
        const active = await manager.findOneBy(Record, {
          babyId: record.babyId, type: RecordType.SLEEP, endTime: IsNull(), duration: IsNull(),
        });
        if (active) throw new ConflictException('宝宝已在睡眠计时中');
        return manager.save(record);
      });
    }
    if (!guestId) return this.recordRepository.save(record);

    // 游客记录的本地 UUID 同时是导入幂等键。只 INSERT，避免 save 在重试时更新已有记录。
    record.id = guestId;
    try {
      await this.recordRepository.insert(record);
    } catch (error) {
      if (error?.code !== 'ER_DUP_ENTRY') throw error;
      const existing = await this.recordRepository.findOneBy({ id: guestId });
      if (!existing || existing.actorUserId !== userId || existing.babyId !== record.babyId ||
          existing.type !== record.type) {
        throw new ConflictException('该记录已归档，请核对原宝宝档案');
      }
    }
    return { id: guestId, babyId: record.babyId };
  }

  async findAllByBaby(userId: string, babyId: string, date?: string) {
    await this.babyService.findOne(babyId, userId);

    const where: any = { babyId };

    if (date) {
      const start = new Date(date);
      start.setHours(0, 0, 0, 0);
      const end = new Date(date);
      end.setHours(23, 59, 59, 999);
      where.startTime = Between(start, end);
    }

    return this.recordRepository.find({
      where,
      order: { startTime: 'DESC' },
      // 不传 date 时这里原本是「该宝宝的全部历史记录」，重度用户两年后是几千条、好几 MB JSON。
      // 单日也不可能超过这个数，所以两个分支共用一个上限（小程序端目前不走无 date 分支，
      // 列表数据来自 /record/summary，这个上限是给直连接口的人兜底）。
      take: HISTORY_LIMIT,
    });
  }

  async getVisitSummary(userId: string, babyId: string, days: number) {
    await this.babyService.findOne(babyId, userId);
    const safeDays = [3, 7, 14].includes(days) ? days : 7;
    const end = new Date();
    const start = new Date(end);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - safeDays + 1);
    const [records, height, weight] = await Promise.all([
      this.recordRepository.find({
        where: { babyId, type: In([RecordType.TEMPERATURE, RecordType.MEDICINE,
          RecordType.FEEDING, RecordType.DIAPER, RecordType.SLEEP]), startTime: Between(start, end) },
        select: ['id', 'type', 'startTime', 'endTime', 'temperature', 'medicineName', 'medicineDose',
          'feedingMethod', 'amount', 'duration', 'diaperStatus', 'note'],
        order: { startTime: 'DESC' }, take: 1001,
      }),
      this.recordRepository.findOne({ where: { babyId, type: RecordType.HEIGHT_WEIGHT, height: Not(IsNull()), startTime: Between(new Date(0), end) },
        select: ['startTime', 'height'], order: { startTime: 'DESC' } }),
      this.recordRepository.findOne({ where: { babyId, type: RecordType.HEIGHT_WEIGHT, weight: Not(IsNull()), startTime: Between(new Date(0), end) },
        select: ['startTime', 'weight'], order: { startTime: 'DESC' } }),
    ]);
    return { days: safeDays, start, end, records: records.slice(0, 1000), truncated: records.length > 1000, height, weight };
  }

  async findVaccinesByBaby(userId: string, babyId: string) {
    await this.babyService.findOne(babyId, userId);
    return this.recordRepository.find({
      where: { babyId, type: RecordType.VACCINE },
      order: { startTime: 'ASC' },
    });
  }

  async findOne(id: string, userId: string) {
    const record = await this.recordRepository.findOne({
      where: { id },
      relations: ['baby'],
    });

    if (!record) {
      throw new NotFoundException('记录不存在');
    }

    await this.babyService.findOne(record.babyId, userId);
    return record;
  }

  async remove(id: string, userId: string) {
    const record = await this.findOne(id, userId);
    await this.babyService.assertCanWrite(record.babyId, userId);
    await this.recordRepository.remove(record);
    // 换尿布记录有专用配图，其它类型走通用 photoUrls；删记录时两者都要一起清
    this.cleanup.scheduleDelete([record.diaperImage, ...(record.photoUrls || [])]);
    return { success: true };
  }

  async update(id: string, userId: string, updateRecordDto: UpdateRecordDto) {
    const imageUploadEnabled = await this.systemSettings.isEnabled(
      'record.imageUploadEnabled',
    );
    const reviewMode = await this.systemSettings.isEnabled('app.reviewMode');
    // 总闸关闭时剥离配图字段：本次编辑不改配图，已有配图原样保留
    if (!imageUploadEnabled) delete updateRecordDto.photoUrls;
    // 提审模式连尿布专用照片一起剥离（同样是「本次不改」，原图保留）
    if (reviewMode) delete updateRecordDto.diaperImage;
    const record = await this.findOne(id, userId);
    await this.babyService.assertCanWrite(record.babyId, userId);
    const finishSleep = updateRecordDto.finishSleep;
    delete updateRecordDto.finishSleep;
    if (finishSleep) {
      if (record.type !== RecordType.SLEEP || !updateRecordDto.endTime) {
        throw new BadRequestException('请选择睡眠记录和起床时间');
      }
      const endTime = new Date(updateRecordDto.endTime);
      const elapsed = endTime.getTime() - record.startTime.getTime();
      if (elapsed <= 0 || elapsed > 86400000) throw new BadRequestException('请核对入睡和起床时间');
      const duration = Math.max(1, Math.round(elapsed / 60000));
      const result = await this.recordRepository.update(
        { id, startTime: record.startTime, endTime: IsNull(), duration: IsNull() },
        { endTime, duration },
      );
      if (!result.affected) throw new ConflictException('睡眠记录已变更，请刷新');
      return { ...record, endTime, duration };
    }
    if (updateRecordDto.startTime) {
      this.validateHeightWeightDate(record.type, updateRecordDto.startTime);
    }
    this.validateHeightWeightValues(
      record.type,
      updateRecordDto.height === undefined ? record.height : updateRecordDto.height,
      updateRecordDto.weight === undefined ? record.weight : updateRecordDto.weight,
    );

    // 混合喂养时，若未显式传入总奶量，用母乳量+奶粉量归一化，保持 amount 语义为"总奶量"
    const feedingMethod = updateRecordDto.feedingMethod ?? record.feedingMethod;
    if (
      record.type === RecordType.FEEDING &&
      feedingMethod === 'mixed' &&
      updateRecordDto.amount == null &&
      (updateRecordDto.breastAmount != null || updateRecordDto.formulaAmount != null)
    ) {
      const breast = updateRecordDto.breastAmount ?? record.breastAmount ?? 0;
      const formula = updateRecordDto.formulaAmount ?? record.formulaAmount ?? 0;
      updateRecordDto.amount = breast + formula;
    }

    // Object.assign 之后拿不到旧图，先存一份用于清理
    const previousDiaperImage = record.diaperImage;
    const previousPhotoUrls = record.photoUrls || [];
    Object.assign(record, updateRecordDto);
    // 配图同样要规范化（去重/截断到 9 张）；DTO 里没传就不动原值
    if (updateRecordDto.photoUrls !== undefined) {
      record.photoUrls = this.normalizePhotoUrls(updateRecordDto.photoUrls) as any;
    }
    await this.contentSecurity.checkUserTexts(userId, this.recordTextFields(updateRecordDto));
    const saved = await this.recordRepository.save(record);

    if (saved.diaperImage !== previousDiaperImage) {
      this.cleanup.scheduleDelete([previousDiaperImage]);
    }
    // 只清理「本次被移除的」配图，保留仍在用的，避免误删还在展示的图
    if (updateRecordDto.photoUrls !== undefined) {
      const next = new Set(saved.photoUrls || []);
      const removed = previousPhotoUrls.filter((url) => !next.has(url));
      if (removed.length) this.cleanup.scheduleDelete(removed);
    }
    return saved;
  }

  private validateHeightWeightDate(type: RecordType, startTime: string) {
    if (type !== RecordType.HEIGHT_WEIGHT) return;

    const selectedDate = new Date(startTime);
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);
    if (selectedDate > endOfToday) {
      throw new BadRequestException('测量日期不能晚于今天');
    }
  }

  private validateHeightWeightValues(
    type: RecordType,
    height: number | null | undefined,
    weight: number | null | undefined,
  ) {
    if (type === RecordType.HEIGHT_WEIGHT && height == null && weight == null) {
      throw new BadRequestException('身高和体重至少填写一项');
    }
  }

  // ── 查询代理：实现见 RecordQueryService ──

  getTodaySummary(userId: string, babyId: string) {
    return this.queryService.getTodaySummary(userId, babyId);
  }

  getStats(userId: string, babyId: string, days = 7) {
    return this.queryService.getStats(userId, babyId, days);
  }

  getGrowthTrend(userId: string, babyId: string) {
    return this.queryService.getGrowthTrend(userId, babyId);
  }

  getRecordDetail(
    userId: string,
    babyId: string,
    type: RecordType,
    options: { date?: string; days?: number; page?: number; pageSize?: number; metric?: string },
  ) {
    return this.queryService.getRecordDetail(userId, babyId, type, options);
  }

  getRecordDetailSummary(
    userId: string,
    babyId: string,
    type: RecordType,
    options: { date?: string; days?: number; metric?: string },
  ) {
    return this.queryService.getRecordDetailSummary(userId, babyId, type, options);
  }

  // 健康分析（体温/排便原始点）：同一套委托模式
  getHealthPoints(userId: string, babyId: string, days?: number) {
    return this.queryService.getHealthPoints(userId, babyId, days);
  }

  // Excel 导出：与上面几个查询方法同一套委托模式
  exportRecordsExcel(
    userId: string,
    babyId: string,
    options: { startDate?: string; endDate?: string },
  ) {
    return this.queryService.exportRecordsExcel(userId, babyId, options);
  }
}
