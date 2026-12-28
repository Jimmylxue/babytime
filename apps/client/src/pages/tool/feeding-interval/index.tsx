import { View } from '@tarojs/components'
import { useState } from 'react'
import { formatDurationLong, formatHM } from '../../../utils/date'
import { useToolEntry } from '../../../utils/toolEntry'
import { dailyTools } from '../catalog'
import { usePublicTool } from '../usePublicTool'
import { HelperButton, HelperHeader } from '../components/HelperUI'
import { Result, TimeField } from '../components/Calculator'
import { duration } from '../intervals'

export default function FeedingIntervalPage() {
	const seniorMode = usePublicTool(dailyTools.feeding)
	const openTool = useToolEntry()
	const [start, setStart] = useState('')
	const [end, setEnd] = useState(() => formatHM(new Date()))
	const length = duration({ start, end })

	return (
		<View className={`care-tool${seniorMode ? ' senior-mode' : ''}`}>
			<HelperHeader
				icon={dailyTools.feeding.iconSrc}
				title="喂奶间隔计算器"
				detail="按两次开始喂奶的时间计算，限 24 小时内。本次时间更早时按次日计算。"
			/>
			<View className="care-tool__panel">
				<View className="calc-times">
					<TimeField label="上次开始" value={start} onChange={setStart} />
					<TimeField label="本次开始" value={end} onChange={setEnd} />
				</View>
				<HelperButton variant="secondary" onClick={() => setEnd(formatHM(new Date()))}>
					本次设为现在
				</HelperButton>
			</View>
			<Result
				label="两次喂奶间隔"
				value={length ? formatDurationLong(length) : undefined}
				detail={length === null ? '请选择上次喂奶时间' : length === 0 ? '两次开始时间相同，请检查'
					: `${start} 至 ${end < start ? '次日 ' : ''}${end} · 共 ${length} 分钟`}
			/>
			<HelperButton onClick={() => void openTool('feeding')}>去记录喂奶 ›</HelperButton>
		</View>
	)
}
