import { Text, View } from '@tarojs/components'
import { useRouter } from '@tarojs/taro'
import { useState } from 'react'
import { dailyTools } from '../catalog'
import { usePublicTool } from '../usePublicTool'
import { HelperHeader } from '../components/HelperUI'
import { NumberField, Result } from '../components/Calculator'
import { amount, monthlyCost } from '../quantities'

export default function BabyCostPage() {
	const seniorMode = usePublicTool(dailyTools.cost)
	const { days = '' } = useRouter().params
	const [canDays, setCanDays] = useState(() => days.length <= 8 && amount(days) ? days : '')
	const [canPrice, setCanPrice] = useState('')
	const [packPrice, setPackPrice] = useState('')
	const [packSize, setPackSize] = useState('')
	const [dailyCount, setDailyCount] = useState('')
	const result = monthlyCost(canPrice, canDays, packPrice, packSize, dailyCount)
	const breakdown = result && [
		result.formula !== null && `奶粉 ${result.formula} 元`,
		result.diapers !== null && `尿布 ${result.diapers} 元`,
	].filter(Boolean).join(' · ')

	return (
		<View className={`care-tool care-tool--guide${seniorMode ? ' senior-mode' : ''}`}>
			<HelperHeader
				icon={dailyTools.cost.iconSrc}
				title="奶粉、尿布每月费用"
				detail="按 30 天实际用量折算。只算一项时，另一项全部留空。"
			/>
			<View className="care-tool__panel">
				<Text className="care-tool__label calc-section">奶粉</Text>
				<NumberField label="每罐价格" unit="元" example="200" allowZero value={canPrice} onChange={setCanPrice} />
				<NumberField label="一罐能喝" unit="天" example="10" value={canDays} onChange={setCanDays} />
			</View>
			<View className="care-tool__panel">
				<Text className="care-tool__label calc-section">尿布 / 纸尿裤</Text>
				<NumberField label="每包价格" unit="元" example="90" allowZero value={packPrice} onChange={setPackPrice} />
				<NumberField label="每包片数" unit="片" example="60" integer value={packSize} onChange={setPackSize} />
				<NumberField label="每天使用" unit="片" example="6" integer value={dailyCount} onChange={setDailyCount} />
			</View>
			<Result
				label="每月预计花费"
				value={result ? `${result.total} 元` : undefined}
				detail={breakdown || '请填完整要估算的项目'}
			/>
		</View>
	)
}
