/**
 * 把 'YYYY-MM-DD' 或 Date 解析成本地时区的 Date。
 * 字符串必须手工按位构造：`new Date('2026-09-21')` 按 UTC 零点解释，
 * 东八区之外会整体错一天（里程碑的月龄就会差一个月）。
 */
function toLocalDate(value: string | Date): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const [year, month, day] = String(value).slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return null;
  const date = new Date(year, month - 1, day);
  return Number.isNaN(date.getTime()) ? null : date;
}

// 整月纪念日以出生日期为锚点，目标月没有这一天时取月底。
export function addMonthsClamped(date: Date, months: number): Date {
  const year = date.getFullYear();
  const month = date.getMonth() + months;
  const lastDay = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(date.getDate(), lastDay));
}

// 只比较本地日历日期，跨夏令时也按整天计算。
export function calendarDaysBetween(start: Date, end: Date): number {
  const day = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return (day(end) - day(start)) / 86400000;
}

/**
 * 计算宝宝在某一天的月龄和天数（里程碑按打卡当天算，不是按今天）
 */
export function calculateAgeAt(
  birthday: string,
  onDate: string | Date,
): { months: number; days: number } {
  const birthDate = toLocalDate(birthday);
  const today = toLocalDate(onDate);
  if (!birthDate || !today) return { months: 0, days: 0 };

  // 未来日期直接返回 0
  if (birthDate > today) {
    return { months: 0, days: 0 };
  }

  // 计算月龄
  let months = (today.getFullYear() - birthDate.getFullYear()) * 12;
  months += today.getMonth() - birthDate.getMonth();

  if (addMonthsClamped(birthDate, months) > today) months--;
  const days = calendarDaysBetween(addMonthsClamped(birthDate, months), today);
  return { months, days };
}

/**
 * 计算宝宝的月龄和天数
 */
export function calculateAge(birthday: string): { months: number; days: number } {
  return calculateAgeAt(birthday, new Date());
}

/**
 * 格式化日期
 */
export function formatDate(date: string | Date): string {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * 格式化时长（分钟）为简短形式 "x时y分" / "x分"，用于图表等空间紧凑的场景
 */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}分`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hours}时${mins}分` : `${hours}时`;
}

/**
 * 格式化时长（分钟）为完整形式 "x小时y分" / "x分钟"
 */
export function formatDurationLong(minutes: number): string {
  if (minutes < 60) return `${minutes}分钟`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hours}小时${mins}分` : `${hours}小时`;
}

/**
 * 格式化日期为 "HH:mm"
 */
export function formatHM(date: string | Date): string {
  const d = new Date(date);
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}
