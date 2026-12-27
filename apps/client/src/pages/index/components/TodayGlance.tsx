import { View, Text } from '@tarojs/components'
import { useState } from 'react'
import type { Record as BabyRecord } from '../../../stores/recordStore'
import { formatHM } from '../../../utils/date'
import { detailTypeTabs, getRecordMainText } from '../../../utils/recordDisplay'

interface TodayGlanceProps {
	records: BabyRecord[]
	ready: boolean
	streakDays?: number | null
	onOpenDay: () => void
}

export default function TodayGlance({ records, ready, streakDays, onOpenDay }: TodayGlanceProps) {
	const [expanded, setExpanded] = useState(false)
	// 汇总按入睡/发生时间正序返回，反转副本，避免改变日报使用的顺序。
	const rows = ready ? records.slice(expanded ? 0 : -3).reverse() : []
	return (
		<View className="today-glance">
			<View className="today-heading" onClick={() => {
				if (!ready || records.length <= 3) return
				if (!expanded) onOpenDay()
				setExpanded(!expanded)
			}}>
				<Text className="section-label">今日记录</Text>
				{ready && records.length > 0 && <Text className="today-count">{records.length} 条</Text>}
				{ready && records.length > 3 && (
					<Text className="today-link">{expanded ? '收起 ↑' : '查看全部 ›'}</Text>
				)}
			</View>
			{ready && typeof streakDays === 'number' && streakDays >= 2 && (
				<Text className="today-streak">已连续记录 {streakDays} 天</Text>
			)}
			{!rows.length && <Text className="today-empty">{ready ? '今天还没有记录' : '正在加载…'}</Text>}
			{rows.map(item => {
				const info = detailTypeTabs.find(tab => tab.type === item.type &&
					(!tab.metric || item[tab.metric] != null))
				const detail = getRecordMainText(item.type, item)
				const label = item.type === 'diaper' ? '换尿布' : item.type === 'height_weight'
					? '成长' : info?.label || '其他'
				const standalone = ['feeding', 'sleep', 'vaccine'].includes(item.type)
				return (
					<View className="today-row" key={item.id}>
						<Text className="today-clock">{formatHM(item.startTime)}</Text>
						<View className={`today-dot ${item.type}`} />
						<Text className="today-copy">
							{!detail || detail === '-' || detail === label ? label : standalone ? detail : `${label} · ${detail}`}
						</Text>
					</View>
				)
			})}
		</View>
	)
}
