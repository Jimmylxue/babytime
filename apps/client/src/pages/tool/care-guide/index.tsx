import { View, Text, Textarea } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useState } from 'react'
import { useAuthStore } from '../../../stores/authStore'
import { useBabyStore } from '../../../stores/babyStore'
import { useSeniorMode } from '../../../stores/settingsStore'
import { formatDate, formatHM } from '../../../utils/date'
import { request } from '../../../utils/request'
import { getSystemConfig } from '../../../utils/systemConfig'
import PageLoading from '../../../components/PageLoading'
import icon from '../../../assets/tool-icons/tool-care-guide.svg'
import { HelperButton, HelperHeader, HelperState } from '../components/HelperUI'

type Guide = {
	content: string
	version: number
	updatedAt: string | null
	canWrite: boolean
}
export default function CareGuidePage() {
	const seniorMode = useSeniorMode()
	const { isLoggedIn } = useAuthStore()
	const { currentBaby, fetchBabies } = useBabyStore()
	const [guide, setGuide] = useState<Guide | null>(null)
	const [content, setContent] = useState('')
	const [loading, setLoading] = useState(isLoggedIn)
	const [saving, setSaving] = useState(false)
	const [failed, setFailed] = useState(false)
	const [editing, setEditing] = useState(false)
	// 一键提审模式：家庭成员共享的自由文本属于 UGC 面，配置确认前不渲染页面内容
	const [allowed, setAllowed] = useState(false)
	const load = async () => {
		if (!isLoggedIn) return
		setLoading(true)
		setFailed(false)
		try {
			await fetchBabies()
			const baby = useBabyStore.getState().currentBaby
			if (baby) {
				const response = await request<Guide>({
					url: `/baby/${baby.id}/care-guide`,
				})
				setGuide(response.data)
				setContent(response.data.content)
				setEditing(false)
			}
		} catch {
			setFailed(true)
		} finally {
			setLoading(false)
		}
	}
	useDidShow(() => {
		void checkAccessThenLoad()
	})
	const checkAccessThenLoad = async () => {
		const config = await getSystemConfig(true)
		if (config.reviewMode) {
			Taro.switchTab({ url: '/pages/index/index' })
			return
		}
		setAllowed(true)
		void Taro.setNavigationBarTitle({ title: '照护说明' })
		void load()
	}
	const save = async () => {
		if (!currentBaby || !guide || saving) return
		setSaving(true)
		try {
			const response = await request<Guide>({
				url: `/baby/${currentBaby.id}/care-guide`,
				method: 'PUT',
				data: { content, version: guide.version },
			})
			setGuide(response.data)
			setContent(response.data.content)
			setEditing(false)
			Taro.showToast({ title: '已保存', icon: 'success' })
		} catch {
			/* 保留当前输入，冲突时可复制后重新加载 */
		} finally {
			setSaving(false)
		}
	}
	const cancel = () => {
		if (!guide) return
		setContent(guide.content)
		setEditing(false)
	}
	const reload = () =>
		Taro.showModal({
			title: '重新加载说明？',
			content: '未保存的修改会丢失。可以先复制当前输入。',
			success: (result) => {
				if (result.confirm) void load()
			},
		})

	if (!allowed) {
		return <PageLoading />
	}

	return (
		<View
			className={`care-tool care-tool--guide${
				seniorMode ? ' senior-mode' : ''
			}`}
		>
			<HelperHeader
				icon={icon}
				title="宝宝的照护习惯"
				detail="喂养、哄睡和注意事项，家庭成员都能查看。"
			/>
			{!isLoggedIn ? (
				<HelperState
					title="登录后使用"
					action="去登录"
					onAction={() => Taro.navigateTo({ url: '/pages/login/index' })}
				/>
			) : loading ? (
				<HelperState title="正在读取照护说明…" />
			) : failed ? (
				<HelperState
					title="加载失败"
					action="重新加载"
					onAction={() => void load()}
				/>
			) : !currentBaby ? (
				<HelperState
					title="先添加宝宝档案"
					action="去添加"
					onAction={() => Taro.navigateTo({ url: '/pages/baby-edit/index' })}
				/>
			) : (
				guide && (
					<>
						<View className="care-tool__panel">
							<View className="care-tool__panel-head">
								<Text className="care-tool__label">
									{currentBaby.name}的照护说明
								</Text>
								{!editing && guide.canWrite && (
									<HelperButton
										variant="secondary"
										onClick={() => setEditing(true)}
									>
										{guide.content ? '编辑说明' : '填写说明'}
									</HelperButton>
								)}
							</View>
							{guide.updatedAt && (
								<Text className="care-tool__muted">
									更新于 {formatDate(guide.updatedAt)}{' '}
									{formatHM(guide.updatedAt)}
								</Text>
							)}
							{editing ? (
								<Textarea
									className="care-tool__textarea care-tool__textarea--guide"
									maxlength={4000}
									value={content}
									disabled={saving}
									onInput={(event) => setContent(event.detail.value)}
									placeholder="可写下喂养和哄睡习惯、已知过敏情况、用品位置或紧急联系人。"
								/>
							) : (
								<Text className="care-tool__body">
									{guide.content || '还没有照护说明。'}
								</Text>
							)}
						</View>
						{editing && guide.canWrite && (
							<>
								<View className="care-tool__actions">
									<HelperButton disabled={saving} onClick={() => void save()}>
										{saving ? '保存中…' : '保存说明'}
									</HelperButton>
									<HelperButton
										disabled={saving}
										variant="secondary"
										onClick={cancel}
									>
										取消
									</HelperButton>
								</View>
								<View className="care-tool__actions">
									<HelperButton
										disabled={saving || !content}
										variant="quiet"
										onClick={() =>
											void Taro.setClipboardData({ data: content })
										}
									>
										复制当前输入
									</HelperButton>
									<HelperButton
										disabled={saving}
										variant="quiet"
										onClick={reload}
									>
										读取最新版本
									</HelperButton>
								</View>
							</>
						)}
						<Text className="care-tool__caption">
							{guide.canWrite
								? '照护说明由家人填写，用药等重要事项请当面核对。'
								: '你是只读成员。用药等重要事项请与家人核对。'}
						</Text>
					</>
				)
			)}
		</View>
	)
}
