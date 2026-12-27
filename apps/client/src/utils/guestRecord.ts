import Taro from '@tarojs/taro'
import { formatDate } from './date'

export type GuestRecord = {
	id: string
	startTime: string
} & (
	| { type: 'feeding'; feedingMethod: 'breast' | 'formula' | 'mixed' }
	| { type: 'diaper'; diaperStatus: 'wet' | 'dirty' | 'both' }
	| { type: 'sleep'; endTime?: string; duration?: number }
)

const key = 'guest:record:v1'
export function readGuest(): GuestRecord | null {
	const value = Taro.getStorageSync(key)
	if (!value) return null
	if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value.id) ||
		!['feeding', 'diaper', 'sleep'].includes(value.type) || !Number.isFinite(Date.parse(value.startTime))) {
		throw new Error('本机记录格式异常')
	}
	return value
}

export function newGuestId() {
	return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, char => {
		const n = Math.floor(Math.random() * 16)
		return (char === 'x' ? n : (n & 3) | 8).toString(16)
	})
}

export function writeGuest(previous: GuestRecord | null, next: GuestRecord | null) {
	if (readGuest()?.id !== previous?.id) throw new Error('本机记录已变化')
	if (next) Taro.setStorageSync(key, next)
	else Taro.removeStorageSync(key)
}

// 每台设备按首次看到游客首页的日期分组。事件仅带队列日期，不上传记录内容。
type Stage = 'view' | 'saved' | 'login' | 'import' | 'day2'
export function guestEvent(stage: Stage) {
	try {
		const storageKey = 'guest:funnel:v1'
		const state = Taro.getStorageSync(storageKey) || {}
		if (state[stage] || (!state.view && stage !== 'view')) return
		const today = new Date()
		if (stage === 'view') state.cohort = formatDate(today)
		if (stage === 'day2') {
			today.setDate(today.getDate() - 1)
			if (state.cohort !== formatDate(today)) return
		}
		Taro.reportEvent('guest_' + stage, { cohort: state.cohort, recorded: state.saved || stage === 'saved' ? 1 : 0 })
		state[stage] = true
		Taro.setStorageSync(storageKey, state)
	} catch {
		// 统计能力不可用时不影响记录
	}
}
