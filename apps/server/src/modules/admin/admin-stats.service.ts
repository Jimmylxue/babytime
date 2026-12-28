import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { expenseCategoryLabel } from '@baby-time/shared';
import { SystemSettingsService } from '../system-settings/system-settings.service';

const ACTIVE_USER_FROM = `
  FROM records r
  INNER JOIN babies b ON b.id = r.baby_id
`;
const ACTIVE_USER_ID = 'COALESCE(r.actor_user_id, b.user_id)';

/**
 * 「今天」一律写成半开区间。DATE(created_at) = CURDATE() 把列包进了函数，
 * created_at 上的索引会直接失效，看板上每一个今日指标都变成全表扫。
 */
const isToday = (column = 'created_at') =>
  `${column} >= CURDATE() AND ${column} < CURDATE() + INTERVAL 1 DAY`;

/** 看板数据分钟级新鲜度就够看，但每个端点每次都要重跑十几个聚合子查询 */
const STATS_CACHE_TTL_MS = 60 * 1000;

// 小应用埋点中文名。客户端点击埋点用当前工具 key，部分历史页面到达埋点仍用旧 key，
// 聚合时统一归并，避免同一个应用在后台拆成两行。
const TOOL_APP_LABELS: Record<string, string> = {
  age_calc: '月龄计算器',
  vaccine_table: '疫苗接种时间表',
  vaccine_catchup: '补种提醒',
  milk_calc: '奶量估算器',
  sleep_calc: '睡眠时长计算器',
  feeding_interval: '喂奶间隔计算器',
  formula_days: '一罐奶粉能喝多久',
  baby_cost: '奶粉尿布月费',
  hospital_bag: '待产包清单',
  milestone: '成长里程碑',
  checkup: '儿保体检',
  health: '健康分析',
  expense: '养娃账本',
  visit: '就诊资料',
  care_guide: '照护说明',
  packing: '出门清单',
  family_list: '家庭待办',
  preparation: '成长准备',
  feature_request: '需求征集',
  monthly_tips: '本月关注',
  community: '育娃圈',
  stool_ai: '便便分析',
};

const TOOL_APP_KEY_ALIASES: Record<string, string> = {
  health_analysis: 'health',
  checkup_schedule: 'checkup',
};

@Injectable()
export class AdminStatsService {
  /**
   * 进程内 TTL 缓存（照抄 OpsHealthService 的做法）。存的是 Promise 而不是结果：
   * 看板打开时并发打来的同一端点只会真正查一次库，失败则立刻丢弃、不缓存 60 秒的错误。
   * 只缓存聚合端点，/admin/users 那类带分页与搜索的不缓存。
   */
  private readonly cache = new Map<string, { at: number; pending: Promise<unknown> }>();

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly systemSettings: SystemSettingsService,
  ) {}

  private cached<T>(key: string, loader: () => Promise<T>): Promise<T> {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < STATS_CACHE_TTL_MS) return hit.pending as Promise<T>;
    const pending = loader().catch((error) => {
      this.cache.delete(key);
      throw error;
    });
    this.cache.set(key, { at: Date.now(), pending });
    return pending;
  }

  getOverview() {
    return this.cached('overview', () => this.loadOverview());
  }

  private async loadOverview() {
    // 疫苗订阅模板未配置时，模板 ID 用空串匹配不到任何行，统计自然为 0。
    const vaccineTemplateId = process.env.WECHAT_SUBSCRIBE_VACCINE_TEMPLATE_ID || '';
    const [row] = await this.dataSource.query(
      `SELECT
        (SELECT COUNT(*) FROM users) AS totalUsers,
        (SELECT COUNT(*) FROM users WHERE ${isToday()}) AS todayUsers,
        (SELECT COUNT(*) FROM babies) AS totalBabies,
        (SELECT COUNT(*) FROM babies WHERE ${isToday()}) AS todayBabies,
        (SELECT COUNT(*) FROM records) AS totalRecords,
        (SELECT COUNT(*) FROM records WHERE ${isToday()}) AS todayRecords,
        (SELECT COUNT(DISTINCT ${ACTIVE_USER_ID}) ${ACTIVE_USER_FROM} WHERE ${isToday('r.created_at')}) AS todayActiveUsers,
        (SELECT COUNT(DISTINCT ${ACTIVE_USER_ID}) ${ACTIVE_USER_FROM} WHERE r.created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)) AS weekActiveUsers,
        (SELECT COUNT(*) FROM photos) AS totalPhotos,
        (SELECT COUNT(*) FROM family_members WHERE status = 'accepted') AS familyMembers,
        (SELECT COUNT(*) FROM users WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)) AS weekNewUsers,
        (SELECT COUNT(DISTINCT user_id) FROM subscription_grants WHERE template_id = ? AND accepted_count > 0) AS vaccineSubscribedUsers,
        (SELECT COUNT(DISTINCT user_id) FROM subscription_grants WHERE template_id = ? AND available_count > 0) AS vaccineAvailableUsers
      `,
      [vaccineTemplateId, vaccineTemplateId],
    );

    return {
      totalUsers: Number(row.totalUsers),
      todayUsers: Number(row.todayUsers),
      weekNewUsers: Number(row.weekNewUsers),
      totalBabies: Number(row.totalBabies),
      todayBabies: Number(row.todayBabies),
      totalRecords: Number(row.totalRecords),
      todayRecords: Number(row.todayRecords),
      todayActiveUsers: Number(row.todayActiveUsers),
      weekActiveUsers: Number(row.weekActiveUsers),
      totalPhotos: Number(row.totalPhotos),
      familyMembers: Number(row.familyMembers),
      // 订阅过疫苗提醒的人数（累计授权 ≥1 次的去重用户）与当前仍有可发送额度的用户数
      vaccineSubscribedUsers: Number(row.vaccineSubscribedUsers),
      vaccineAvailableUsers: Number(row.vaccineAvailableUsers),
      vaccineConfigured: Boolean(vaccineTemplateId),
    };
  }

  getTrends(days: number) {
    // 先归一再当缓存键：否则 days 是任意数字，Map 会被无界的键撑大
    const safeDays = Math.min(Math.max(Math.floor(days) || 30, 1), 90);
    return this.cached(`trends:${safeDays}`, () => this.loadTrends(safeDays));
  }

  private async loadTrends(safeDays: number) {
    // 日期轴以本地时区的自然日为准，缺失的日期补 0。
    const dateList: string[] = [];
    const today = new Date();
    for (let i = safeDays - 1; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      dateList.push(this.formatDate(d));
    }
    const startDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() - safeDays + 1);

    const [newUsers, newBabies, newRecords, activeUsers] = await Promise.all([
      this.dataSource.query(
        `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS date, COUNT(*) AS count
         FROM users WHERE created_at >= ? GROUP BY date`,
        [startDate],
      ),
      this.dataSource.query(
        `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS date, COUNT(*) AS count
         FROM babies WHERE created_at >= ? GROUP BY date`,
        [startDate],
      ),
      this.dataSource.query(
        `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS date, COUNT(*) AS count
         FROM records WHERE created_at >= ? GROUP BY date`,
        [startDate],
      ),
      this.dataSource.query(
        `SELECT DATE_FORMAT(r.created_at, '%Y-%m-%d') AS date, COUNT(DISTINCT ${ACTIVE_USER_ID}) AS count
         ${ACTIVE_USER_FROM} WHERE r.created_at >= ? GROUP BY date`,
        [startDate],
      ),
    ]);

    const toSeries = (rows: any[]) => {
      const countMap = new Map(rows.map((row) => [row.date, Number(row.count)]));
      return dateList.map((date) => ({ date, count: countMap.get(date) ?? 0 }));
    };

    return {
      days: safeDays,
      newUsers: toSeries(newUsers),
      newBabies: toSeries(newBabies),
      newRecords: toSeries(newRecords),
      activeUsers: toSeries(activeUsers),
    };
  }

  getDistribution() {
    return this.cached('distribution', () => this.loadDistribution());
  }

  private async loadDistribution() {
    const [recordTypes, babyGenders] = await Promise.all([
      this.dataSource.query(`SELECT type, COUNT(*) AS count FROM records GROUP BY type`),
      this.dataSource.query(`SELECT gender, COUNT(*) AS count FROM babies GROUP BY gender`),
    ]);

    return {
      recordTypes: recordTypes.map((row) => ({ type: row.type, count: Number(row.count) })),
      babyGenders: babyGenders.map((row) => ({ gender: row.gender, count: Number(row.count) })),
    };
  }

  async getUsers(page: number, pageSize: number, keyword?: string, created?: string) {
    const safePage = Math.max(Math.floor(page) || 1, 1);
    const safePageSize = Math.min(Math.max(Math.floor(pageSize) || 20, 1), 100);
    const offset = (safePage - 1) * safePageSize;

    const conditions: string[] = [];
    const params: any[] = [];
    if (keyword) {
      conditions.push('u.nickname LIKE ?');
      params.push(`%${keyword}%`);
    }
    if (created === 'today') {
      conditions.push(`u.created_at >= CURDATE() AND u.created_at < CURDATE() + INTERVAL 1 DAY`);
    } else if (created === 'week') {
      conditions.push('u.created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)');
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [countRow] = await this.dataSource.query(
      `SELECT COUNT(*) AS total FROM users u ${whereClause}`,
      params,
    );

    const rows = await this.dataSource.query(
      `SELECT u.id, u.nickname, u.avatar, u.open_id AS openId, u.created_at AS createdAt,
        u.acquisition_source AS acquisitionSource,
        (SELECT COUNT(*) FROM babies b WHERE b.user_id = u.id) AS babyCount,
        (SELECT COUNT(*) FROM records r INNER JOIN babies b ON b.id = r.baby_id WHERE b.user_id = u.id) AS recordCount
       FROM users u ${whereClause}
       ORDER BY u.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, safePageSize, offset],
    );

    // 按来源汇总：光有一列看不出「纪念册到底带来多少人」，这里给个总数
    const sourceRows = await this.dataSource.query(
      `SELECT acquisition_source AS source, COUNT(*) AS count FROM users GROUP BY acquisition_source`,
    );
    const sourceCounts = sourceRows.map((row) => ({
      source: row.source || null,
      count: Number(row.count),
    }));

    return {
      list: rows.map((row) => ({
        id: row.id,
        nickname: row.nickname,
        avatar: row.avatar,
        openId: row.openId ? `${String(row.openId).slice(0, 6)}****` : null,
        acquisitionSource: row.acquisitionSource || null,
        babyCount: Number(row.babyCount),
        recordCount: Number(row.recordCount),
        createdAt: row.createdAt,
      })),
      sourceCounts,
      total: Number(countRow.total),
      page: safePage,
      pageSize: safePageSize,
    };
  }

  // 今日活跃用户明细（看板卡片跳转用）。口径与看板一致：
  // 当日产生过记录的去重用户，家人代记的记录算实际操作人。
  async getActiveUsers(page: number, pageSize: number, keyword?: string) {
    const safePage = Math.max(Math.floor(page) || 1, 1);
    const safePageSize = Math.min(Math.max(Math.floor(pageSize) || 20, 1), 100);
    const offset = (safePage - 1) * safePageSize;
    const kw = keyword?.trim();

    const conditions = [isToday('r.created_at')];
    const params: any[] = [];
    if (kw) {
      conditions.push('u.nickname LIKE ?');
      params.push(`%${kw}%`);
    }
    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const fromUsers = `${ACTIVE_USER_FROM} LEFT JOIN users u ON u.id = ${ACTIVE_USER_ID}`;

    const [countRow] = await this.dataSource.query(
      `SELECT COUNT(DISTINCT ${ACTIVE_USER_ID}) AS total ${fromUsers} ${whereClause}`,
      params,
    );
    const rows = await this.dataSource.query(
      `SELECT ${ACTIVE_USER_ID} AS userId,
        MAX(u.nickname) AS nickname, MAX(u.avatar) AS avatar, MAX(u.open_id) AS openId,
        COUNT(*) AS recordCount, MIN(r.created_at) AS firstAt, MAX(r.created_at) AS lastAt
       ${fromUsers}
       ${whereClause}
       GROUP BY ${ACTIVE_USER_ID}
       ORDER BY lastAt DESC, recordCount DESC
       LIMIT ? OFFSET ?`,
      [...params, safePageSize, offset],
    );

    const userIds = rows
      .map((row) => row.userId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);
    const babiesByUser = new Map<string, { id: string; name: string; count: number }[]>();
    if (userIds.length > 0) {
      const babyRows = await this.dataSource.query(
        `SELECT ${ACTIVE_USER_ID} AS userKey, b.id AS babyId, b.name AS babyName, COUNT(*) AS count
         ${ACTIVE_USER_FROM}
         WHERE ${isToday('r.created_at')} AND ${ACTIVE_USER_ID} IN (${userIds.map(() => '?').join(',')})
         GROUP BY userKey, b.id, b.name
         ORDER BY count DESC`,
        userIds,
      );
      babyRows.forEach((item) => {
        const list = babiesByUser.get(item.userKey) ?? [];
        list.push({ id: item.babyId, name: item.babyName, count: Number(item.count) });
        babiesByUser.set(item.userKey, list);
      });
    }

    return {
      list: rows.map((row) => ({
        userId: row.userId,
        nickname: row.nickname || null,
        avatar: row.avatar || null,
        openId: row.openId ? `${String(row.openId).slice(0, 6)}****` : null,
        recordCount: Number(row.recordCount),
        firstAt: row.firstAt,
        lastAt: row.lastAt,
        babies: babiesByUser.get(row.userId) ?? [],
      })),
      total: Number(countRow.total),
      page: safePage,
      pageSize: safePageSize,
    };
  }

  // 全站记录明细（看板「累计记录」卡片跳转用）。日期区间按记录时间 start_time 过滤，
  // 双端按半开区间传到 SQL，避免把列包进 DATE() 导致索引失效。
  async getRecords(
    page: number,
    pageSize: number,
    filters: { keyword?: string; type?: string; from?: string; to?: string },
  ) {
    const safePage = Math.max(Math.floor(page) || 1, 1);
    const safePageSize = Math.min(Math.max(Math.floor(pageSize) || 20, 1), 100);
    const offset = (safePage - 1) * safePageSize;
    const kw = filters.keyword?.trim();

    const conditions: string[] = [];
    const params: any[] = [];
    if (kw) {
      conditions.push('(b.name LIKE ? OR u.nickname LIKE ?)');
      params.push(`%${kw}%`, `%${kw}%`);
    }
    if (filters.type) {
      conditions.push('r.type = ?');
      params.push(filters.type);
    }
    // 非法日期串直接忽略，避免把参数绑成 MySQL 无法解析的 DATETIME
    const dateRe = /^\d{4}-\d{2}-\d{2}$/;
    if (filters.from && dateRe.test(filters.from)) {
      conditions.push('r.start_time >= ?');
      params.push(filters.from);
    }
    if (filters.to && dateRe.test(filters.to)) {
      conditions.push('r.start_time < DATE_ADD(?, INTERVAL 1 DAY)');
      params.push(filters.to);
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const fromSql = `FROM records r
      INNER JOIN babies b ON b.id = r.baby_id
      LEFT JOIN users u ON u.id = r.actor_user_id`;
    const [countRow] = await this.dataSource.query(
      `SELECT COUNT(*) AS total ${fromSql} ${whereClause}`,
      params,
    );
    const rows = await this.dataSource.query(
      `SELECT r.id, r.type, r.start_time AS startTime, r.end_time AS endTime, r.duration, r.amount,
        r.feeding_method AS feedingMethod, r.diaper_status AS diaperStatus,
        r.food_name AS foodName, r.temperature, r.height, r.weight,
        r.medicine_name AS medicineName, r.medicine_dose AS medicineDose,
        r.vaccine_name AS vaccineName, r.vaccine_dose AS vaccineDose,
        r.outdoor_location AS outdoorLocation, r.note, r.created_at AS createdAt,
        b.id AS babyId, b.name AS babyName, u.nickname AS actorNickname
       ${fromSql}
       ${whereClause}
       ORDER BY r.start_time DESC, r.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, safePageSize, offset],
    );

    return {
      list: rows.map((row) => ({
        id: row.id,
        type: row.type,
        startTime: row.startTime,
        endTime: row.endTime,
        duration: row.duration == null ? null : Number(row.duration),
        amount: row.amount == null ? null : Number(row.amount),
        feedingMethod: row.feedingMethod || null,
        diaperStatus: row.diaperStatus || null,
        foodName: row.foodName || null,
        temperature: row.temperature == null ? null : Number(row.temperature),
        height: row.height == null ? null : Number(row.height),
        weight: row.weight == null ? null : Number(row.weight),
        medicineName: row.medicineName || null,
        medicineDose: row.medicineDose || null,
        vaccineName: row.vaccineName || null,
        vaccineDose: row.vaccineDose == null ? null : Number(row.vaccineDose),
        outdoorLocation: row.outdoorLocation || null,
        note: row.note || null,
        createdAt: row.createdAt,
        babyId: row.babyId,
        babyName: row.babyName,
        actorNickname: row.actorNickname || null,
      })),
      total: Number(countRow.total),
      page: safePage,
      pageSize: safePageSize,
    };
  }

  // 全站照片（看板「累计照片」卡片跳转用）。与按宝宝排障查看同一隐私分级：
  // 每次翻页同样落审计日志，照片内容本身不写日志。
  async getPhotos(
    page: number,
    pageSize: number,
    keyword: string | undefined,
    adminUsername: string,
    clientIp: string | null,
  ) {
    const safePage = Math.max(Math.floor(page) || 1, 1);
    const safePageSize = Math.min(Math.max(Math.floor(pageSize) || 48, 1), 100);
    const offset = (safePage - 1) * safePageSize;
    const kw = keyword?.trim();

    const whereClause = kw ? 'WHERE (b.name LIKE ? OR u.nickname LIKE ?)' : '';
    const params: any[] = kw ? [`%${kw}%`, `%${kw}%`] : [];

    const fromSql = `FROM photos p
      INNER JOIN babies b ON b.id = p.baby_id
      LEFT JOIN users u ON u.id = b.user_id`;
    const [countRow] = await this.dataSource.query(
      `SELECT COUNT(*) AS total ${fromSql} ${whereClause}`,
      params,
    );
    const rows = await this.dataSource.query(
      `SELECT p.id, p.url, p.thumbnail, p.photo_date AS photoDate, p.created_at AS createdAt,
        b.id AS babyId, b.name AS babyName, u.nickname AS parentNickname
       ${fromSql}
       ${whereClause}
       ORDER BY p.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, safePageSize, offset],
    );
    const total = Number(countRow.total);

    await this.dataSource.query(
      `INSERT INTO admin_audit_logs
        (id, admin_username, action, target_type, target_id, detail, client_ip, created_at)
       VALUES (UUID(), ?, ?, ?, ?, ?, ?, NOW())`,
      [
        adminUsername,
        'view_photo_gallery',
        'photo_gallery',
        'all',
        JSON.stringify({ page: safePage, pageSize: safePageSize, total, keyword: kw || null }),
        clientIp,
      ],
    );

    return {
      list: rows.map((row) => ({
        id: row.id,
        url: row.url,
        thumbnail: row.thumbnail || null,
        photoDate: row.photoDate,
        createdAt: row.createdAt,
        babyId: row.babyId,
        babyName: row.babyName,
        parentNickname: row.parentNickname || null,
      })),
      total,
      page: safePage,
      pageSize: safePageSize,
    };
  }

  async getUserDetail(userId: string) {
    const [user] = await this.dataSource.query(
      `SELECT u.id, u.nickname, u.avatar, u.open_id AS openId,
        u.created_at AS createdAt, u.last_seen_at AS lastSeenAt,
        u.acquisition_source AS acquisitionSource,
        (SELECT COUNT(*) FROM babies b WHERE b.user_id = u.id) AS babyCount,
        (SELECT COUNT(*) FROM records r INNER JOIN babies b ON b.id = r.baby_id WHERE b.user_id = u.id) AS recordCount
       FROM users u WHERE u.id = ?`, [userId],
    );
    if (!user) throw new NotFoundException('用户不存在');
    const owned = await this.getUserBabies(userId);
    const joined = await this.dataSource.query(
      `SELECT b.id, b.name, b.gender, b.birthday, b.avatar,
        b.created_at AS createdAt, fm.role, fm.access_level AS accessLevel
       FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY baby_id ORDER BY created_at DESC, id DESC) AS memberRank
         FROM family_members WHERE user_id = ? AND status = 'accepted') fm
       INNER JOIN babies b ON b.id = fm.baby_id
       WHERE fm.memberRank = 1 AND b.user_id <> ?
       ORDER BY b.created_at`, [userId, userId],
    );
    return {
      user: {
        id: user.id, nickname: user.nickname, avatar: user.avatar,
        openId: user.openId ? `${String(user.openId).slice(0, 6)}****` : null,
        acquisitionSource: user.acquisitionSource || null,
        createdAt: user.createdAt, lastSeenAt: user.lastSeenAt,
        babyCount: Number(user.babyCount), recordCount: Number(user.recordCount),
      },
      ownedBabies: owned.list,
      joinedBabies: joined,
    };
  }

  // 用户名下宝宝列表（用户列表点「宝宝数」弹窗用）
  async getUserBabies(userId: string) {
    const [user] = await this.dataSource.query(`SELECT id FROM users WHERE id = ?`, [userId]);
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    const rows = await this.dataSource.query(
      `SELECT id, name, gender, birthday, avatar, created_at AS createdAt
       FROM babies WHERE user_id = ?
       ORDER BY created_at`,
      [userId],
    );
    return {
      list: rows.map((row) => ({
        id: row.id,
        name: row.name,
        gender: row.gender,
        birthday: row.birthday,
        avatar: row.avatar,
        createdAt: row.createdAt,
      })),
    };
  }

  // 转化漏斗：注册 → 创建宝宝档案 → 产生首条记录
  getFunnel() {
    return this.cached('funnel', () => this.loadFunnel());
  }

  private async loadFunnel() {
    const [row] = await this.dataSource.query(
      `SELECT
        (SELECT COUNT(*) FROM users) AS totalUsers,
        (SELECT COUNT(DISTINCT b.user_id) FROM babies b WHERE b.user_id IS NOT NULL) AS usersWithBaby,
        (SELECT COUNT(DISTINCT b.user_id) FROM babies b INNER JOIN records r ON r.baby_id = b.id) AS usersWithRecord
      `,
    );

    // 只看已满 24 小时的新账号。按用户聚合，避免多宝宝、多条记录和重复事件放大人数。
    const cohorts = await this.dataSource.query(
      `WITH recent AS (
        SELECT id, created_at, created_at + INTERVAL 1 DAY AS cutoff,
               IF(created_at >= NOW() - INTERVAL 31 DAY, 'recent', 'previous') AS periodKey
        FROM users
        WHERE created_at >= NOW() - INTERVAL 61 DAY AND created_at < NOW() - INTERVAL 1 DAY
      ), profiles AS (
        SELECT u.id, MAX(b.id IS NOT NULL) AS owns,
          MAX(EXISTS(SELECT 1 FROM records r WHERE r.baby_id = b.id
              AND r.created_at < u.cutoff
              AND (r.type <> 'height_weight' OR r.created_at > b.created_at + INTERVAL 60 SECOND)
          )) AS recorded
        FROM recent u LEFT JOIN babies b ON b.user_id = u.id AND b.created_at < u.cutoff
        GROUP BY u.id
      ), events AS (
        SELECT u.id, MAX(e.name = 'profile_view') AS viewed,
          MAX(e.name = 'profile_started') AS started,
          MAX(e.name = 'profile_submit') AS submitted,
          MAX(e.name = 'profile_failed') AS failed,
          MAX(e.name IN ('onboarding_list_failed','onboarding_route_failed')) AS loadFailed,
          MAX(e.name = 'profile_invalid') AS invalid,
          MAX(e.name = 'profile_skip') AS skipped,
          MAX(e.name IN ('first_record_resume','first_record_open')) AS openedRecord,
          MAX(e.name = 'first_record_saved') AS savedRecord,
          MAX(e.name = 'first_record_failed') AS failedRecord
        FROM recent u JOIN user_events e ON e.user_id = u.id
          AND e.created_at >= u.created_at AND e.created_at < u.cutoff
        GROUP BY u.id
      )
      SELECT u.periodKey, COUNT(*) AS registrations,
        SUM(p.owns) AS created, SUM(p.recorded) AS recorded,
        SUM(p.owns = 0 AND EXISTS (
          SELECT 1 FROM family_members f JOIN babies fb ON fb.id = f.baby_id
          WHERE f.user_id = u.id AND f.status = 'accepted' AND f.created_at < u.cutoff
        )) AS familyOnly,
        SUM(e.viewed) AS viewed, SUM(e.started) AS started, SUM(e.submitted) AS submitted,
        SUM(e.failed) AS failed, SUM(e.invalid) AS invalid, SUM(e.skipped) AS skipped,
        SUM(e.loadFailed) AS loadFailed, SUM(e.openedRecord) AS openedRecord,
        SUM(e.savedRecord) AS savedRecord, SUM(e.failedRecord) AS failedRecord
      FROM recent u JOIN profiles p ON p.id = u.id LEFT JOIN events e ON e.id = u.id
      GROUP BY u.periodKey`,
    );

    return {
      activation: ['recent', 'previous'].map(periodKey => {
        const c = cohorts.find(item => item.periodKey === periodKey);
        return {
          periodKey,
          registrations: Number(c?.registrations || 0),
          familyOnly: Number(c?.familyOnly || 0),
          created: Number(c?.created || 0),
          recorded: Number(c?.recorded || 0),
          viewed: Number(c?.viewed || 0),
          started: Number(c?.started || 0),
          submitted: Number(c?.submitted || 0),
          failed: Number(c?.failed || 0),
          invalid: Number(c?.invalid || 0),
          skipped: Number(c?.skipped || 0),
          loadFailed: Number(c?.loadFailed || 0),
          openedRecord: Number(c?.openedRecord || 0),
          savedRecord: Number(c?.savedRecord || 0),
          failedRecord: Number(c?.failedRecord || 0),
        };
      }),
      totalUsers: Number(row.totalUsers),
      usersWithBaby: Number(row.usersWithBaby),
      usersWithRecord: Number(row.usersWithRecord),
    };
  }

  // 新用户活跃情况：注册后 N 天内是否产生过记录
  getRetention(days: number) {
    const safeDays = Math.min(Math.max(Math.floor(days) || 90, 7), 365);
    return this.cached(`retention:${safeDays}`, () => this.loadRetention(safeDays));
  }

  private async loadRetention(safeDays: number) {
    const getExactDay = async (offset: number) => {
      // 三处 DATE(列) = ... 全部换成半开区间，理由同 isToday：包了函数索引就用不上。
      // 这里尤其值：user_events 新建的 (user_id, created_at) 就是为这条相关子查询准备的，
      // 写成 DATE(e.created_at) 的话它只剩 user_id 前缀能用，等于白建。
      const [row] = await this.dataSource.query(
        `SELECT COUNT(*) AS eligible,
          COALESCE(SUM(CASE WHEN
            EXISTS(
              SELECT 1 FROM records r INNER JOIN babies b ON b.id = r.baby_id
              WHERE COALESCE(r.actor_user_id, b.user_id) = u.id
                AND r.created_at >= DATE_ADD(DATE(u.created_at), INTERVAL ? DAY)
                AND r.created_at < DATE_ADD(DATE(u.created_at), INTERVAL ? DAY)
            ) OR EXISTS(
              SELECT 1 FROM user_events e WHERE e.user_id = u.id
                AND e.created_at >= DATE_ADD(DATE(u.created_at), INTERVAL ? DAY)
                AND e.created_at < DATE_ADD(DATE(u.created_at), INTERVAL ? DAY)
            ) THEN 1 ELSE 0 END), 0) AS returned
         FROM users u
         WHERE u.created_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
           AND u.created_at < DATE_ADD(DATE_SUB(CURDATE(), INTERVAL ? DAY), INTERVAL 1 DAY)`,
        [offset, offset + 1, offset, offset + 1, safeDays, offset],
      );
      return { eligible: Number(row.eligible), returned: Number(row.returned) };
    };
    const [d1, d7, d30] = await Promise.all([getExactDay(1), getExactDay(7), getExactDay(30)]);

    return {
      days: safeDays,
      cohortSize: d1.eligible,
      activeIn1Day: d1.returned,
      activeIn7Day: d7.returned,
      activeIn30Day: d30.returned,
      eligibleIn1Day: d1.eligible,
      eligibleIn7Day: d7.eligible,
      eligibleIn30Day: d30.eligible,
    };
  }

  getEngagement() {
    return this.cached('engagement', () => this.loadEngagement());
  }

  private async loadEngagement() {
    const [row] = await this.dataSource.query(
      `SELECT
        (SELECT COUNT(DISTINCT user_id) FROM subscription_grants WHERE accepted_count > 0) AS subscribedUsers,
        (SELECT COALESCE(SUM(available_count), 0) FROM subscription_grants) AS acceptedGrants,
        (SELECT COALESCE(SUM(rejected_count), 0) FROM subscription_grants) AS rejectedGrants,
        (SELECT COUNT(*) FROM notification_deliveries WHERE status = 'sent') AS sentMessages,
        (SELECT COUNT(*) FROM notification_deliveries WHERE status = 'failed') AS failedMessages,
        (SELECT COUNT(*) FROM user_events WHERE name = 'app_open' AND created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)) AS weekOpens,
        (SELECT COUNT(DISTINCT user_id) FROM user_events WHERE name = 'app_open' AND created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)) AS weekOpenUsers`
    );
    const [openRow] = await this.dataSource.query(
      `SELECT COUNT(*) AS notificationOpens, COUNT(DISTINCT user_id) AS notificationOpenUsers
       FROM user_events WHERE name = 'notification_open'`
    );
    return {
      ...Object.fromEntries(Object.entries(row).map(([key, value]) => [key, Number(value)])),
      notificationOpens: Number(openRow.notificationOpens),
      notificationOpenUsers: Number(openRow.notificationOpenUsers),
    };
  }

  // 疫苗提醒漏斗：授权 → 发送 → 点击，含错误码分布与近 7 天发送趋势
  getVaccineFunnel() {
    return this.cached('vaccine-funnel', () => this.loadVaccineFunnel());
  }

  private async loadVaccineFunnel() {
    const templateId = process.env.WECHAT_SUBSCRIBE_VACCINE_TEMPLATE_ID || '';
    if (!templateId) {
      return {
        configured: false,
        totalUsers: 0,
        subscribedUsers: 0,
        rejectedUsers: 0,
        authRate: 0,
        planBabies: 0,
        deliveries: 0,
        sent: 0,
        failed: 0,
        sendSuccessRate: 0,
        clicks: 0,
        clickUsers: 0,
        clickRate: 0,
        errorCodes: [],
        weekTrend: [],
      };
    }

    const pct = (part: number, whole: number) =>
      whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;

    const [userRow] = await this.dataSource.query(
      `SELECT COUNT(*) AS totalUsers FROM users`,
    );
    const [grantRow] = await this.dataSource.query(
      `SELECT
        COUNT(DISTINCT CASE WHEN accepted_count > 0 THEN user_id END) AS subscribedUsers,
        COUNT(DISTINCT CASE WHEN rejected_count > 0 THEN user_id END) AS rejectedUsers
       FROM subscription_grants WHERE template_id = ?`,
      [templateId],
    );
    const [planRow] = await this.dataSource.query(
      `SELECT COUNT(DISTINCT baby_id) AS planBabies FROM vaccine_plans`,
    );
    const [deliveryRow] = await this.dataSource.query(
      `SELECT
        COUNT(*) AS deliveries,
        COALESCE(SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END), 0) AS sent,
        COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) AS failed
       FROM notification_deliveries WHERE template_id = ?`,
      [templateId],
    );
    const errorRows = await this.dataSource.query(
      `SELECT COALESCE(wechat_code, 'unknown') AS code, COUNT(*) AS count
       FROM notification_deliveries
       WHERE template_id = ? AND status = 'failed'
       GROUP BY wechat_code ORDER BY count DESC LIMIT 8`,
      [templateId],
    );
    const [clickRow] = await this.dataSource.query(
      `SELECT COUNT(*) AS clicks, COUNT(DISTINCT user_id) AS clickUsers
       FROM user_events
       WHERE name = 'notification_open'
         AND JSON_UNQUOTE(JSON_EXTRACT(properties, '$.source')) = 'notification_vaccine'`,
    );

    // 近 7 天发送趋势，缺失日期补 0
    const trendRows = await this.dataSource.query(
      `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS date,
        COALESCE(SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END), 0) AS sent,
        COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) AS failed
       FROM notification_deliveries
       WHERE template_id = ? AND created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
       GROUP BY date`,
      [templateId],
    );
    const trendMap = new Map<string, { sent: number; failed: number }>(
      trendRows.map((row): [string, { sent: number; failed: number }] => [
        row.date,
        { sent: Number(row.sent), failed: Number(row.failed) },
      ]),
    );
    const weekTrend: { date: string; sent: number; failed: number }[] = [];
    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const key = this.formatDate(d);
      const hit = trendMap.get(key) || { sent: 0, failed: 0 };
      weekTrend.push({ date: key, ...hit });
    }

    const totalUsers = Number(userRow.totalUsers);
    const subscribedUsers = Number(grantRow.subscribedUsers);
    const deliveries = Number(deliveryRow.deliveries);
    const sent = Number(deliveryRow.sent);
    const clicks = Number(clickRow.clicks);

    return {
      configured: true,
      totalUsers,
      subscribedUsers,
      rejectedUsers: Number(grantRow.rejectedUsers),
      authRate: pct(subscribedUsers, totalUsers),
      planBabies: Number(planRow.planBabies),
      deliveries,
      sent,
      failed: Number(deliveryRow.failed),
      sendSuccessRate: pct(sent, deliveries),
      clicks,
      clickUsers: Number(clickRow.clickUsers),
      clickRate: pct(clicks, sent),
      errorCodes: errorRows.map((row) => ({ code: row.code, count: Number(row.count) })),
      weekTrend,
    };
  }

  // 相册模块指标：总量、人均、近 7 天趋势、入口点击与上传成功率
  getAlbumMetrics() {
    return this.cached('album', () => this.loadAlbumMetrics());
  }

  private async loadAlbumMetrics() {
    const [row] = await this.dataSource.query(
      `SELECT
        (SELECT COUNT(*) FROM photos) AS totalPhotos,
        (SELECT COUNT(DISTINCT b.user_id) FROM photos p INNER JOIN babies b ON b.id = p.baby_id) AS usersWithPhotos,
        (SELECT COUNT(*) FROM photos WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)) AS photos7,
        (SELECT COUNT(*) FROM photos WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)) AS photos30,
        (SELECT COUNT(*) FROM user_events WHERE name = 'photo_add_click' AND created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)) AS entryClicks7,
        (SELECT COUNT(*) FROM user_events WHERE name = 'photo_add_click' AND created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY) AND JSON_UNQUOTE(JSON_EXTRACT(properties, '$.from')) = 'home') AS entryClicks7FromHome,
        (SELECT COUNT(*) FROM user_events WHERE name = 'photo_upload' AND created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY) AND JSON_EXTRACT(properties, '$.success') = TRUE) AS uploadSuccess7,
        (SELECT COUNT(*) FROM user_events WHERE name = 'photo_upload' AND created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY) AND JSON_EXTRACT(properties, '$.success') = FALSE) AS uploadFail7
      `,
    );

    const photoRows = await this.dataSource.query(
      `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS date, COUNT(*) AS count
       FROM photos WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
       GROUP BY date`,
    );
    const photoMap = new Map<string, number>(
      photoRows.map((row): [string, number] => [row.date, Number(row.count)]),
    );
    const today = new Date();
    const daily7: { date: string; count: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const key = this.formatDate(d);
      daily7.push({ date: key, count: photoMap.get(key) ?? 0 });
    }

    const totalPhotos = Number(row.totalPhotos);
    const usersWithPhotos = Number(row.usersWithPhotos);
    const uploadSuccess7 = Number(row.uploadSuccess7);
    const uploadFail7 = Number(row.uploadFail7);

    return {
      totalPhotos,
      usersWithPhotos,
      avgPerUser: usersWithPhotos > 0 ? Math.round((totalPhotos / usersWithPhotos) * 10) / 10 : 0,
      photos7: Number(row.photos7),
      photos30: Number(row.photos30),
      daily7,
      entryClicks7: Number(row.entryClicks7),
      entryClicks7FromHome: Number(row.entryClicks7FromHome),
      uploadSuccess7,
      uploadFail7,
      uploadSuccessRate:
        uploadSuccess7 + uploadFail7 > 0
          ? Math.round((uploadSuccess7 / (uploadSuccess7 + uploadFail7)) * 1000) / 10
          : 0,
    };
  }

  private formatDate(date: Date) {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }

  // 小应用（应用 tab）使用情况。埋点：tools_hub_view（应用页访问）、
  // tool_click（宫格点击，properties.name）、tool_view（工具页到达，properties.name）、
  // stool_analyze_click（发起便便识别）。按 properties.name 分组聚合，
  // 后续新增小应用不需要改这里就会自动出现在列表中。
  getToolsMetrics() {
    return this.cached('tools', () => this.loadToolsMetrics());
  }

  private async loadToolsMetrics() {
    const [summary] = await this.dataSource.query(
      `SELECT
        (SELECT COUNT(*) FROM user_events WHERE name = 'tools_hub_view' AND created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)) AS hubViews7,
        (SELECT COUNT(DISTINCT user_id) FROM user_events WHERE name = 'tools_hub_view' AND created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)) AS hubUsers7,
        (SELECT COUNT(DISTINCT user_id) FROM user_events WHERE name = 'tool_view' AND created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)) AS toolUsers7,
        (SELECT COUNT(DISTINCT ${ACTIVE_USER_ID}) ${ACTIVE_USER_FROM} WHERE r.created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)) AS activeUsers7
      `,
    );

    const extractApp = `JSON_UNQUOTE(JSON_EXTRACT(properties, '$.name'))`;
    const normalizeApp = `CASE ${extractApp}
      ${Object.entries(TOOL_APP_KEY_ALIASES)
        .map(([alias, key]) => `WHEN '${alias}' THEN '${key}'`)
        .join(' ')}
      ELSE ${extractApp}
    END`;
    const [clickRows, openRows7, userRows30, hubDailyRows, openDailyRows] = await Promise.all([
      this.dataSource.query(
        `SELECT ${normalizeApp} AS app, COUNT(*) AS count, COUNT(DISTINCT user_id) AS users
         FROM user_events
         WHERE name = 'tool_click' AND created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY) AND ${extractApp} IS NOT NULL
         GROUP BY app`,
      ),
      this.dataSource.query(
        `SELECT ${normalizeApp} AS app, COUNT(*) AS count, COUNT(DISTINCT user_id) AS users
         FROM user_events
         WHERE name = 'tool_view' AND created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY) AND ${extractApp} IS NOT NULL
         GROUP BY app`,
      ),
      this.dataSource.query(
        `SELECT ${normalizeApp} AS app, COUNT(DISTINCT user_id) AS users
         FROM user_events
         WHERE name = 'tool_view' AND created_at >= DATE_SUB(CURDATE(), INTERVAL 29 DAY) AND ${extractApp} IS NOT NULL
         GROUP BY app`,
      ),
      this.dataSource.query(
        `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS date, COUNT(*) AS count
         FROM user_events WHERE name = 'tools_hub_view' AND created_at >= DATE_SUB(CURDATE(), INTERVAL 13 DAY)
         GROUP BY date`,
      ),
      this.dataSource.query(
        `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS date, COUNT(*) AS count
         FROM user_events WHERE name = 'tool_view' AND created_at >= DATE_SUB(CURDATE(), INTERVAL 13 DAY)
         GROUP BY date`,
      ),
    ]);

    const clickMap = new Map<string, { count: number; users: number }>(
      clickRows.map((row): [string, { count: number; users: number }] => [
        row.app,
        { count: Number(row.count), users: Number(row.users) },
      ]),
    );
    const openMap7 = new Map<string, { count: number; users: number }>(
      openRows7.map((row): [string, { count: number; users: number }] => [
        row.app,
        { count: Number(row.count), users: Number(row.users) },
      ]),
    );
    const userMap30 = new Map<string, number>(
      userRows30.map((row): [string, number] => [row.app, Number(row.users)]),
    );

    // 点击与到达取并集，排序按近 7 天打开次数降序；已下线的便便 AI 不再出现在明细里
    const appKeys = Array.from(new Set([...clickMap.keys(), ...openMap7.keys()])).filter(
      (key) => key !== 'stool_ai',
    );
    const apps = appKeys
      .map((key) => {
        const click = clickMap.get(key) ?? { count: 0, users: 0 };
        const open = openMap7.get(key) ?? { count: 0, users: 0 };
        return {
          key,
          label: TOOL_APP_LABELS[key] ?? key,
          clicks7: click.count,
          clickUsers7: click.users,
          opens7: open.count,
          openUsers7: open.users,
          users30: userMap30.get(key) ?? 0,
          openRate: click.count > 0 ? Math.round((open.count / click.count) * 1000) / 10 : 0,
        };
      })
      .sort((a, b) => b.opens7 - a.opens7 || b.clicks7 - a.clicks7);

    const hubDailyMap = new Map<string, number>(
      hubDailyRows.map((row): [string, number] => [row.date, Number(row.count)]),
    );
    const openDailyMap = new Map<string, number>(
      openDailyRows.map((row): [string, number] => [row.date, Number(row.count)]),
    );
    const today = new Date();
    const daily14: { date: string; hubViews: number; opens: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const key = this.formatDate(d);
      daily14.push({
        date: key,
        hubViews: hubDailyMap.get(key) ?? 0,
        opens: openDailyMap.get(key) ?? 0,
      });
    }

    const hubUsers7 = Number(summary.hubUsers7);
    const toolUsers7 = Number(summary.toolUsers7);
    const activeUsers7 = Number(summary.activeUsers7);

    return {
      hubViews7: Number(summary.hubViews7),
      hubUsers7,
      toolUsers7,
      activeUsers7,
      // 使用率＝近 7 天打开过任一小应用的用户 / 近 7 天活跃用户（活跃口径同数据看板：产生过记录的用户）
      usageRate: activeUsers7 > 0 ? Math.round((toolUsers7 / activeUsers7) * 1000) / 10 : 0,
      apps,
      daily14,
    };
  }

  // 养娃账本使用情况。所有人看的是「有多少人用、记了多少笔」，
  // 故意不返回任何金额/项目名/备注——后台隐私红线（只统计使用量）。
  getExpenseMetrics() {
    return this.cached('expense', () => this.loadExpenseMetrics());
  }

  private async loadExpenseMetrics() {
    const round1 = (value: number) => Math.round(value * 10) / 10;

    // 表还没建（例如生产先发管理端、后跑 SQL）时给页面一个可读状态，不让整个看板 500
    const [tableRow] = await this.dataSource.query(
      `SELECT COUNT(*) AS n FROM information_schema.tables
       WHERE table_schema = DATABASE() AND table_name IN ('expenses', 'expense_budgets')`,
    );
    const available = Number(tableRow?.n) === 2;
    const enabled = await this.systemSettings.isEnabled('expense.enabled');
    if (!available) {
      return {
        available,
        enabled,
        totals: null,
        funnel: null,
        events7: null,
        daily14: [],
        categories: [],
      };
    }

    const [summaryRows, budgetRows, eventRows, dailyRows, categoryRows] = await Promise.all([
      this.dataSource.query(
        `SELECT COUNT(*) AS totalRecords,
                COUNT(DISTINCT actor_user_id) AS totalUsers,
                COALESCE(SUM(created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)), 0) AS records7,
                COUNT(DISTINCT CASE WHEN created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
                                    THEN actor_user_id END) AS users7,
                COALESCE(SUM(created_at >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)), 0) AS records30,
                COUNT(DISTINCT CASE WHEN created_at >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)
                                    THEN actor_user_id END) AS users30
         FROM expenses`,
      ),
      this.dataSource.query(`SELECT COUNT(*) AS n FROM expense_budgets`),
      this.dataSource.query(
        `SELECT name, COUNT(*) AS count, COUNT(DISTINCT user_id) AS users
         FROM user_events
         WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
           AND (
             name IN ('expense_add', 'expense_edit', 'expense_delete', 'expense_export', 'expense_budget_set')
             OR (name IN ('tool_view', 'tool_click')
                 AND JSON_UNQUOTE(JSON_EXTRACT(properties, '$.name')) = 'expense')
           )
         GROUP BY name`,
      ),
      this.dataSource.query(
        `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS date,
                COUNT(*) AS records,
                COUNT(DISTINCT actor_user_id) AS users
         FROM expenses
         WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 13 DAY)
         GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d')`,
      ),
      this.dataSource.query(
        `SELECT category, COUNT(*) AS count FROM expenses GROUP BY category`,
      ),
    ]);

    const summary = summaryRows[0] || {};
    const totalRecords = Number(summary.totalRecords) || 0;
    const totalUsers = Number(summary.totalUsers) || 0;
    const records7 = Number(summary.records7) || 0;
    const users7 = Number(summary.users7) || 0;
    const records30 = Number(summary.records30) || 0;
    const users30 = Number(summary.users30) || 0;

    const eventMap = new Map<string, { count: number; users: number }>(
      eventRows.map((row: any): [string, { count: number; users: number }] => [
        row.name,
        { count: Number(row.count) || 0, users: Number(row.users) || 0 },
      ]),
    );
    const eventStat = (name: string) => eventMap.get(name) || { count: 0, users: 0 };
    const events7 = {
      open: eventStat('tool_view'),
      click: eventStat('tool_click'),
      add: eventStat('expense_add'),
      edit: eventStat('expense_edit'),
      delete: eventStat('expense_delete'),
      export: eventStat('expense_export'),
      budgetSet: eventStat('expense_budget_set'),
    };

    const dailyMap = new Map<string, { records: number; users: number }>(
      dailyRows.map((row: any): [string, { records: number; users: number }] => [
        row.date,
        { records: Number(row.records) || 0, users: Number(row.users) || 0 },
      ]),
    );
    const today = new Date();
    const daily14: { date: string; records: number; users: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const key = this.formatDate(d);
      daily14.push({ date: key, ...(dailyMap.get(key) || { records: 0, users: 0 }) });
    }

    const categories = categoryRows
      .map((row: any) => {
        const count = Number(row.count) || 0;
        return {
          category: row.category,
          label: expenseCategoryLabel(row.category),
          count,
          percent: totalRecords > 0 ? round1((count / totalRecords) * 100) : 0,
        };
      })
      .sort((a: any, b: any) => b.count - a.count);

    const pct = (part: number, whole: number) =>
      whole > 0 ? round1((part / whole) * 100) : 0;

    return {
      available,
      enabled,
      totals: {
        totalUsers,
        totalRecords,
        users7,
        records7,
        users30,
        records30,
        budgets: Number(budgetRows[0]?.n) || 0,
      },
      funnel: {
        openUsers7: events7.open.users,
        recordUsers7: users7,
        exportUsers7: events7.export.users,
        recordRate: pct(users7, events7.open.users),
        exportRate: pct(events7.export.users, users7),
      },
      events7,
      daily14,
      categories,
    };
  }

  // 成长里程碑：有没有人在用、用了多少、谁在用。
  // 打卡事实取 baby_milestones；页面访问 / 海报分享 / 删除行为取 user_events。
  // 打卡用户按 actor_user_id 归属（家人代记算实际打卡人），注销账号后作者会被置空。
  getMilestoneMetrics(days: number) {
    const safeDays = Math.min(Math.max(Math.floor(days) || 30, 7), 90);
    return this.cached(`milestones:${safeDays}`, () => this.loadMilestoneMetrics(safeDays));
  }

  private async loadMilestoneMetrics(safeDays: number) {
    const pct = (part: number, whole: number) =>
      whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;
    const round1 = (value: number) => Math.round(value * 10) / 10;
    const weekStart = 'DATE_SUB(CURDATE(), INTERVAL 6 DAY)';
    const monthStart = 'DATE_SUB(CURDATE(), INTERVAL 29 DAY)';

    const [row] = await this.dataSource.query(
      `SELECT
        COUNT(*) AS total,
        COUNT(DISTINCT actor_user_id) AS users,
        COUNT(DISTINCT baby_id) AS babies,
        COALESCE(SUM(${isToday()}), 0) AS today,
        COALESCE(SUM(created_at >= ${weekStart}), 0) AS weekNew,
        COALESCE(SUM(created_at >= ${monthStart}), 0) AS monthNew,
        COALESCE(SUM(is_custom = 1), 0) AS customCount,
        COALESCE(SUM(photo_url IS NOT NULL), 0) AS photoCount,
        COALESCE(SUM(actor_user_id IS NULL), 0) AS deletedActorCount,
        COUNT(DISTINCT CASE WHEN created_at >= ${weekStart} THEN actor_user_id END) AS users7,
        COUNT(DISTINCT CASE WHEN created_at >= ${monthStart} THEN actor_user_id END) AS users30,
        (SELECT COUNT(*) FROM users) AS totalUsers,
        (SELECT COUNT(*) FROM babies) AS totalBabies
      FROM baby_milestones`,
    );

    const [trendRows, categoryRows, topRows, actions] = await Promise.all([
      this.dataSource.query(
        `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS date,
                COUNT(*) AS count,
                COUNT(DISTINCT actor_user_id) AS users
         FROM baby_milestones
         WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
         GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d')`,
        [safeDays - 1],
      ),
      this.dataSource.query(
        `SELECT category, COUNT(*) AS count, COUNT(DISTINCT actor_user_id) AS users
         FROM baby_milestones
         GROUP BY category
         ORDER BY count DESC`,
      ),
      this.dataSource.query(
        `SELECT COALESCE(code, 'custom') AS code,
                MAX(CASE WHEN code IS NULL THEN '自定义里程碑' ELSE title END) AS title,
                COUNT(*) AS count,
                COUNT(DISTINCT actor_user_id) AS users,
                COALESCE(SUM(photo_url IS NOT NULL), 0) AS photoCount
         FROM baby_milestones
         GROUP BY COALESCE(code, 'custom')
         ORDER BY count DESC
         LIMIT 12`,
      ),
      this.loadMilestoneActions(),
    ]);

    const trendMap = new Map<string, { count: number; users: number }>(
      trendRows.map((item): [string, { count: number; users: number }] => [
        item.date,
        { count: Number(item.count), users: Number(item.users) },
      ]),
    );
    const today = new Date();
    const daily: { date: string; count: number; users: number }[] = [];
    for (let i = safeDays - 1; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const key = this.formatDate(d);
      const hit = trendMap.get(key) || { count: 0, users: 0 };
      daily.push({ date: key, ...hit });
    }

    const total = Number(row.total);
    const users = Number(row.users);
    const babies = Number(row.babies);
    const weekNew = Number(row.weekNew);
    const monthNew = Number(row.monthNew);
    const customCount = Number(row.customCount);
    const photoCount = Number(row.photoCount);
    const users7 = Number(row.users7);
    const users30 = Number(row.users30);
    const totalUsers = Number(row.totalUsers);
    const totalBabies = Number(row.totalBabies);

    return {
      total,
      users,
      babies,
      today: Number(row.today),
      weekNew,
      monthNew,
      customCount,
      photoCount,
      deletedActorCount: Number(row.deletedActorCount),
      users7,
      users30,
      totalUsers,
      totalBabies,
      userCoverageRate: pct(users, totalUsers),
      babyCoverageRate: pct(babies, totalBabies),
      avgPerBaby: babies > 0 ? round1(total / babies) : 0,
      customRate: pct(customCount, total),
      photoRate: pct(photoCount, total),
      daily,
      categories: categoryRows.map((item) => ({
        key: item.category,
        count: Number(item.count),
        users: Number(item.users),
      })),
      top: topRows.map((item) => ({
        code: item.code,
        title: item.title,
        count: Number(item.count),
        users: Number(item.users),
        photoCount: Number(item.photoCount),
      })),
      funnel: {
        ...actions,
        checkIns7: weekNew,
        checkInUsers7: users7,
        conversionRate7: pct(users7, actions.viewUsers7),
      },
    };
  }

  // 里程碑页的行为漏斗（近 7 天）：页面访问 → 打卡 → 海报分享 / 删除
  private async loadMilestoneActions() {
    const weekStart = 'DATE_SUB(CURDATE(), INTERVAL 6 DAY)';
    const [row] = await this.dataSource.query(
      `SELECT
        (SELECT COUNT(*) FROM user_events WHERE name = 'milestone_view' AND created_at >= ${weekStart}) AS views7,
        (SELECT COUNT(DISTINCT user_id) FROM user_events WHERE name = 'milestone_view' AND created_at >= ${weekStart}) AS viewUsers7,
        (SELECT COUNT(*) FROM user_events WHERE name = 'milestone_poster_share' AND created_at >= ${weekStart}) AS posterShares7,
        (SELECT COUNT(DISTINCT user_id) FROM user_events WHERE name = 'milestone_poster_share' AND created_at >= ${weekStart}) AS posterUsers7,
        (SELECT COUNT(*) FROM user_events WHERE name = 'milestone_deleted' AND created_at >= ${weekStart}) AS deletes7`,
    );
    return {
      views7: Number(row.views7),
      viewUsers7: Number(row.viewUsers7),
      posterShares7: Number(row.posterShares7),
      posterUsers7: Number(row.posterUsers7),
      deletes7: Number(row.deletes7),
    };
  }

  // 使用用户明细：按实际打卡人聚合，附带其打过卡的宝宝（可跳宝宝详情）
  async getMilestoneUsage(page: number, pageSize: number, keyword?: string, sort?: string) {
    const safePage = Math.max(Math.floor(page) || 1, 1);
    const safePageSize = Math.min(Math.max(Math.floor(pageSize) || 20, 1), 100);
    const offset = (safePage - 1) * safePageSize;
    const kw = keyword?.trim();
    const whereClause = kw ? 'WHERE (u.nickname LIKE ? OR b.name LIKE ?)' : '';
    const params: any[] = kw ? [`%${kw}%`, `%${kw}%`] : [];
    const orderClause =
      sort === 'count' ? 'milestoneCount DESC, lastAt DESC' : 'lastAt DESC, milestoneCount DESC';

    const [countRow] = await this.dataSource.query(
      `SELECT COUNT(DISTINCT COALESCE(m.actor_user_id, '__deleted__')) AS total
       FROM baby_milestones m
       INNER JOIN babies b ON b.id = m.baby_id
       LEFT JOIN users u ON u.id = m.actor_user_id
       ${whereClause}`,
      params,
    );

    const rows = await this.dataSource.query(
      `SELECT
        MAX(m.actor_user_id) AS userId,
        MAX(u.nickname) AS nickname,
        MAX(u.open_id) AS openId,
        COUNT(*) AS milestoneCount,
        COALESCE(SUM(m.is_custom = 1), 0) AS customCount,
        COUNT(DISTINCT m.baby_id) AS babyCount,
        MIN(m.created_at) AS firstAt,
        MAX(m.created_at) AS lastAt
       FROM baby_milestones m
       INNER JOIN babies b ON b.id = m.baby_id
       LEFT JOIN users u ON u.id = m.actor_user_id
       ${whereClause}
       GROUP BY COALESCE(m.actor_user_id, '__deleted__')
       ORDER BY ${orderClause}
       LIMIT ? OFFSET ?`,
      [...params, safePageSize, offset],
    );

    const userIds = rows
      .map((row) => row.userId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);
    const hasDeleted = rows.some((row) => !row.userId);
    const babiesByUser = new Map<string, { id: string; name: string; count: number }[]>();

    if (rows.length > 0) {
      const scope: string[] = [];
      const scopeParams: any[] = [];
      if (userIds.length > 0) {
        scope.push(`m.actor_user_id IN (${userIds.map(() => '?').join(',')})`);
        scopeParams.push(...userIds);
      }
      if (hasDeleted) scope.push('m.actor_user_id IS NULL');

      const babyWhere = `${whereClause ? `${whereClause} AND ` : 'WHERE '}(${scope.join(' OR ')})`;
      const babyRows = await this.dataSource.query(
        `SELECT COALESCE(m.actor_user_id, '__deleted__') AS userKey,
                b.id AS babyId,
                b.name AS babyName,
                COUNT(*) AS count
         FROM baby_milestones m
         INNER JOIN babies b ON b.id = m.baby_id
         LEFT JOIN users u ON u.id = m.actor_user_id
         ${babyWhere}
         GROUP BY COALESCE(m.actor_user_id, '__deleted__'), b.id, b.name
         ORDER BY count DESC`,
        [...params, ...scopeParams],
      );
      babyRows.forEach((item) => {
        const list = babiesByUser.get(item.userKey) ?? [];
        list.push({ id: item.babyId, name: item.babyName, count: Number(item.count) });
        babiesByUser.set(item.userKey, list);
      });
    }

    return {
      list: rows.map((row) => ({
        userId: row.userId || null,
        nickname: row.nickname || null,
        openId: row.openId ? `${String(row.openId).slice(0, 6)}****` : null,
        count: Number(row.milestoneCount),
        customCount: Number(row.customCount),
        babyCount: Number(row.babyCount),
        firstAt: row.firstAt,
        lastAt: row.lastAt,
        babies: babiesByUser.get(row.userId || '__deleted__') ?? [],
      })),
      total: Number(countRow.total),
      page: safePage,
      pageSize: safePageSize,
    };
  }
}
