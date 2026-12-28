export interface TimeRange {
	start: string
	end: string
}

function minutes(time: string) {
	const [hour, minute] = time.split(':').map(Number)
	return hour * 60 + minute
}

// 时间选择器只返回 HH:mm，结束早于开始时视为次日。
export function duration({ start, end }: TimeRange) {
	if (!start || !end) return null
	return (minutes(end) - minutes(start) + 1440) % 1440
}

export function sleepSummary(ranges: TimeRange[]) {
	const segments: [number, number][] = []
	for (const range of ranges) {
		const length = duration(range)
		if (length === null) return { error: '请选择每段的入睡和醒来时间' }
		if (!length) return { error: '入睡和醒来时间不能相同' }
		const start = minutes(range.start)
		const end = start + length
		// 跨夜拆为两段，凌晨的小睡也要与前一晚的夜觉检查重叠。
		segments.push([start, Math.min(end, 1440)])
		if (end > 1440) segments.push([0, end - 1440])
	}
	segments.sort((a, b) => a[0] - b[0])
	let total = 0
	for (let i = 0; i < segments.length; i++) {
		const [start, end] = segments[i]
		if (i && start < segments[i - 1][1]) return { error: '有睡眠时段重叠，请调整后再合计' }
		total += end - start
	}
	return { total }
}
