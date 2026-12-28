import { View, Text, Image, Input, Button } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useRef, useState } from 'react'
import { useAuthStore } from '../../stores/authStore'
import { useBabyStore } from '../../stores/babyStore'
import { useRecordStore } from '../../stores/recordStore'
import { familyApi, userApi, notificationApi, announcementApi, trackEvent } from '../../utils/request'
import { isAnnouncementLocallyRead } from '../../utils/announcementRead'
import { chooseAndUploadImage } from '../../utils/upload'
import babySmileIcon from '../../assets/icons/baby-smile.svg'
import familyFilledIcon from '../../assets/icons/family-filled.svg'
import agreementFilledIcon from '../../assets/icons/agreement-filled.svg'
import privacyFilledIcon from '../../assets/icons/privacy-filled.svg'
import featureRequestIcon from '../../assets/tool-icons/tool-feature-request.svg'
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
import fontLargeIcon from '../../assets/icons/font-large.svg'
import minePig from '../../assets/mine-pig.jpg'
import { getSystemConfig } from '../../utils/systemConfig'
import TabBar from '../../components/TabBar'
import { useSeniorMode, useSettingsStore } from '../../stores/settingsStore'
import { useUnreadReplies } from '../../utils/useUnreadReplies'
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

export default function MinePage() {
	const seniorMode = useSeniorMode()
	const replies = useUnreadReplies(0)
	const setSeniorMode = useSettingsStore(state => state.setSeniorMode)
	const { isLoggedIn, userInfo, setUserInfo } = useAuthStore()
	const { fetchBabies } = useBabyStore()
	const [showEditSheet, setShowEditSheet] = useState(false)
	const [editNickname, setEditNickname] = useState('')
	const [editAvatar, setEditAvatar] = useState('')
	const [editRole, setEditRole] = useState('')
	const [reviewTemplateId, setReviewTemplateId] = useState('')
	// 徽章取服务端的真实额度账本：never 从未授权 / active 有额度 / exhausted 授权过但额度已用完
	const [reviewState, setReviewState] = useState<'never' | 'active' | 'exhausted'>('never')
	// 注销账号：先拉取删除范围，再要求输入确认词
	const [deletePlan, setDeletePlan] = useState<AccountDeletionPlan | null>(null)
	const [deleteConfirm, setDeleteConfirm] = useState('')
	const [deleteBusy, setDeleteBusy] = useState(false)
	// 消息中心未读角标：登录态读服务端计数，游客按本机已读记录算
	const [announcementCount, setAnnouncementCount] = useState(0)
	const unreadCount = announcementCount + replies.total
	const [familyAvailable, setFamilyAvailable] = useState(false)
	const [featureRequestEnabled, setFeatureRequestEnabled] = useState(false)
	const deleteSubmittingRef = useRef(false)
	const deletePreviewLoadingRef = useRef(false)
	const deleteConfirmingRef = useRef(false)

	useDidShow(() => {
		fetchUnreadCount()
		setFamilyAvailable(false)
		setFeatureRequestEnabled(false)
		void getSystemConfig().then(async config => {
			setFeatureRequestEnabled(!config.reviewMode && config.featureRequestEnabled)
			if (config.reviewMode) return
			// 独立关闭新增邀请时，已有家庭仍需要改权限、移除成员和退出。
			const available = config.familyInviteEnabled ||
				(isLoggedIn && (await familyApi.getBindingStatus(true)).data?.isBound === true)
			setFamilyAvailable(available)
		}).catch(() => setFamilyAvailable(false))
		if (isLoggedIn) {
			fetchProfile()
			fetchBabies()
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
				setAnnouncementCount(res.data?.count || 0)
			} else {
				const res = await announcementApi.list(1, 20)
				const items = res.data?.items || []
				setAnnouncementCount(items.filter(item => !isAnnouncementLocallyRead(item.id)).length)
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

	const featureRequestEntry = featureRequestEnabled && (
		<View className="mine-item" onClick={() => {
			void trackEvent('tool_click', { name: 'feature_request' })
			void Taro.navigateTo({ url: '/pages/feature-requests/index' })
		}}>
			<View className="mi-icon mi-icon-5">
				<Image className="mi-icon-img" src={featureRequestIcon} />
			</View>
			<View className="mi-copy">
				<Text className="mi-title">需求征集</Text>
				<Text className="mi-sub">公开提建议，查看功能进度</Text>
			</View>
			<View className="mi-right">
				<Text className="mi-arrow">›</Text>
			</View>
		</View>
	)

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
							<Image className="perk-icon-img" src={!familyAvailable ? bellIcon : familyIcon} />
							<Text className="perk-text">{!familyAvailable ? '疫苗提醒' : '家庭共享'}</Text>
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
					{featureRequestEntry}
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
						<Text className="mi-arrow">›</Text>
					</View>
				</View>
				{familyAvailable && (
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
				<View
					className="mine-item"
					onClick={() =>
						Taro.navigateTo({ url: '/pages/tool/album/index' })
					}
				>
					<View className="mi-icon mi-icon-3">
						<Image className="mi-icon-img" src={albumPinkIcon} />
					</View>
					<View className="mi-copy">
						<Text className="mi-title">成长纪念册</Text>
						<Text className="mi-sub">把这一个月记成一张长图</Text>
					</View>
					<View className="mi-right">
						<Text className="mi-arrow">›</Text>
					</View>
				</View>
				<View
					className="mine-item"
					onClick={() =>
						Taro.navigateTo({ url: '/pages/tool/export/index' })
					}
				>
					<View className="mi-icon mi-icon-3">
						<Image className="mi-icon-img" src={exportTableIcon} />
					</View>
					<View className="mi-copy">
						<Text className="mi-title">导出记录表格</Text>
						<Text className="mi-sub">Excel 文件，可直接打开</Text>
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
				{featureRequestEntry}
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
						<Text className="mi-sub">向开发者反馈使用问题</Text>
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

			<TabBar />
		</View>
	)
}
