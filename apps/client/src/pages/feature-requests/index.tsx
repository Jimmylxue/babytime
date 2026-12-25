import { Button, Image, ScrollView, Text, View } from '@tarojs/components'
import Taro, { useDidShow, usePullDownRefresh } from '@tarojs/taro'
import { useRef, useState } from 'react'
import featureRequestIcon from '../../assets/tool-icons/tool-feature-request.svg'
import { useAuthStore } from '../../stores/authStore'
import { useSeniorMode } from '../../stores/settingsStore'
import { formatDate } from '../../utils/date'
import {
	FeatureRequestItem,
	FeatureRequestStatus,
	featureRequestApi,
} from '../../utils/request'
import { getSystemConfig } from '../../utils/systemConfig'
import {
	HelperButton,
	HelperHeader,
	HelperState,
} from '../tool/components/HelperUI'
import './index.scss'

const STATUS_OPTIONS: { value: string; label: string }[] = [
	{ value: 'all', label: '全部' },
	{ value: 'evaluating', label: '评估中' },
	{ value: 'planned', label: '已排期' },
	{ value: 'in_progress', label: '开发中' },
	{ value: 'shipped', label: '已上线' },
	{ value: 'not_planned', label: '暂不采纳' },
]

const STATUS_LABELS: Record<FeatureRequestStatus, string> = {
	evaluating: '评估中',
	planned: '已排期',
	in_progress: '开发中',
	shipped: '已上线',
	not_planned: '暂不采纳',
}

const CATEGORY_LABELS = {
	idea: '新功能',
	improvement: '体验优化',
	problem: '问题反馈',
}

export default function FeatureRequestsPage() {
	const seniorMode = useSeniorMode()
	const { isLoggedIn } = useAuthStore()
	const [ready, setReady] = useState(false)
	const [enabled, setEnabled] = useState(false)
	const [items, setItems] = useState<FeatureRequestItem[]>([])
	const [total, setTotal] = useState(0)
	const [status, setStatus] = useState('all')
	const [sort, setSort] = useState<'newest' | 'popular'>('newest')
	const [page, setPage] = useState(1)
	const [hasMore, setHasMore] = useState(false)
	const [loading, setLoading] = useState(false)
	const [loadingMore, setLoadingMore] = useState(false)
	const [failed, setFailed] = useState(false)
	const [votingId, setVotingId] = useState<string | null>(null)
	const filterRef = useRef<{ status: string; sort: 'newest' | 'popular' }>({
		status: 'all',
		sort: 'newest',
	})

	const load = async (
		nextStatus: string,
		nextSort: 'newest' | 'popular',
		nextPage = 1,
	) => {
		if (nextPage === 1) setLoading(true)
		else setLoadingMore(true)
		setFailed(false)
		try {
			const response = await featureRequestApi.list({
				page: nextPage,
				pageSize: 10,
				status: nextStatus,
				sort: nextSort,
			})
			const data = response.data
			setItems((previous) =>
				nextPage === 1 ? data.items : [...previous, ...data.items],
			)
			setTotal(data.total)
			setPage(data.page)
			setHasMore(data.hasMore)
		} catch {
			if (nextPage === 1) setItems([])
			setFailed(true)
		} finally {
			setLoading(false)
			setLoadingMore(false)
		}
	}

	useDidShow(() => {
		setReady(false)
		void getSystemConfig(true).then((config) => {
			Taro.setNavigationBarTitle({
				title: config.featureRequestEnabled ? '需求征集' : '育娃手记',
			})
			setEnabled(config.featureRequestEnabled)
			if (config.reviewMode) {
				void Taro.switchTab({ url: '/pages/index/index' })
				return
			}
			setReady(true)
			if (config.featureRequestEnabled) {
				void load(filterRef.current.status, filterRef.current.sort)
			}
		})
	})

	usePullDownRefresh(() => {
		if (!enabled) {
			Taro.stopPullDownRefresh()
			return
		}
		void getSystemConfig(true)
			.then((config) => {
				setEnabled(config.featureRequestEnabled)
				if (config.reviewMode) {
					setReady(false)
					void Taro.switchTab({ url: '/pages/index/index' })
					return
				}
				if (config.featureRequestEnabled) {
					return load(filterRef.current.status, filterRef.current.sort)
				}
				Taro.stopPullDownRefresh()
			})
			.finally(() => Taro.stopPullDownRefresh())
	})

	const changeStatus = (value: string) => {
		setStatus(value)
		filterRef.current = { status: value, sort }
		void load(value, sort)
	}

	const changeSort = (value: 'newest' | 'popular') => {
		setSort(value)
		filterRef.current = { status, sort: value }
		void load(status, value)
	}

	const submit = () => {
		if (!isLoggedIn) {
			Taro.navigateTo({
				url: '/pages/login/index?redirect=feature-request-submit',
			})
			return
		}
		Taro.navigateTo({ url: '/pages/feature-requests/submit' })
	}

	const vote = async (item: FeatureRequestItem) => {
		if (!isLoggedIn) {
			Taro.navigateTo({
				url: `/pages/login/index?redirect=feature-request-detail&id=${item.id}`,
			})
			return
		}
		if (votingId) return
		setVotingId(item.id)
		try {
			const response = item.votedByMe
				? await featureRequestApi.unvote(item.id)
				: await featureRequestApi.vote(item.id)
			setItems((previous) =>
				previous.map((current) =>
					current.id === item.id
						? {
								...current,
								votedByMe: response.data.voted,
								voteCount: response.data.voteCount,
						  }
						: current,
				),
			)
		} catch {
			// 请求层会给出错误提示，列表保留原状态
		} finally {
			setVotingId(null)
		}
	}

	const openDetail = (id: string) => {
		Taro.navigateTo({ url: `/pages/feature-requests/detail?id=${id}` })
	}

	return (
		<View
			className={`care-tool care-tool--requests feature-board${
				seniorMode ? ' senior-mode' : ''
			}`}
		>
			{ready && enabled && (
				<HelperHeader
					icon={featureRequestIcon}
					title="公共需求征集"
					detail="把想法说出来，看看大家关心什么、我们做到哪一步。"
				/>
			)}
			{!ready ? (
				<HelperState title="加载中…" />
			) : !enabled ? (
				<HelperState title="需求征集暂未开放" />
			) : (
				<>
					<View className="feature-board__notice">
						<Text>公开可见 · 登录后可提交需求和附议</Text>
					</View>
					<View className="care-tool__panel">
						<View className="feature-board__top">
							<View className="feature-board__head-copy">
								<Text className="care-tool__label">大家的声音</Text>
								<Text className="care-tool__muted">
									已有 {total} 个想法，给认同的需求附议
								</Text>
							</View>
							<HelperButton onClick={submit}>提交需求</HelperButton>
						</View>
						<ScrollView
							scrollX
							enhanced
							showScrollbar={false}
							className="feature-board__filter-scroll"
						>
							<View className="feature-board__filters">
								{STATUS_OPTIONS.map((option) => (
									<Button
										key={option.value}
										className={`feature-board__filter${
											status === option.value ? ' is-active' : ''
										}`}
										ariaLabel={`${option.label}${
											status === option.value ? '，当前筛选' : ''
										}`}
										onClick={() => changeStatus(option.value)}
									>
										{option.label}
									</Button>
								))}
							</View>
						</ScrollView>
						<View className="feature-board__sort">
							<Button
								className={`feature-board__sort-item${
									sort === 'newest' ? ' is-active' : ''
								}`}
								onClick={() => changeSort('newest')}
							>
								最新发布
							</Button>
							<Button
								className={`feature-board__sort-item${
									sort === 'popular' ? ' is-active' : ''
								}`}
								onClick={() => changeSort('popular')}
							>
								附议最多
							</Button>
						</View>
					</View>
					{loading ? (
						<HelperState title="正在加载大家的需求…" />
					) : failed ? (
						<HelperState
							title="加载失败，请重试"
							action="重新加载"
							onAction={() => void load(status, sort)}
						/>
					) : items.length === 0 ? (
						<View className="care-tool__panel feature-board__empty">
							<Text className="care-tool__label">还没有公开的需求</Text>
							<Text className="care-tool__muted">
								有想法的话，来写第一条吧。
							</Text>
							<HelperButton onClick={submit}>提交第一个需求</HelperButton>
						</View>
					) : (
						<View className="feature-board__list">
							{items.map((item) => (
								<View
									key={item.id}
									className="care-tool__panel feature-board__card"
									onClick={() => openDetail(item.id)}
								>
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
									<Text className="feature-board__title">{item.title}</Text>
									<Text className="feature-board__excerpt">{item.content}</Text>
									<View className="feature-board__footer">
										<View className="feature-board__author">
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
											<Text className="feature-board__author-name">
												{item.author.nickname} · {formatDate(item.createdAt)}
											</Text>
										</View>
										<Button
											className={`feature-board__vote${
												item.votedByMe ? ' is-voted' : ''
											}`}
											disabled={votingId === item.id}
											onClick={(event) => {
												event.stopPropagation()
												void vote(item)
											}}
										>
											↑ {item.votedByMe ? '已附议' : '附议'} {item.voteCount}
										</Button>
									</View>
									{item.officialReply && (
										<Text className="feature-board__replied">已有官方回复</Text>
									)}
								</View>
							))}
							{hasMore && (
								<HelperButton
									variant="secondary"
									disabled={loadingMore}
									onClick={() => void load(status, sort, page + 1)}
								>
									{loadingMore ? '加载中…' : '查看更多需求'}
								</HelperButton>
							)}
						</View>
					)}
				</>
			)}
		</View>
	)
}
