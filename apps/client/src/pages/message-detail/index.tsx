import { View, Text } from '@tarojs/components'
import { useRouter } from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { announcementApi, AnnouncementItem } from '../../utils/request'
import { markAnnouncementLocallyRead } from '../../utils/announcementRead'
import { formatMomentTime } from '../../utils/momentTime'
import { useAuthStore } from '../../stores/authStore'
import { useSeniorMode } from '../../stores/settingsStore'
import PageLoading from '../../components/PageLoading'
import './index.scss'

export default function MessageDetailPage() {
	const seniorMode = useSeniorMode()
	const router = useRouter()
	const id = router.params.id || ''
	const [item, setItem] = useState<AnnouncementItem | null>(null)
	const [loading, setLoading] = useState(true)
	const [error, setError] = useState(false)

	const load = async () => {
		if (!id) {
			setLoading(false)
			setError(true)
			return
		}
		setLoading(true)
		try {
			const res = await announcementApi.getDetail(id)
			if (!res.data) {
				setError(true)
				return
			}
			setItem(res.data)
			markRead(res.data)
		} catch (err) {
			setError(true)
		} finally {
			setLoading(false)
		}
	}

	// 打开即已读：本机记录供弹窗去重；登录态再落服务端（多端同步 + 未读数）
	const markRead = (announcement: AnnouncementItem) => {
		markAnnouncementLocallyRead(announcement.id)
		if (useAuthStore.getState().isLoggedIn && !announcement.readByMe) {
			announcementApi.markRead(announcement.id).catch(() => {
				// 已读回执失败不影响阅读，下次打开详情会补
			})
		}
	}

	useEffect(() => {
		void load()
	}, [])

	if (loading) {
		return (
			<View className={`message-detail-page${seniorMode ? ' senior-mode' : ''}`}>
				<PageLoading />
			</View>
		)
	}

	return (
		<View className={`message-detail-page${seniorMode ? ' senior-mode' : ''}`}>
			{error || !item ? (
				<View className="message-detail-state">
					<Text className="message-detail-state-title">消息不存在或已下架</Text>
				</View>
			) : (
				<View className="message-detail-card">
					<Text className="message-detail-title">{item.title}</Text>
					<Text className="message-detail-time">
						{formatMomentTime(item.publishedAt)}
					</Text>
					<Text className="message-detail-content">{item.content}</Text>
				</View>
			)}
		</View>
	)
}
