import { View } from '@tarojs/components'
import { dailyTools } from '../catalog'
import { usePublicTool } from '../usePublicTool'
import PackingList from '../components/PackingList'

const templates = {
	入院资料: ['身份证件', '医保卡或医保电子凭证', '产检手册与检查报告', '住院单和医院要求的材料', '银行卡或其他支付方式'],
	妈妈用品: ['换洗衣物和出院服', '哺乳内衣和内裤', '产妇卫生巾', '护理垫', '毛巾和洗漱用品', '防滑拖鞋', '水杯和餐具', '手机与充电器'],
	宝宝用品: ['新生儿衣物', '包被或出院毯', '新生儿纸尿裤', '棉柔巾', '小方巾和浴巾', '回家用的安全提篮（乘车时）'],
	陪护用品: ['陪护证件', '替换衣物和洗漱用品', '水杯与餐具', '充电器', '纸巾和收纳袋'],
}

export default function HospitalBagPage() {
	const seniorMode = usePublicTool(dailyTools.bag)
	return (
		<View className={`care-tool${seniorMode ? ' senior-mode' : ''}`}>
			<PackingList
				icon={dailyTools.bag.iconSrc}
				title="待产包清单"
				detail="按医院要求增删物品，勾选进度仅保存在这台设备上。"
				templates={templates}
				storageKey="hospital-bag:v1"
			/>
		</View>
	)
}
