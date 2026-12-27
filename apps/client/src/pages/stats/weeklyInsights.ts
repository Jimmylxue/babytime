import { DailyStat, DetailRecord } from '../../stores/recordStore'
import { formatDate, formatDurationLong } from '../../utils/date'

// 两个完整的自然日窗口，避免把尚未结束的今天当成漏记。
export function buildWeeklyInsights(stats: DailyStat[], sleeps: DetailRecord[], today: Date) {
	const end = new Date(today.getFullYear(), today.getMonth(), today.getDate())
	const dateAt = (offset: number) => {
		const date = new Date(end)
		date.setDate(date.getDate() + offset)
		return formatDate(date)
	}
	const current = Array.from({ length: 7 }, (_, i) => stats.find(s => s.date === dateAt(i - 7)))
	const previous = Array.from({ length: 7 }, (_, i) => stats.find(s => s.date === dateAt(i - 14)))
	const lines: string[] = []
	const metric = (label: string, count: 'feedingCount' | 'sleepCount', value: 'feedingCount' | 'sleepTotal') => {
		const covered = current.filter(day => day && day[count] > 0 && day[value] > 0).length
		if (covered < 7) {
			lines.push(`${label}记录了 ${covered} 天，样本不足，暂不计算日均及变化。`)
			return
		}
		const average = current.reduce((sum, day) => sum + (day?.[value] || 0), 0) / 7
		const show = (n: number) => value === 'sleepTotal' ? formatDurationLong(Math.round(n)) : `${Number(n.toFixed(1))} 次`
		let line = `平均每天${label === '喂奶' ? '喂奶' : '记录睡眠'} ${show(average)}`
		if (previous.every(day => day && day[count] > 0 && day[value] > 0)) {
			const before = previous.reduce((sum, day) => sum + (day?.[value] || 0), 0) / 7
			const difference = value === 'sleepTotal' ? Math.round(average - before) : Math.round((average - before) * 10) / 10
			line += difference === 0 ? '，与前 7 天持平' : `，比前 7 天${difference > 0 ? '多' : '少'} ${show(Math.abs(difference))}`
		} else line += '；前 7 天记录不足，暂不比较'
		lines.push(`${line}。`)
	}
	metric('喂奶', 'feedingCount', 'feedingCount')
	metric('睡眠', 'sleepCount', 'sleepTotal')
	const recent = sleeps.filter(record => {
		const date = formatDate(new Date(record.startTime))
		return date >= dateAt(-7) && date <= dateAt(-1) && record.endTime && (record.duration || 0) > 0
	})
	if (recent.length) {
		const longest = Math.max(...recent.map(record => record.duration || 0))
		lines.push(`记录中最长的一觉是 ${formatDurationLong(longest)}。`)
	}
	if (recent.length >= 3) {
		const hours = Array.from({ length: 24 }, () => 0)
		recent.forEach(record => { hours[new Date(record.startTime).getHours()]++ })
		const max = Math.max(...hours)
		if (max >= 2 && hours.filter(n => n === max).length === 1) {
			const hour = hours.indexOf(max)
			lines.push(`最常记录的入睡时段是 ${String(hour).padStart(2, '0')}:00–${String((hour + 1) % 24).padStart(2, '0')}:00（${max} 次）。`)
		}
	}
	return { lines, range: `${dateAt(-7).slice(5).replace('-', '/')} – ${dateAt(-1).slice(5).replace('-', '/')}` }
}
