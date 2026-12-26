import { View, Text, Image } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { CDN_ASSETS } from '../../../config/assets'
// ⚠️ 曾经写成 CDN_ASSETS.emptyBabyIllustration（这个 key 不存在），
// 导致「未建档」空状态一直显示不出插画。正确 key 是 emptyBaby。
const emptyBabyIllustration = CDN_ASSETS.emptyBaby

import plusCircleIcon from '../../../assets/icons/plus-circle-white.svg'
import babyFacePink from '../../../assets/icons/baby-face-pink.svg'
import babyFaceBlue from '../../../assets/icons/baby-face-blue.svg'

interface DisplayBaby {
	name: string
	gender: 'male' | 'female'
	avatar?: string
}

interface BabyCardProps {
	isLoggedIn: boolean
	/** 首屏宝宝数据是否已回来（区分「加载中」与「真的没有档案」） */
	babyReady: boolean
	currentBaby: { id: string } | null
	displayBaby: DisplayBaby | null
	displayAge: { months: number; days: number } | null
	heightWeight: { height: number; weight: number } | null
	/** 24 小时内的体温读数，过期为 null */
	temperature: { temperature: number } | null
	tempFeverClass: string
	tempTimeText: string
	/** 连续记录天数；未登录 / 无宝宝 / 数据未到时为 null */
	streakDays?: number | null
	listFailed: boolean
	onRetry: () => void
	onGhostRecord: (type: string, metric: string) => void
}

// 宝宝档案区：骨架屏 / 未建档空状态 / 宝宝卡 三分支
export default function BabyCard({
	isLoggedIn,
	babyReady,
	currentBaby,
	displayBaby,
	displayAge,
	heightWeight,
	temperature,
	tempFeverClass,
	tempTimeText,
	streakDays,
	listFailed,
	onRetry,
	onGhostRecord,
}: BabyCardProps) {
	// 首屏宝宝数据未回来时显示骨架屏（避免闪「还没有宝宝信息」）
	if (isLoggedIn && !babyReady) {
		return (
			<View className="baby-card baby-skeleton">
				<View className="baby-main">
					<View className="baby-avatar sk-avatar" />
					<View className="baby-info">
						<View className="sk-bar sk-bar-name" />
						<View className="sk-bar sk-bar-age" />
					</View>
					<View className="baby-metrics">
						<View className="sk-tile" />
						<View className="sk-tile" />
					</View>
				</View>
			</View>
		)
	}

	if (isLoggedIn && !currentBaby) {
		return (
			<View className="empty-baby-state">
				<View className="ebs-body">
					<View className="ebs-copy">
						<Text className="ebs-title">{listFailed ? '宝宝档案加载失败' : '上次几点喂的奶？'}</Text>
						<Text className="ebs-desc">
							{listFailed ? '请检查网络后重新加载。' : '记下时间，首页就能看到过了多久。先选宝宝的生日和性别，昵称和照片可以以后再补。'}
						</Text>
					</View>
					<Image className="ebs-illustration" src={emptyBabyIllustration} mode="aspectFit" />
				</View>
				<View className="ebs-cta" onClick={listFailed ? onRetry : () => Taro.navigateTo({ url: '/pages/baby-edit/index' })}>
					{!listFailed && <Image className="ebs-cta-icon" src={plusCircleIcon} />}
					<Text className="ebs-cta-text">{listFailed ? '重新加载' : '创建宝宝档案'}</Text>
				</View>
			</View>
		)
	}

	return (
		<View className="baby-card">
			<View className="baby-main">
				<View className="baby-avatar">
					{displayBaby?.avatar ? (
						<Image
							className="avatar-img"
							src={displayBaby.avatar}
							mode="aspectFill"
						/>
					) : (
						<Image
							className="avatar-baby-icon"
							src={displayBaby?.gender === 'male' ? babyFaceBlue : babyFacePink}
						/>
					)}
				</View>
				<View className="baby-info">
					<View className="baby-name-row">
						<Text className="baby-name">
							{displayBaby?.name || '未添加宝贝'}
						</Text>
						{!isLoggedIn && displayBaby && (
							<Text className="baby-demo-badge">示例</Text>
						)}
						{displayBaby && (
							<View className={`baby-gender ${displayBaby.gender}`}>
								<Text className="baby-gender-icon">
									{displayBaby.gender === 'male' ? '♂' : '♀'}
								</Text>
							</View>
						)}
					</View>
					<Text className="baby-age">
						{displayAge
							? `${displayAge.months}个月 ${displayAge.days}天`
							: '添加宝宝档案后开始记录'}
					</Text>
					{/* 连续记录徽章：只在真的连续 ≥2 天时出现，第 1 天不给压力 */}
					{typeof streakDays === 'number' && streakDays >= 2 && (
						<View className="baby-streak">
							<Text className="baby-streak-text">
								连续记录 {streakDays} 天
							</Text>
						</View>
					)}
					{temperature && (
						<Text className={`baby-temp-inline${tempFeverClass}`}>
							体温 {temperature.temperature}°C · {tempTimeText}
						</Text>
					)}
				</View>
				<View className="baby-metrics">
					{heightWeight ? (
						<>
							<View className="baby-metric m-weight">
								<Text className="baby-metric-label">体重</Text>
								<View className="baby-metric-value">
									<Text className="baby-metric-num">{heightWeight.weight}</Text>
									<Text className="baby-metric-unit">kg</Text>
								</View>
							</View>
							<View className="baby-metric m-height">
								<Text className="baby-metric-label">身高</Text>
								<View className="baby-metric-value">
									<Text className="baby-metric-num">{heightWeight.height}</Text>
									<Text className="baby-metric-unit">cm</Text>
								</View>
							</View>
						</>
					) : (
						<>
							<View
								className="baby-metric ghost"
								onClick={() => onGhostRecord('height_weight', 'weight')}
							>
								<Text className="baby-metric-label">体重</Text>
								<Text className="ghost-add">＋ 记录</Text>
							</View>
							<View
								className="baby-metric ghost"
								onClick={() => onGhostRecord('height_weight', 'height')}
							>
								<Text className="baby-metric-label">身高</Text>
								<Text className="ghost-add">＋ 记录</Text>
							</View>
						</>
					)}
				</View>
			</View>
		</View>
	)
}
