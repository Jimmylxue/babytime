import { View, Text, Picker } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useState } from 'react'
import { useAuthStore } from '../../../stores/authStore'
import { useBabyStore } from '../../../stores/babyStore'
import { calendarDaysBetween, formatDate } from '../../../utils/date'
import { getMonthlyTips } from '../../../utils/monthlyTips'
import { useToolEntry } from '../../../utils/toolEntry'
import TipsSheet from '../../index/components/TipsSheet'
import { usePublicTool } from '../usePublicTool'
import { ageTool } from '../catalog'
import Preparation from './Preparation'
import { calcAgeDetail } from './calendar'
import './index.scss'

export default function AgeCalcPage() {
	const seniorMode = usePublicTool(ageTool)
	const { isLoggedIn, userInfo } = useAuthStore()
	const { currentBaby, fetchBabies } = useBabyStore()
	const openTool = useToolEntry()
	const [selectedDate, setSelectedDate] = useState('')
	const [today, setToday] = useState(() => new Date())
	const [showTips, setShowTips] = useState(false)
	const birthday = selectedDate || (isLoggedIn && currentBaby?.birthday) || ''
	const saved = isLoggedIn && birthday === currentBaby?.birthday

	useDidShow(() => {
		if (isLoggedIn && !currentBaby) {
			fetchBabies().catch(() => undefined)
		}
		setToday(new Date())
	})

	const result = birthday ? calcAgeDetail(birthday, today) : null
	const tips = result && getMonthlyTips(result.months)
	const ageInYears = result && result.months >= 12
		? [
				`${Math.floor(result.months / 12)} 岁`,
				result.months % 12 ? `${result.months % 12} 个月` : '',
				result.days ? `${result.days} 天` : '',
		  ].filter(Boolean).join(' ')
		: ''

	const startRecord = async () => {
		const choice = await Taro.showActionSheet({ itemList: ['记录喂奶', '记录睡眠'] }).catch(() => null)
		if (choice) await openTool(choice.tapIndex === 0 ? 'feeding' : 'sleep', birthday)
	}

	return (
		<View className={`agecalc-page${seniorMode ? ' senior-mode' : ''}`}>
			<View className="agecalc-card form-card">
				<Text className="form-label">宝宝出生日期</Text>
				<Picker
					className="form-picker"
					mode="date"
					start="2010-01-01"
					end={formatDate(today)}
					value={birthday || formatDate(today)}
					onChange={e => setSelectedDate(e.detail.value)}
				>
					<View className="form-picker-inner">
						<Text className={birthday ? 'form-picker-value' : 'form-picker-placeholder'}>
							{birthday || '点击选择出生日期'}
						</Text>
						<Text className="form-picker-arrow">▾</Text>
					</View>
				</Picker>
				{saved && currentBaby && (
					<Text className="form-hint">「{currentBaby.name}」的生日已保存，月龄会自动更新</Text>
				)}
			</View>

			{!result && (
				<View className="agecalc-card empty-card">
					<Text className="empty-emoji">🎂</Text>
					<Text className="calendar-title">满月、百天、半岁和周岁是哪天？</Text>
					<Text className="empty-text">选好出生日期，还能看月龄、出生天数和生日倒计时</Text>
				</View>
			)}

			{result && (
				<>
					<View className="agecalc-card result-card">
						<Text className="result-caption">宝宝今天</Text>
						<View className="result-hero">
							<Text className="result-hero-num">{result.months}</Text>
							<Text className="result-hero-unit">个月</Text>
							{result.days > 0 && (
								<>
									<Text className="result-hero-num">{result.days}</Text>
									<Text className="result-hero-unit">天</Text>
								</>
							)}
						</View>
						<Text className="result-line">
							{ageInYears && `${ageInYears} · `}
							出生第 {result.elapsed + 1} 天（已满 {result.elapsed} 天）
						</Text>
					</View>

					<View className="agecalc-card milestone-list">
						<Text className="calendar-title">成长纪念日日历</Text>
						{result.milestones.map(({ title, date, nextBirthday }) => {
							const remaining = calendarDaysBetween(today, date)
							return (
								<View className={`milestone-row${remaining === 0 || nextBirthday ? ' is-highlight' : ''}`} key={title}>
									<View className="milestone-name">
										<Text className="milestone-title">{title}</Text>
										{nextBirthday && <Text className="birthday-tag">下次生日</Text>}
									</View>
									<Text className="milestone-date">{formatDate(date)}</Text>
									<Text className="milestone-status">
										{remaining === 0 ? '今天' : remaining > 0 ? `还有 ${remaining} 天` : '已过'}
									</Text>
								</View>
							)
						})}
					</View>

					<View className="agecalc-actions">
						{!saved && (
							<View className="agecalc-save" onClick={() => void openTool('birthday', birthday)}>
								保存生日，自动更新宝宝月龄
							</View>
						)}
						{tips && (
							<View className="agecalc-link" onClick={() => setShowTips(true)}>
								<Text>{saved ? '本月关注与成长准备' : '本月关注'}</Text>
								<Text className="agecalc-arrow">›</Text>
							</View>
						)}
						<View className="agecalc-link" onClick={startRecord}>
							<Text>开始记录喂奶和睡眠</Text>
							<Text className="agecalc-arrow">›</Text>
						</View>
					</View>
					{showTips && tips && (
						<TipsSheet monthlyTips={tips} onClose={() => setShowTips(false)}>
							{saved && currentBaby && (
								<Preparation
									key={`${userInfo?.id}:${currentBaby.id}:${result.months}`}
									userId={userInfo?.id}
									babyId={currentBaby.id}
									months={result.months}
								/>
							)}
						</TipsSheet>
					)}
				</>
			)}

			<Text className="agecalc-footer">出生当天为第 1 天，百天是出生第 100 天。满月、半岁和生日按公历推算，当月没有对应日期时取月底。</Text>
		</View>
	)
}
