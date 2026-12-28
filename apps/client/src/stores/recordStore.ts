import { create } from 'zustand';
import { recordApi, trackEvent } from '../utils/request';

export interface Record {
  id: string;
  babyId: string;
  type: string;
  startTime: string;
  endTime?: string;
  feedingMethod?: string;
  amount?: number;
  breastAmount?: number;
  formulaAmount?: number;
  duration?: number;
  diaperStatus?: string;
  diaperImage?: string;
  diaperAnalysis?: {
    riskLevel?: 'normal' | 'observe' | 'medical_attention' | 'urgent' | 'unknown';
    summary?: string;
    disclaimer?: string;
  };
  foodName?: string;
  temperature?: number;
  height?: number;
  weight?: number;
  medicineName?: string;
  medicineDose?: string;
  vaccineName?: string;
  vaccineHospital?: string;
  vaccineCode?: string;
  vaccineDose?: number;
  vaccineScheduleItemId?: string;
  vaccineScheduleVersion?: string;
  isCustomVaccine?: boolean;
  outdoorLocation?: string;
  note?: string;
  /** 记录配图（最多 9 张）；老记录为 null */
  photoUrls?: string[] | null;
  createdAt: string;
}

export interface TodaySummary {
  feedingCount: number;
  totalMilk: number;
  diaperCount: number;
  sleepTotal: number;
  sleepCount: number;
  foodCount: number;
  waterTotal: number;
  bathCount: number;
  outdoorCount: number;
  lastFeedingAt?: string | null;
  lastFeedingAmount?: number | null;
  activeSleep?: { id: string; startTime: string } | null;
  lastSleepAt?: string | null;
  lastSleepEndAt?: string | null;
  lastDiaperAt?: string | null;
  lastMedicineAt?: string | null;
  lastMedicineName?: string | null;
  lastMedicineDose?: string | null;
}

// 该宝宝近 7 天自己的喂奶节奏，服务端算好中位间隔；样本不足时为 null
export interface FeedingRhythm {
  intervalMinutes: number | null;
  sampleCount: number;
}

// 连续记录天数：任一类型记过就算这天有记录。
// current 从今天（或昨天，若今天还没记）往前数；longest 是整个历史的最长连续段。
export interface RecordStreak {
  current: number;
  longest: number;
  totalDays: number;
  lastRecordDate: string | null;
}

export interface DailyStat {
  date: string;
  feedingCount: number;
  totalMilk: number;
  diaperCount: number;
  sleepTotal: number;
  sleepCount: number;
  foodCount: number;
  waterTotal: number;
  /** 周报/活跃天数用；老接口可能没有这些字段 */
  bathCount?: number;
  outdoorCount?: number;
  temperatureCount?: number;
  heightWeightCount?: number;
  medicineCount?: number;
  vaccineCount?: number;
  otherCount?: number;
}

export interface HeightWeightTrendPoint {
  date: string;
  height: number | null;
  weight: number | null;
}

export interface TemperatureTrendPoint {
  date: string;
  temperature: number;
}

// 明细记录：在 Record 基础上附带与上一条同类型记录的间隔分钟数
export interface DetailRecord extends Record {
  intervalMinutes: number | null;
  /** 间隔锚点与本次记录跨天（跨午夜）时为 true，用于「隔天」小标识 */
  intervalCrossDay?: boolean;
}

export interface DetailSummary {
  count: number;
  totalAmount?: number;
  totalDuration?: number;
  avgIntervalMinutes: number | null;
  latestHeight?: number | null;
  latestWeight?: number | null;
  latestTemperature?: number | null;
}

export interface DetailPagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

interface RecordState {
  lastSaved: { id: string; at: number } | null;
  records: Record[];
  summary: TodaySummary | null;
  rhythm: FeedingRhythm | null;
  streak: RecordStreak | null;
  dailyStats: DailyStat[];
  heightWeightTrend: HeightWeightTrendPoint[];
  temperatureTrend: TemperatureTrendPoint[];
  latestHeightWeight: { height: number; weight: number; date: string } | null;
  latestTemperature: { temperature: number; date: string } | null;
  /**
   * 当前宝宝是否一条记录都没有（服务端全表 EXISTS 得出）。
   * summary 只统计「今天」，全为 0 分不清「今天还没记」和「从没记过」，
   * 首页的新手引导靠这个字段判断，null 表示还没取到。
   */
  hasAnyRecord: boolean | null;
  summaryBabyId: string | null;
  onlyInitialMeasurement: boolean;
  detailItems: DetailRecord[];
  detailSummary: DetailSummary | null;
  detailPagination: DetailPagination | null;
  detailLoading: boolean;
  loading: boolean;
  fetchRecords: (babyId: string, date?: string) => Promise<void>;
  fetchSummary: (babyId: string) => Promise<void>;
  fetchStats: (babyId: string, days?: number) => Promise<void>;
  // fetchDetail / fetchDetailSummary 除了写 store，还把本次取到的值 return 出来：
  // 统计页要同时取「当日」和「前一日」两份汇总，只读 store 那个单值槽位就只能串行取。
  fetchDetail: (babyId: string, type: string, params: { date?: string; days?: number; page?: number; pageSize?: number; metric?: 'height' | 'weight' }) => Promise<DetailRecord[]>;
  fetchDetailSummary: (babyId: string, type: string, params: { date?: string; days?: number; metric?: 'height' | 'weight' }) => Promise<DetailSummary | null>;
  addRecord: (data: any, first?: boolean) => Promise<void>;
  updateRecord: (id: string, data: any) => Promise<void>;
  // babyId 由调用方给：明细页删记录时 store 的 records 里没有那条，反查不到就没法刷新
  deleteRecord: (id: string, babyId?: string) => Promise<void>;
  reset: () => void;
}

export const useRecordStore = create<RecordState>((set, get) => ({
  lastSaved: null,
  records: [],
  summary: null,
  rhythm: null,
  streak: null,
  dailyStats: [],
  heightWeightTrend: [],
  temperatureTrend: [],
  latestHeightWeight: null,
  latestTemperature: null,
  hasAnyRecord: null,
  summaryBabyId: null,
  onlyInitialMeasurement: false,
  detailItems: [],
  detailSummary: null,
  detailPagination: null,
  detailLoading: false,
  loading: false,

  fetchRecords: async (babyId: string, date?: string) => {
    set({ loading: true });
    try {
      const res = await recordApi.getByBaby(babyId, date);
      set({ records: res.data || [], loading: false });
    } catch (error) {
      set({ loading: false });
    }
  },

  fetchSummary: async (babyId: string) => {
    try {
      const res = await recordApi.getSummary(babyId);
      // latestHeightWeight / latestTemperature 原本只有 /record/stats 返回，
      // 现在 summary 也带（同一个接口的同一份算法），首页就不用再打那个重接口
      set({
        records: res.data?.records || [],
        summary: res.data?.summary || null,
        rhythm: res.data?.rhythm || null,
        streak: res.data?.streak || null,
        latestHeightWeight: res.data?.latestHeightWeight || null,
        latestTemperature: res.data?.latestTemperature || null,
        hasAnyRecord: res.data?.hasAnyRecord ?? null,
        summaryBabyId: babyId,
        onlyInitialMeasurement: res.data?.onlyInitialMeasurement === true,
      });
    } catch (error) {
      console.error('获取统计失败', error);
    }
  },

  fetchStats: async (babyId: string, days?: number) => {
    try {
      const res = await recordApi.getStats(babyId, days);
      set({
        dailyStats: res.data?.dailyStats || [],
        heightWeightTrend: res.data?.heightWeightTrend || [],
        temperatureTrend: res.data?.temperatureTrend || [],
        latestHeightWeight: res.data?.latestHeightWeight || null,
        latestTemperature: res.data?.latestTemperature || null,
      });
    } catch (error) {
      console.error('获取统计数据失败', error);
    }
  },

  fetchDetail: async (babyId: string, type: string, params: { date?: string; days?: number; page?: number; pageSize?: number; metric?: 'height' | 'weight' }) => {
    const page = params.page || 1;
    set({ detailLoading: true });
    try {
      const res = await recordApi.getDetail(babyId, type, params);
      const items = (res.data?.items || []) as DetailRecord[];
      set({
        detailItems: page > 1 ? [...get().detailItems, ...items] : items,
        detailPagination: res.data ? {
          page: res.data.page,
          pageSize: res.data.pageSize,
          total: res.data.total,
          totalPages: res.data.totalPages,
        } : null,
        detailLoading: false,
      });
      return items;
    } catch (error) {
      set({ detailLoading: false });
      console.error('获取明细数据失败', error);
      return [];
    }
  },

  fetchDetailSummary: async (babyId: string, type: string, params: { date?: string; days?: number; metric?: 'height' | 'weight' }) => {
    try {
      const res = await recordApi.getDetailSummary(babyId, type, params);
      const summary = (res.data || null) as DetailSummary | null;
      set({ detailSummary: summary });
      return summary;
    } catch (error) {
      console.error('获取明细汇总失败', error);
      return null;
    }
  },

  // 写完记录后的两个刷新请求互不依赖，并行取；串行等于给「记一条」多加一个往返
  addRecord: async (data: any, first = false) => {
    try {
      const res = await recordApi.create(data);
      set({ lastSaved: res.data?.id ? { id: res.data.id, at: Date.now() } : null });
    } catch (error) {
      if (first) void trackEvent('first_record_failed');
      throw error;
    }
    if (first) {
      // 首记从首页进入，返回后首页会刷新汇总，无需等待统计图和汇总重复加载。
      set({ hasAnyRecord: true, onlyInitialMeasurement: false, summary: null });
      void trackEvent('first_record_saved');
      return;
    }
    const { fetchSummary, fetchStats } = get();
    await Promise.all([fetchSummary(data.babyId), fetchStats(data.babyId)]);
  },

  updateRecord: async (id: string, data: any) => {
    const res = await recordApi.update(id, data);
    set({ lastSaved: data.finishSleep ? { id, at: Date.now() } : null });
    const { fetchSummary, fetchStats } = get();
    const babyId = res.data?.babyId;
    if (babyId) {
      await Promise.all([fetchSummary(babyId), fetchStats(babyId)]);
    }
  },

  deleteRecord: async (id: string, babyId?: string) => {
    await recordApi.delete(id);
    if (!babyId) return;
    const { fetchSummary, fetchStats } = get();
    await Promise.all([fetchSummary(babyId), fetchStats(babyId)]);
  },

  reset: () => {
    set({
      lastSaved: null,
      records: [],
      summary: null,
      rhythm: null,
      streak: null,
      dailyStats: [],
      heightWeightTrend: [],
      temperatureTrend: [],
      latestHeightWeight: null,
      latestTemperature: null,
      hasAnyRecord: null,
      summaryBabyId: null,
      onlyInitialMeasurement: false,
      detailItems: [],
      detailSummary: null,
      detailPagination: null,
      detailLoading: false,
      loading: false,
    });
  },
}));
