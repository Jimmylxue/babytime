import { Image, View, Text } from '@tarojs/components'
import bunny from '../../../assets/ui-icons/home/bunny.svg'
import type { FeedingRhythm, TodaySummary } from '../../../stores/recordStore'
import { calculateAge, formatDurationLong, formatHM } from '../../../utils/date'
import { getWakeWindow } from '../../../utils/wakeWindow'

interface NowCardProps {
	birthday: string
	summary: TodaySummary
	rhythm: FeedingRhythm | null
	now: number
	handoffEnabled: boolean
	onOpenHandoff: () => void
}

export default function NowCard({
	birthday, summary, rhythm, now, handoffEnabled, onOpenHandoff,
}: NowCardProps) {
	const since = (value?: string | null) => {
		if (!value) return null
		const minutes = Math.floor((now - new Date(value).getTime()) / 60000)
		return minutes >= 0 ? minutes : null
	}
	const clock = (value: string) => {
		const date = new Date(value)
		return date.toDateString() === new Date(now).toDateString()
			? formatHM(date) : `${date.getMonth() + 1}/${date.getDate()} ${formatHM(date)}`
	}
	const milk = since(summary.lastFeedingAt)
	const asleep = since(summary.activeSleep?.startTime)
	const awake = since(summary.lastSleepEndAt)
	const interval = rhythm?.intervalMinutes
	const wake = getWakeWindow(calculateAge(birthday).months)
	let hint = ''
	if (milk != null && interval && summary.lastFeedingAt) {
		const next = new Date(new Date(summary.lastFeedingAt).getTime() + interval * 60000)
		hint = milk >= interval + 30 ? '差不多该喂奶了' : milk < interval ? `下次喂奶约 ${formatHM(next)}` : '临近平时喂奶时间'
	}
	if (asleep == null && wake && awake != null && awake >= wake.minMinutes &&
		awake <= wake.maxMinutes + 120 && !(interval && milk != null && milk >= interval + 30)) {
		hint = awake >= wake.maxMinutes ? '可能有点闹觉' : '可能快困了'
	}

	const milkClock = summary.lastFeedingAt ? clock(summary.lastFeedingAt) : ''
	const sleepClock = summary.activeSleep?.startTime || summary.lastSleepEndAt
	const elapsed = asleep ?? awake
	const sleepValue = elapsed == null ? '暂无记录'
		: elapsed >= 1440 ? (asleep != null ? '待核对时间' : `${Math.floor(elapsed / 1440)} 天前`)
		: elapsed === 0 ? (asleep != null ? '刚睡着' : '刚醒来')
		: formatDurationLong(elapsed)
	return (
		<View className="now-card">
			<View className="milk-summary">
				<View className="milk-copy">
					<Text className="now-label">上次喂奶{milkClock && `  ·  ${milkClock}`}</Text>
					<View className="milk-time">
						{milk == null ? <Text>{milkClock ? '待核对时间' : '还没记过'}</Text>
							: milk === 0 ? <Text>刚刚喂过</Text>
							: milk >= 1440 ? <Text>{Math.floor(milk / 1440)} 天前</Text> : (
								<>
									{milk >= 60 && <Text className="milk-hours"><Text className="milk-digits">{Math.floor(milk / 60)}</Text> 小时</Text>}
									{milk % 60 > 0 && <Text><Text className="milk-digits">{milk % 60}</Text> 分钟</Text>}
									<Text>前</Text>
								</>
							)}
					</View>
				</View>
				<Image className="milk-bunny" src={bunny} mode="aspectFit" />
			</View>
			{(hint || handoffEnabled) && (
				<View className="now-links">
					<Text className="now-hint">{hint}</Text>
					{handoffEnabled && (
						<View className="now-handoff" onClick={onOpenHandoff}>
							<Text>交接给家人 ›</Text>
						</View>
					)}
				</View>
			)}
			<View className="now-pair">
				<View className="now-stat">
					<Text className="now-label">{asleep != null ? '正在睡觉' : awake != null && awake < 1440 ? '已醒时长' : '上次睡醒'}</Text>
					<Text className="now-value">{sleepValue}</Text>
					{sleepClock && <Text className="now-detail">{clock(sleepClock)} {asleep != null ? '入睡' : '醒来'}</Text>}
				</View>
				<View className="now-stat">
					<Text className="now-label">今日尿布</Text>
					<Text className="now-value">{summary.diaperCount} 次</Text>
					{summary.lastDiaperAt && <Text className="now-detail">上次 {clock(summary.lastDiaperAt)}</Text>}
				</View>
			</View>
		</View>
	)
}
