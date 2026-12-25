import { usePageSharing } from '../../../utils/usePageSharing'
import { Picker, Text, View } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useState } from 'react'
import exportIcon from '../../../assets/icons/export-table.svg'
import { useAuthStore } from '../../../stores/authStore'
import { useBabyStore } from '../../../stores/babyStore'
import { useSeniorMode } from '../../../stores/settingsStore'
import { recordApi, trackEvent } from '../../../utils/request'
import {
	HelperButton,
	HelperHeader,
	HelperSegments,
	HelperState,
} from '../components/HelperUI'
import './index.scss'

const EXPORT_MAX_DAYS = 31
const QUICK_RANGES = [7, 14, 30].map((value) => ({
	value,
	label: `近 ${value} 天`,
}))

function localDateStr(date: Date) {
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
		2,
		'0',
	)}-${String(date.getDate()).padStart(2, '0')}`
}

function inclusiveDays(start: string, end: string) {
	const from = new Date(`${start}T12:00:00`).getTime()
	const to = new Date(`${end}T12:00:00`).getTime()
	return Math.round((to - from) / 86400000) + 1
}

function rangeForDays(days: number) {
	const end = new Date()
	const start = new Date()
	start.setDate(start.getDate() - (days - 1))
	return { startDate: localDateStr(start), endDate: localDateStr(end) }
}

export default function ExportRecordsPage() {
	const shareEnabled = usePageSharing()
	const seniorMode = useSeniorMode()
	const { isLoggedIn } = useAuthStore()
	const { currentBaby, fetchBabies } = useBabyStore()
	const [loading, setLoading] = useState(isLoggedIn)
	const [range, setRange] = useState(() => rangeForDays(EXPORT_MAX_DAYS))
	const [busy, setBusy] = useState(false)
	const days = inclusiveDays(range.startDate, range.endDate)
	const today = localDateStr(new Date())

	useDidShow(() => {
		if (!isLoggedIn) {
			setLoading(false)
			return
		}
		setLoading(true)
		void fetchBabies().finally(() => setLoading(false))
	})

	const exportExcel = async () => {
		if (!currentBaby || busy) return
		if (days < 1) {
			Taro.showToast({ title: '开始日期不能晚于结束日期', icon: 'none' })
			return
		}
		if (days > EXPORT_MAX_DAYS) {
			Taro.showToast({
				title: `最多导出 ${EXPORT_MAX_DAYS} 天`,
				icon: 'none',
			})
			return
		}
		setBusy(true)
		Taro.showLoading({ title: '正在导出…', mask: true })
		try {
			const response = await recordApi.exportExcel(currentBaby.id, range)
			const data = response.data
			if (!data?.content) {
				Taro.hideLoading()
				Taro.showToast({ title: '这段时间还没有记录', icon: 'none' })
				return
			}
			const filePath = `${Taro.env.USER_DATA_PATH}/${data.filename}`
			Taro.getFileSystemManager().writeFileSync(
				filePath,
				data.content,
				data.encoding || 'base64',
			)
			Taro.hideLoading()
			void trackEvent('record_export_excel', {
				total: data.total,
				truncated: data.truncated,
				days,
			})
			if (data.truncated) {
				Taro.showToast({
					title: '记录过多，已导出前 3000 条',
					icon: 'none',
					duration: 2500,
				})
			}
			await Taro.openDocument({
				filePath,
				fileType: 'xlsx',
				showMenu: shareEnabled,
				fail: () => {
					Taro.showModal({
						title: '已导出',
						content: shareEnabled ? `共 ${data.total} 条记录，文件已保存。当前微信版本无法直接预览，可点右上角「···」转发到微信后用 Excel 打开。` : `共 ${data.total} 条记录，文件已保存。`,
						showCancel: false,
					})
				},
			})
		} catch {
			Taro.hideLoading()
		} finally {
			setBusy(false)
		}
	}

	return (
		<View className={`care-tool${seniorMode ? ' senior-mode' : ''}`}>
			<HelperHeader
				icon={exportIcon}
				title="导出记录表格"
				detail="选择一个时间段，把宝宝记录导出为可直接用 Excel 打开的文件。"
			/>
			{!isLoggedIn ? (
				<HelperState
					title="登录后导出宝宝记录"
					action="去登录"
					onAction={() => Taro.navigateTo({ url: '/pages/login/index' })}
				/>
			) : loading ? (
				<HelperState title="正在读取宝宝信息…" />
			) : !currentBaby ? (
				<HelperState
					title="先添加宝宝档案"
					action="去添加"
					onAction={() => Taro.navigateTo({ url: '/pages/baby-edit/index' })}
				/>
			) : (
				<>
					<View className="care-tool__panel">
						<Text className="care-tool__label">{currentBaby.name}的记录</Text>
						<Text className="care-tool__muted data-tool__description">
							单次最多导出 {EXPORT_MAX_DAYS} 天、3000 条记录。
						</Text>
						<View className="data-tool__quick">
							<HelperSegments
								options={QUICK_RANGES}
								value={days}
								onChange={(value) => setRange(rangeForDays(Number(value)))}
							/>
						</View>
						<View className="data-tool__range">
							<Picker
								className="data-tool__field"
								mode="date"
								value={range.startDate}
								end={range.endDate}
								onChange={(event) =>
									setRange({ ...range, startDate: event.detail.value })
								}
							>
								<Text className="data-tool__field-label">开始日期</Text>
								<Text className="data-tool__date">{range.startDate}</Text>
							</Picker>
							<Text className="data-tool__separator">至</Text>
							<Picker
								className="data-tool__field"
								mode="date"
								value={range.endDate}
								start={range.startDate}
								end={today}
								onChange={(event) =>
									setRange({ ...range, endDate: event.detail.value })
								}
							>
								<Text className="data-tool__field-label">结束日期</Text>
								<Text className="data-tool__date">{range.endDate}</Text>
							</Picker>
						</View>
						<Text
							className={`data-tool__days${
								days > EXPORT_MAX_DAYS || days < 1 ? ' is-over' : ''
							}`}
						>
							{days < 1
								? '开始日期不能晚于结束日期'
								: `共 ${days} 天${days > EXPORT_MAX_DAYS ? '，超过上限' : ''}`}
						</Text>
					</View>
					<Text className="care-tool__caption data-tool__note">
						{shareEnabled ? '导出文件仅保存到当前设备，可直接打开或转发。' : '导出文件仅保存到当前设备。'}
					</Text>
					<View className="data-tool__action">
						<HelperButton
							disabled={busy || days < 1 || days > EXPORT_MAX_DAYS}
							onClick={() => void exportExcel()}
						>
							{busy ? '正在导出…' : '导出 Excel'}
						</HelperButton>
					</View>
				</>
			)}
		</View>
	)
}
