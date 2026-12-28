import { Text, View } from '@tarojs/components'
import { useRouter } from '@tarojs/taro'
import { useState } from 'react'
import { HelperSegments } from './HelperUI'
import { NumberField, Result } from './Calculator'
import { amount, formulaUsage, monthlyCost } from '../quantities'

type Mode = 'days' | 'scoops' | 'grams'

export default function SuppliesCalculator({ initialMode }: { initialMode: Mode }) {
	const { days = '' } = useRouter().params
	const [mode, setMode] = useState<Mode>(initialMode)
	const [canDays, setCanDays] = useState(() => days.length <= 8 && amount(days) ? days : '')
	const [weight, setWeight] = useState('')
	const [scoop, setScoop] = useState('')
	const [scoops, setScoops] = useState('')
	const [grams, setGrams] = useState('')
	const [canPrice, setCanPrice] = useState('')
	const [packPrice, setPackPrice] = useState('')
	const [packSize, setPackSize] = useState('')
	const [dailyCount, setDailyCount] = useState('')

	const usage = mode === 'days' ? null : mode === 'scoops'
		? formulaUsage(weight, scoops, scoop)
		: formulaUsage(weight, grams)
	const duration = mode === 'days' ? amount(canDays) : usage?.days
	// 只算用量时无需填写罐价。费用用原始天数折算，避免用显示值二次取整。
	const result = monthlyCost(canPrice, duration, packPrice, packSize, dailyCount)
	const breakdown = result && [
		result.formula !== null && `奶粉 ${result.formula} 元`,
		result.diapers !== null && `尿布 ${result.diapers} 元`,
	].filter(Boolean).join(' · ')

	return (
		<>
			<View className="care-tool__panel">
				<Text className="care-tool__label calc-section">一罐奶粉能喝多久？</Text>
				<HelperSegments<Mode>
					value={mode}
					onChange={setMode}
					options={[
						{ value: 'days', label: '已知天数' },
						{ value: 'scoops', label: '按勺数算' },
						{ value: 'grams', label: '按克数算' },
					]}
				/>
				{mode === 'days' ? (
					<NumberField label="一罐能喝" unit="天" example="10" value={canDays} onChange={setCanDays} />
				) : (
					<>
						<NumberField label="每罐净含量" unit="克" example="800" value={weight} onChange={setWeight} />
						{mode === 'scoops' ? (
							<>
								<NumberField label="每平勺重量" unit="克" example="4.5" value={scoop} onChange={setScoop} />
								<NumberField label="每天共用" unit="勺" example="20" value={scoops} onChange={setScoops} />
							</>
						) : (
							<NumberField label="每天共用" unit="克" example="90" value={grams} onChange={setGrams} />
						)}
						<Text className="care-tool__muted care-tool__field-note">
							{mode === 'scoops' ? '每平勺重量见罐身标注。' : '请填写干粉重量，不含水。'}
						</Text>
					</>
				)}
				{usage && (
					<View className="care-tool__metric calc-section">
						<Text className="care-tool__metric-value">
							一罐{usage.days < 0.01 ? '不到 0.01 天' : `约喝 ${Number(usage.days.toFixed(2))} 天`}
						</Text>
						<Text className="care-tool__muted">
							每天用 {Number(usage.dailyGrams.toFixed(4))} 克，30 天约用 {usage.cans.toFixed(2)} 罐
						</Text>
					</View>
				)}
				<NumberField label="每罐价格" unit="元" example="200" allowZero value={canPrice} onChange={setCanPrice} />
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
				detail={breakdown || '按 30 天折算，填好奶粉或尿布一项就能算'}
			/>
		</>
	)
}
