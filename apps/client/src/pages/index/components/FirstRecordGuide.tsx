import { Image, View, Text } from '@tarojs/components'
import feeding from '../../../assets/ui-icons/grid/icon-feeding.svg'
import diaper from '../../../assets/ui-icons/grid/icon-diaper.svg'
import sleep from '../../../assets/ui-icons/grid/icon-sleep.svg'
import vaccine from '../../../assets/ui-icons/grid/icon-vaccine.svg'

const choices = [
	{ type: 'diaper', label: '换尿布', icon: diaper },
	{ type: 'sleep', label: '记睡眠', icon: sleep },
	{ type: 'vaccine', label: '记疫苗', icon: vaccine },
]

interface Props {
	babyName: string
	onChoose: (type: string) => void
	onDismiss: () => void
}

export default function FirstRecordGuide({ babyName, onChoose, onDismiss }: Props) {
	return (
		<View className="first-record-guide">
			<View className="frg-head">
				<Text className="frg-title">给{babyName}记一笔</Text>
				<View className="frg-close" onClick={onDismiss}>稍后再记</View>
			</View>
			<Text className="frg-desc">上次几点喂的奶？记下时间，首页就能看到过了多久。</Text>
			<View className="frg-primary" onClick={() => onChoose('feeding')}>
				<Image className="frg-icon" src={feeding} />
				<Text className="frg-primary-text">记一次喂奶</Text>
				<Text className="frg-primary-arrow">›</Text>
			</View>
			<View className="frg-choices">
				{choices.map(item => (
					<View key={item.type} className="frg-choice" onClick={() => onChoose(item.type)}>
						<Image className="frg-icon" src={item.icon} />
						<Text>{item.label}</Text>
					</View>
				))}
			</View>
			<View className="frg-more" onClick={onDismiss}>查看全部记录类型 ›</View>
		</View>
	)
}
