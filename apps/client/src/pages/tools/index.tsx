import { View, Text, Image } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useState } from 'react'
import { useAuthStore } from '../../stores/authStore'
import { useBabyStore } from '../../stores/babyStore'
import { trackEvent } from '../../utils/request'
import { getSystemConfig } from '../../utils/systemConfig'
import { usePageSharing } from '../../utils/usePageSharing'
import TabBar from '../../components/TabBar'
import { ageTool, dailyTools } from '../tool/catalog'
import toolVaccineTableIcon from '../../assets/tool-icons/tool-vaccine-table.svg'
import toolMilkIcon from '../../assets/tool-icons/tool-milk.svg'
import toolMilestoneIcon from '../../assets/tool-icons/tool-milestone.svg'
import toolCheckupIcon from '../../assets/tool-icons/tool-checkup.svg'
import toolHealthIcon from '../../assets/tool-icons/tool-health.svg'
import toolWalletIcon from '../../assets/tool-icons/tool-wallet.svg'
import toolCommunityIcon from '../../assets/tool-icons/tool-community.svg'
import toolVisitIcon from '../../assets/tool-icons/tool-visit.svg'
import toolCareGuideIcon from '../../assets/tool-icons/tool-care-guide.svg'
import toolPackingIcon from '../../assets/tool-icons/tool-packing.svg'
import toolFamilyListIcon from '../../assets/tool-icons/tool-family-list.svg'
import { useSeniorMode } from '../../stores/settingsStore'
import './index.scss'

interface ToolItem {
	key: string
	iconSrc: string
	title: string
	tint: string
	path: string
}

const milk = { key: 'milk_calc', title: '奶量估算', iconSrc: toolMilkIcon, tint: 'cream', path: '/pages/tool/milk-calc/index' }
const milestone = { key: 'milestone', title: '成长里程碑', iconSrc: toolMilestoneIcon, tint: 'lilac', path: '/pages/milestones/index' }
const vaccine = { key: 'vaccine_table', title: '疫苗时间表', iconSrc: toolVaccineTableIcon, tint: 'blue', path: '/pages/tool/vaccine-table/index' }
const checkup = { key: 'checkup', title: '儿保体检', iconSrc: toolCheckupIcon, tint: 'blue', path: '/pages/tool/checkup/index' }
const health = { key: 'health', title: '健康分析', iconSrc: toolHealthIcon, tint: 'rose', path: '/pages/tool/health/index' }
const visit = { key: 'visit', title: '就诊资料', iconSrc: toolVisitIcon, tint: 'rose', path: '/pages/tool/visit/index' }
const packing = { key: 'packing', title: '出门清单', iconSrc: toolPackingIcon, tint: 'blue', path: '/pages/tool/packing/index' }
const familyList = { key: 'family_list', title: '家庭待办', iconSrc: toolFamilyListIcon, tint: 'lilac', path: '/pages/tool/family-list/index' }
const careGuide = { key: 'care_guide', title: '照护说明', iconSrc: toolCareGuideIcon, tint: 'mint', path: '/pages/tool/care-guide/index' }
const expense = { key: 'expense', title: '养娃账本', iconSrc: toolWalletIcon, tint: 'pink', path: '/pages/expense/index' }
const community = { key: 'community', title: '育娃圈', iconSrc: toolCommunityIcon, tint: 'rose', path: '/pages/community/index' }

function openTool(tool: ToolItem) {
	void trackEvent('tool_click', { name: tool.key })
	void Taro.navigateTo({ url: tool.path })
}

function ToolRow({ tool }: { tool: ToolItem }) {
	return (
		<View className="tools-row" onClick={() => openTool(tool)}>
			<Image className="tool-icon-image" src={tool.iconSrc} mode="aspectFit" />
			<Text className="tools-heading">{tool.title}</Text>
			<Text className="tools-arrow">›</Text>
		</View>
	)
}

export default function ToolsPage() {
	usePageSharing('timeline')
	const seniorMode = useSeniorMode()
	const { isLoggedIn } = useAuthStore()
	const { currentBaby, fetchBabies } = useBabyStore()
	const [config, setConfig] = useState({ reviewMode: true, expenseEnabled: false, communityEnabled: false })

	useDidShow(() => {
		void trackEvent('tools_hub_view')
		void getSystemConfig().then(setConfig)
		if (isLoggedIn && !currentBaby) void fetchBabies()
	})

	// 未建档时只展示无需宝宝记录就能使用的工具。提审时不展示含自定义内容的入口。
	const familyTools = [
		packing,
		...(config.reviewMode ? [] : [familyList, careGuide]),
		...(config.expenseEnabled ? [expense] : []),
	]
	const groups = isLoggedIn && currentBaby ? [
		{ title: '成长与喂养', items: [ageTool, ...(config.reviewMode ? [] : [milestone]), milk, dailyTools.cost] },
		{ title: '健康管理', items: [vaccine, checkup, health, visit] },
		{ title: '家庭日常', items: familyTools },
	] : [
		{ title: '成长与健康', items: [ageTool, milk, vaccine, checkup] },
		{ title: '日常准备', items: [dailyTools.bag, packing, dailyTools.cost] },
	]

	return (
		<View className={`tools-page${seniorMode ? ' senior-mode' : ''}`}>
			{groups.map(group => group.items.length === 1 ? (
				<ToolRow key={group.title} tool={group.items[0]} />
			) : (
				<View className="tools-group" key={group.title}>
					<Text className="tools-heading">{group.title}</Text>
					<View className="tools-grid">
						{group.items.map(tool => (
							<View className="tool-cell" key={tool.key} onClick={() => openTool(tool)}>
								<View className={`tool-icon tint-${tool.tint}`}>
									<Image className="tool-icon-image" src={tool.iconSrc} mode="aspectFit" />
								</View>
								<Text className="tool-title">{tool.title}</Text>
							</View>
						))}
					</View>
				</View>
			))}
			{!config.reviewMode && config.communityEnabled && <ToolRow tool={community} />}
			<Text className="tools-footer">工具结果仅供参考，不能替代医生的专业建议</Text>
			<TabBar />
		</View>
	)
}
