import Taro from '@tarojs/taro'
import type {
	Expense,
	ExpenseCategoryCode,
	ExpenseListResult,
	ExpenseMonthSummary,
} from '@baby-time/shared'
import { useAuthStore } from '../stores/authStore'
import { API_PREFIX } from '../config/env'

interface RequestOptions {
	url: string
	method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
	data?: any
	header?: Record<string, string>
	/** 是否需要 token，默认 true */
	needToken?: boolean
	/**
	 * 静默请求：失败不弹 toast，也不因 401 清除登录态。
	 * 用于「有兜底、失败也无所谓」的后台调用（如海报场景码），
	 * 否则服务端未部署时会凭空弹一个「请求失败」。
	 */
	silent?: boolean
}

interface ApiResponse<T = any> {
	code: number
	message: string
	data: T
}

// ── token 静默续期 ──
// token 7 天过期原本会强制用户回登录页；但微信登录本身无密码、可静默完成，
// 所以 401 时用新 code 换新 token 并重放原请求，用户无感。单飞：并发 401 只续期一次。
let refreshPromise: Promise<string> | null = null

function refreshToken(): Promise<string> {
	if (!refreshPromise) {
		refreshPromise = doRefreshToken().finally(() => {
			refreshPromise = null
		})
	}
	return refreshPromise
}

async function doRefreshToken(): Promise<string> {
	const loginRes = await Taro.login()
	// 不走 request()：登录接口失败（如 code 无效）不得递归触发续期
	const res = await new Promise<any>((resolve, reject) => {
		Taro.request({
			url: `${API_PREFIX}/user/login`,
			method: 'POST',
			data: { code: loginRes.code },
			header: { 'Content-Type': 'application/json' },
			success: r =>
				r.statusCode === 200 ? resolve(r.data) : reject(new Error('token-refresh-failed')),
			fail: reject,
		})
	})
	const token = res?.data?.token
	if (res?.code !== 0 || !token) {
		throw new Error('token-refresh-bad-payload')
	}
	const user = res.data.user
	Taro.setStorageSync('token', token)
	Taro.setStorageSync('userInfo', user)
	useAuthStore.setState({ token, userInfo: user, isLoggedIn: true })
	return token
}

// 续期也失败（如微信侧登录不可用）：退回原行为，清登录态并提示
function forceRelogin() {
	Taro.removeStorageSync('token')
	Taro.removeStorageSync('userInfo')
	useAuthStore.setState({
		token: null,
		userInfo: null,
		isLoggedIn: false,
	})
	Taro.showToast({ title: '请重新登录', icon: 'none' })
}

const requestInternal = <T = any>(
	options: RequestOptions,
	isRetry: boolean,
): Promise<ApiResponse<T>> => {
	const { needToken = true, silent = false, ...restOptions } = options
	// 直接从 storage 获取 token，确保是最新的（续期成功后重放时能拿到新 token）
	const token = Taro.getStorageSync('token')

	const header: Record<string, string> = {
		'Content-Type': 'application/json',
		...restOptions.header,
	}

	// 只在需要 token 且 token 存在时才添加 Authorization
	if (needToken && token) {
		header['Authorization'] = `Bearer ${token}`
	}

	return new Promise((resolve, reject) => {
		Taro.request({
			url: `${API_PREFIX}${restOptions.url}`,
			method: restOptions.method || 'GET',
			data: restOptions.data,
			header,
			success: res => {
				if (res.statusCode === 200) {
					resolve(res.data as ApiResponse<T>)
				} else if (res.statusCode === 401) {
					// 静默请求与免登录请求不动全局登录态（维持原行为）
					if (!needToken || silent) {
						reject(new Error(res.data?.message || '未授权'))
						return
					}
					if (!isRetry) {
						refreshToken()
							.then(() =>
								requestInternal<T>(options, true).then(resolve, reject),
							)
							.catch(() => {
								forceRelogin()
								reject(new Error(res.data?.message || '未授权'))
							})
						return
					}
					// 续期后仍 401：说明确实不是过期问题，走清登录态
					forceRelogin()
					reject(new Error(res.data?.message || '未授权'))
				} else {
					if (!silent) {
						Taro.showToast({
							title: res.data?.message || '请求失败',
							icon: 'none',
						})
					}
					reject(new Error(res.data?.message))
				}
			},
			fail: err => {
				if (!silent) {
					Taro.showToast({ title: '网络错误', icon: 'none' })
				}
				reject(err)
			},
		})
	})
}

export const request = <T = any>(
	options: RequestOptions,
): Promise<ApiResponse<T>> => requestInternal<T>(options, false)

// 用户相关 API
export const userApi = {
	login: (code: string, source?: string | null) =>
		request<{ token: string; user: any }>({
			url: '/user/login',
			method: 'POST',
			// source：扫码场景值，服务端只在新用户创建时落库（获客归因）
			data: source ? { code, source } : { code },
			needToken: false, // 登录接口不需要 token
		}),
	getProfile: () => request<any>({ url: '/user/profile' }),
	updateProfile: (data: { nickname?: string; avatar?: string; role?: string }) =>
		request<any>({ url: '/user/update', method: 'POST', data }),
	getDeletionPreview: () => request<any>({ url: '/user/deletion-preview' }),
	deleteAccount: (confirm: string) =>
		request<any>({ url: '/user/delete', method: 'POST', data: { confirm } }),
}

// 宝贝相关 API
export const babyApi = {
	create: (data: {
		name: string
		gender: 'male' | 'female'
		birthday: string
	}) => request<any>({ url: '/baby', method: 'POST', data }),
	getAll: () => request<any[]>({ url: '/baby' }),
	getOne: (id: string) => request<any>({ url: `/baby/${id}` }),
	update: (id: string, data: any) =>
		request<any>({ url: `/baby/${id}`, method: 'PUT', data }),
	delete: (id: string) =>
		request<any>({ url: `/baby/${id}`, method: 'DELETE' }),
}

// 记录相关 API
export const recordApi = {
	importGuest: (id: string, data: object) =>
		request<{ id: string; babyId: string }>({ url: `/record/guest/${id}`, method: 'POST', data }),
	create: (data: any) => request<any>({ url: '/record', method: 'POST', data }),
	update: (id: string, data: any) =>
		request<any>({ url: `/record/${id}`, method: 'PUT', data }),
	getOne: (id: string) => request<any>({ url: `/record/${id}` }),
	getByBaby: (babyId: string, date?: string) =>
		request<any[]>({
			url: `/record/baby/${babyId}${date ? `?date=${date}` : ''}`,
		}),
	getSummary: (babyId: string) =>
		request<any>({ url: `/record/summary/${babyId}` }),
	getVaccines: (babyId: string) =>
		request<any[]>({ url: `/record/vaccines/${babyId}` }),
	getStats: (babyId: string, days?: number) =>
		request<any>({
			url: `/record/stats/${babyId}${days ? `?days=${days}` : ''}`,
		}),
	// 身高体重全量历史（统计页的 WHO 成长曲线 + 英雄卡）。
	// 替代原先为拿一个字段而跑的 getStats(babyId, 1100)。
	getGrowth: (babyId: string) =>
		request<{ date: string; height: number | null; weight: number | null }[]>({
			url: `/record/growth/${babyId}`,
		}),
	// 明细查询：传 date 取当天明细，传 days 取最近 N 天明细，均含与上一条的间隔
	getDetail: (babyId: string, type: string, params: { date?: string; days?: number; page?: number; pageSize?: number; metric?: 'height' | 'weight' }) => {
		const query = new URLSearchParams({ type })
		if (params.date) query.set('date', params.date)
		if (params.days) query.set('days', String(params.days))
		if (params.page) query.set('page', String(params.page))
		if (params.pageSize) query.set('pageSize', String(params.pageSize))
		if (params.metric) query.set('metric', params.metric)
		return request<{ items: any[]; page: number; pageSize: number; total: number; totalPages: number }>({
			url: `/record/detail/${babyId}?${query.toString()}`,
		})
	},
	getDetailSummary: (babyId: string, type: string, params: { date?: string; days?: number; metric?: 'height' | 'weight' }) => {
		const query = new URLSearchParams({ type })
		if (params.date) query.set('date', params.date)
		if (params.days) query.set('days', String(params.days))
		if (params.metric) query.set('metric', params.metric)
		return request<any>({ url: `/record/detail-summary/${babyId}?${query.toString()}` })
	},
	delete: (id: string) =>
		request<any>({ url: `/record/${id}`, method: 'DELETE' }),
	// 健康分析原始点（体温 / 尿布），聚合在前端用 @baby-time/shared 的纯函数算
	getHealthPoints: (babyId: string, days?: number) =>
		request<{
			temperatures: { at: string; temperature: number }[]
			diapers: { at: string; status: string | null }[]
			days: number
		}>({ url: `/record/health/${babyId}${days ? `?days=${days}` : ''}` }),
	// 记录导出为 Excel：服务端返回 base64 的 .xlsx，小程序本地写文件后打开。
	// 必须传时间区间（最长 31 天），不传时服务端默认最近 31 天。
	exportExcel: (
		babyId: string,
		range?: { startDate: string; endDate: string },
	) => {
		const query = range
			? `?startDate=${range.startDate}&endDate=${range.endDate}`
			: ''
		return request<{
			filename: string
			/** base64 编码的 xlsx 内容 */
			content: string
			encoding: 'base64'
			total: number
			truncated: boolean
			note?: string
		}>({ url: `/record/export/${babyId}${query}` })
	},
}

// 养娃账本 API
export interface ExpenseInput {
	amount: number
	category: ExpenseCategoryCode
	itemName?: string
	note?: string
	/** 数量/规格，选填；清空时传 null */
	quantity?: number | null
	/** 单位，选填；清空时传 null */
	unit?: string | null
	/** YYYY-MM-DD；新增不传默认今天 */
	expenseDate?: string
}

export interface ExpenseListParams {
	month?: string
	category?: ExpenseCategoryCode
	page?: number
	pageSize?: number
}

export const expenseApi = {
	create: (data: ExpenseInput & { babyId: string }) =>
		request<Expense>({ url: '/expense', method: 'POST', data }),
	// 读接口不静默：静默会让 401 跳过 token 自动续期，账本页会一直加载失败。
	// 非家庭成员 403 时页面自己渲染「仅对家庭成员开放」，全局 toast 只做补充。
	list: (babyId: string, params: ExpenseListParams = {}) => {
		const query = new URLSearchParams()
		if (params.month) query.set('month', params.month)
		if (params.category) query.set('category', params.category)
		if (params.page) query.set('page', String(params.page))
		if (params.pageSize) query.set('pageSize', String(params.pageSize))
		const suffix = query.toString()
		return request<ExpenseListResult>({
			url: `/expense/list/${babyId}${suffix ? `?${suffix}` : ''}`,
		})
	},
	summary: (babyId: string, month?: string) =>
		request<ExpenseMonthSummary>({
			url: `/expense/summary/${babyId}${month ? `?month=${month}` : ''}`,
		}),
	get: (id: string) => request<Expense>({ url: `/expense/${id}` }),
	setBudget: (babyId: string, amount: number | null) =>
		request<{ amount: number | null }>({
			url: `/expense/budget/${babyId}`,
			method: 'PUT',
			data: { amount },
		}),
	update: (id: string, data: Partial<ExpenseInput>) =>
		request<Expense>({ url: `/expense/${id}`, method: 'PATCH', data }),
	remove: (id: string) =>
		request<{ success: boolean }>({ url: `/expense/${id}`, method: 'DELETE' }),
	exportExcel: (babyId: string, range: { startDate: string; endDate: string }) =>
		request<{
			filename: string
			content: string
			encoding: 'base64'
			total: number
			truncated: boolean
			note?: string
		}>({
			url: `/expense/export/${babyId}?startDate=${range.startDate}&endDate=${range.endDate}`,
		}),
}

// 成长里程碑 API
export interface Milestone {
	id: string
	babyId: string
	/** 预置项的清单 code；自定义项为 null */
	code: string | null
	title: string
	category: string
	isCustom: boolean
	date: string
	note: string | null
	photoUrl: string | null
	createdAt: string
}

export const milestoneApi = {
	getByBaby: (babyId: string) =>
		request<Milestone[]>({ url: `/milestone/baby/${babyId}` }),
	create: (data: {
		babyId: string
		code?: string
		title?: string
		date?: string
		note?: string
		photoUrl?: string
	}) => request<Milestone>({ url: '/milestone', method: 'POST', data }),
	update: (id: string, data: { title?: string; date?: string; note?: string; photoUrl?: string }) =>
		request<Milestone>({ url: `/milestone/${id}`, method: 'PUT', data }),
	delete: (id: string) =>
		request<any>({ url: `/milestone/${id}`, method: 'DELETE' }),
}

// 照片相关 API
export interface PhotoTimelineGroup {
	date: string
	photos: {
		id: string
		url: string
		thumbnail?: string
		photoDate: string
		note?: string
	}[]
}

export interface PhotoTimelinePage {
	items: PhotoTimelineGroup[]
	total: number
	page: number
	pageSize: number
	hasMore: boolean
}

// 瞬间（朋友圈式帖子）：一条 = 文案 + 最多 9 张照片。
// 改造前上传的单张照片没有 moments 行，服务端会包装成 kind='photo' 的单图瞬间。
export interface MomentPhotoItem {
	id: string
	url: string
	thumbnail?: string | null
	photoDate: string
}

export interface MomentFeedItem {
	id: string
	kind: 'moment' | 'photo'
	content: string | null
	photoDate: string
	createdAt: string
	visibility?: 'family' | 'public'
	canToggleVisibility?: boolean
	photos: MomentPhotoItem[]
	/** 家庭时光流互动：点赞数 / 评论数 / 我是否点过 / 是否可互动（旧版单图无 moment 行） */
	likeCount?: number
	commentCount?: number
	likedByMe?: boolean
	canInteract?: boolean
}

export interface MomentCommentItem {
	id: string
	content: string
	createdAt: string
	author: { nickname: string; avatar: string | null }
	canDelete: boolean
}

export interface MomentFeedPage {
	baby: { id: string; name: string; avatar?: string | null }
	items: MomentFeedItem[]
	total: number
	page: number
	pageSize: number
	hasMore: boolean
}

export const photoApi = {
	getByBaby: (babyId: string, page?: number, pageSize?: number) =>
		request<any>({
			url: `/photo/baby/${babyId}?page=${page || 1}&pageSize=${pageSize || 20}`,
		}),
	getTimeline: (babyId: string, page = 1, pageSize = 30) =>
		request<PhotoTimelinePage>({
			url: `/photo/timeline/${babyId}?page=${page}&pageSize=${pageSize}`,
		}),
	getMoments: (babyId: string, page = 1, pageSize = 20) =>
		request<MomentFeedPage>({
			url: `/photo/moments/${babyId}?page=${page}&pageSize=${pageSize}`,
		}),
	createMoment: (data: {
		babyId: string
		content?: string
		photoDate: string
		visibility?: 'family' | 'public'
		photos: { url: string; thumbnail?: string }[]
	}) => request<any>({ url: '/photo/moment', method: 'POST', data }),
	updateMomentVisibility: (id: string, visibility: 'family' | 'public') =>
		request<any>({
			url: `/photo/moment/${id}/visibility`,
			method: 'PATCH',
			data: { visibility },
		}),
	deleteMoment: (id: string) =>
		request<any>({ url: `/photo/moment/${id}`, method: 'DELETE' }),
	// 家庭时光流互动（不要求瞬间公开，能访问该宝宝即可）
	setMomentLike: (id: string, liked: boolean) =>
		request<{ liked: boolean; likeCount: number }>({
			url: `/photo/moment/${id}/like`,
			method: 'POST',
			data: { liked },
		}),
	getMomentComments: (id: string) =>
		request<{ items: MomentCommentItem[]; total: number }>({
			url: `/photo/moment/${id}/comments`,
		}),
	addMomentComment: (id: string, content: string) =>
		request<{ comment: MomentCommentItem; commentCount: number }>({
			url: `/photo/moment/${id}/comments`,
			method: 'POST',
			data: { content },
		}),
	deleteMomentComment: (id: string, commentId: string) =>
		request<any>({
			url: `/photo/moment/${id}/comments/${commentId}`,
			method: 'DELETE',
		}),
	delete: (id: string) =>
		request<any>({ url: `/photo/${id}`, method: 'DELETE' }),
}

// 便便图片观察：密钥仅在服务端使用，客户端只提交已上传的图片 URL。
export const stoolAnalysisApi = {
	analyze: (data: { babyId: string; imageUrl: string; symptoms?: string }) =>
		request<any>({ url: '/stool-analysis', method: 'POST', data }),
}

export interface AnnouncementItem {
	id: string
	title: string
	content: string
	publishedAt: string
	forcePopup: boolean
	/** 登录态由服务端已读表得出；游客恒为 false，客户端用本机记录兜底 */
	readByMe: boolean
}

export const announcementApi = {
	// popup/list/detail 是可选登录接口：带 token 时返回 readByMe
	// 弹窗候选 = 唯一的强提醒公告（后台互斥，全局只有一条）
	getPopup: () => request<AnnouncementItem | null>({ url: '/announcement/popup' }),
	list: (page = 1, pageSize = 20) =>
		request<{
			items: AnnouncementItem[]
			total: number
			page: number
			pageSize: number
			hasMore: boolean
		}>({ url: `/announcement/list?page=${page}&pageSize=${pageSize}` }),
	getDetail: (id: string) =>
		request<AnnouncementItem | null>({ url: `/announcement/${id}` }),
	markRead: (id: string) =>
		request<{ success: boolean }>({ url: `/announcement/${id}/read`, method: 'POST' }),
	getUnreadCount: () => request<{ count: number }>({ url: '/announcement/unread-count' }),
}

// 后台系统设置里向小程序公开的配置；接口不可用时调用方按安全默认值降级
export interface SystemClientConfig {
	/** 发布瞬间时是否允许用户选择「原图」 */
	momentOriginalUpload: boolean
	/** 是否允许发布瞬间 */
	momentPublishEnabled: boolean
	/** 是否允许家庭互动（点赞/评论） */
	momentInteractionEnabled: boolean
	/** 育娃圈是否开启 */
	communityEnabled: boolean
	/** 养娃账本是否开启 */
	expenseEnabled: boolean
	/** 记录配图是否开启 */
	recordImageUploadEnabled: boolean
	/** 允许生成、预览和接受家庭邀请，独立于微信分享 */
	familyInviteEnabled: boolean
	/** 内容分享面板是否开启 */
	shareEnabled: boolean
	/** 公共需求征集是否开启 */
	featureRequestEnabled: boolean
	/** 一键提审模式是否开启（开启时上述开关全部强制按关下发） */
	reviewMode: boolean
}

export const systemApi = {
	getConfig: () =>
		request<SystemClientConfig>({
			url: '/system/config',
			needToken: false,
			silent: true,
		}),
}

export type FeatureRequestStatus =
	| 'evaluating'
	| 'planned'
	| 'in_progress'
	| 'shipped'
	| 'not_planned'

export type FeatureRequestCategory = 'idea' | 'improvement' | 'problem'

export interface FeatureRequestItem {
	id: string
	category: FeatureRequestCategory
	title: string
	content: string
	status: FeatureRequestStatus
	officialReply: string | null
	replyUpdatedAt: string | null
	replyVersion?: string | null
	canDelete?: boolean
	createdAt: string
	updatedAt: string
	author: CommunityAuthor
	voteCount: number
	votedByMe: boolean
}

export interface FeatureRequestPage {
	items: FeatureRequestItem[]
	total: number
	page: number
	pageSize: number
	hasMore: boolean
}

export interface UnreadReplies {
	items: { id: string; title: string; replyUpdatedAt: string }[]
	total: number
	hasMore: boolean
}

export const featureRequestApi = {
	unreadReplies: (page: number, pageSize: number) =>
		request<UnreadReplies>({
			url: `/feature-requests/unread-replies?page=${page}&pageSize=${pageSize}`,
			silent: true,
		}),
	markReplyRead: (id: string, version: string) =>
		request({
			url: `/feature-requests/${encodeURIComponent(id)}/reply-read/${encodeURIComponent(version)}`,
			method: 'POST',
			silent: true,
		}),
	list: (params: {
		page?: number
		pageSize?: number
		status?: string
		sort?: 'newest' | 'popular'
	}) => {
		const query = new URLSearchParams()
		Object.entries(params).forEach(([key, value]) => {
			if (value !== undefined && value !== '') query.set(key, String(value))
		})
		return request<FeatureRequestPage>({
			url: `/feature-requests?${query.toString()}`,
			silent: true,
		})
	},
	get: (id: string) =>
		request<FeatureRequestItem>({
			url: `/feature-requests/${encodeURIComponent(id)}`,
			silent: true,
		}),
	create: (data: { category: FeatureRequestCategory; title: string; content: string }) =>
		request<FeatureRequestItem>({ url: '/feature-requests', method: 'POST', data }),
	delete: (id: string) =>
		request<{ success: boolean }>({
			url: `/feature-requests/${encodeURIComponent(id)}`,
			method: 'DELETE',
		}),
	vote: (id: string) =>
		request<{ voted: boolean; voteCount: number }>({
			url: `/feature-requests/${id}/votes`,
			method: 'POST',
		}),
	unvote: (id: string) =>
		request<{ voted: boolean; voteCount: number }>({
			url: `/feature-requests/${id}/votes`,
			method: 'DELETE',
		}),
}

// 育娃圈
export interface CommunityAuthor {
	nickname: string
	avatar: string | null
}

export interface CommunityPhotoItem {
	id: string
	url: string
	thumbnail?: string | null
	photoDate: string
}

export interface CommunityPost {
	id: string
	content: string | null
	createdAt: string
	author: CommunityAuthor
	photos: CommunityPhotoItem[]
	likeCount: number
	commentCount: number
	likedByMe: boolean
}

export interface CommunityFeedPage {
	items: CommunityPost[]
	total: number
	page: number
	pageSize: number
	hasMore: boolean
}

export interface CommunityComment {
	id: string
	content: string
	createdAt: string
	author: CommunityAuthor
	canDelete: boolean
	/** 顶层评论为 null；回复指向所属的一级评论 */
	parentId: string | null
	/** 回复的目标用户昵称，用于展示「回复 @昵称」 */
	replyToNickname: string | null
	replies: CommunityComment[]
}

export interface CommunityPostDetail {
	post: CommunityPost
	comments: CommunityComment[]
}

export const communityApi = {
	getFeed: (page = 1, pageSize = 10) =>
		request<CommunityFeedPage>({
			url: `/community/feed?page=${page}&pageSize=${pageSize}`,
		}),
	getPost: (id: string) =>
		request<CommunityPostDetail>({ url: `/community/posts/${id}` }),
	like: (id: string) =>
		request<{ liked: boolean; likeCount: number }>({
			url: `/community/posts/${id}/like`,
			method: 'POST',
		}),
	unlike: (id: string) =>
		request<{ liked: boolean; likeCount: number }>({
			url: `/community/posts/${id}/like`,
			method: 'DELETE',
		}),
	addComment: (
		id: string,
		content: string,
		options: { parentId?: string; replyToCommentId?: string } = {}
	) =>
		request<{ comment: CommunityComment; commentCount: number }>({
			url: `/community/posts/${id}/comments`,
			method: 'POST',
			data: { content, ...options },
		}),
	deleteComment: (id: string) =>
		request<{ success: boolean; commentCount: number }>({
			url: `/community/comments/${id}`,
			method: 'DELETE',
		}),
	report: (data: {
		targetType: 'moment' | 'comment'
		targetId: string
		reason: 'spam' | 'abuse' | 'privacy' | 'other'
		detail?: string
	}) => request<any>({ url: '/community/reports', method: 'POST', data }),
}

export interface VaccinePlanItem {
	scheduleItemId: string
	label: string
	referenceDate: string
	scheduledDate: string | null
	effectiveDate: string
	completed: boolean
	actualDate: string | null
}

export const notificationApi = {
	getConfig: () => request<{
		vaccineTemplateId: string
		reviewTemplateId: string
		vaccineEnabled: boolean
		reviewEnabled: boolean
	}>({ url: '/notification/config', needToken: false }),
	getStatus: (kind?: 'vaccine' | 'review') => request<{
		configured: boolean
		state: 'never' | 'active' | 'exhausted'
		availableCount: number
		acceptedCount: number
		sentCount: number
	}>({ url: `/notification/status${kind === 'review' ? '?template=review' : ''}` }),
	getVaccinePlans: (babyId: string) =>
		request<VaccinePlanItem[]>({ url: `/notification/vaccine-plans/${babyId}` }),
	setVaccinePlan: (babyId: string, scheduleItemId: string, scheduledDate: string) =>
		request<{ scheduleItemId: string; scheduledDate: string }>({
			url: `/notification/vaccine-plans/${babyId}/${scheduleItemId}`,
			method: 'PUT',
			data: { scheduledDate },
		}),
	removeVaccinePlan: (babyId: string, scheduleItemId: string) =>
		request<{ scheduleItemId: string; scheduledDate: null }>({
			url: `/notification/vaccine-plans/${babyId}/${scheduleItemId}`,
			method: 'DELETE',
		}),
	saveSubscriptions: (statuses: Record<string, string>) =>
		request<any>({ url: '/notification/subscriptions', method: 'POST', data: { statuses } }),
}

export const trackEvent = (name: string, properties?: Record<string, any>) =>
	request<any>({ url: '/user/events', method: 'POST', silent: true, data: { name, properties } }).catch(() => undefined)

// 文件上传
const uploadInternal = (filePath: string, isRetry: boolean): Promise<{ url: string }> => {
	const token = Taro.getStorageSync('token')
	return new Promise((resolve, reject) => {
		Taro.uploadFile({
			url: `${API_PREFIX}/upload`,
			filePath,
			name: 'file',
			formData: {
				source: 'miniapp',
			},
			header: {
				...(token ? { Authorization: `Bearer ${token}` } : {}),
			},
			success: res => {
				try {
					const data =
						typeof res.data === 'string' ? JSON.parse(res.data) : res.data
					if (res.statusCode === 200) {
						resolve(data.data || data)
						return
					}
					if (res.statusCode === 401 && !isRetry) {
						// token 过期：静默续期后重传一次
						refreshToken()
							.then(() => uploadInternal(filePath, true).then(resolve, reject))
							.catch(() => reject(new Error('未授权')))
						return
					}
					if (res.statusCode === 401) {
						forceRelogin()
					}
					reject(new Error(data?.message || '上传失败'))
				} catch (error) {
					reject(new Error('上传响应解析失败'))
				}
			},
			fail: err => {
				console.error('uploadFile fail', { filePath, err })
				reject(err)
			},
		})
	})
}

export const uploadFile = (filePath: string): Promise<{ url: string }> =>
	uploadInternal(filePath, false)

// 家庭成员 API
export const familyApi = {
	createInvite: (babyId: string, force = false) =>
		request<{ inviteCode: string; expiresAt: string }>({
			url: '/family/invite',
			method: 'POST',
			data: { babyId, force },
		}),
	acceptInvite: (inviteCode: string, role?: string) =>
		request<{ babyId: string }>({ url: `/family/accept/${inviteCode}`, method: 'POST', data: { role } }),
	getInviteInfo: (inviteCode: string) =>
		request<{
			valid: boolean
			reason: 'invalid' | 'expired' | 'own' | 'already_member' | 'bound_other' | 'full' | null
			inviterNickname: string
			babyName: string
			babyGender?: 'male' | 'female'
			accessLevel?: 'editor' | 'viewer'
		}>({ url: `/family/invite/info/${inviteCode}` }),
	getMembers: () =>
		request<any[]>({ url: '/family/members' }),
	getMyFamilies: () =>
		request<any[]>({ url: '/family/my-families' }),
	getBindingStatus: (silent = false) =>
		request<{ isBound: boolean; reason: 'owner' | 'member' | null }>({ url: '/family/binding-status', silent }),
	// 修改成员在本家庭内的昵称（备注名）；nickname 传空串表示恢复默认
	updateMemberNickname: (targetUserId: string, nickname: string) =>
		request<{ success: boolean; nickname: string | null; restored?: boolean }>({
			url: '/family/member/nickname',
			method: 'PATCH',
			data: { targetUserId, nickname },
		}),
	// 设置成员权限：editor=可记录 / viewer=只读（owner 不可转交，服务端会挡）
	setMemberAccessLevel: (memberId: string, accessLevel: 'editor' | 'viewer') =>
		request<{ success: boolean; memberId: string; accessLevel: string }>({
			url: `/family/member/${memberId}/access`,
			method: 'PATCH',
			data: { accessLevel },
		}),
	removeMember: (memberId: string) =>
		request<any>({ url: `/family/member/${memberId}`, method: 'DELETE' }),
	leaveFamily: () =>
		request<any>({ url: '/family/leave', method: 'POST' }),
}
