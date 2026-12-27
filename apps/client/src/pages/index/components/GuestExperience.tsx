import { Image, Picker, Text, View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useRef, useState } from 'react'
import { Baby, useBabyStore } from '../../../stores/babyStore'
import { formatDate, formatDurationLong, formatHM } from '../../../utils/date'
import { guestEvent, GuestRecord, newGuestId, writeGuest } from '../../../utils/guestRecord'
import { recordApi } from '../../../utils/request'
import feeding from '../../../assets/ui-icons/grid/icon-feeding.svg'
import diaper from '../../../assets/ui-icons/grid/icon-diaper.svg'
import sleep from '../../../assets/ui-icons/grid/icon-sleep.svg'
import age from '../../../assets/tool-icons/tool-age.svg'
import vaccine from '../../../assets/tool-icons/tool-vaccine-table.svg'
import milk from '../../../assets/tool-icons/tool-milk.svg'

const methods = { breast: '母乳', formula: '奶粉', mixed: '混合' }
const statuses = { wet: '尿了', dirty: '拉了', both: '都有' }
const titles = { feeding: '记一次喂奶', diaper: '换尿布', sleep: '睡着了', wake: '睡醒了' }
const tools = [
	['age-calc', '月龄计算', age],
	['vaccine-table', '疫苗表', vaccine],
	['milk-calc', '奶量估算', milk],
]
const login = () => Taro.navigateTo({ url: '/pages/login/index' })
const toast = (title: string) => Taro.showToast({ title, icon: 'none' })
const babyLabel = (baby: Baby) => [baby.name, baby.birthday.slice(0, 10), baby.id.slice(0, 8)].join(' · ')

function summary(record: GuestRecord, now: number) {
	const minutes = Math.floor((now - Date.parse(record.startTime)) / 60000)
	const elapsed = minutes < 1 ? '不到 1 分钟' : formatDurationLong(minutes)
	switch (record.type) {
		case 'feeding': return [`距上次喂奶 ${elapsed}`, methods[record.feedingMethod]]
		case 'diaper': return [`距上次换尿布 ${elapsed}`, statuses[record.diaperStatus]]
		case 'sleep': return record.endTime
			? [`睡了 ${formatDurationLong(record.duration!)}`, `至 ${formatDate(record.endTime)} ${formatHM(record.endTime)}`]
			: [`已入睡 ${elapsed}`, '计时中']
	}
}

interface Props {
	record: GuestRecord | null
	loggedIn: boolean
	ready: boolean
	now: number
	onImported: (baby: Baby) => void
	onChange: (value: GuestRecord | null) => void
}

export default function GuestExperience({ record, loggedIn, ready, now, onChange, onImported }: Props) {
	const { babies } = useBabyStore()
	const [form, setForm] = useState<keyof typeof titles | null>(null)
	const [date, setDate] = useState('')
	const [time, setTime] = useState('')
	const [choice, setChoice] = useState('')
	const [choosing, setChoosing] = useState(false)
	const [busy, setBusy] = useState(false)
	const lock = useRef(false)
	const writable = babies.filter(baby => baby.canWrite !== false)
	const options: Record<string, string> = form === 'feeding' ? methods : form === 'diaper' ? statuses : {}
	const sleeping = record?.type === 'sleep' && !record.endTime

	function open(type: keyof typeof titles) {
		const current = new Date()
		setDate(formatDate(current))
		setTime(formatHM(current))
		setChoice('')
		setForm(type)
	}

	function save() {
		if (!form || lock.current) return
		const [year, month, day] = date.split('-').map(Number)
		const [hour, minute] = time.split(':').map(Number)
		const start = new Date(year, month - 1, day, hour, minute)
		if (!Number.isFinite(start.getTime()) || start.getTime() > Date.now()) return toast('请选择当前或更早的时间')
		const base = { id: newGuestId(), startTime: start.toISOString() }
		let next: GuestRecord
		switch (form) {
			case 'wake': {
				if (!record || record.type !== 'sleep') return
				const duration = Math.round((start.getTime() - Date.parse(record.startTime)) / 60000)
				if (duration < 1 || duration > 1440) return toast('睡眠时长须在 1 分钟到 24 小时之间')
				next = { ...record, endTime: base.startTime, duration }
				break
			}
			case 'sleep': next = { ...base, type: form }; break
			case 'feeding':
				if (!choice) return toast('请选择喂养方式')
				next = { ...base, type: form, feedingMethod: choice as keyof typeof methods }
				break
			case 'diaper':
				if (!choice) return toast('请选择尿布状态')
				next = { ...base, type: form, diaperStatus: choice as keyof typeof statuses }
				break
		}
		try {
			writeGuest(record, next)
			onChange(next)
			setForm(null)
			guestEvent('saved')
			toast('已保存在本机')
		} catch {
			toast('未保存，请检查本机存储后重试')
		}
	}

	async function discard() {
		if (!record || lock.current) return
		const result = await Taro.showModal({ title: '删除本机记录？', content: '删除后无法恢复，已导入的记录不受影响。', confirmText: '删除' })
		if (!result.confirm || lock.current) return
		try {
			writeGuest(record, null)
			setChoosing(false)
			onChange(null)
		} catch {
			toast('删除失败，请重试')
		}
	}

	const [headline, detail] = record ? summary(record, now) : ['', '']
	const description = record ? `${formatDate(record.startTime)} ${formatHM(record.startTime)} · ${detail}` : ''

	async function importTo(baby: Baby) {
		if (!record || lock.current || sleeping) return
		lock.current = true
		try {
			const result = await Taro.showModal({
				title: '确认归入这个宝宝？',
				content: `${babyLabel(baby)}\n${titles[record.type]} · ${description}\n导入后家庭成员可见，本机副本将清除。`,
				confirmText: '确认导入',
			})
			if (!result.confirm) return
			setBusy(true)
			const { id, ...fields } = record
			const { data } = await recordApi.importGuest(id, { ...fields, babyId: baby.id })
			if (data?.id !== id || data.babyId !== baby.id) throw new Error('导入结果异常')
			guestEvent('import')
			onImported(baby)
			try {
				writeGuest(record, null)
				onChange(null)
				toast('已导入宝宝档案')
			} catch {
				toast('已导入，请手动删除本机副本')
			}
		} catch (error) {
			toast(error instanceof Error && error.message.includes('已归档')
				? error.message : '导入未确认，本机记录已保留')
		} finally {
			lock.current = false
			setBusy(false)
		}
	}

	return (
		<View className="guest">
			<View className="first-record-guide">
				{form ? (
					<View>
						<View className="frg-head">
							<Text className="frg-title">{titles[form]}</Text>
							<View className="frg-close" onClick={() => setForm(null)}>取消</View>
						</View>
						<Text className="frg-desc">{form === 'wake' ? '醒来时间' : form === 'sleep' ? '入睡时间' : '记录时间'}</Text>
						<View className="frg-choices">
							<Picker mode="date" value={date} end={formatDate(new Date())} onChange={e => setDate(e.detail.value)}>
								<View className="guest-field guest-picker-field"><Text>{date}</Text><View className="guest-picker-arrow" /></View>
							</Picker>
							<Picker mode="time" value={time} onChange={e => setTime(e.detail.value)}>
								<View className="guest-field guest-picker-field"><Text>{time}</Text><View className="guest-picker-arrow" /></View>
							</Picker>
						</View>
						{Object.keys(options).length > 0 && (
							<View>
								<Text className="frg-desc">{form === 'feeding' ? '喂养方式' : '尿布状态'}</Text>
								<View className="frg-choices">
									{Object.entries(options).map(([key, label]) => (
										<View key={key} className={'frg-choice guest-option' + (choice === key ? ' selected' : '')} onClick={() => setChoice(key)}>{label}</View>
									))}
								</View>
							</View>
						)}
						<View className="frg-primary" onClick={save}>保存到本机</View>
					</View>
				) : record ? (
					<View>
						<Text className="guest-tag">{loggedIn ? '本机记录 · 待导入' : '已保存在本机'}</Text>
						<Text className="frg-title">{headline}</Text>
						<Text className="frg-desc">{description}</Text>
						{sleeping && <View className="frg-primary" onClick={() => open('wake')}>睡醒了，记录结束时间</View>}
						{!loggedIn && <View className={sleeping ? 'frg-more' : 'frg-primary'} onClick={login}>微信登录，保存到宝宝档案</View>}
						{loggedIn && !sleeping && ready && (
							!writable.length ? <Text className="frg-desc">请先创建宝宝档案或获取记录权限。</Text>
							: busy ? <Text className="frg-desc">正在导入…</Text>
							: choosing ? <View>
								{writable.map(baby => (
									<View key={baby.id} className="guest-field" onClick={() => importTo(baby)}>{babyLabel(baby)} ›</View>
								))}
								<View className="frg-more" onClick={() => setChoosing(false)}>稍后导入</View>
							</View>
							: <View className="frg-primary" onClick={() => setChoosing(true)}>选择宝宝并导入</View>
						)}
						{!busy && <View className="frg-close" onClick={discard}>删除本机记录</View>}
					</View>
				) : (
					<View>
						<Text className="frg-title">今天，轻松带娃</Text>
						<Text className="frg-desc">记住宝宝每一次吃、睡、拉</Text>
						<View className="frg-primary" onClick={() => open('feeding')}>
							<Image className="frg-icon" src={feeding} />
							<Text className="frg-primary-text">刚刚喂过奶</Text>
							<Text className="frg-primary-arrow">›</Text>
						</View>
						<View className="frg-choices">
							<View className="frg-choice" onClick={() => open('sleep')}><Image className="frg-icon" src={sleep} />睡着了</View>
							<View className="frg-choice" onClick={() => open('diaper')}><Image className="frg-icon" src={diaper} />换尿布</View>
						</View>
						<Text className="guest-tag">无需登录，立即体验</Text>
					</View>
				)}
				<Text className="frg-desc">游客记录仅在本机保留一条，清理缓存或换设备可能丢失。登录后确认宝宝才会上传。{sleeping ? '请先结束睡眠再导入。' : ''}</Text>
			</View>
			{!loggedIn && !form && (
				<View>
					<View className="first-record-guide">
						<Text className="guest-tools">实用工具</Text>
						<View className="frg-choices">
							{tools.map(([path, label, icon]) => (
								<View key={path} className="frg-choice" onClick={() => Taro.navigateTo({ url: '/pages/tool/' + path + '/index' })}>
									<Image className="frg-icon" src={icon} />{label}
								</View>
							))}
						</View>
					</View>
					{!record && <View className="frg-more" onClick={login}>已有账号？微信登录 ›</View>}
				</View>
			)}
		</View>
	)
}
