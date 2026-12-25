import { usePageSharing } from '../../../utils/usePageSharing'
import { Canvas, Text, View } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useState } from 'react'
import albumIcon from '../../../assets/icons/album-pink.svg'
import { useAuthStore } from '../../../stores/authStore'
import { useBabyStore } from '../../../stores/babyStore'
import { useSeniorMode } from '../../../stores/settingsStore'
import { fetchAlbumData } from '../../../utils/albumData'
import { ALBUM_CANVAS_ID, ALBUM_H, ALBUM_W } from '../../../utils/albumPoster'
import { deliverAlbumPoster } from '../../../utils/chartExport'
import { fetchPosterQrCode } from '../../../utils/posterQr'
import { trackEvent } from '../../../utils/request'
import { HelperButton, HelperHeader, HelperState } from '../components/HelperUI'
import './index.scss'

export default function AlbumPage() {
	const shareEnabled = usePageSharing()
	const seniorMode = useSeniorMode()
	const { isLoggedIn } = useAuthStore()
	const { currentBaby, fetchBabies } = useBabyStore()
	const [loading, setLoading] = useState(isLoggedIn)
	const [busy, setBusy] = useState(false)

	useDidShow(() => {
		if (!isLoggedIn) {
			setLoading(false)
			return
		}
		setLoading(true)
		void fetchBabies().finally(() => setLoading(false))
	})

	const generate = async () => {
		if (!currentBaby || busy) return
		setBusy(true)
		try {
			const data = await fetchAlbumData(currentBaby)
			if (data.activeDays === 0) {
				Taro.showToast({
					title: '这段时间还没有记录',
					icon: 'none',
				})
				return
			}
			void trackEvent('album_generate', {
				range: data.rangeTitle,
				photos: data.photos.length,
			})
			const code = await fetchPosterQrCode('album')
			await deliverAlbumPoster(data, shareEnabled ? 'share' : 'save', code)
		} catch (error) {
			console.error('album poster failed', error)
			Taro.showToast({ title: '生成失败，请重试', icon: 'none' })
		} finally {
			setBusy(false)
		}
	}

	return (
		<View className={`care-tool${seniorMode ? ' senior-mode' : ''}`}>
			<HelperHeader
				icon={albumIcon}
				title="成长纪念册"
				detail="把宝宝这一段时间的记录和照片，整理成一张可以保存的成长长图。"
			/>
			{!isLoggedIn ? (
				<HelperState
					title="登录后生成宝宝的成长纪念册"
					action="去登录"
					onAction={() => Taro.navigateTo({ url: '/pages/login/index' })}
				/>
			) : loading ? (
				<HelperState title="正在读取宝宝信息…" />
			) : !currentBaby ? (
				<HelperState
					title="先添加宝宝档案"
					action="去添加"
					onAction={() => Taro.navigateTo({ url: '/pages/baby-edit/index' })}
				/>
			) : (
				<>
					<View className="care-tool__panel">
						<Text className="care-tool__label">
							{currentBaby.name}的成长纪念册
						</Text>
						<Text className="care-tool__muted album-tool__description">
							优先整理上一个完整自然月。该月没有记录时，会改为整理最近 30 天。
						</Text>
					</View>
					<Text className="care-tool__caption album-tool__hint">
						{shareEnabled ? '生成后可以通过微信分享，或保存到相册。' : '生成后可保存到相册。'}记录较少时，内容也会据实展示。
					</Text>
					<View className="album-tool__action">
						<HelperButton disabled={busy} onClick={() => void generate()}>
							{busy ? '正在生成…' : '生成成长纪念册'}
						</HelperButton>
					</View>
				</>
			)}
			<View
				className="album-tool__poster-canvas"
				style={{ width: `${ALBUM_W}px`, height: `${ALBUM_H}px` }}
			>
				<Canvas
					type="2d"
					id={ALBUM_CANVAS_ID}
					style={{ width: `${ALBUM_W}px`, height: `${ALBUM_H}px` }}
				/>
			</View>
		</View>
	)
}
