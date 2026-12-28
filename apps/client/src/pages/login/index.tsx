import { guestEvent } from '../../utils/guestRecord'
import { View, Text, Image } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import { useEffect, useRef, useState } from 'react'
import { useAuthStore } from '../../stores/authStore'
import { useBabyStore } from '../../stores/babyStore'
import { onboardingIntent, recordUrl } from '../../utils/onboarding'
import { resolveToolUrl } from '../../utils/toolEntry'
import { userApi, trackEvent } from '../../utils/request'
import { getAcquisitionSource } from '../../utils/attribution'
import { getSystemConfig } from '../../utils/systemConfig'
import { CDN_ASSETS } from '../../config/assets'
const appLogo = CDN_ASSETS.appLogo
import editIcon from '../../assets/icons/edit.svg'
import trendingUpIcon from '../../assets/icons/trending-up.svg'
import familyIcon from '../../assets/icons/family.svg'
import bellIcon from '../../assets/icons/bell.svg'
import messageCircleIcon from '../../assets/icons/message-circle.svg'
import { useSeniorMode } from '../../stores/settingsStore'
import './index.scss'

export default function LoginPage() {
	const seniorMode = useSeniorMode()
	const router = useRouter()
	const [loading, setLoading] = useState(false)
	const intent = onboardingIntent(router.params.intent, router.params.birthday)
	const [retry, setRetry] = useState(false)
	const busy = useRef(false)
	const [agreed, setAgreed] = useState(false)
	// 家庭邀请开放前，不露出「家庭共享」卖点
	const [familyAvailable, setFamilyAvailable] = useState(false)

	useEffect(() => {
		getSystemConfig().then(config => setFamilyAvailable(config.familyInviteEnabled))
	}, [])

	const continueLogin = async () => {
		const { redirect, invite, id } = router.params
		if (redirect === 'family-join' && invite) {
			return Taro.redirectTo({ url: `/pages/family-join/index?invite=${encodeURIComponent(invite)}` })
		}
		if (redirect === 'feature-request-submit') {
			return Taro.redirectTo({ url: '/pages/feature-requests/submit' })
		}
		if (redirect === 'feature-request-detail' && id) {
			return Taro.redirectTo({ url: `/pages/feature-requests/detail?id=${encodeURIComponent(id)}` })
		}

		const loaded = await useBabyStore.getState().fetchBabies()
		if (!loaded) {
			void trackEvent('onboarding_list_failed')
			setRetry(true)
			return
		}
		const { babies, currentBaby } = useBabyStore.getState()
		if (currentBaby && intent && (intent.birthday || intent.key === 'vaccine_timeline')) {
			const url = await resolveToolUrl(intent, true)
			if (url) return Taro.redirectTo({ url })
			return Taro.getCurrentPages().length > 1
				? Taro.navigateBack()
				: Taro.switchTab({ url: '/pages/index/index' })
		}
		if (!currentBaby) {
			void trackEvent('onboarding_start', { intent: intent?.key || 'none' })
			return Taro.redirectTo({ url: '/pages/baby-edit/index' + (intent?.query || '') })
		}
		// 多个宝宝时先回首页确认当前档案，避免把记录写给错误的宝宝。
		if (intent && currentBaby.canWrite !== false && babies.length === 1 && Taro.getCurrentPages().length > 1) {
			return Taro.redirectTo({ url: recordUrl(currentBaby.id, intent.key) })
		}
		return Taro.switchTab({ url: '/pages/index/index' })
	}

	const handleLogin = async () => {
		if (busy.current) return
		if (!agreed) {
			Taro.showToast({ title: '请先同意用户协议和隐私政策', icon: 'none' })
			return
		}
		busy.current = true
		setLoading(true)
		try {
			if (!retry || !useAuthStore.getState().isLoggedIn) {
				const { code } = await Taro.login()
				const { data } = await userApi.login(code, getAcquisitionSource())
				Taro.setStorageSync('token', data.token)
				Taro.setStorageSync('userInfo', data.user)
				useAuthStore.setState({ token: data.token, userInfo: data.user, isLoggedIn: true })
				guestEvent('login')
			}
			await continueLogin()
		} catch {
			if (useAuthStore.getState().isLoggedIn) {
				setRetry(true)
				void trackEvent('onboarding_route_failed')
			} else {
				Taro.showToast({ title: '登录失败，请重试', icon: 'none' })
			}
		} finally {
			busy.current = false
			setLoading(false)
		}
	}

	const navigateToAgreement = () => {
		Taro.navigateTo({ url: '/pages/agreement/index' })
	}

	const navigateToPrivacy = () => {
		Taro.navigateTo({ url: '/pages/privacy/index' })
	}

	return (
		<View className={`login-page${seniorMode ? ' senior-mode' : ''}`}>
			{/* 背景装饰 */}
			<View className="login-deco login-deco-a" />
			<View className="login-deco login-deco-b" />
			<View className="login-deco login-deco-c" />

			<View className="login-content">
				<View className="logo-section">
					<View className="logo-circle">
						<Image className="logo-icon-img" src={appLogo} />
					</View>
					<Text className="app-title">育娃手记</Text>
					<Text className="app-subtitle">{intent?.loginText || '记下上次喂奶时间，随时看间隔'}</Text>
				</View>

				<View className="features">
					<View className="feature-card">
						<View className="feature-icon-wrap fi-1">
							<Image className="feature-icon-img" src={editIcon} />
						</View>
						<Text className="feature-text">快速记录</Text>
						<Text className="feature-desc">吃睡玩一键记</Text>
					</View>
					<View className="feature-card">
						<View className="feature-icon-wrap fi-2">
							<Image className="feature-icon-img" src={trendingUpIcon} />
						</View>
						<Text className="feature-text">成长统计</Text>
						<Text className="feature-desc">趋势一目了然</Text>
					</View>
					<View className="feature-card">
						<View className="feature-icon-wrap fi-3">
							<Image className="feature-icon-img" src={!familyAvailable ? bellIcon : familyIcon} />
						</View>
						<Text className="feature-text">{!familyAvailable ? '疫苗提醒' : '家庭共享'}</Text>
						<Text className="feature-desc">{!familyAvailable ? '接种时间不错过' : '全家一起看娃'}</Text>
					</View>
				</View>

				{retry && <Text className="login-retry">加载失败，请重试。已登录的账号可直接继续。</Text>}
				<View
					className={`login-btn ${!agreed ? 'login-btn-disabled' : ''}`}
					onClick={handleLogin}
				>
					<Image className="login-btn-icon-img" src={messageCircleIcon} />
					<Text className="login-btn-text">
						{loading ? '正在加载…' : retry ? '重新加载' : '微信一键登录'}
					</Text>
				</View>

				<View className="agreement">
					<View
						className="agreement-checkbox"
						onClick={() => setAgreed(!agreed)}
					>
						<View className={`checkbox ${agreed ? 'checkbox-checked' : ''}`}>
							{agreed && <Text className="checkbox-icon">✓</Text>}
						</View>
						<Text className="agreement-text">我已阅读并同意</Text>
					</View>
					<Text className="agreement-link" onClick={navigateToAgreement}>
						《用户协议》
					</Text>
					<Text className="agreement-text">和</Text>
					<Text className="agreement-link" onClick={navigateToPrivacy}>
						《隐私政策》
					</Text>
				</View>
			</View>
		</View>
	)
}
