import { View, Text, Input } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useState } from 'react'
import { useAuthStore } from '../../../stores/authStore'
import { useBabyStore } from '../../../stores/babyStore'
import { useSeniorMode } from '../../../stores/settingsStore'
import { request } from '../../../utils/request'
import { getSystemConfig } from '../../../utils/systemConfig'
import PageLoading from '../../../components/PageLoading'
import icon from '../../../assets/tool-icons/tool-family-list.svg'
import {
	HelperButton,
	HelperCheckRow,
	HelperHeader,
	HelperSegments,
	HelperState,
} from '../components/HelperUI'

type Item = {
	id: string
	kind: 'task' | 'supply'
	title: string
	done: boolean
}
type Result = { items: Item[]; canWrite: boolean }
export default function FamilyListPage() {
	const seniorMode = useSeniorMode()
	const { isLoggedIn } = useAuthStore()
	const { currentBaby, fetchBabies } = useBabyStore()
	const [kind, setKind] = useState<'task' | 'supply'>('task')
	const [items, setItems] = useState<Item[]>([])
	const [canWrite, setCanWrite] = useState(false)
	const [input, setInput] = useState('')
	const [loading, setLoading] = useState(isLoggedIn)
	const [busy, setBusy] = useState(false)
	const [failed, setFailed] = useState(false)
	// 一键提审模式：家庭成员共享的自由文本属于 UGC 面，配置确认前不渲染页面内容
	const [allowed, setAllowed] = useState(false)
	const load = async () => {
		if (!isLoggedIn) return
		setLoading(true)
		setFailed(false)
		try {
			await fetchBabies()
			const baby = useBabyStore.getState().currentBaby
			if (baby) {
				const res = await request<Result>({
					url: `/baby/${baby.id}/care-items`,
				})
				setItems(res.data.items)
				setCanWrite(res.data.canWrite)
			}
		} catch {
			setFailed(true)
		} finally {
			setLoading(false)
		}
	}
	useDidShow(() => {
		void checkAccessThenLoad()
	})
	const checkAccessThenLoad = async () => {
		const config = await getSystemConfig(true)
		if (config.reviewMode) {
			Taro.switchTab({ url: '/pages/index/index' })
			return
		}
		setAllowed(true)
		void Taro.setNavigationBarTitle({ title: '家庭待办' })
		void load()
	}
	const add = async () => {
		const title = input.trim()
		if (!currentBaby || !title || busy) return
		setBusy(true)
		try {
			const res = await request<Item>({
				url: `/baby/${currentBaby.id}/care-items`,
				method: 'POST',
				data: { kind, title },
			})
			setItems((previous) => [res.data, ...previous])
			setInput('')
		} catch {
			/* 请求层提示错误，保留输入 */
		} finally {
			setBusy(false)
		}
	}
	const toggle = async (item: Item) => {
		if (!currentBaby || busy || !canWrite) return
		setBusy(true)
		try {
			const res = await request<Item>({
				url: `/baby/${currentBaby.id}/care-items/${item.id}`,
				method: 'PUT',
				data: { done: !item.done },
			})
			setItems((previous) =>
				previous.map((it) => (it.id === item.id ? res.data : it)),
			)
		} catch {
			/* 保留原状态 */
		} finally {
			setBusy(false)
		}
	}
	const remove = (item: Item) => {
		if (!currentBaby || busy || !canWrite) return
		const babyId = currentBaby.id
		Taro.showModal({
			title: '删除这一项？',
			content: item.title,
			success: async (res) => {
				if (!res.confirm) return
				setBusy(true)
				try {
					await request({
						url: `/baby/${babyId}/care-items/${item.id}`,
						method: 'DELETE',
					})
					setItems((previous) => previous.filter((it) => it.id !== item.id))
				} catch {
					/* 保留原状态 */
				} finally {
					setBusy(false)
				}
			},
		})
	}
	const visible = items
		.filter((item) => item.kind === kind)
		.sort((a, b) => Number(a.done) - Number(b.done))
	const unfinished = visible.filter((item) => !item.done).length
	const changeKind = (next: Item['kind']) => {
		if (kind === next) return
		setKind(next)
		setInput('')
	}

	if (!allowed) {
		return <PageLoading />
	}

	return (
		<View
			className={`care-tool care-tool--family${
				seniorMode ? ' senior-mode' : ''
			}`}
		>
			<HelperHeader
				icon={icon}
				title="家人的共用清单"
				detail="交接事项和缺货用品，家人都看得见。"
			/>
			{!isLoggedIn ? (
				<HelperState
					title="登录后使用"
					action="去登录"
					onAction={() => Taro.navigateTo({ url: '/pages/login/index' })}
				/>
			) : loading ? (
				<HelperState title="正在读取家庭清单…" />
			) : failed ? (
				<HelperState
					title="加载失败"
					action="重新加载"
					onAction={() => void load()}
				/>
			) : !currentBaby ? (
				<HelperState
					title="先添加宝宝档案"
					action="去添加"
					onAction={() => Taro.navigateTo({ url: '/pages/baby-edit/index' })}
				/>
			) : (
				<>
					<HelperSegments
						value={kind}
						onChange={changeKind}
						disabled={busy}
						options={[
							{ value: 'task', label: '家庭待办' },
							{ value: 'supply', label: '用品补货' },
						]}
					/>
					<View className="care-tool__panel">
						<View className="care-tool__panel-head">
							<Text className="care-tool__label">
								{currentBaby.name}的{kind === 'task' ? '待办' : '补货清单'}
							</Text>
							<Text className="care-tool__muted">
								{unfinished} 项{kind === 'task' ? '待完成' : '待购买'}
							</Text>
						</View>
						<View className="care-tool__list">
							{visible.length === 0 && (
								<Text className="care-tool__muted">
									{kind === 'task'
										? '还没有待办事项。'
										: '还没有需要补货的用品。'}
								</Text>
							)}
							{visible.map((item) => (
								<HelperCheckRow
									key={item.id}
									title={item.title}
									checked={item.done}
									disabled={busy}
									onToggle={canWrite ? () => void toggle(item) : undefined}
									onRemove={canWrite ? () => remove(item) : undefined}
									removeLabel="删除"
								/>
							))}
						</View>
						{canWrite && (
							<View className="care-tool__add-row">
								<Input
									className="care-tool__input"
									maxlength={100}
									value={input}
									onInput={(event) => setInput(event.detail.value)}
									placeholder={
										kind === 'task' ? '例如：周六带儿保本' : '例如：纸尿裤'
									}
									confirmType="done"
									onConfirm={() => void add()}
									disabled={busy}
								/>
								<HelperButton
									variant="secondary"
									onClick={() => void add()}
									disabled={busy || !input.trim()}
								>
									添加
								</HelperButton>
							</View>
						)}
					</View>
					{!canWrite && (
						<Text className="care-tool__caption">
							你当前是只读成员，可以查看清单。
						</Text>
					)}
				</>
			)}
		</View>
	)
}
