import { View, Text, Button } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useAuthStore } from '../../../stores/authStore'
import { useBabyStore } from '../../../stores/babyStore'
import { dailyTools } from '../catalog'
import { trackEvent } from '../../../utils/request'
import { useSeniorMode } from '../../../stores/settingsStore'
import icon from '../../../assets/tool-icons/tool-packing.svg'
import PackingList from '../components/PackingList'

const templates: Record<string, string[]> = {
	去医院: [
		'身份证件和医保卡',
		'儿保本或就诊资料',
		'纸尿裤',
		'湿巾和纸巾',
		'替换衣物',
		'喂养用品',
	],
	打疫苗: ['接种证', '身份证件', '纸尿裤', '湿巾和纸巾', '喂养用品'],
	短途出门: ['纸尿裤', '湿巾和纸巾', '替换衣物', '喂养用品', '垃圾袋'],
	外出过夜: [
		'纸尿裤',
		'湿巾和纸巾',
		'替换衣物',
		'喂养用品',
		'睡眠用品',
		'洗护用品',
		'证件',
	],
}

export default function PackingPage() {
	const seniorMode = useSeniorMode()
	const { isLoggedIn } = useAuthStore()
	const { currentBaby } = useBabyStore()
	return (
		<View className={`care-tool care-tool--packing${seniorMode ? ' senior-mode' : ''}`}>
			<PackingList
				icon={icon}
				title="按场景收拾行李"
				detail="各场景可以单独增删物品，清单保存在此设备。"
				templates={templates}
				storageKey="packing:v1"
			/>
			{isLoggedIn && currentBaby && (
				<Button className="care-tool__link" hoverClass="care-tool__pressed" onClick={() => {
					void trackEvent('tool_click', { name: dailyTools.bag.key })
					void Taro.navigateTo({ url: dailyTools.bag.path })
				}}>
					<Text>待产包清单</Text>
					<Text>›</Text>
				</Button>
			)}
		</View>
	)
}
