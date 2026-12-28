import { View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useState } from 'react'
import { dailyTools } from '../catalog'
import { usePublicTool } from '../usePublicTool'
import { HelperButton, HelperHeader, HelperSegments } from '../components/HelperUI'
import { NumberField, Result } from '../components/Calculator'
import { formulaUsage } from '../quantities'

export default function FormulaDaysPage() {
	const seniorMode = usePublicTool(dailyTools.formula)
	const [mode, setMode] = useState('scoops')
	const [weight, setWeight] = useState('')
	const [scoop, setScoop] = useState('')
	const [scoops, setScoops] = useState('')
	const [grams, setGrams] = useState('')
	const usage = mode === 'scoops' ? formulaUsage(weight, scoops, scoop) : formulaUsage(weight, grams)
	const days = usage ? Number(usage.days.toFixed(2)) : 0

	return (
		<View className={`care-tool care-tool--preparation${seniorMode ? ' senior-mode' : ''}`}>
			<HelperHeader
				icon={dailyTools.formula.iconSrc}
				title="一罐奶粉能喝多久？"
				detail="按实际消耗的干粉计算。每勺克数看罐身标注，别填冲好的奶量。"
			/>
			<View className="care-tool__panel">
				<HelperSegments<string>
					value={mode}
					onChange={setMode}
					options={[{ value: 'scoops', label: '按勺数' }, { value: 'grams', label: '按克数' }]}
				/>
				<NumberField label="每罐净含量" unit="克" example="800" value={weight} onChange={setWeight} />
				{mode === 'scoops' ? (
					<>
						<NumberField label="每平勺重量" unit="克" example="4.5" value={scoop} onChange={setScoop} />
						<NumberField label="每天共用" unit="勺" example="20" value={scoops} onChange={setScoops} />
					</>
				) : (
					<NumberField label="每天共用" unit="克" example="90" value={grams} onChange={setGrams} />
				)}
			</View>
			<Result
				label="一罐预计可用"
				value={usage ? (days ? `约 ${days} 天` : '不到 0.01 天') : undefined}
				detail={usage
					? `每天用 ${Number(usage.dailyGrams.toFixed(4))} 克，30 天约用 ${usage.cans.toFixed(2)} 罐`
					: '填好每罐重量和每天用量，即可查看结果'}
			/>
			{days > 0 && String(days).length <= 8 && (
				<HelperButton onClick={() => void Taro.navigateTo({ url: dailyTools.cost.path + '?days=' + days })}>
					用这个天数算每月费用 ›
				</HelperButton>
			)}
		</View>
	)
}
