import { View, Text } from '@tarojs/components'
import { useState } from 'react'
import { formatDurationLong } from '../../../utils/date'
import { useToolEntry } from '../../../utils/toolEntry'
import { dailyTools } from '../catalog'
import { usePublicTool } from '../usePublicTool'
import { HelperButton, HelperHeader } from '../components/HelperUI'
import { Result, TimeField } from '../components/Calculator'
import { duration, sleepSummary } from '../intervals'

const emptyRange = { start: '', end: '' }

export default function SleepCalcPage() {
	const seniorMode = usePublicTool(dailyTools.sleep)
	const openTool = useToolEntry()
	const [ranges, setRanges] = useState([emptyRange])
	const summary = sleepSummary(ranges)
	const update = (index: number, field: 'start' | 'end', value: string) => {
		setRanges(prev => prev.map((range, i) => i === index ? { ...range, [field]: value } : range))
	}

	return (
		<View className={`care-tool care-tool--packing${seniorMode ? ' senior-mode' : ''}`}>
			<HelperHeader
				icon={dailyTools.sleep.iconSrc}
				title="宝宝睡眠时长计算器"
				detail="填写 24 小时内的夜觉和小睡。醒来时间早于入睡时间时，自动按次日计算。"
			/>
			<Result
				label="合计睡眠"
				value={summary.total !== undefined ? formatDurationLong(summary.total) : undefined}
				detail={summary.error || `共 ${ranges.length} 段睡眠`}
			/>
			{ranges.map((range, i) => {
				const length = duration(range)
				return (
					<View className="care-tool__panel" key={i}>
						<View className="care-tool__panel-head">
							<Text className="care-tool__label">第 {i + 1} 段</Text>
							{ranges.length > 1 && (
								<HelperButton variant="quiet" onClick={() => setRanges(ranges.filter((_, j) => j !== i))}>
									移除
								</HelperButton>
							)}
						</View>
						<View className="calc-times">
							<TimeField label="入睡" value={range.start} onChange={v => update(i, 'start', v)} />
							<TimeField label="醒来" value={range.end} onChange={v => update(i, 'end', v)} />
						</View>
						{!!length && (
							<Text className="care-tool__muted">
								{range.end < range.start && '次日醒来 · '}{formatDurationLong(length)}
							</Text>
						)}
					</View>
				)
			})}
			<View className="care-tool__actions">
				<HelperButton variant="secondary" disabled={!!summary.error} onClick={() => setRanges([...ranges, emptyRange])}>
					＋ 添加一段睡眠
				</HelperButton>
				<HelperButton onClick={() => void openTool('sleep')}>去记录睡眠 ›</HelperButton>
			</View>
		</View>
	)
}
