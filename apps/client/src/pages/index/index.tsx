import { useFamilyInvitePrompt } from '../../components/FamilyInvite/Prompt'
import { homeOccasion } from '../../components/FamilyInvite/occasion'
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
import { calculateAge, formatDurationLong, formatHM } from '../../utils/date'
import { announcementApi, photoApi, trackEvent } from '../../utils/request'
import {
	isAnnouncementLocallyRead,
	markAnnouncementLocallyRead,
} from '../../utils/announcementRead'
import { getSystemConfig } from '../../utils/systemConfig'
import GuestExperience from './components/GuestExperience'
import { guestEvent, GuestRecord, readGuest } from '../../utils/guestRecord'
import { recordIntent, recordUrl } from '../../utils/onboarding'
import sendRoseIcon from '../../assets/ui-icons/send-rose.svg'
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
		lastSaved,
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
	const [guest, setGuest] = useState<GuestRecord | null>(null)
	const [guestError, setGuestError] = useState(false)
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
		let day = new Date().toDateString()
		const timer = setInterval(() => {
			const current = new Date()
			setNow(current.getTime())
			if (day === current.toDateString()) return
			day = current.toDateString()
			const baby = useBabyStore.getState().currentBaby
			if (baby && useAuthStore.getState().isLoggedIn) void fetchSummary(baby.id)
		}, 60 * 1000)
		return () => clearInterval(timer)
	}, [fetchSummary])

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
		setNow(Date.now())
		try {
			setGuest(readGuest())
			setGuestError(false)
		} catch {
			setGuestError(true)
		}
		if (!isLoggedIn) guestEvent('view')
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
	const showFirstGuide = !guest && isLoggedIn && babyReady && currentBaby && currentBaby.canWrite !== false &&
		(needsFirstRecord || forceFirstGuide) && dismissedBaby !== currentBaby.id

	const invitePrompt = useFamilyInvitePrompt(
		!guest && !guestError && !showFirstGuide && !showAddGuide && summaryMatches && summary
			? homeOccasion(currentBaby, records, lastSaved, now) : null,
	)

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

	const sleepBusy = useRef(false)
	const activeSleep = summaryMatches ? summary?.activeSleep : null
	const handleSleep = async (babyId: string, manualUrl: string) => {
		if (sleepBusy.current) return
		sleepBusy.current = true
		const { addRecord, updateRecord } = useRecordStore.getState()
		try {
			if (activeSleep) {
				const elapsed = Date.now() - new Date(activeSleep.startTime).getTime()
				if (elapsed >= 86400000 || elapsed < 0) {
					Taro.navigateTo({ url: manualUrl + '&id=' + activeSleep.id })
					return
				}
				if (elapsed < 60000) {
					Taro.showToast({ title: '入睡还不到 1 分钟', icon: 'none' })
					return
				}
				const endTime = new Date().toISOString()
				const { confirm } = await Taro.showModal({
					title: '宝宝睡醒了吗？',
					content: `${formatHM(activeSleep.startTime)} 入睡，已睡 ${formatDurationLong(Math.round(elapsed / 60000))}`,
					confirmText: '睡醒了',
					cancelText: '继续睡',
				})
				if (!confirm) return
				await updateRecord(activeSleep.id, { finishSleep: true, endTime })
				Taro.showToast({ title: '已记录睡眠', icon: 'success' })
			} else {
				const choice = await Taro.showActionSheet({
					itemList: ['睡着了，开始计时', '补记一段睡眠'],
				}).catch(() => null)
				if (!choice) return
				if (choice.tapIndex === 1) {
					Taro.navigateTo({ url: manualUrl })
					return
				}
				await addRecord({ babyId, type: 'sleep', startTime: new Date().toISOString() }, needsFirstRecord)
				if (needsFirstRecord) await fetchSummary(babyId)
				void trackEvent('record_created', { type: 'sleep', babyId })
				Taro.showToast({ title: '已开始计时', icon: 'success' })
			}
			setNow(Date.now())
		} catch {
			// 家人可能已同时操作，写入失败后以服务端最新状态为准。
			await fetchSummary(babyId)
		} finally {
			sleepBusy.current = false
		}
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
		const url = recordUrl(currentBaby.id, intent.key, needsFirstRecord)
		if (type === 'sleep' && summaryMatches && summary?.activeSleep !== undefined) {
			void handleSleep(currentBaby.id, url)
			return
		}
		Taro.navigateTo({ url })
	}

	const displayBaby = currentBaby
	const displayAge = displayBaby ? calculateAge(displayBaby.birthday) : null

	const displayHeightWeight = summaryMatches ? latestHeightWeight : null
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
		<View
			className={`page${seniorMode ? ' senior-mode' : ''}`}
			style={{ paddingTop: `calc(${statusBarHeight + capsuleBand.topOffset + capsuleBand.height}px + 32rpx)` }}
		>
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
					</View>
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
						<Text className="upgrade-notice-title">功能使用提示</Text>
						<Text className="upgrade-notice-desc">
							部分功能暂未开放，宝宝日常记录可正常使用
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
			{guestError && <View className="first-record-guide">本机记录读取失败，请重新进入首页。</View>}
			{(!isLoggedIn || guest) && (
				<GuestExperience
					record={guest}
					now={now}
					loggedIn={isLoggedIn}
					ready={babyReady && !listFailed}
					onImported={baby => {
						setDismissedBaby(baby.id)
						useBabyStore.getState().setCurrentBaby(baby)
						setRecentPhotos([])
						void fetchRecentPhotos(baby.id)
						void fetchSummary(baby.id)
					}}
					onChange={value => { setNow(Date.now()); setGuest(value) }}
				/>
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

			{isLoggedIn && <BabyCard
				isLoggedIn={isLoggedIn}
				babyReady={babyReady}
				currentBaby={currentBaby}
				displayBaby={displayBaby}
				displayAge={displayAge}
				heightWeight={displayHeightWeight}
				temperature={displayTemperature}
				tempFeverClass={tempFeverClass}
				tempTimeText={tempTimeText}
				onGhostRecord={navigateToRecord}
				listFailed={listFailed}
				onRetry={() => { setBabyReady(false); void loadBaby() }}
			>
				{currentBaby &&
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
			</BabyCard>}

			{(isLoggedIn && babyReady && !showFirstGuide && !listFailed && currentBaby?.canWrite !== false) && (
				<QuickRecord sleeping={!!activeSleep} onNavigate={navigateToRecord} showPhoto={!reviewMode} />
			)}

			{isLoggedIn && currentBaby && !showFirstGuide && (
				<TodayGlance
					records={records}
					ready={summaryMatches && summary !== null}
					streakDays={summaryMatches ? streak?.current ?? null : null}
					key={currentBaby.id}
					onOpenDay={() => void trackEvent('today_glance_open')}
				/>
			)}

			{invitePrompt}

			{/* 新食物 3 天观察：只在有「正在观察」的辅食时出现，观察期结束自动消失 */}
			{isLoggedIn && currentBaby && (
				<FoodObserveCard babyId={currentBaby.id} refreshKey={vaccineRefreshKey} />
			)}

			{isLoggedIn && <VaccineReminderCard
				isLoggedIn={isLoggedIn}
				babyId={currentBaby?.id}
				refreshKey={vaccineRefreshKey}
			/>}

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
