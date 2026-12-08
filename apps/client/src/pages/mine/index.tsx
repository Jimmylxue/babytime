import { View, Text, Image, Input, Button, Canvas, Picker } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useRef, useState } from 'react'
import { useAuthStore } from '../../stores/authStore'
import { useBabyStore } from '../../stores/babyStore'
import { useRecordStore } from '../../stores/recordStore'
import { userApi, recordApi, notificationApi, announcementApi, trackEvent } from '../../utils/request'
import { isAnnouncementLocallyRead } from '../../utils/announcementRead'
import { chooseAndUploadImage } from '../../utils/upload'
import { fetchAlbumData } from '../../utils/albumData'
import { deliverAlbumPoster } from '../../utils/chartExport'
import { ALBUM_W, ALBUM_H, ALBUM_CANVAS_ID } from '../../utils/albumPoster'
import babySmileIcon from '../../assets/icons/baby-smile.svg'
import familyFilledIcon from '../../assets/icons/family-filled.svg'
import agreementFilledIcon from '../../assets/icons/agreement-filled.svg'
import privacyFilledIcon from '../../assets/icons/privacy-filled.svg'
import feedbackFilledIcon from '../../assets/icons/feedback-filled.svg'
import headsetPurpleIcon from '../../assets/icons/headset-purple.svg'
import logoutCoralIcon from '../../assets/icons/logout-coral.svg'
import trashCoralIcon from '../../assets/icons/trash-coral.svg'
import heartPinkIcon from '../../assets/icons/heart-pink.svg'
import gridBlueIcon from '../../assets/icons/grid-blue.svg'
import cloudIcon from '../../assets/icons/cloud.svg'
import trendingUpIcon from '../../assets/icons/trending-up.svg'
import familyIcon from '../../assets/icons/family.svg'
import bellIcon from '../../assets/icons/bell.svg'
import parentIcon from '../../assets/icons/parent.svg'
import albumPinkIcon from '../../assets/icons/album-pink.svg'
import exportTableIcon from '../../assets/icons/export-table.svg'
import walletIcon from '../../assets/expense-icons/wallet.svg'
import sparkleGoldIcon from '../../assets/icons/sparkle-gold.svg'
import fontLargeIcon from '../../assets/icons/font-large.svg'
import minePig from '../../assets/mine-pig.jpg'
import { fetchPosterQrCode } from '../../utils/posterQr'
import { getSystemConfig } from '../../utils/systemConfig'
import TabBar from '../../components/TabBar'
import { useSeniorMode, useSettingsStore } from '../../stores/settingsStore'
import './index.scss'

interface AccountDeletionPlan {
	confirmWord: string
	babies: Array<{ id: string; name: string }>
	counts: {
		babies: number
		records: number
		photos: number
		milestones: number
		externalActorRows: number
	}
	impact: {
		sharedMemberUsers: number
		joinedFamilies: Array<{ babyName: string; ownerNickname: string }>
	}
}

// 导出范围上限，与 apps/server 的 EXPORT_MAX_DAYS 保持一致
const EXPORT_MAX_DAYS = 31

/** 把 Date 转成本地 YYYY-MM-DD（不能用 toISOString，会按 UTC 偏移一天） */
function localDateStr(date: Date): string {
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
		date.getDate(),
	).padStart(2, '0')}`
}

/** 两个 YYYY-MM-DD 之间的天数（含首含尾） */
function inclusiveDays(start: string, end: string): number {
	const a = new Date(`${start}T12:00:00`).getTime()
	const b = new Date(`${end}T12:00:00`).getTime()
	return Math.round((b - a) / 86400000) + 1
}

export default function MinePage() {
	const seniorMode = useSeniorMode()
	const setSeniorMode = useSettingsStore(state => state.setSeniorMode)
	const { isLoggedIn, userInfo, setUserInfo } = useAuthStore()
	const { currentBaby, fetchBabies } = useBabyStore()
	const [showEditSheet, setShowEditSheet] = useState(false)
	const [editNickname, setEditNickname] = useState('')
	const [editAvatar, setEditAvatar] = useState('')
	const [editRole, setEditRole] = useState('')
	const [reviewTemplateId, setReviewTemplateId] = useState('')
	// 徽章取服务端的真实额度账本：never 从未授权 / active 有额度 / exhausted 授权过但额度已用完
	const [reviewState, setReviewState] = useState<'never' | 'active' | 'exhausted'>('never')
	// 生成纪念册期间置忙，避免连点造成重复绘制同一个画布
	const [albumBusy, setAlbumBusy] = useState(false)
	// 导出在途标记：导出要走网络 + 写文件，连点会写坏同一个文件
	const [exportBusy, setExportBusy] = useState(false)
	// 导出时间范围选择：null = 弹层关闭。最长 31 天（与服务端 EXPORT_MAX_DAYS 一致）
	const [exportRange, setExportRange] = useState<{
		startDate: string
		endDate: string
	} | null>(null)
	// 注销账号：先拉取删除范围，再要求输入确认词
	const [deletePlan, setDeletePlan] = useState<AccountDeletionPlan | null>(null)
	const [deleteConfirm, setDeleteConfirm] = useState('')
	const [deleteBusy, setDeleteBusy] = useState(false)
	const [expenseEnabled, setExpenseEnabled] = useState(false)
	// 消息中心未读角标：登录态读服务端计数，游客按本机已读记录算
	const [unreadCount, setUnreadCount] = useState(0)
	// 一键提审模式：家庭共享（邀请/加入）整块关闭，入口一并隐藏。
	// 默认按隐藏处理，配置确认不是提审模式后才展示——网络慢时不能先露出来
	const [reviewMode, setReviewMode] = useState(true)
	const deleteSubmittingRef = useRef(false)
	const deletePreviewLoadingRef = useRef(false)
	const deleteConfirmingRef = useRef(false)

	useDidShow(() => {
		fetchUnreadCount()
		if (isLoggedIn) {
			fetchProfile()
			fetchBabies()
getSystemConfig()
					.then(config => {
						setExpenseEnabled(config.expenseEnabled)
						setReviewMode(config.reviewMode)
					})
					.catch(() => {
						// 配置失败按关闭处理：宁可少展示，也不在提审期间漏出入口
						setExpenseEnabled(false)
						setReviewMode(true)
					})
			notificationApi
				.getConfig()
				.then(res => {
					setReviewTemplateId(
						res.data?.reviewEnabled ? res.data.reviewTemplateId : '',
					)
				})
				.catch(() => {})
			notificationApi
				.getStatus('review')
				.then(res => {
					if (res.data) setReviewState(res.data.state)
				})
				.catch(() => {})
		}
	})

	/**
	 * 记录导出为 Excel（.xlsx）。
	 *
	 * 为什么不是 CSV：微信 `wx.openDocument` 的 fileType 白名单只有
	 * doc/docx/xls/xlsx/ppt/pptx/pdf，**没有 csv**。CSV 写出来也打不开
	 * （真机同样如此，不是模拟器问题），只能弹「请转发到电脑」—— 那功能等于没做成。
	 * 所以服务端直接生成真 xlsx，这里写本地文件后 openDocument 就能打开。
	 *
	 * 为什么要选时间范围：活跃用户日均十几条，一年 5000+ 条会让响应体到几 MB，
	 * 弱网必超时；用户也不知道自己导的是哪一段。限制在一个月内，
	 * 单次几百行、几十 KB，稳定且语义清晰。
	 */
	const openExportPicker = () => {
		if (!currentBaby) {
			Taro.showToast({ title: '请先添加宝宝信息', icon: 'none' })
			return
		}
		if (exportBusy) return
		// 默认「最近 31 天」：大多数场景就是导上个月看看
		const end = new Date()
		const start = new Date()
		start.setDate(start.getDate() - (EXPORT_MAX_DAYS - 1))
		setExportRange({
			startDate: localDateStr(start),
			endDate: localDateStr(end),
		})
	}

	// 快捷区间：点一下直接填好起止
	const applyQuickRange = (days: number) => {
		const end = new Date()
		const start = new Date()
		start.setDate(start.getDate() - (days - 1))
		setExportRange({
			startDate: localDateStr(start),
			endDate: localDateStr(end),
		})
	}

	const handleExportExcel = async () => {
		if (!currentBaby || !exportRange) return
		const { startDate, endDate } = exportRange
		if (startDate > endDate) {
			Taro.showToast({ title: '开始日期不能晚于结束日期', icon: 'none' })
			return
		}
		const span = inclusiveDays(startDate, endDate)
		if (span > EXPORT_MAX_DAYS) {
			Taro.showToast({
				title: `最多导出 ${EXPORT_MAX_DAYS} 天，当前 ${span} 天`,
				icon: 'none',
			})
			return
		}
		if (exportBusy) return
		setExportBusy(true)
		Taro.showLoading({ title: '正在导出…', mask: true })
		try {
			const res = await recordApi.exportExcel(currentBaby.id, {
				startDate,
				endDate,
			})
			const data = res.data
			if (!data?.content) {
				Taro.hideLoading()
				Taro.showToast({ title: '这段时间还没有记录', icon: 'none' })
				return
			}
			const filePath = `${Taro.env.USER_DATA_PATH}/${data.filename}`
			const fs = Taro.getFileSystemManager()
			// 同一文件名重复导出会覆盖，天然避免堆积。
			// xlsx 是二进制，必须带 encoding:'base64' 写，按 utf8 写会损坏文件
			fs.writeFileSync(filePath, data.content, data.encoding || 'base64')
			Taro.hideLoading()
			setExportRange(null)
			void trackEvent('record_export_excel', {
				total: data.total,
				truncated: data.truncated,
				days: span,
			})
			if (data.truncated) {
				Taro.showToast({
					title: '记录过多，已导出前 3000 条',
					icon: 'none',
					duration: 2500,
				})
			}
			await Taro.openDocument({
				filePath,
				fileType: 'xlsx',
				showMenu: true,
				fail: () => {
					// 兜底：极旧基础库可能打不开，提示改用转发
					Taro.showModal({
						title: '已导出',
						content: `共 ${data.total} 条记录，文件已保存。当前微信版本无法直接预览，可点右上角「···」转发到微信后用 Excel 打开。`,
						showCancel: false,
					})
				},
			})
		} catch (error) {
			Taro.hideLoading()
			// 错误提示由全局拦截器统一 toast
		} finally {
			setExportBusy(false)
		}
	}

	// 成长纪念册：拉数据 → 画长图 → 拉起微信分享面板（面板里可发送给好友或存相册）
	const handleAlbum = async () => {
		if (!currentBaby) {
			Taro.showToast({ title: '请先添加宝宝信息', icon: 'none' })
			return
		}
		if (albumBusy) return
		setAlbumBusy(true)
		try {
			const data = await fetchAlbumData(currentBaby)
			if (data.activeDays === 0) {
				Taro.showToast({ title: '这段时间还没有记录', icon: 'none' })
				return
			}
			void trackEvent('album_generate', {
				range: data.rangeTitle,
				photos: data.photos.length,
			})
			// 带场景值的码：扫码进来可归因「纪念册带来的新用户」；失败自动回退静态码
			const miniProgramCode = await fetchPosterQrCode('album')
			await deliverAlbumPoster(data, 'share', miniProgramCode)
		} catch (error) {
			console.error('album poster failed', error)
			Taro.showToast({ title: '生成失败，请重试', icon: 'none' })
		} finally {
			setAlbumBusy(false)
		}
	}

	// 晚间回顾订阅：从首页今日记录模块迁移至此
	const handleReviewSubscribe = async () => {
		if (!reviewTemplateId) return
		try {
			const result = await (Taro as any).requestSubscribeMessage({
				tmplIds: [reviewTemplateId],
			})
			const status = result?.[reviewTemplateId] || 'unknown'
			await notificationApi.saveSubscriptions({ [reviewTemplateId]: status })
			void trackEvent('subscription_prompt_result', {
				template: 'daily_review',
				status,
			})
			if (status === 'accept') {
				setReviewState('active')
				Taro.showToast({ title: '晚间回顾已开启', icon: 'success' })
			}
		} catch {
			void trackEvent('subscription_prompt_result', {
				template: 'daily_review',
				status: 'error',
			})
		}
	}

	const goLogin = () => {
		Taro.navigateTo({ url: '/pages/login/index' })
	}

	// 大字模式开关：即时生效并持久化，下次启动仍然保留
	const toggleSeniorMode = () => {
		const next = !seniorMode
		setSeniorMode(next)
		Taro.showToast({
			title: next ? '已开启大字模式' : '已恢复标准字号',
			icon: 'none',
		})
		void trackEvent('senior_mode_toggle', { enabled: next })
	}

	// 未读角标：登录态读服务端已读表；游客扫本机已读记录（公告量小，拉首页即可）
	const fetchUnreadCount = async () => {
		try {
			if (useAuthStore.getState().isLoggedIn) {
				const res = await announcementApi.getUnreadCount()
				setUnreadCount(res.data?.count || 0)
			} else {
				const res = await announcementApi.list(1, 20)
				const items = res.data?.items || []
				setUnreadCount(items.filter(item => !isAnnouncementLocallyRead(item.id)).length)
			}
		} catch (error) {
			// 角标失败不影响页面其他功能
		}
	}

	const fetchProfile = async () => {
		try {
			const res = await userApi.getProfile()
			if (res.data) {
				setUserInfo({
					id: res.data.id,
					nickname: res.data.nickname,
					avatar: res.data.avatar,
					role: res.data.role,
				})
			}
		} catch (error) {
			console.error('获取用户信息失败', error)
		}
	}

	const handleOpenEdit = () => {
		setEditNickname(userInfo?.nickname || '')
		setEditAvatar(userInfo?.avatar || '')
		setEditRole(userInfo?.role || '')
		setShowEditSheet(true)
	}

	const handleChooseAvatar = async () => {
		const imageUrl = await chooseAndUploadImage()
		if (imageUrl) {
			setEditAvatar(imageUrl)
		}
	}

	const handleSaveProfile = async () => {
		if (!editNickname.trim()) {
			Taro.showToast({ title: '请输入昵称', icon: 'none' })
			return
		}
		try {
			const res = await userApi.updateProfile({
				nickname: editNickname.trim(),
				avatar: editAvatar,
				role: editRole,
			})
			if (res.data) {
				setUserInfo({
					id: res.data.id,
					nickname: res.data.nickname,
					avatar: res.data.avatar,
					role: res.data.role,
				})
				setShowEditSheet(false)
				Taro.showToast({ title: '保存成功', icon: 'success' })
			}
		} catch (error) {
			// 失败原因（如昵称未过内容安全检测）由全局拦截器统一 toast
		}
	}

	const handleLogout = () => {
		Taro.showModal({
			title: '确认退出',
			content: '确定要退出登录吗？',
			success: res => {
				if (res.confirm) {
					useAuthStore.getState().logout()
					useBabyStore.getState().reset()
					useRecordStore.getState().reset()
					Taro.redirectTo({ url: '/pages/login/index' })
				}
			},
		})
	}

	// 注销入口：先拿服务端的删除范围，弹层里展示会删掉什么、会影响谁
	const handleOpenDelete = async () => {
		if (deleteSubmittingRef.current || deletePreviewLoadingRef.current) return
		deletePreviewLoadingRef.current = true
		try {
			const res = await userApi.getDeletionPreview()
			if (res.data) {
				setDeleteConfirm('')
				setDeletePlan(res.data)
			}
		} catch (error) {
			// 错误提示由全局拦截器统一 toast
		} finally {
			deletePreviewLoadingRef.current = false
		}
	}

	const closeDeleteSheet = () => {
		if (deleteBusy) return
		setDeletePlan(null)
		setDeleteConfirm('')
	}

	const performDelete = async (confirm: string) => {
		deleteSubmittingRef.current = true
		setDeleteBusy(true)
		try {
			await userApi.deleteAccount(confirm)
			setDeletePlan(null)
			useAuthStore.getState().logout()
			useBabyStore.getState().reset()
			useRecordStore.getState().reset()
			Taro.showToast({ title: '账号已注销', icon: 'none', duration: 2000 })
			setTimeout(() => Taro.reLaunch({ url: '/pages/login/index' }), 1200)
		} catch (error) {
			deleteSubmittingRef.current = false
			setDeleteBusy(false)
			// 错误提示由全局拦截器统一 toast
		}
	}

	const handleConfirmDelete = () => {
		if (!deletePlan || deleteSubmittingRef.current || deleteConfirmingRef.current)
			return
		const confirm = deleteConfirm.trim()
		if (confirm !== deletePlan.confirmWord) {
			Taro.showToast({
				title: `请输入「${deletePlan.confirmWord}」确认`,
				icon: 'none',
			})
			return
		}
		// 二次强提醒：输入确认词后，再经过一个独立系统弹窗才会真正发删除请求
		const { counts, impact } = deletePlan
		const familyWarning = [
			impact.sharedMemberUsers > 0
				? '你创建的宝宝还有其他家人，他们也会失去访问权限。'
				: '',
			impact.joinedFamilies.length > 0
				? '你将失去已加入家庭的访问权限。'
				: '',
		]
			.filter(Boolean)
			.join('')
		deleteConfirmingRef.current = true
		Taro.showModal({
			title: '最后一次确认',
			content: `账号及名下宝宝的全部数据将被永久删除（${counts.records} 条记录、${counts.photos} 张照片）。${familyWarning}注销后无法恢复，确定继续吗？`,
			confirmText: '仍要注销',
			cancelText: '再想想',
			confirmColor: '#E84F55',
			success: res => {
				if (res.confirm) void performDelete(confirm)
			},
			complete: () => {
				deleteConfirmingRef.current = false
			},
		})
	}

	const getRoleText = (role?: string) => {
		switch (role) {
			case 'father':
				return '爸爸'
			case 'mother':
				return '妈妈'
			default:
				return ''
		}
	}

	if (!isLoggedIn) {
		return (
			<View className={`mine-page${seniorMode ? ' senior-mode' : ''}`}>
				{/* 未登录：引导卡（同款资料卡皮肤 + 卖点 + 登录按钮） */}
				<View className="profile-card guest">
					<Image className="profile-pig" src={minePig} mode="aspectFit" />
					<View className="profile-user" onClick={goLogin}>
						<View className="profile-avatar">
							<Image className="profile-avatar-icon" src={parentIcon} />
						</View>
						<View className="profile-info">
							<Text className="profile-name">未登录</Text>
							<View className="profile-sub-row">
								<Text className="profile-sub">登录后开启记录之旅</Text>
								<Text className="profile-sub-arrow">›</Text>
							</View>
						</View>
					</View>

					{/* 卖点 */}
					<View className="mine-perks">
						<View className="perk">
							<Image className="perk-icon-img" src={cloudIcon} />
							<Text className="perk-text">云端记录</Text>
						</View>
						<View className="perk">
							<Image className="perk-icon-img" src={trendingUpIcon} />
							<Text className="perk-text">成长统计</Text>
						</View>
						<View className="perk">
							<Image className="perk-icon-img" src={familyIcon} />
							<Text className="perk-text">家庭共享</Text>
						</View>
					</View>

					<View className="mine-login-btn" onClick={goLogin}>
						<Text className="mine-login-btn-text">微信一键登录</Text>
					</View>
				</View>

				{/* 消息中心：未登录也可看，已读记在本机 */}
				<View className="mine-card">
					<View
						className="mine-item"
						onClick={() => Taro.navigateTo({ url: '/pages/message-center/index' })}
					>
						<View className="mi-icon mi-icon-7">
							<Image className="mi-icon-img" src={bellIcon} />
						</View>
						<View className="mi-copy">
							<Text className="mi-title">消息中心</Text>
							<Text className="mi-sub">查看系统公告与提醒</Text>
						</View>
						<View className="mi-right">
							{unreadCount > 0 && (
								<View className="mi-unread">
									{unreadCount > 99 ? '99+' : unreadCount}
								</View>
							)}
							<Text className="mi-arrow">›</Text>
						</View>
					</View>
				</View>

				{/* 大字模式：未登录也可用，本机生效 */}
				<View className="mine-card senior-setting-card">
					<View className="mine-item" onClick={toggleSeniorMode}>
						<View className="mi-icon mi-icon-1">
							<Image className="mi-icon-img" src={fontLargeIcon} />
						</View>
						<View className="mi-copy">
							<Text className="mi-title">大字模式</Text>
							<Text className="mi-sub">
								{seniorMode ? '已开启，全站字号已放大' : '字更大，家里长辈也能看得清'}
							</Text>
						</View>
						<View className="mi-right">
							<View className={`senior-switch${seniorMode ? ' on' : ''}`}>
								<View className="senior-switch-knob" />
							</View>
						</View>
					</View>
				</View>

				<View className="mine-footer">
					<Text className="mine-footer-text">育娃手记 v1.0</Text>
					<Text className="mine-footer-text">用爱记录，用心陪伴</Text>
				</View>

				<TabBar />
			</View>
		)
	}

	return (
		<View className={`mine-page${seniorMode ? ' senior-mode' : ''}`}>
			{/* 资料卡：点击打开编辑，右侧小猪插画纯装饰 */}
			<View className="profile-card" onClick={handleOpenEdit}>
				<Image className="profile-pig" src={minePig} mode="aspectFit" />
				<View className="profile-user">
					<View className="profile-avatar">
						{userInfo?.avatar ? (
							<Image
								className="profile-avatar-img"
								src={userInfo.avatar}
								mode="aspectFill"
							/>
						) : (
							<Image className="profile-avatar-icon" src={parentIcon} />
						)}
					</View>
					<View className="profile-info">
						<View className="profile-name-row">
							<Text className="profile-name">
								{userInfo?.nickname || '点击设置昵称'}
							</Text>
							{userInfo?.role && (
								<Text className="profile-role">{getRoleText(userInfo.role)}</Text>
							)}
						</View>
						<View className="profile-sub-row">
							<Text className="profile-sub">记录宝宝成长的每一个珍贵瞬间</Text>
							<Text className="profile-sub-arrow">›</Text>
						</View>
					</View>
				</View>
			</View>

			{/* 宝贝与家庭 */}
			<View className="section-label">
				<Image className="section-label-icon" src={heartPinkIcon} />
				<Text className="section-label-text">宝贝与家庭</Text>
			</View>
			<View className="mine-card">
				<View
					className="mine-item"
					onClick={() => Taro.navigateTo({ url: '/pages/baby/index' })}
				>
					<View className="mi-icon mi-icon-1">
						<Image className="mi-icon-img" src={babySmileIcon} />
					</View>
					<View className="mi-copy">
						<Text className="mi-title">宝贝信息</Text>
						<Text className="mi-sub">记录宝宝的成长信息</Text>
					</View>
					<View className="mi-right">
						{currentBaby && (
							<Text className="mi-badge">{currentBaby.name}</Text>
						)}
						<Text className="mi-arrow">›</Text>
					</View>
				</View>
				{/* 一键提审模式下家庭共享关闭，入口一并隐藏 */}
				{!reviewMode && (
					<View
						className="mine-item"
						onClick={() => Taro.navigateTo({ url: '/pages/family/index' })}
					>
						<View className="mi-icon mi-icon-2">
							<Image className="mi-icon-img" src={familyFilledIcon} />
						</View>
						<View className="mi-copy">
							<Text className="mi-title">家庭成员</Text>
							<Text className="mi-sub">管理家庭成员信息</Text>
						</View>
						<View className="mi-right">
							<Text className="mi-arrow">›</Text>
						</View>
					</View>
				)}
				<View className="mine-item" onClick={handleAlbum}>
					<View className="mi-icon mi-icon-3">
						<Image className="mi-icon-img" src={albumPinkIcon} />
					</View>
					<View className="mi-copy">
						<Text className="mi-title">成长纪念册</Text>
						<Text className="mi-sub">
							{albumBusy ? '正在生成…' : '把这一个月记成一张长图'}
						</Text>
					</View>
					<View className="mi-right">
						<Text className="mi-arrow">›</Text>
					</View>
				</View>
				{expenseEnabled && (
					<View
						className="mine-item"
						onClick={() => {
							if (isLoggedIn) void trackEvent('tool_click', { name: 'expense' })
							Taro.navigateTo({ url: '/pages/expense/index' })
						}}
					>
						<View className="mi-icon mi-icon-1">
							<Image className="mi-icon-img" src={walletIcon} />
						</View>
						<View className="mi-copy">
							<Text className="mi-title">养娃账本</Text>
							<Text className="mi-sub">纸尿裤、奶粉花了多少，心里有数</Text>
						</View>
						<View className="mi-right">
							<Text className="mi-arrow">›</Text>
						</View>
					</View>
				)}
				<View className="mine-item" onClick={openExportPicker}>
					<View className="mi-icon mi-icon-3">
						<Image className="mi-icon-img" src={exportTableIcon} />
					</View>
					<View className="mi-copy">
						<Text className="mi-title">导出记录表格</Text>
						<Text className="mi-sub">
							{exportBusy ? '正在导出…' : 'Excel 文件，可直接打开'}
						</Text>
					</View>
					<View className="mi-right">
						<Text className="mi-arrow">›</Text>
					</View>
				</View>
				<View
					className="mine-item"
					onClick={() => Taro.navigateTo({ url: '/pages/milestones/index' })}
				>
					<View className="mi-icon mi-icon-4">
						<Image className="mi-icon-img" src={sparkleGoldIcon} />
					</View>
					<View className="mi-copy">
						<Text className="mi-title">成长里程碑</Text>
						<Text className="mi-sub">第一次翻身、第一声妈妈，都留个底</Text>
					</View>
					<View className="mi-right">
						<Text className="mi-arrow">›</Text>
					</View>
				</View>
			</View>

			{/* 提醒 */}
			{reviewTemplateId ? (
				<>
					<View className="section-label">
						<Image className="section-label-icon" src={bellIcon} />
						<Text className="section-label-text">提醒</Text>
					</View>
					<View className="mine-card">
						<View className="mine-item" onClick={handleReviewSubscribe}>
							<View className="mi-icon mi-icon-7">
								<Image className="mi-icon-img" src={bellIcon} />
							</View>
							<View className="mi-copy">
								<Text className="mi-title">晚间回顾提醒</Text>
								{reviewState === 'exhausted' ? (
									<Text className="mi-sub">今晚的回顾还没有额度，点一下续期</Text>
								) : null}
							</View>
							<View className="mi-right">
								<Text className="mi-badge">
									{reviewState === 'never' ? '开启提醒' : '已开启'}
								</Text>
							</View>
						</View>
					</View>
				</>
			) : null}

			{/* 通用 */}
			<View className="section-label">
				<Image className="section-label-icon" src={gridBlueIcon} />
				<Text className="section-label-text">通用</Text>
			</View>
			<View className="mine-card">
				<View
					className="mine-item"
					onClick={() => Taro.navigateTo({ url: '/pages/message-center/index' })}
				>
					<View className="mi-icon mi-icon-7">
						<Image className="mi-icon-img" src={bellIcon} />
					</View>
					<View className="mi-copy">
						<Text className="mi-title">消息中心</Text>
						<Text className="mi-sub">查看系统公告与提醒</Text>
					</View>
					<View className="mi-right">
						{unreadCount > 0 && (
							<View className="mi-unread">
								{unreadCount > 99 ? '99+' : unreadCount}
							</View>
						)}
						<Text className="mi-arrow">›</Text>
					</View>
				</View>
				{/* 大字模式：老用户看不清时一键放大全站字号 */}
				<View className="mine-item" onClick={toggleSeniorMode}>
					<View className="mi-icon mi-icon-1">
						<Image className="mi-icon-img" src={fontLargeIcon} />
					</View>
					<View className="mi-copy">
						<Text className="mi-title">大字模式</Text>
						<Text className="mi-sub">
							{seniorMode ? '已开启，全站字号已放大' : '字更大，家里长辈也能看得清'}
						</Text>
					</View>
					<View className="mi-right">
						<View className={`senior-switch${seniorMode ? ' on' : ''}`}>
							<View className="senior-switch-knob" />
						</View>
					</View>
				</View>
				<View
					className="mine-item"
					onClick={() => Taro.navigateTo({ url: '/pages/agreement/index' })}
				>
					<View className="mi-icon mi-icon-3">
						<Image className="mi-icon-img" src={agreementFilledIcon} />
					</View>
					<View className="mi-copy">
						<Text className="mi-title">用户协议</Text>
						<Text className="mi-sub">查看用户协议内容</Text>
					</View>
					<View className="mi-right">
						<Text className="mi-arrow">›</Text>
					</View>
				</View>
				<View
					className="mine-item"
					onClick={() => Taro.navigateTo({ url: '/pages/privacy/index' })}
				>
					<View className="mi-icon mi-icon-4">
						<Image className="mi-icon-img" src={privacyFilledIcon} />
					</View>
					<View className="mi-copy">
						<Text className="mi-title">隐私政策</Text>
						<Text className="mi-sub">了解隐私政策说明</Text>
					</View>
					<View className="mi-right">
						<Text className="mi-arrow">›</Text>
					</View>
				</View>
			</View>

			{/* 帮助与反馈 */}
			<View className="section-label">
				<Image className="section-label-icon" src={headsetPurpleIcon} />
				<Text className="section-label-text">帮助与反馈</Text>
			</View>
			<View className="mine-card">
				<Button
					className="mine-item mi-native-btn"
					hoverClass="none"
					openType="feedback"
				>
					<View className="mi-icon mi-icon-5">
						<Image className="mi-icon-img" src={feedbackFilledIcon} />
					</View>
					<View className="mi-copy">
						<Text className="mi-title">意见反馈</Text>
						<Text className="mi-sub">提出建议与意见</Text>
					</View>
					<View className="mi-right">
						<Text className="mi-arrow">›</Text>
					</View>
				</Button>
				<Button
					className="mine-item mi-native-btn"
					hoverClass="none"
					openType="contact"
				>
					<View className="mi-icon mi-icon-6">
						<Image className="mi-icon-img" src={headsetPurpleIcon} />
					</View>
					<View className="mi-copy">
						<Text className="mi-title">联系客服</Text>
						<Text className="mi-sub">获取帮助与支持</Text>
					</View>
					<View className="mi-right">
						<Text className="mi-arrow">›</Text>
					</View>
				</Button>
			</View>

			{/* 退出登录 */}
			<View className="mine-card logout-card">
				<View className="mine-item logout-item" onClick={handleLogout}>
					<View className="mi-icon mi-icon-danger">
						<Image className="mi-icon-img" src={logoutCoralIcon} />
					</View>
					<View className="mi-copy">
						<Text className="mi-title mi-title-danger">退出登录</Text>
					</View>
					<View className="mi-right">
						<Text className="mi-arrow">›</Text>
					</View>
				</View>
			</View>

			{/* 注销账号 */}
			<View className="mine-card delete-account-card">
				<View className="mine-item delete-account-item" onClick={handleOpenDelete}>
					<View className="mi-icon mi-icon-danger">
						<Image className="mi-icon-img" src={trashCoralIcon} />
					</View>
					<View className="mi-copy">
						<Text className="mi-title mi-title-danger">注销账号</Text>
						<Text className="mine-delete-sub">删除账号及全部数据，不可恢复</Text>
					</View>
					<View className="mi-right">
						<Text className="mi-arrow">›</Text>
					</View>
				</View>
			</View>

			{/* 页脚 */}
			<View className="mine-footer">
				<Text className="mine-footer-text">育娃手记 v1.0</Text>
				<Text className="mine-footer-text">用爱记录，用心陪伴</Text>
			</View>

			{/* 导出时间范围选择 */}
			{exportRange && (
				<View className="sheet-overlay" onClick={() => setExportRange(null)}>
					<View className="sheet-panel" onClick={e => e.stopPropagation()}>
						<View className="sheet-handle" />
						<View className="sheet-header">
							<Text className="sheet-title">选择导出范围</Text>
							<Text className="sheet-subtitle">
								最多 {EXPORT_MAX_DAYS} 天，Excel 里就是这一段的数据
							</Text>
						</View>
						<View className="sheet-body">
							<View className="export-quick-row">
								{[7, 14, 30].map(days => (
									<View
										key={days}
										className="export-quick-item"
										onClick={() => applyQuickRange(days)}
									>
										<Text className="export-quick-text">最近 {days} 天</Text>
									</View>
								))}
							</View>
							<View className="export-range-row">
								<Picker
									mode="date"
									value={exportRange.startDate}
									end={exportRange.endDate}
									onChange={e =>
										setExportRange({
											...exportRange,
											startDate: e.detail.value,
										})
									}
								>
									<View className="export-range-field">
										<Text className="export-range-label">开始</Text>
										<Text className="export-range-value">
											{exportRange.startDate}
										</Text>
									</View>
								</Picker>
								<Text className="export-range-sep">至</Text>
								<Picker
									mode="date"
									value={exportRange.endDate}
									start={exportRange.startDate}
									end={localDateStr(new Date())}
									onChange={e =>
										setExportRange({
											...exportRange,
											endDate: e.detail.value,
										})
									}
								>
									<View className="export-range-field">
										<Text className="export-range-label">结束</Text>
										<Text className="export-range-value">
											{exportRange.endDate}
										</Text>
									</View>
								</Picker>
							</View>
							{/* 实时天数：超了立刻标红，不用等点了才报错 */}
							<Text
								className={`export-range-hint${inclusiveDays(
									exportRange.startDate,
									exportRange.endDate,
								) > EXPORT_MAX_DAYS ? ' over' : ''}`}
							>
								共 {inclusiveDays(exportRange.startDate, exportRange.endDate)} 天
								{inclusiveDays(exportRange.startDate, exportRange.endDate) >
								EXPORT_MAX_DAYS
									? `（超过 ${EXPORT_MAX_DAYS} 天上限）`
									: ''}
							</Text>
							<View className="sheet-actions">
								<View
									className="sheet-btn sheet-btn-cancel"
									onClick={() => setExportRange(null)}
								>
									<Text>取消</Text>
								</View>
								<View
									className={`sheet-btn sheet-btn-confirm${exportBusy ? ' is-disabled' : ''}`}
									onClick={handleExportExcel}
								>
									<Text>{exportBusy ? '导出中…' : '导出'}</Text>
								</View>
							</View>
						</View>
					</View>
				</View>
			)}

			{/* 编辑个人信息弹窗 */}
			{showEditSheet && (
				<View className="sheet-overlay" onClick={() => setShowEditSheet(false)}>
					<View className="sheet-panel" onClick={e => e.stopPropagation()}>
						<View className="sheet-handle" />
						<View className="sheet-header">
							<Text className="sheet-title">编辑个人信息</Text>
						</View>
						<View className="sheet-body">
							{/* 头像 */}
							<View className="edit-avatar-row" onClick={handleChooseAvatar}>
								<Text className="edit-label">头像</Text>
								<View className="edit-avatar-right">
									{editAvatar ? (
										<Image
											className="edit-avatar-img"
											src={editAvatar}
											mode="aspectFill"
										/>
									) : (
										<View className="edit-avatar-placeholder">
											<Text>📷</Text>
										</View>
									)}
									<Text className="mi-arrow">›</Text>
								</View>
							</View>

							{/* 昵称 */}
							<View className="edit-field">
								<Text className="edit-label">昵称</Text>
								<Input
									className="edit-input"
									value={editNickname}
									onInput={e => setEditNickname(e.detail.value)}
									placeholder="请输入昵称"
									maxlength={20}
								/>
							</View>

							{/* 角色 */}
							<View className="edit-field">
								<Text className="edit-label">我是</Text>
								<View className="role-select">
									<View
										className={`role-option ${editRole === 'father' ? 'active' : ''}`}
										onClick={() => setEditRole('father')}
									>
										<Text>爸爸</Text>
									</View>
									<View
										className={`role-option ${editRole === 'mother' ? 'active' : ''}`}
										onClick={() => setEditRole('mother')}
									>
										<Text>妈妈</Text>
									</View>
									<View
										className={`role-option ${editRole === '' ? 'active' : ''}`}
										onClick={() => setEditRole('')}
									>
										<Text>其他</Text>
									</View>
								</View>
							</View>

							<View className="sheet-actions">
								<View
									className="sheet-btn sheet-btn-cancel"
									onClick={() => setShowEditSheet(false)}
								>
									<Text>取消</Text>
								</View>
								<View
									className="sheet-btn sheet-btn-confirm"
									onClick={handleSaveProfile}
								>
									<Text>保存</Text>
								</View>
							</View>
						</View>
					</View>
				</View>
			)}

			{/* 注销账号确认弹层 */}
			{deletePlan && (
				<View className="sheet-overlay" catchMove onClick={closeDeleteSheet}>
					<View
						className="sheet-panel delete-sheet"
						onClick={e => e.stopPropagation()}
					>
						<View className="sheet-handle" />
						<View className="sheet-header">
							<Text className="sheet-title">注销账号</Text>
						</View>
						<View className="sheet-body delete-sheet-body">
							<View className="delete-warning">
								<Text className="delete-warning-title">此操作不可恢复</Text>
								<Text className="delete-warning-text">
									注销后将删除你的账号及名下宝宝的全部数据，且无法恢复。
								</Text>
							</View>

							<View className="delete-stats">
								<View className="delete-stat">
									<Text className="delete-stat-value">
										{deletePlan.counts.babies}
									</Text>
									<Text className="delete-stat-label">宝宝档案</Text>
								</View>
								<View className="delete-stat">
									<Text className="delete-stat-value">
										{deletePlan.counts.records}
									</Text>
									<Text className="delete-stat-label">成长记录</Text>
								</View>
								<View className="delete-stat">
									<Text className="delete-stat-value">
										{deletePlan.counts.photos}
									</Text>
									<Text className="delete-stat-label">照片</Text>
								</View>
								<View className="delete-stat">
									<Text className="delete-stat-value">
										{deletePlan.counts.milestones}
									</Text>
									<Text className="delete-stat-label">里程碑</Text>
								</View>
							</View>

							{deletePlan.impact.sharedMemberUsers > 0 && (
								<Text className="delete-impact">
									你创建的宝宝还有 {deletePlan.impact.sharedMemberUsers}{' '}
									位家人，注销后他们将失去访问权限。
								</Text>
							)}
							{deletePlan.impact.joinedFamilies.length > 0 && (
								<Text className="delete-impact">
									你加入了 {deletePlan.impact.joinedFamilies.length}{' '}
									个家庭，注销后将失去对这些宝宝的访问权限。
								</Text>
							)}
							{deletePlan.counts.externalActorRows > 0 && (
								<Text className="delete-impact">
									你在其他家庭代记的 {deletePlan.counts.externalActorRows}{' '}
									条记录会保留，但不再关联你的账号。
								</Text>
							)}

							<Text className="delete-confirm-label">
								请输入「{deletePlan.confirmWord}」确认
							</Text>
							<Input
								className="delete-confirm-input"
								value={deleteConfirm}
								onInput={e => setDeleteConfirm(e.detail.value)}
								placeholder={`请输入「${deletePlan.confirmWord}」`}
								maxlength={8}
							/>

							<View className="sheet-actions delete-actions">
								<View
									className="sheet-btn sheet-btn-cancel"
									onClick={closeDeleteSheet}
								>
									<Text>取消</Text>
								</View>
								<View
									className={`sheet-btn delete-submit${
										deleteConfirm.trim() === deletePlan.confirmWord &&
										!deleteBusy
											? ''
											: ' disabled'
									}`}
									onClick={
										deleteConfirm.trim() === deletePlan.confirmWord &&
										!deleteBusy
											? handleConfirmDelete
											: undefined
									}
								>
									<Text>{deleteBusy ? '注销中…' : '继续注销'}</Text>
								</View>
							</View>
						</View>
					</View>
				</View>
			)}

			{/* 成长纪念册的离屏画布：移出屏幕，绘制与 CSS 完全解耦，导出整张位图 */}
			<View
				className="poster-canvas-wrap"
				style={{ width: `${ALBUM_W}px`, height: `${ALBUM_H}px` }}
			>
				<Canvas
					type="2d"
					id={ALBUM_CANVAS_ID}
					style={{ width: `${ALBUM_W}px`, height: `${ALBUM_H}px` }}
				/>
			</View>

			<TabBar />
		</View>
	)
}
