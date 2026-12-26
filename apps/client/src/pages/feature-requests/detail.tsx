import { Image, Text, View } from '@tarojs/components'
import Taro, { useDidShow, useRouter, useShareAppMessage } from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { useAuthStore } from '../../stores/authStore'
import { useSeniorMode } from '../../stores/settingsStore'
import { formatDate, formatHM } from '../../utils/date'
import { FeatureRequestItem, featureRequestApi } from '../../utils/request'
import { getSystemConfig } from '../../utils/systemConfig'
import { HelperButton, HelperState } from '../tool/components/HelperUI'
import './index.scss'

const STATUS_LABELS = {
	evaluating: '评估中',
	planned: '已排期',
	in_progress: '开发中',
	shipped: '已上线',
	not_planned: '暂不采纳',
}

const STATUS_DESCRIPTIONS = {
	evaluating: '我们已经收到啦，正在了解大家的使用场景。',
	planned: '这个需求已经纳入后续计划。',
	in_progress: '正在开发中，有新进展会更新在这里。',
	shipped: '这个需求已经上线，更新后可以体验。',
	not_planned: '这次暂时没有采纳，具体原因会在官方回复中说明。',
}

const CATEGORY_LABELS = {
	idea: '新功能',
	improvement: '体验优化',
	problem: '问题反馈',
}
const PROGRESS = ['evaluating', 'planned', 'in_progress', 'shipped'] as const

export default function FeatureRequestDetailPage() {
	const seniorMode = useSeniorMode()
	const { isLoggedIn } = useAuthStore()
	const { params } = useRouter()
	const id = params.id || ''
	const [ready, setReady] = useState(false)
	const [enabled, setEnabled] = useState(false)
	const [item, setItem] = useState<FeatureRequestItem | null>(null)
	const [loading, setLoading] = useState(true)
	const [failed, setFailed] = useState(false)
	const [canShare, setCanShare] = useState(false)
	const [voting, setVoting] = useState(false)
	const [deleting, setDeleting] = useState(false)

	const load = async () => {
		setLoading(true)
		setFailed(false)
		try {
			setCanShare(false)
			void Taro.hideShareMenu({ menus: ['shareAppMessage', 'shareTimeline'] }).catch(() => {})
			const config = await getSystemConfig(true)
			Taro.setNavigationBarTitle({
				title: config.featureRequestEnabled ? '需求详情' : '育娃手记',
			})
			setEnabled(config.featureRequestEnabled)
			if (config.reviewMode) {
				void Taro.switchTab({ url: '/pages/index/index' })
				return
			}
			setReady(true)
			if (!config.featureRequestEnabled || !id) return
			const response = await featureRequestApi.get(id)
			setItem(response.data)
			if (config.shareEnabled) {
				setCanShare(true)
				void Taro.showShareMenu({ showShareItems: ['shareAppMessage'] }).catch(() => {})
			}
		} catch {
			setFailed(true)
		} finally {
			setLoading(false)
		}
	}

	useDidShow(() => {
		setReady(false)
		void load()
	})

	useEffect(() => {
		if (loading || failed || !enabled || !item?.officialReply) return
		if (params.focusReply === '1') {
			Taro.nextTick(() => {
				Taro.pageScrollTo({ selector: '#official-reply', duration: 250 }).catch(() => {})
			})
		}
		if (isLoggedIn && item.replyVersion) {
			featureRequestApi.markReplyRead(item.id, item.replyVersion).catch(() => {})
		}
	}, [loading, failed, enabled, item?.replyVersion, isLoggedIn])

	useShareAppMessage(() => {
		if (!canShare || !item) return { title: '育娃手记', path: '/pages/index/index' }
		return {
			title: `需求征集：${item.title}`,
			path: `/pages/feature-requests/detail?id=${item.id}`,
		}
	})

	const vote = async () => {
		if (!item || voting || deleting) return
		if (!isLoggedIn) {
			Taro.navigateTo({
				url: `/pages/login/index?redirect=feature-request-detail&id=${item.id}`,
			})
			return
		}
		setVoting(true)
		try {
			const response = item.votedByMe
				? await featureRequestApi.unvote(item.id)
				: await featureRequestApi.vote(item.id)
			setItem({
				...item,
				votedByMe: response.data.voted,
				voteCount: response.data.voteCount,
			})
		} catch {
			// 请求层会提示错误，保留当前状态
		} finally {
			setVoting(false)
		}
	}

	const remove = async () => {
		if (!isLoggedIn || !item?.canDelete || voting || deleting) return
		setDeleting(true)
		try {
			const { confirm } = await Taro.showModal({
				title: '删除这条需求？',
				content: '需求、附议和官方回复将一并删除，无法恢复。',
				confirmText: '永久删除',
				confirmColor: '#c43b42',
			})
			if (!confirm) return
			await featureRequestApi.delete(item.id)
		} catch {
			// 请求层会提示删除失败，保留详情供重试
			return
		} finally {
			setDeleting(false)
		}
		setCanShare(false)
		setItem(null)
		const goToList = () => Taro.redirectTo({ url: '/pages/feature-requests/index' })
		if (Taro.getCurrentPages().length > 1) {
			await Taro.navigateBack().catch(goToList)
		} else {
			await goToList()
		}
		Taro.showToast({ title: '需求已删除', icon: 'success' })
	}

	const progressIndex = item
		? PROGRESS.indexOf(item.status as (typeof PROGRESS)[number])
		: -1

	return (
		<View
			className={`care-tool care-tool--requests feature-board${
				seniorMode ? ' senior-mode' : ''
			}`}
		>
			{!ready || loading ? (
				<HelperState title="正在加载需求…" />
			) : !enabled ? (
				<HelperState title="需求征集暂未开放" />
			) : failed || !item ? (
				<HelperState
					title="找不到这条需求，可能已删除或暂未公开"
					action="重新加载"
					onAction={() => void load()}
				/>
			) : (
				<>
					<View className="care-tool__panel feature-board__detail">
						<View className="feature-board__card-meta">
							<Text
								className={`feature-board__status feature-board__status--${item.status}`}
							>
								{STATUS_LABELS[item.status]}
							</Text>
							<Text className="feature-board__category">
								{CATEGORY_LABELS[item.category]}
							</Text>
						</View>
						<Text className="feature-board__detail-title">{item.title}</Text>
						<View className="feature-board__detail-author">
							{item.author.avatar ? (
								<Image
									className="feature-board__avatar"
									src={item.author.avatar}
									mode="aspectFill"
								/>
							) : (
								<View className="feature-board__avatar feature-board__avatar--fallback">
									{item.author.nickname.slice(0, 1)}
								</View>
							)}
							<Text className="care-tool__muted">
								{item.author.nickname} · {formatDate(item.createdAt)}{' '}
								{formatHM(item.createdAt)}
							</Text>
						</View>
						<Text className="feature-board__detail-content">
							{item.content}
						</Text>
						<View className="feature-board__detail-vote">
							<HelperButton
								variant={item.votedByMe ? 'secondary' : 'primary'}
								disabled={voting || deleting}
								onClick={() => void vote()}
							>
								{item.votedByMe ? '已附议' : '附议这个需求'} · {item.voteCount}{' '}
								人
							</HelperButton>
						</View>
					</View>
					<View className="care-tool__panel feature-board__progress-card">
						<Text className="care-tool__label">需求进展</Text>
						<Text className="care-tool__muted">
							{STATUS_DESCRIPTIONS[item.status]}
						</Text>
						{progressIndex >= 0 && (
							<View className="feature-board__progress">
								{PROGRESS.map((step, index) => (
									<View key={step} className="feature-board__progress-step">
										<View
											className={`feature-board__progress-dot${
												index <= progressIndex ? ' is-done' : ''
											}`}
										/>
										<Text
											className={`feature-board__progress-label${
												index <= progressIndex ? ' is-done' : ''
											}`}
										>
											{STATUS_LABELS[step]}
										</Text>
									</View>
								))}
							</View>
						)}
					</View>
					<View id="official-reply" className="care-tool__panel feature-board__reply">
						<Text className="care-tool__label">官方回复</Text>
						{item.officialReply ? (
							<>
								<Text className="feature-board__reply-content">
									{item.officialReply}
								</Text>
								{item.replyUpdatedAt && (
									<Text className="care-tool__muted">
										更新于 {formatDate(item.replyUpdatedAt)}{' '}
										{formatHM(item.replyUpdatedAt)}
									</Text>
								)}
							</>
						) : (
							<Text className="care-tool__muted">
								暂时还没有官方回复，进展变化会更新在这里。
							</Text>
						)}
					</View>
					<Text className="care-tool__caption">
						这个需求、进展和回复都公开展示。欢迎分享给有同样需要的家人。
					</Text>
					{isLoggedIn && item.canDelete && (
						<HelperButton
							variant="quiet"
							disabled={voting || deleting}
							onClick={() => void remove()}
						>
							删除我的需求
						</HelperButton>
					)}
				</>
			)}
		</View>
	)
}
