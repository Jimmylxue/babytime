import { useDidShow } from '@tarojs/taro'
import { useRef, useState } from 'react'
import { getSystemConfig } from './systemConfig'
import { useAuthStore } from '../stores/authStore'
import { featureRequestApi, UnreadReplies } from './request'

const empty: UnreadReplies = { items: [], total: 0, hasMore: false }

export function useUnreadReplies(pageSize: 0 | 1 | 20) {
	const token = useAuthStore(state => state.token)
	const [result, setResult] = useState({ token, data: empty })
	const sequence = useRef(0)
	const page = useRef(0)
	const busy = useRef(false)
	const data = token && result.token === token ? result.data : empty

	const load = async (next = 1) => {
		const session = useAuthStore.getState().token
		if (!session || (next > 1 && busy.current)) return
		const current = ++sequence.current
		busy.current = true
		try {
			const config = await getSystemConfig()
			if (current !== sequence.current || session !== useAuthStore.getState().token) return
			if (!config.featureRequestEnabled) {
				setResult({ token: session, data: empty })
				return
			}
			const res = await featureRequestApi.unreadReplies(next, pageSize)
			if (current !== sequence.current || session !== useAuthStore.getState().token) return
			const incoming = res.data
			page.current = next
			setResult(prev => {
				if (next === 1 || prev.token !== session) return { token: session, data: incoming }
				const ids = new Set(prev.data.items.map(item => item.id))
				const items = prev.data.items.concat(incoming.items.filter(item => !ids.has(item.id)))
				return { token: session, data: { ...incoming, items } }
			})
		} catch {
			// 提醒不可用时不阻塞首页和系统公告
			if (current === sequence.current && next === 1) setResult({ token: session, data: empty })
		} finally {
			if (current === sequence.current) busy.current = false
		}
	}

	useDidShow(() => { void load() })
	return { ...data, refresh: () => load(), loadMore: () => load(page.current + 1) }
}

export const replyDetailUrl = (id: string) =>
	`/pages/feature-requests/detail?id=${encodeURIComponent(id)}&focusReply=1`
