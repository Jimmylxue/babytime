import { View } from '@tarojs/components'
import { dailyTools } from '../catalog'
import { usePublicTool } from '../usePublicTool'
import SuppliesCalculator from '../components/SuppliesCalculator'

export default function BabyCostPage() {
	const seniorMode = usePublicTool(dailyTools.cost)
	return (
		<View className={`care-tool care-tool--guide${seniorMode ? ' senior-mode' : ''}`}>
			<SuppliesCalculator initialMode="days" />
		</View>
	)
}
