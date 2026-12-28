import type { Baby } from '../../stores/babyStore'
import type { Record as BabyRecord } from '../../stores/recordStore'
import { formatDate } from '../../utils/date'

export type Occasion = 'first_day' | 'night_feed' | 'summary'

// 只响应本次使用中真正保存成功的记录，登录、编辑、导入或翻看历史不会触发首页邀请。
export function homeOccasion(
	baby: Baby | null,
	records: BabyRecord[],
	saved: { id: string; at: number } | null,
	now: number,
): Occasion | null {
	if (!baby || !saved || now - saved.at > 30 * 60_000) return null
	const today = formatDate(new Date(now))
	const completed = records.filter(item => item.babyId === baby.id &&
		item.type !== 'height_weight' && (item.type !== 'sleep' || !!item.endTime || !!item.duration) &&
		formatDate(item.startTime) === today)
	const latest = completed.find(item => item.id === saved.id)
	if (!latest) return null

	const started = new Date(latest.startTime)
	const elapsed = saved.at - started.getTime()
	if (latest.type === 'feeding' && elapsed >= 0 && elapsed <= 2 * 60 * 60_000 &&
		(started.getHours() >= 22 || started.getHours() < 6)) return 'night_feed'
	return formatDate(baby.createdAt) === today && completed.length >= 2 ? 'first_day' : null
}
