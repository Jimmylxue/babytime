import { View, Text, Image } from '@tarojs/components'
import { useState } from 'react'
import iconFeeding from '../../../assets/ui-icons/home/bottle.svg'
import iconDiaper from '../../../assets/ui-icons/home/diaper.svg'
import iconSleep from '../../../assets/ui-icons/home/moon.svg'
import iconPhoto from '../../../assets/ui-icons/grid/icon-photo.svg'
import iconWeight from '../../../assets/ui-icons/grid/icon-weight.svg'
import iconHeight from '../../../assets/ui-icons/grid/icon-height.svg'
import iconWater from '../../../assets/ui-icons/grid/icon-water.svg'
import iconBath from '../../../assets/ui-icons/grid/icon-bath.svg'
import iconMedicine from '../../../assets/ui-icons/grid/icon-medicine.svg'
import iconOutdoor from '../../../assets/ui-icons/grid/icon-outdoor.svg'
import noteEditDarkIcon from '../../../assets/icons/note-edit-dark.svg'

interface QuickAction {
	type: string
	metric?: string
	icon: string
	label: string
}

const primary = [
	{ type: 'feeding', icon: iconFeeding, label: '记喂奶' },
	{ type: 'sleep', icon: iconSleep, label: '记睡眠' },
	{ type: 'diaper', icon: iconDiaper, label: '换尿布' },
]

const secondary = [
	{ type: 'food', label: '辅食' },
	{ type: 'temperature', label: '体温' },
	{ type: 'vaccine', label: '疫苗' },
	{ type: 'more', label: '更多' },
]

const moreActions: QuickAction[] = [
	{ type: 'photo', icon: iconPhoto, label: '时光' },
	{ type: 'height_weight', metric: 'weight', icon: iconWeight, label: '体重' },
	{ type: 'height_weight', metric: 'height', icon: iconHeight, label: '身高' },
	{ type: 'water', icon: iconWater, label: '喝水' },
	{ type: 'bath', icon: iconBath, label: '洗澡' },
	{ type: 'medicine', icon: iconMedicine, label: '用药' },
	{ type: 'outdoor', icon: iconOutdoor, label: '户外活动' },
]

interface QuickRecordProps {
	sleeping: boolean
	onNavigate: (type: string, metric?: string) => void
	/** 一键提审模式：隐藏「时光」入口（相册/瞬间整块关闭） */
	showPhoto?: boolean
}

// 快速记录宫格 + 「更多记录」底部弹窗
export default function QuickRecord({ onNavigate, sleeping, showPhoto = true }: QuickRecordProps) {
	const [showMore, setShowMore] = useState(false)
	const visibleActions = showPhoto
		? moreActions
		: moreActions.filter(action => action.type !== 'photo')

	return (
		<>
			<View className="quick-section">
				<View className="primary-actions">
					{primary.map(action => (
						<View key={action.type} className={`primary-action ${action.type}`}
							onClick={() => onNavigate(action.type)}>
							<Image className="primary-icon" src={action.icon} />
							<Text>{action.type === 'sleep' && sleeping ? '睡醒了' : action.label}</Text>
						</View>
					))}
				</View>
				<View className="secondary-actions">
					{secondary.map(action => (
						<View key={action.type} className="secondary-action"
							onClick={() => action.type === 'more' ? setShowMore(true) : onNavigate(action.type)}>
							<Text>{action.label}</Text>
						</View>
					))}
				</View>
			</View>

			{/* 更多记录 - 底部弹窗 */}
			{showMore && (
				<View className="sheet-overlay" onClick={() => setShowMore(false)}>
					<View className="sheet-panel" onClick={e => e.stopPropagation()}>
						<View className="sheet-handle" />
						<View className="sheet-header">
							<Image className="sheet-title-icon" src={noteEditDarkIcon} />
							<Text className="sheet-title">更多记录</Text>
						</View>
						<View className="sheet-body">
							<View className="sheet-grid">
								{visibleActions.map(action => (
									<View
										key={action.metric || action.type}
										className="sheet-item"
										onClick={() => {
											setShowMore(false)
											onNavigate(action.type, action.metric)
										}}
									>
										<View className="sheet-item-icon">
											<Image className="sheet-item-icon-img" src={action.icon} />
										</View>
										<Text className="sheet-item-label">{action.label}</Text>
									</View>
								))}
							</View>
						</View>
					</View>
				</View>
			)}
		</>
	)
}
