import { Button, View, Text } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useState } from 'react'
import { useAuthStore } from '../../../stores/authStore'
import { useBabyStore } from '../../../stores/babyStore'
import { useSeniorMode } from '../../../stores/settingsStore'
import { calculateAge } from '../../../utils/date'
import { getSystemConfig } from '../../../utils/systemConfig'
import icon from '../../../assets/tool-icons/tool-preparation.svg'
import {
	HelperCheckRow,
	HelperHeader,
	HelperProgress,
	HelperState,
} from '../components/HelperUI'

const stages = [
	{
		id: 'early',
		title: '0～5 月龄',
		items: [
			'把儿保本和就诊资料放在方便拿取的位置',
			'和家人商量宝宝的日常照护与交接方式',
			'检查宝宝活动区域，收好小物件和危险物品',
		],
	},
	{
		id: 'food',
		title: '6～11 月龄',
		items: [
			'准备适合宝宝使用的餐具和清洁用品',
			'尝试新食物时记录名称和家长观察到的反应',
			'检查宝宝能接触到的物品和家具边角',
		],
	},
	{
		id: 'explore',
		title: '12～23 月龄',
		items: [
			'检查柜门、插座和家具是否存在容易触碰的风险',
			'准备适合外出时携带的饮水和替换衣物',
			'把近期成长记录和想问的问题整理给儿保医生',
		],
	},
	{
		id: 'grow',
		title: '24 月龄及以上',
		items: [
			'和家人一起检查家中宝宝活动区域的安全',
			'准备适合宝宝活动的衣物和用品',
			'儿保前整理近期记录和想问医生的问题',
		],
	},
]

function getStage(age: number) {
	return stages[age < 6 ? 0 : age < 12 ? 1 : age < 24 ? 2 : 3]
}

const getStorageKey = (userId: string | undefined, babyId: string, stageId: string) =>
	`preparation:v1:${userId || 'local'}:${babyId}:${stageId}`

export default function PreparationPage() {
	const seniorMode = useSeniorMode()
	const { isLoggedIn, userInfo } = useAuthStore()
	const { currentBaby, fetchBabies } = useBabyStore()
	const [loading, setLoading] = useState(isLoggedIn)
	const [checked, setChecked] = useState<number[]>([])
	// 一键提审模式：照护说明（家庭成员共享的自由文本）入口一并隐藏
	const [reviewMode, setReviewMode] = useState(true)
	const age = currentBaby ? calculateAge(currentBaby.birthday).months : 0
	const stage = getStage(age)
	useDidShow(() => {
		getSystemConfig().then(config => setReviewMode(config.reviewMode))
		if (!isLoggedIn) return
		setLoading(true)
		void fetchBabies()
			.then(() => {
				const baby = useBabyStore.getState().currentBaby
				if (!baby) {
					setChecked([])
					return
				}
				const currentStage = getStage(calculateAge(baby.birthday).months)
				const stored = Taro.getStorageSync(
					getStorageKey(useAuthStore.getState().userInfo?.id, baby.id, currentStage.id),
				)
				setChecked(
					Array.isArray(stored)
						? [
								...new Set(
									stored.filter(
										(n) =>
											Number.isInteger(n) && n >= 0 && n < currentStage.items.length,
									),
								),
						  ]
						: [],
				)
			})
			.finally(() => setLoading(false))
	})
	const toggle = (index: number) => {
		if (!currentBaby) return
		const next = checked.includes(index)
			? checked.filter((i) => i !== index)
			: [...checked, index]
		setChecked(next)
		Taro.setStorageSync(getStorageKey(userInfo?.id, currentBaby.id, stage.id), next)
	}
	return (
		<View
			className={`care-tool care-tool--preparation${
				seniorMode ? ' senior-mode' : ''
			}`}
		>
			<HelperHeader
				icon={icon}
				title="按月龄准备"
				detail="按宝宝的节奏选做，勾选保存在此设备。"
			/>
			{!isLoggedIn ? (
				<HelperState
					title="登录并添加宝宝后查看清单"
					action="去登录"
					onAction={() => Taro.navigateTo({ url: '/pages/login/index' })}
				/>
			) : loading ? (
				<HelperState title="正在读取成长准备清单…" />
			) : !currentBaby ? (
				<HelperState
					title="先添加宝宝档案"
					action="去添加"
					onAction={() => Taro.navigateTo({ url: '/pages/baby-edit/index' })}
				/>
			) : (
				<>
					<View className="care-tool__panel">
						<View className="care-tool__panel-head">
							<Text className="care-tool__label">{stage.title}</Text>
							<Text className="care-tool__muted">
								已准备 {checked.length} / {stage.items.length} 项
							</Text>
						</View>
						<Text className="care-tool__muted">
							{currentBaby.name} · {age} 个月
						</Text>
						<HelperProgress
							checked={checked.length}
							total={stage.items.length}
						/>
						<View className="care-tool__list">
							{stage.items.map((item, index) => (
								<HelperCheckRow
									key={item}
									title={item}
									checked={checked.includes(index)}
									onToggle={() => toggle(index)}
								/>
							))}
						</View>
					</View>
					<View className="care-tool__panel">
						<Text className="care-tool__label">常用工具</Text>
						{[
							{ title: '整理就诊资料', path: '/pages/tool/visit/index' },
							...(reviewMode
								? []
								: [{ title: '填写照护说明', path: '/pages/tool/care-guide/index' }]),
							{ title: '准备出门清单', path: '/pages/tool/packing/index' },
						].map((tool) => (
							<Button
								key={tool.path}
								className="care-tool__link"
								hoverClass="care-tool__pressed"
								onClick={() => Taro.navigateTo({ url: tool.path })}
							>
								<Text>{tool.title}</Text>
								<Text>›</Text>
							</Button>
						))}
					</View>
				</>
			)}
		</View>
	)
}
