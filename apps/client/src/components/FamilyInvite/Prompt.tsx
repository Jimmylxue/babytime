import { View, Text, Image } from '@tarojs/components'
import Taro, { useDidHide, useDidShow } from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { useAuthStore } from '../../stores/authStore'
import { useBabyStore } from '../../stores/babyStore'
import { familyApi, trackEvent } from '../../utils/request'
import { getSystemConfig } from '../../utils/systemConfig'
import familyIcon from '../../assets/icons/family-filled.svg'
import type { Occasion } from './occasion'
import './prompt.scss'

const copy = {
	first_day: '邀请家人，一起记录宝宝日常',
	night_feed: '换人照顾时，家人也能知道上次喂奶时间',
	summary: '让家人也能看到今天的记录',
}

// 在两个 Tab 页顶层调用。页面隐藏即放弃异步结果，返回时重新确认权限和频控。
export function useFamilyInvitePrompt(occasion: Occasion | null) {
	const { isLoggedIn, userInfo } = useAuthStore()
	const baby = useBabyStore(state => state.currentBaby)
	const [visible, setVisible] = useState(false)
	const [readyKey, setReadyKey] = useState('')
	const key = isLoggedIn && userInfo?.id && baby?.isOwner === true && baby.canWrite !== false
		? `family:quietUntil:${userInfo.id}:${baby.id}` : ''
	useDidShow(() => setVisible(true))
	useDidHide(() => {
		setVisible(false)
		setReadyKey('')
	})

	useEffect(() => {
		setReadyKey('')
		if (!visible || !occasion || !key) return
		let cancelled = false
		const check = async () => {
			if (Number(Taro.getStorageSync(key)) > Date.now()) return
			const config = await getSystemConfig()
			if (cancelled || !config.familyInviteEnabled) return
			const res = await familyApi.getBindingStatus(true)
			if (cancelled || res.data?.isBound !== false) return
			setReadyKey(key)
			void trackEvent('family_prompt_show', { occasion })
		}
		void check().catch(() => {}) // 引导失败不打扰记录
		return () => { cancelled = true }
	}, [visible, key, occasion])

	if (!visible || !occasion || !key || key !== readyKey) return null
	const quiet = (action: 'open' | 'dismiss') => {
		setReadyKey('')
		try {
			Taro.setStorageSync(key, Date.now() + 7 * 86400_000)
		} catch { /* 本页仍可关闭 */ }
		void trackEvent('family_prompt_' + action, { occasion })
	}
	return (
		<View className="family-prompt">
			<View className="family-prompt-main" onClick={() => {
				quiet('open')
				void Taro.navigateTo({ url: '/pages/family/index' })
			}}>
				<Image className="family-prompt-icon" src={familyIcon} />
				<View className="family-prompt-copy">
					<Text>{copy[occasion]}</Text>
					<Text className="family-prompt-link">查看共享范围并邀请 ›</Text>
				</View>
			</View>
			<View className="family-prompt-close" aria-label="七天内不再提示" onClick={() => quiet('dismiss')}>×</View>
		</View>
	)
}
