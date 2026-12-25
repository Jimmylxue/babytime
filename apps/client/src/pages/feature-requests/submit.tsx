import { Input, Text, Textarea, View } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useState } from 'react'
import featureRequestIcon from '../../assets/tool-icons/tool-feature-request.svg'
import { useAuthStore } from '../../stores/authStore'
import { useSeniorMode } from '../../stores/settingsStore'
import { FeatureRequestCategory, featureRequestApi } from '../../utils/request'
import { getSystemConfig } from '../../utils/systemConfig'
import {
	HelperButton,
	HelperHeader,
	HelperSegments,
	HelperState,
} from '../tool/components/HelperUI'
import './index.scss'

const CATEGORY_OPTIONS: { value: FeatureRequestCategory; label: string }[] = [
	{ value: 'idea', label: '新功能' },
	{ value: 'improvement', label: '体验优化' },
	{ value: 'problem', label: '问题反馈' },
]

export default function SubmitFeatureRequestPage() {
	const seniorMode = useSeniorMode()
	const { isLoggedIn } = useAuthStore()
	const [ready, setReady] = useState(false)
	const [enabled, setEnabled] = useState(false)
	const [category, setCategory] = useState<FeatureRequestCategory>('idea')
	const [title, setTitle] = useState('')
	const [content, setContent] = useState('')
	const [submitting, setSubmitting] = useState(false)

	useDidShow(() => {
		setReady(false)
		void getSystemConfig(true).then((config) => {
			Taro.setNavigationBarTitle({
				title: config.featureRequestEnabled ? '提交需求' : '育娃手记',
			})
			setEnabled(config.featureRequestEnabled)
			if (config.reviewMode) {
				void Taro.switchTab({ url: '/pages/index/index' })
				return
			}
			setReady(true)
		})
	})

	const submit = async () => {
		const cleanTitle = title.trim()
		const cleanContent = content.trim()
		if (cleanTitle.length < 4) {
			Taro.showToast({ title: '标题至少写 4 个字', icon: 'none' })
			return
		}
		if (cleanContent.length < 10) {
			Taro.showToast({ title: '请至少用 10 个字说明想法', icon: 'none' })
			return
		}
		if (submitting) return
		setSubmitting(true)
		try {
			const response = await featureRequestApi.create({
				category,
				title: cleanTitle,
				content: cleanContent,
			})
			Taro.showToast({ title: '已提交', icon: 'success' })
			setTimeout(() => {
				Taro.redirectTo({
					url: `/pages/feature-requests/detail?id=${response.data.id}`,
				})
			}, 500)
		} catch {
			setSubmitting(false)
		}
	}

	return (
		<View
			className={`care-tool care-tool--requests feature-board${
				seniorMode ? ' senior-mode' : ''
			}`}
		>
			{ready && enabled && (
				<HelperHeader
					icon={featureRequestIcon}
					title="提交一个需求"
					detail="说清楚遇到的问题和希望的变化，更容易被大家理解和附议。"
				/>
			)}
			{!ready ? (
				<HelperState title="正在准备表单…" />
			) : !enabled ? (
				<HelperState title="需求征集暂未开放" />
			) : !isLoggedIn ? (
				<HelperState
					title="登录后提交需求"
					action="去登录"
					onAction={() => {
						Taro.navigateTo({
							url: '/pages/login/index?redirect=feature-request-submit',
						})
					}}
				/>
			) : (
				<>
					<View className="feature-board__notice feature-board__notice--warn">
						<Text>
							提交后公开展示。请勿填写宝宝健康信息、联系方式或其他个人信息。
						</Text>
					</View>
					<View className="care-tool__panel">
						<View className="care-tool__field">
							<Text className="care-tool__field-label">需求类型</Text>
							<View className="feature-board__category-select">
								<HelperSegments
									options={CATEGORY_OPTIONS}
									value={category}
									onChange={(value) =>
										setCategory(value as FeatureRequestCategory)
									}
								/>
							</View>
						</View>
						<View className="care-tool__field">
							<View className="feature-board__field-head">
								<Text className="care-tool__field-label">标题</Text>
								<Text className="care-tool__muted">{title.length} / 60</Text>
							</View>
							<Input
								className="care-tool__input feature-board__input"
								maxlength={60}
								value={title}
								placeholder="一句话说清你的想法"
								onInput={(event) => setTitle(event.detail.value)}
							/>
						</View>
						<View className="care-tool__field">
							<View className="feature-board__field-head">
								<Text className="care-tool__field-label">具体说明</Text>
								<Text className="care-tool__muted">
									{content.length} / 1500
								</Text>
							</View>
							<Textarea
								className="care-tool__textarea feature-board__textarea"
								maxlength={1500}
								value={content}
								placeholder="遇到了什么情况？希望怎么改进？可以举一个使用时的例子。"
								onInput={(event) => setContent(event.detail.value)}
							/>
						</View>
					</View>
					<Text className="care-tool__caption">
						提交后进入「评估中」，所有访客都能看到标题、说明、昵称和头像。请不要包含宝宝的隐私信息。
					</Text>
					<View className="feature-board__submit">
						<HelperButton
							disabled={
								submitting ||
								title.trim().length < 4 ||
								content.trim().length < 10
							}
							onClick={() => void submit()}
						>
							{submitting ? '正在提交…' : '公开提交需求'}
						</HelperButton>
					</View>
				</>
			)}
		</View>
	)
}
