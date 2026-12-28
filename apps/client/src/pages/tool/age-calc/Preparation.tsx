import { Text, View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useState } from 'react'
import { HelperCheckRow } from '../components/HelperUI'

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

interface Props {
	userId?: string
	babyId: string
	months: number
}

export default function Preparation({ userId, babyId, months }: Props) {
	const stage = getStage(months)
	// 沿用原「成长准备」按账号、宝宝、阶段保存的进度。
	const storageKey = `preparation:v1:${userId || 'local'}:${babyId}:${stage.id}`
	const [checked, setChecked] = useState<number[]>(() => {
		const stored = Taro.getStorageSync(storageKey)
		return Array.isArray(stored) ? stage.items.map((_, i) => i).filter(i => stored.includes(i)) : []
	})
	const toggle = (index: number) => {
		const next = checked.includes(index) ? checked.filter(i => i !== index) : [...checked, index]
		try {
			Taro.setStorageSync(storageKey, next)
			setChecked(next)
		} catch {
			void Taro.showToast({ title: '未保存，请检查本机存储', icon: 'none' })
		}
	}
	return (
		<View className="care-tool--guide care-tool__panel">
			<View className="care-tool__panel-head">
				<Text className="care-tool__label">成长准备 · {stage.title}</Text>
				<Text className="care-tool__muted">{checked.length} / {stage.items.length}</Text>
			</View>
			{stage.items.map((item, index) => (
				<HelperCheckRow key={item} title={item} checked={checked.includes(index)} onToggle={() => toggle(index)} />
			))}
			<Text className="care-tool__muted">勾选进度保存在此设备</Text>
		</View>
	)
}
