import { usePageSharing } from '../../utils/usePageSharing'
import { Canvas, View, Text, Image } from '@tarojs/components'
import Taro, {
	useDidShow,
	useShareAppMessage,
	useShareTimeline,
} from '@tarojs/taro'
import { useEffect, useRef, useState } from 'react'
import { useAuthStore } from '../../stores/authStore'
import { useBabyStore } from '../../stores/babyStore'
import { useRecordStore } from '../../stores/recordStore'
import { calculateAge, formatHM } from '../../utils/date'
import { announcementApi, photoApi, trackEvent } from '../../utils/request'
import {
	isAnnouncementLocallyRead,
	markAnnouncementLocallyRead,
} from '../../utils/announcementRead'
import { getSystemConfig } from '../../utils/systemConfig'
import { MOCK_BABY, MOCK_STATS } from '../../utils/mock'
import { recordIntent, recordUrl } from '../../utils/onboarding'
import sendRoseIcon from '../../assets/ui-icons/send-rose.svg'
import heartRoseIcon from '../../assets/ui-icons/heart-rose.svg'
import heartBlushIcon from '../../assets/ui-icons/heart-blush.svg'
import sparkleGoldIcon from '../../assets/icons/sparkle-gold.svg'
import { deliverDailyPoster } from '../../utils/chartExport'
import { fetchPosterQrCode } from '../../utils/posterQr'
import TabBar from '../../components/TabBar'
import BabyCard from './components/BabyCard'
import VaccineReminderCard from './components/VaccineReminderCard'
import QuickRecord from './components/QuickRecord'
import FirstRecordGuide from './components/FirstRecordGuide'
import MomentsSection, { RecentPhoto } from './components/MomentsSection'
import TodayGlance from './components/TodayGlance'
import FoodObserveCard from './components/FoodObserveCard'
import NowCard from './components/NowCard'
import HandoffSheet from './components/HandoffSheet'
import { buildDailyPosterData } from './dailyReportData'
import { HandoffPayload, buildHandoff } from './handoffData'
import { useSeniorMode } from '../../stores/settingsStore'
import { replyDetailUrl, useUnreadReplies } from '../../utils/useUnreadReplies'
import './index.scss'

export default function Index() {
	const shareEnabled = usePageSharing('timeline')
	const seniorMode = useSeniorMode()
	const replies = useUnreadReplies(1)
	const { isLoggedIn } = useAuthStore()
	const { currentBaby, fetchBabies } = useBabyStore()
	const {
		summary,
		rhythm,
		streak,
		records,
		fetchSummary,
		latestHeightWeight,
		latestTemperature,
		hasAnyRecord,
		summaryBabyId,
		onlyInitialMeasurement,
	} = useRecordStore()
	const [handoff, setHandoff] = useState<HandoffPayload | null>(null)
	const [showAddGuide, setShowAddGuide] = useState(false)
	// 新用户引导卡是否已被手动关掉（关掉后本次会话内不再出现，换设备/重进小程序仍可见）
	const [dismissedBaby, setDismissedBaby] = useState('')
	const [listFailed, setListFailed] = useState(false)
	const [now, setNow] = useState(() => Date.now())
	// 疫苗提醒随页面展示刷新订阅状态与下一针计划
	const [vaccineRefreshKey, setVaccineRefreshKey] = useState(0)
	// 首屏宝宝数据是否已回来。冷启动时 currentBaby 必然为 null，
	// 必须靠这个标志区分「还在加载」和「真的没有宝宝档案」，
	// 否则每次打开都会先闪一下「还没有宝宝信息」的空状态。
	const [babyReady, setBabyReady] = useState(false)
	const [statusBarHeight] = useState(
		() => Taro.getSystemInfoSync().statusBarHeight || 20,
	)
	// 胶囊相对状态栏的偏移、高度、与屏幕右缘的距离（pt），用于顶栏按钮与胶囊对齐避让
	const [capsuleBand] = useState(() => {
		let topOffset = 4
		let height = 32
		let rightGap = 102
		try {
			const menu = Taro.getMenuButtonBoundingClientRect()
			if (menu && menu.height) {
				const statusBar = Taro.getSystemInfoSync().statusBarHeight || 20
				topOffset = Math.max(0, menu.top - statusBar)
				height = menu.height
				rightGap = Math.max(90, Taro.getSystemInfoSync().windowWidth - menu.left)
			}
		} catch (error) {
			// 取不到胶囊信息时用默认值
		}
		return { topOffset, height, rightGap }
	})
	const [recentPhotos, setRecentPhotos] = useState<RecentPhoto[]>([])
	// 首屏照片是否已拉取过。recentPhotos 初始为空数组，
	// 不区分「还在加载」就会先闪一下「还没有照片」的拍照引导。
	const [photosReady, setPhotosReady] = useState(false)
	// 后台「允许发布瞬间」关闭时，首页不再引导发布，照片入口退化为看相册
	const [momentPublishEnabled, setMomentPublishEnabled] = useState(false)
	// 配置确认前按提审处理；只影响公开分享，家庭照片仍按登录用户权限读取
	const [reviewMode, setReviewMode] = useState(true)
	// 配置返回前不展示升级提示，避免正常模式冷启动时闪出提示卡
	const [systemConfigReady, setSystemConfigReady] = useState(false)
	const canPublishPrivatePhoto = momentPublishEnabled && !reviewMode
	const announcementCheckingRef = useRef(false)
	const notificationTrackedRef = useRef(false)
	const momentsPreviewRef = useRef(false)
	// 交接面板打开时，转发标题换成交接摘要；关闭后恢复默认分享文案
	const handoffShareTitleRef = useRef<string | null>(null)

	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 60 * 1000)
		return () => clearInterval(timer)
	}, [])

	useDidShow(() => {
		void getSystemConfig().then(config => {
			setMomentPublishEnabled(config.momentPublishEnabled)
			if (!config.shareEnabled) closeHandoff()
			setReviewMode(config.reviewMode)
			setSystemConfigReady(true)
		})
	})

	const showAnnouncementIfNeeded = async () => {
		if (announcementCheckingRef.current) return
		announcementCheckingRef.current = true
		try {
			// 弹窗候选 = 后台唯一开启「强提醒」的公告（互斥，全局只有一条）
			const res = await announcementApi.getPopup()
			const announcement = res.data
			if (!announcement) return

			const locallyRead = isAnnouncementLocallyRead(announcement.id)
			// 登录态以服务端已读为准，本机记录只做弹窗去重兜底（老版本写下的键）
			if (isLoggedIn) {
				if (announcement.readByMe) {
					markAnnouncementLocallyRead(announcement.id)
					return
				}
				if (locallyRead) {
					// 本机看过但服务端没记录（老版本升级上来）：静默补一条，不再弹
					announcementApi.markRead(announcement.id).catch(() => {})
					return
				}
			} else if (locallyRead) {
				return
			}

			await Taro.showModal({
				title: announcement.title,
				content: announcement.content,
				showCancel: false,
				confirmText: '知道了',
			})
			markAnnouncementLocallyRead(announcement.id)
			if (isLoggedIn) {
				announcementApi.markRead(announcement.id).catch(() => {})
			}
		} catch (error) {
			// 公告加载失败不干扰首页的正常使用。
			console.warn('获取公告失败', error)
		} finally {
			announcementCheckingRef.current = false
		}
	}

	useShareAppMessage(() => {
		// 交接班面板打开时，转发标题换成交接摘要，并在 path 上带场景值 ——
		// 家人点开后是新用户的话，后台「来源」会记成「交接班」，能看出这条获客链路有没有用
		const isHandoff = shareEnabled && !!handoffShareTitleRef.current
		return {
			title:
				(isHandoff && handoffShareTitleRef.current) ||
				'育娃手记｜宝宝吃睡记录与成长统计',
			path: isHandoff
				? '/pages/index/index?src=handoff'
				: '/pages/index/index',
		}
	})

	useShareTimeline(() => ({
		title: '育娃手记｜宝宝吃睡记录与成长统计',
		query: '',
	}))

	// 累计记满 3 条时，引导一次「添加到我的小程序」（storage 标记，只弹一次）
	const maybeShowAddGuide = () => {
		if (Taro.getStorageSync('guide:addToMyMp:done')) return
		const cumulative = Taro.getStorageSync('stats:cumulativeRecords') || 0
		if (cumulative >= 3) {
			setShowAddGuide(true)
		}
	}

	const dismissAddGuide = () => {
		Taro.setStorageSync('guide:addToMyMp:done', true)
		setShowAddGuide(false)
	}

	const fetchRecentPhotos = (babyId: string) => {
		photoApi
			.getTimeline(babyId, 1, 9)
			.then(res => {
				const items = (res.data?.items || []) as { photos: RecentPhoto[] }[]
				setRecentPhotos(items.flatMap(item => item.photos).slice(0, 9))
			})
			.catch(() => {})
			.then(() => setPhotosReady(true))
	}

	const handleMomentsPreview = (photo: RecentPhoto) => {
		// previewImage 关闭会触发页面 onShow，打标记避免整页刷新
		momentsPreviewRef.current = true
		Taro.previewImage({
			current: photo.url,
			urls: recentPhotos.map(p => p.url),
			fail: () => {
				momentsPreviewRef.current = false
			},
		})
	}

	useDidShow(() => {
		// 关闭大图预览触发的 onShow，不做整页刷新
		if (momentsPreviewRef.current) {
			momentsPreviewRef.current = false
			return
		}
		if (isLoggedIn) void trackEvent('app_open')
		const source = Taro.getCurrentInstance().router?.params?.source
		if (
			isLoggedIn &&
			!notificationTrackedRef.current &&
			source?.startsWith('notification_')
		) {
			notificationTrackedRef.current = true
			void trackEvent('notification_open', { source })
		}
		showAnnouncementIfNeeded()
		if (isLoggedIn) {
			setVaccineRefreshKey(key => key + 1)
			void loadBaby()
		}
	})

	const loadBaby = async () => {
		setListFailed(false)
		const loaded = await fetchBabies()
		const baby = useBabyStore.getState().currentBaby
		if (!loaded && !baby) {
			setListFailed(true)
			setBabyReady(true)
			void trackEvent('onboarding_list_failed', { source: 'home' })
			return
		}
		setBabyReady(true)
		if (baby) {
			setNow(Date.now())
			void fetchSummary(baby.id)
			fetchRecentPhotos(baby.id)
			maybeShowAddGuide()
		} else {
			void trackEvent('profile_empty_view')
		}
	}

	const openHandoff = () => {
		// 提审模式/分享关闭时不允许转发记录摘要
		if (!currentBaby || !shareEnabled) return
		const payload = buildHandoff({
			summary,
			latestTemperature,
			now: Date.now(),
		})
		handoffShareTitleRef.current = payload.shareTitle
		setHandoff(payload)
		void trackEvent('handoff_open')
	}

	const closeHandoff = () => {
		handoffShareTitleRef.current = null
		setHandoff(null)
	}

	// 调试开关：验收「新手引导卡」样式用。真实账号已有记录时 hasAnyRecord 为 true，
	// 引导卡本来不会出现，这里允许强制打开。
	//   wx.setStorageSync('debug:forceFirstGuide', true)   打开
	//   wx.removeStorageSync('debug:forceFirstGuide')      关闭
	// 只在页面首次显示时读一次，默认关闭，不影响线上任何逻辑。
	const [forceFirstGuide] = useState(() => {
		try {
			return Boolean(Taro.getStorageSync('debug:forceFirstGuide'))
		} catch {
			return false
		}
	})

	// 只有当前宝宝的汇总可以触发首记引导，切换宝宝后按档案重新判断。
	const summaryMatches = !!currentBaby && summaryBabyId === currentBaby.id
	const needsFirstRecord = !!currentBaby && currentBaby.canWrite !== false &&
		summaryMatches && (hasAnyRecord === false || onlyInitialMeasurement)
	const showFirstGuide = isLoggedIn && babyReady && currentBaby && currentBaby.canWrite !== false &&
		(needsFirstRecord || forceFirstGuide) && dismissedBaby !== currentBaby.id

	const firstGuideTrackedRef = useRef('')
	useEffect(() => {
		if (!showFirstGuide || !currentBaby || forceFirstGuide || firstGuideTrackedRef.current === currentBaby.id) return
		firstGuideTrackedRef.current = currentBaby.id
		void trackEvent('first_record_guide_show')
	}, [showFirstGuide, forceFirstGuide, currentBaby])

	// 「现在」卡的数据门槛。hasAnyRecord 是较新的服务端字段，未部署时会返回 null；
	// 这时用 summary 里的历史时间戳兜底，避免新客户端配旧服务端时整张卡不出现。
	const hasAnyHistory =
		hasAnyRecord === true ||
		Boolean(
			summary &&
				(summary.lastFeedingAt ||
					summary.lastSleepAt ||
					summary.lastDiaperAt ||
					summary.lastMedicineAt ||
					summary.feedingCount > 0 ||
					summary.diaperCount > 0 ||
					summary.sleepCount > 0 ||
					latestHeightWeight),
		)

	const dismissFirstGuide = () => {
		setDismissedBaby(currentBaby?.id || '')
		void trackEvent('first_record_guide_dismiss')
	}

	const navigateToRecord = (type: string, metric?: string) => {
		const intent = recordIntent(type, metric)
		if (!intent) return
		if (!isLoggedIn || !currentBaby) {
			const path = isLoggedIn ? '/pages/baby-edit/index' : '/pages/login/index'
			Taro.navigateTo({ url: path + intent.query })
			return
		}
		if (type === 'photo') {
			void trackEvent('photo_add_click', { from: 'home' })
			Taro.navigateTo({
				url: canPublishPrivatePhoto && currentBaby.canWrite !== false
					? `/pages/photo-edit/index?babyId=${currentBaby.id}`
					: recordUrl(currentBaby.id, intent.key),
			})
			return
		}
		if (currentBaby.canWrite === false) {
			Taro.showToast({ title: '当前档案仅可查看', icon: 'none' })
			return
		}
		if (needsFirstRecord) void trackEvent('first_record_open', { type: intent.key })
		Taro.navigateTo({ url: recordUrl(currentBaby.id, intent.key, needsFirstRecord) })
	}

	// 今日概览条点整行：切到统计页（那里有完整的当日时间线，还能按类型筛）
	const openTodayDetail = () => {
		if (!currentBaby) return
		void trackEvent('today_glance_open')
		Taro.switchTab({ url: '/pages/stats/index' })
	}

	// 未登录时使用 mock 数据
	const displayBaby = isLoggedIn ? currentBaby : MOCK_BABY
	const displayAge = displayBaby ? calculateAge(displayBaby.birthday) : null

	// 身高体重是慢变的存量数据，示例模式补一份样例；体温是瞬时健康信号，示例里不展示
	const displayHeightWeight = isLoggedIn
		? (summaryMatches ? latestHeightWeight : null)
		: MOCK_STATS.latestHeightWeight
	// 体温是瞬时健康信号：只有最近 24 小时内量过才在首页展示，过期数据交给明细页/趋势图
	const TEMPERATURE_WINDOW_MS = 24 * 60 * 60 * 1000
	const displayTemperature =
		isLoggedIn && summaryMatches && latestTemperature &&
		now - new Date(latestTemperature.date).getTime() <= TEMPERATURE_WINDOW_MS
			? latestTemperature
			: null
	// 发烧状态色：≥38.5 高热红、≥37.3 低热橙、正常中性色
	const tempFeverClass = !displayTemperature
		? ''
		: displayTemperature.temperature >= 38.5
			? ' fever-high'
			: displayTemperature.temperature >= 37.3
				? ' fever-low'
				: ''
	const tempTimeText = displayTemperature
		? `${
				new Date(displayTemperature.date).toDateString() ===
				new Date(now).toDateString()
					? '今天'
					: '昨天'
			}${formatHM(displayTemperature.date)}`
		: ''

	// 生成今日日报海报
	const handleDailyReport = async (action: 'save' | 'share') => {
		if (!currentBaby) return
		try {
			await deliverDailyPoster(
				{
					...buildDailyPosterData(summary, currentBaby),
					miniProgramCodeUrl: await fetchPosterQrCode('daily'),
				},
				action,
			)
		} catch (error) {
			Taro.showToast({ title: '操作失败，请重试', icon: 'none' })
		}
	}

	return (
		<View className={`page${seniorMode ? ' senior-mode' : ''}`}>
			{/* 背景装饰爱心：只在头部区域若隐若现，随页面一起滚动 */}
			<Image className="bg-heart bg-heart-1" src={heartBlushIcon} />
			<Image className="bg-heart bg-heart-2" src={heartBlushIcon} />
			<Image className="bg-heart bg-heart-3" src={heartBlushIcon} />
			<View
				className="home-topbar"
				style={{ paddingTop: `${statusBarHeight}px` }}
			>
				<View
					className="home-topbar-titles"
					style={{ marginTop: `${capsuleBand.topOffset}px` }}
				>
					<View className="home-topbar-title-row">
						<Text
							className="home-topbar-title"
							style={{ lineHeight: `${capsuleBand.height}px` }}
						>
							育娃手记
						</Text>
						<Image className="home-topbar-heart" src={heartRoseIcon} />
					</View>
					<Text className="home-topbar-subtitle">记录成长的每一个瞬间</Text>
				</View>
				{isLoggedIn && currentBaby && summaryMatches && !!summary && (
					<View
						className="daily-pill"
						style={{
							marginTop: `${capsuleBand.topOffset}px`,
							height: `${capsuleBand.height}px`,
							marginRight: `${capsuleBand.rightGap + 8}px`,
						}}
						onClick={() => handleDailyReport(shareEnabled ? 'share' : 'save')}
					>
						<Text className="daily-pill-text">今日日报</Text>
						{shareEnabled && <Image className="daily-pill-plane" src={sendRoseIcon} />}
					</View>
				)}
			</View>
			{systemConfigReady && reviewMode && (
				<View className="upgrade-notice">
					<View className="upgrade-notice-icon">
						<Image
							className="upgrade-notice-icon-img"
							src={sparkleGoldIcon}
							mode="aspectFit"
						/>
					</View>
					<View className="upgrade-notice-copy">
						<Text className="upgrade-notice-title">系统升级中</Text>
						<Text className="upgrade-notice-desc">
							部分功能暂时无法使用，日常记录可正常使用
						</Text>
					</View>
				</View>
			)}
			{replies.items.length > 0 && (
				<View
					className="reply-notice"
					onClick={() => Taro.navigateTo({
						url: replies.total === 1
							? replyDetailUrl(replies.items[0].id)
							: '/pages/message-center/index',
					})}
				>
					<View className="reply-notice-copy">
						<Text className="reply-notice-title">
							{replies.total === 1 ? '你参与的需求有官方回复了' : `你参与的 ${replies.total} 条需求有官方回复`}
						</Text>
						<Text className="reply-notice-subject">{replies.items[0].title}</Text>
					</View>
					<Text className="reply-notice-link">{replies.total === 1 ? '查看回复' : '查看全部'} ›</Text>
				</View>
			)}
			{/* 未登录：示例数据提示 */}
			{!isLoggedIn && (
				<View className="demo-banner">
					<Text className="demo-banner-emoji">👀</Text>
					<Text className="demo-banner-text">
						这里是示例，登录后可记录宝宝的日常。
					</Text>
					<View
						className="demo-banner-btn"
						onClick={() => Taro.navigateTo({ url: '/pages/login/index' })}
					>
						<Text className="demo-banner-btn-text">开始记录</Text>
					</View>
				</View>
			)}

			{showFirstGuide && currentBaby && (
				<FirstRecordGuide
					babyName={currentBaby.name}
					onChoose={type => {
						void trackEvent('first_record_guide_click', { type })
						navigateToRecord(type)
					}}
					onDismiss={dismissFirstGuide}
				/>
			)}

			<BabyCard
				isLoggedIn={isLoggedIn}
				babyReady={babyReady}
				currentBaby={currentBaby}
				displayBaby={displayBaby}
				displayAge={displayAge}
				heightWeight={displayHeightWeight}
				temperature={displayTemperature}
				tempFeverClass={tempFeverClass}
				tempTimeText={tempTimeText}
				streakDays={summaryMatches ? streak?.current ?? null : null}
				onGhostRecord={navigateToRecord}
				listFailed={listFailed}
				onRetry={() => { setBabyReady(false); void loadBaby() }}
			/>

			{isLoggedIn &&
				currentBaby &&
				summary && summaryMatches &&
				!showFirstGuide &&
				hasAnyRecord !== false &&
				hasAnyHistory && (
					<NowCard
						birthday={currentBaby.birthday}
						summary={summary}
						rhythm={rhythm}
						now={now}
						handoffEnabled={shareEnabled}
						onOpenHandoff={openHandoff}
					/>
				)}

			{(!isLoggedIn || (babyReady && !showFirstGuide && !listFailed && currentBaby?.canWrite !== false)) && (
				<QuickRecord onNavigate={navigateToRecord} />
			)}

			{/* 今日概览条：一行给「记了几条、都记了什么」，明细交给统计页。
			    未登录不展示（示例数据没有真实 records，硬数会误导） */}
			{isLoggedIn && currentBaby && !showFirstGuide && (
				<TodayGlance
					records={records}
					ready={summaryMatches && summary !== null}
					onOpenDay={openTodayDetail}
				/>
			)}

			{/* 新食物 3 天观察：只在有「正在观察」的辅食时出现，观察期结束自动消失 */}
			{isLoggedIn && currentBaby && (
				<FoodObserveCard babyId={currentBaby.id} refreshKey={vaccineRefreshKey} />
			)}

			<VaccineReminderCard
				isLoggedIn={isLoggedIn}
				babyId={currentBaby?.id}
				refreshKey={vaccineRefreshKey}
			/>

			{/* 最近的瞬间：相册入口前置到首页 */}
			{isLoggedIn && displayBaby && (
				<MomentsSection
					babyName={displayBaby.name}
					photos={recentPhotos}
					ready={photosReady}
					canCreate={canPublishPrivatePhoto && currentBaby?.canWrite !== false}
					onPreview={handleMomentsPreview}
					onOpenAlbum={() =>
						Taro.navigateTo({
							url: `/pages/photo/index?babyId=${displayBaby.id}`,
						})
					}
					onCreate={() => navigateToRecord('photo')}
				/>
			)}

			{shareEnabled && handoff && (
				<HandoffSheet
					rows={handoff.rows}
					text={handoff.text}
					onClose={closeHandoff}
				/>
			)}

			{/* 「添加到我的小程序」引导浮层：气泡指向右上角胶囊 */}
			{showAddGuide && (
				<View className="add-guide-overlay" onClick={dismissAddGuide}>
					<View
						className="add-guide-bubble"
						style={{ top: `${statusBarHeight + 50}px` }}
						onClick={e => e.stopPropagation()}
					>
						<View className="add-guide-arrow" />
						<Text className="add-guide-title">
							把育娃手记添加到「我的小程序」
						</Text>
						<Text className="add-guide-desc">
							点击右上角「···」，选择「添加到我的小程序」，下次从微信首页下拉就能快速打开
						</Text>
						<View className="add-guide-btn" onClick={dismissAddGuide}>
							<Text className="add-guide-btn-text">我知道了</Text>
						</View>
					</View>
				</View>
			)}

			{/* 日报海报的离屏画布 */}
			<View
				className="poster-canvas-wrap"
				style={{ width: '340px', height: '600px' }}
			>
				<Canvas
					type="2d"
					id="daily-report-canvas"
					style={{ width: '340px', height: '600px' }}
				/>
			</View>

			<TabBar />
		</View>
	)
}
