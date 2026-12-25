import { View, Text } from '@tarojs/components'
import Taro, {
	useDidShow,
	usePullDownRefresh,
	useReachBottom,
} from '@tarojs/taro'
import { useRef, useState } from 'react'
import {
	announcementApi,
	AnnouncementItem,
} from '../../utils/request'
import { isAnnouncementLocallyRead } from '../../utils/announcementRead'
import { formatMomentTime } from '../../utils/momentTime'
import { useAuthStore } from '../../stores/authStore'
import { useSeniorMode } from '../../stores/settingsStore'
import { replyDetailUrl, useUnreadReplies } from '../../utils/useUnreadReplies'
import './index.scss'

const PAGE_SIZE = 20

export default function MessageCenterPage() {
	const seniorMode = useSeniorMode()
	const replies = useUnreadReplies(20)
	const isLoggedIn = useAuthStore(state => state.isLoggedIn)
	const [items, setItems] = useState<AnnouncementItem[]>([])
	const [total, setTotal] = useState(0)
	const [page, setPage] = useState(1)
	const [hasMore, setHasMore] = useState(false)
	const [loading, setLoading] = useState(true)
	const [loadingMore, setLoadingMore] = useState(false)
	// 从详情返回时只把点开的那条置已读，不整页刷新（保留分页位置）
	const openedIdRef = useRef<string | null>(null)

	useDidShow(() => {
		if (openedIdRef.current) {
			const openedId = openedIdRef.current
			openedIdRef.current = null
			setItems(prev =>
				prev.map(item =>
					item.id === openedId ? { ...item, readByMe: true } : item,
				),
			)
			return
		}
		fetchFirstPage()
	})

	usePullDownRefresh(() => {
		Promise.all([fetchFirstPage(), replies.refresh()]).finally(() => Taro.stopPullDownRefresh())
	})

	useReachBottom(() => {
		loadMore()
	})

	const fetchFirstPage = async () => {
		if (items.length === 0) setLoading(true)
		try {
			const res = await announcementApi.list(1, PAGE_SIZE)
			setItems(res.data?.items || [])
			setTotal(res.data?.total || 0)
			setPage(1)
			setHasMore(!!res.data?.hasMore)
		} catch (error) {
			// 错误提示由全局拦截器统一 toast
		} finally {
			setLoading(false)
		}
	}

	const loadMore = async () => {
		if (!hasMore || loading || loadingMore) return
		setLoadingMore(true)
		try {
			const nextPage = page + 1
			const res = await announcementApi.list(nextPage, PAGE_SIZE)
			setItems(prev => [...prev, ...(res.data?.items || [])])
			setTotal(res.data?.total || 0)
			setPage(nextPage)
			setHasMore(!!res.data?.hasMore)
		} catch (error) {
			// 错误提示由全局拦截器统一 toast
		} finally {
			setLoadingMore(false)
		}
	}

	// 已读口径：登录态以服务端为准，游客看本机记录
	const isRead = (item: AnnouncementItem) =>
		isLoggedIn ? item.readByMe : isAnnouncementLocallyRead(item.id)

	const openDetail = (item: AnnouncementItem) => {
		openedIdRef.current = item.id
		Taro.navigateTo({ url: `/pages/message-detail/index?id=${item.id}` })
	}

	return (
		<View className={`message-page${seniorMode ? ' senior-mode' : ''}`}>
			{replies.items.length > 0 && (
				<View className="message-list reply-list">
					{replies.items.map(item => (
						<View
							key={item.id}
							className="message-item unread"
							onClick={() => Taro.navigateTo({ url: replyDetailUrl(item.id) })}
						>
							<View className="message-item-head">
								<View className="message-dot" />
								<Text className="message-title unread">官方回复了「{item.title}」</Text>
							</View>
							<Text className="message-time">{formatMomentTime(item.replyUpdatedAt)}</Text>
						</View>
					))}
					{replies.hasMore && (
						<View className="message-footer" onClick={() => void replies.loadMore()}>
							<Text className="message-state-desc">查看更多回复</Text>
						</View>
					)}
				</View>
			)}
			{loading ? (
				<View className="message-state">
					<Text className="message-state-text">加载中...</Text>
				</View>
			) : items.length === 0 && replies.items.length === 0 ? (
				<View className="message-state">
					<Text className="message-state-title">暂时没有消息</Text>
					<Text className="message-state-desc">系统公告和未读的需求回复会在这里展示</Text>
				</View>
			) : items.length > 0 && (
				<View className="message-list">
					{items.map(item => {
						const read = isRead(item)
						return (
							<View
								key={item.id}
								className={`message-item${read ? '' : ' unread'}`}
								onClick={() => openDetail(item)}
							>
								<View className="message-item-head">
									{!read && <View className="message-dot" />}
									<Text className={`message-title${read ? '' : ' unread'}`}>
										{item.title}
									</Text>
								</View>
								<Text className="message-time">{formatMomentTime(item.publishedAt)}</Text>
							</View>
						)
					})}

					{loadingMore ? (
						<View className="message-footer">
							<Text className="message-footer-text">加载中...</Text>
						</View>
					) : !hasMore && total > PAGE_SIZE ? (
						<View className="message-footer">
							<Text className="message-footer-text">— 已经到底啦 —</Text>
						</View>
					) : null}
				</View>
			)}
		</View>
	)
}
