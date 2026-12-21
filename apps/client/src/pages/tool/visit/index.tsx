import { Button, Text, Textarea, View } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useState } from 'react'
import visitIcon from '../../../assets/tool-icons/tool-visit.svg'
import { useAuthStore } from '../../../stores/authStore'
import { useBabyStore } from '../../../stores/babyStore'
import { useSeniorMode } from '../../../stores/settingsStore'
import { calculateAge, formatDate, formatHM } from '../../../utils/date'
import { request } from '../../../utils/request'
import {
	HelperButton,
	HelperHeader,
	HelperSegments,
	HelperState,
} from '../components/HelperUI'

type VisitRecord = {
	id: string
	type: string
	startTime: string
	temperature: number | null
	medicineName: string | null
	medicineDose: string | null
	diaperStatus: string | null
	note: string | null
}

type VisitData = {
	start: string
	end: string
	records: VisitRecord[]
	truncated: boolean
	height: { startTime: string; height: number } | null
	weight: { startTime: string; weight: number } | null
}

type DetailRow = { key: string; text: string }
const periods = [3, 7, 14].map((value) => ({ value, label: `近 ${value} 天` }))
const noRecords = '这段时间没有记录'
const countHint = '数量仅代表已记录次数。'
const reportHint = '资料由家长记录整理，可能不完整，请与医生核对。'
const formatTime = (value: string) => `${formatDate(value)} ${formatHM(value)}`

function buildDetails(records: VisitRecord[]) {
	const temperatures: DetailRow[] = []
	const medicines: DetailRow[] = []
	const totals = { feeding: 0, sleep: 0, diaper: 0 }
	const daily = new Map<string, typeof totals & { stool: number }>()

	for (const record of records) {
		const note = record.note ? `（${record.note}）` : ''
		if (record.type === 'temperature') {
			const value =
				record.temperature == null ? '未填写体温' : `${record.temperature}℃`
			temperatures.push({
				key: record.id,
				text: `${formatTime(record.startTime)}  ${value}${note}`,
			})
		} else if (record.type === 'medicine') {
			const name = record.medicineName || '未填写药名'
			const dose = record.medicineDose || '未填写剂量'
			medicines.push({
				key: record.id,
				text: `${formatTime(record.startTime)}  ${name}，${dose}${note}`,
			})
		} else if (
			record.type === 'feeding' ||
			record.type === 'sleep' ||
			record.type === 'diaper'
		) {
			const date = formatDate(record.startTime)
			const day = daily.get(date) || {
				feeding: 0,
				sleep: 0,
				diaper: 0,
				stool: 0,
			}
			totals[record.type]++
			day[record.type]++
			if (
				record.type === 'diaper' &&
				(record.diaperStatus === 'dirty' || record.diaperStatus === 'both')
			)
				day.stool++
			daily.set(date, day)
		}
	}

	const dailyRows = Array.from(daily.entries())
		.sort(([a], [b]) => b.localeCompare(a))
		.map(([date, day]) => ({
			key: date,
			text: `${date} · 喂养 ${day.feeding} 条、睡眠 ${day.sleep} 条、尿布 ${day.diaper} 条（便便 ${day.stool} 条）`,
		}))

	return {
		totals: `喂养 ${totals.feeding} 条 · 睡眠 ${totals.sleep} 条 · 尿布 ${totals.diaper} 条`,
		temperatures,
		medicines,
		dailyRows,
	}
}

function VisitGroup({
	label,
	rows,
	unit = '条',
}: {
	label: string
	rows: DetailRow[]
	unit?: string
}) {
	const [expanded, setExpanded] = useState(false)
	return (
		<View className="care-tool__group">
			<Button
				className="care-tool__disclosure"
				hoverClass="care-tool__pressed"
				onClick={() => setExpanded(!expanded)}
				disabled={!rows.length}
			>
				<Text>{label}</Text>
				<Text className="care-tool__muted">
					{rows.length
						? `${rows.length} ${unit} · ${expanded ? '收起' : '展开'}`
						: '无记录'}
				</Text>
			</Button>
			{expanded &&
				rows.map((row) => (
					<Text key={row.key} className="care-tool__body care-tool__record">
						{row.text}
					</Text>
				))}
		</View>
	)
}

export default function VisitPage() {
	const seniorMode = useSeniorMode()
	const { isLoggedIn } = useAuthStore()
	const { currentBaby, fetchBabies } = useBabyStore()
	const [days, setDays] = useState(7)
	const [data, setData] = useState<VisitData | null>(null)
	const [loading, setLoading] = useState(isLoggedIn)
	const [error, setError] = useState(false)
	const [symptoms, setSymptoms] = useState('')
	const [questions, setQuestions] = useState('')

	const load = async (period: number) => {
		if (!isLoggedIn) return
		setLoading(true)
		setError(false)
		setData(null)
		try {
			await fetchBabies()
			const baby = useBabyStore.getState().currentBaby
			if (baby) {
				const response = await request<VisitData>({
					url: `/record/visit-summary/${baby.id}?days=${period}`,
				})
				setData(response.data)
			}
		} catch {
			setError(true)
		} finally {
			setLoading(false)
		}
	}
	useDidShow(() => {
		void load(days)
	})

	const renderReport = (
		report: VisitData,
		baby: NonNullable<typeof currentBaby>,
	) => {
		const details = buildDetails(report.records)
		const age = calculateAge(baby.birthday)
		const ageText = `${age.months} 个月 ${age.days} 天`
		const range = `${formatTime(report.start)} 至 ${formatTime(report.end)}`
		const measurements = [
			report.height && {
				label: '最近身高',
				value: `${report.height.height} cm`,
				date: report.height.startTime,
			},
			report.weight && {
				label: '最近体重',
				value: `${report.weight.weight} kg`,
				date: report.weight.startTime,
			},
		].flatMap((item) => (item ? [item] : []))
		const truncated = '记录超过上限，仅包含最近 1000 条。'

		const copyReport = () => {
			const lines = [`宝宝：${baby.name}（${ageText}）`, `记录范围：${range}`]
			if (report.truncated) lines.push(truncated)
			for (const item of measurements)
				lines.push(`${item.label}：${item.value}（${formatTime(item.date)}）`)
			lines.push(
				'',
				'【体温记录】',
				...(details.temperatures.length
					? details.temperatures.map((row) => row.text)
					: [noRecords]),
			)
			lines.push(
				'',
				'【用药记录】',
				...(details.medicines.length
					? details.medicines.map((row) => row.text)
					: [noRecords]),
			)
			lines.push(
				'',
				'【日常记录】',
				details.totals,
				countHint,
				...details.dailyRows.map((row) => row.text),
			)
			if (symptoms.trim()) lines.push('', '【家长补充】', symptoms.trim())
			if (questions.trim()) lines.push('', '【想问医生】', questions.trim())
			lines.push('', reportHint)
			void Taro.setClipboardData({ data: lines.join('\n') })
		}

		return (
			<>
				<View className="care-tool__panel">
					<View className="care-tool__panel-head">
						<Text className="care-tool__label">
							{baby.name} · {ageText}
						</Text>
						<HelperButton variant="secondary" onClick={copyReport}>
							复制资料
						</HelperButton>
					</View>
					<Text className="care-tool__muted">记录范围 {range}</Text>
					{report.truncated && (
						<Text className="care-tool__muted">{truncated}</Text>
					)}
					{measurements.length > 0 && (
						<View className="care-tool__measurements">
							{measurements.map((item) => (
								<View className="care-tool__metric" key={item.label}>
									<Text className="care-tool__muted">{item.label}</Text>
									<Text className="care-tool__metric-value">{item.value}</Text>
									<Text className="care-tool__muted">
										{formatTime(item.date)}
									</Text>
								</View>
							))}
						</View>
					)}
				</View>
				<View className="care-tool__panel">
					<VisitGroup label="体温记录" rows={details.temperatures} />
					<VisitGroup label="用药记录" rows={details.medicines} />
					<VisitGroup
						label="每日喂养、睡眠与尿布"
						unit="天"
						rows={details.dailyRows}
					/>
					<Text className="care-tool__muted">{details.totals}</Text>
					<Text className="care-tool__muted">{countHint}</Text>
				</View>
				<View className="care-tool__panel">
					<View className="care-tool__field">
						<Text className="care-tool__field-label">家长补充</Text>
						<Textarea
							className="care-tool__textarea"
							maxlength={1000}
							value={symptoms}
							onInput={(e) => setSymptoms(e.detail.value)}
							placeholder="例如症状、开始时间"
						/>
					</View>
					<View className="care-tool__field">
						<Text className="care-tool__field-label">想问医生</Text>
						<Textarea
							className="care-tool__textarea"
							maxlength={1000}
							value={questions}
							onInput={(e) => setQuestions(e.detail.value)}
							placeholder="把想问的问题记下来"
						/>
					</View>
					<Text className="care-tool__muted care-tool__field-note">
						补充内容仅留在当前页面，也会一并复制。
					</Text>
					<HelperButton onClick={copyReport}>复制给医生看</HelperButton>
				</View>
				<Text className="care-tool__caption">{reportHint}</Text>
			</>
		)
	}

	return (
		<View className={`care-tool${seniorMode ? ' senior-mode' : ''}`}>
			<HelperHeader
				icon={visitIcon}
				title="看诊资料"
				detail="整理宝宝记录，方便看诊时和医生沟通。"
			/>
			{!isLoggedIn ? (
				<HelperState
					title="登录后查看宝宝记录"
					action="去登录"
					onAction={() => Taro.navigateTo({ url: '/pages/login/index' })}
				/>
			) : error ? (
				<HelperState
					title="加载失败，请重试"
					action="重新加载"
					onAction={() => void load(days)}
				/>
			) : currentBaby || loading ? (
				<>
					<HelperSegments
						options={periods}
						value={days}
						disabled={loading}
						onChange={(period) => {
							if (period === days) return
							setDays(period)
							void load(period)
						}}
					/>
					{loading && <HelperState title="正在整理记录…" />}
					{!loading && data && currentBaby && renderReport(data, currentBaby)}
				</>
			) : (
				<HelperState
					title="先添加宝宝档案"
					action="去添加"
					onAction={() => Taro.navigateTo({ url: '/pages/baby-edit/index' })}
				/>
			)}
		</View>
	)
}
