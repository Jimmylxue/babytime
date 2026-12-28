// 输入过程中保留原字符串，空值、不完整的小数和无效分母都不参与计算。
export function amount(value: string, integer = false, allowZero = false) {
	if (!(integer ? /^\d+$/ : /^\d+(\.\d{1,2})?$/).test(value)) return null
	const n = Number(value)
	return Number.isFinite(n) && (allowZero || n > 0) ? n : null
}

export function formulaUsage(weight: string, daily: string, scoopWeight?: string) {
	const grams = amount(weight)
	const quantity = amount(daily)
	const scoop = scoopWeight === undefined ? 1 : amount(scoopWeight)
	if (!grams || !quantity || !scoop) return null
	const dailyGrams = quantity * scoop
	return { dailyGrams, days: grams / dailyGrams, cans: 30 * dailyGrams / grams }
}

export function monthlyCost(canPrice: string, canDays: string, packPrice: string, packSize: string, dailyCount: string) {
	const milk = amount(canPrice, false, true)
	const days = amount(canDays)
	const pack = amount(packPrice, false, true)
	const size = amount(packSize, true)
	const count = amount(dailyCount, true)
	const formula = milk !== null && days ? Math.round(milk * 100) * 30 / days : null
	const diapers = pack !== null && size && count ? Math.round(pack * 100) * count * 30 / size : null
	if ((canPrice || canDays) && formula === null) return null
	if ((packPrice || packSize || dailyCount) && diapers === null) return null
	if (formula === null && diapers === null) return null
	// 分项先取整到分，合计与页面上两项金额一致。
	const formulaCents = Math.round(formula ?? 0)
	const diaperCents = Math.round(diapers ?? 0)
	return {
		formula: formula === null ? null : (formulaCents / 100).toFixed(2),
		diapers: diapers === null ? null : (diaperCents / 100).toFixed(2),
		total: ((formulaCents + diaperCents) / 100).toFixed(2),
	}
}
