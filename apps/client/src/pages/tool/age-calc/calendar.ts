import { addMonthsClamped, calculateAgeAt, calendarDaysBetween, formatDate } from '../../../utils/date'

export function calcAgeDetail(birthday: string, today: Date) {
	const [year, month, day] = birthday.split('-').map(Number)
	const birth = new Date(year, month - 1, day)
	if (birth > today || formatDate(birth) !== birthday) return null

	const { months, days } = calculateAgeAt(birthday, today)
	const elapsed = calendarDaysBetween(birth, today)
	const nextBirthday = (Math.floor(months / 12) + 1) * 12
	// 同一天只列一次，例如下个整月正好是半岁，或下个生日就是周岁。
	const targets = new Set([1, 6, 12, months + 1, nextBirthday])
	if (months > 12 && months % 12 === 0 && days === 0) targets.add(months)
	const milestones = Array.from(targets, target => {
		const title = target === 1 ? '满月' : target === 6 ? '半岁' : target === 12 ? '周岁'
			: target % 12 === 0 ? `${target / 12} 岁生日` : `满 ${target} 个月`
		return { title, date: addMonthsClamped(birth, target), nextBirthday: target === nextBirthday }
	})
	milestones.push({ title: '百天', date: new Date(year, month - 1, day + 99), nextBirthday: false })
	milestones.sort((a, b) => a.date.getTime() - b.date.getTime())
	return { months, days, elapsed, milestones }
}
