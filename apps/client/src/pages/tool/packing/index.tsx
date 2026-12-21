import { View, Text, Input } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useState } from 'react'
import { useSeniorMode } from '../../../stores/settingsStore'
import icon from '../../../assets/tool-icons/tool-packing.svg'
import {
	HelperButton,
	HelperCheckRow,
	HelperHeader,
	HelperProgress,
	HelperSegments,
} from '../components/HelperUI'

type Item = { name: string; checked: boolean }
const templates: Record<string, string[]> = {
	去医院: [
		'身份证件和医保卡',
		'儿保本或就诊资料',
		'纸尿裤',
		'湿巾和纸巾',
		'替换衣物',
		'喂养用品',
	],
	打疫苗: ['接种证', '身份证件', '纸尿裤', '湿巾和纸巾', '喂养用品'],
	短途出门: ['纸尿裤', '湿巾和纸巾', '替换衣物', '喂养用品', '垃圾袋'],
	外出过夜: [
		'纸尿裤',
		'湿巾和纸巾',
		'替换衣物',
		'喂养用品',
		'睡眠用品',
		'洗护用品',
		'证件',
	],
}
const key = (name: string) => `packing:v1:${name}`
function read(name: string): Item[] {
	const saved = Taro.getStorageSync(key(name))
	return Array.isArray(saved)
		? saved
				.filter((item) => item && typeof item.name === 'string')
				.map((item) => ({ name: item.name, checked: !!item.checked }))
		: templates[name].map((item) => ({ name: item, checked: false }))
}
export default function PackingPage() {
	const seniorMode = useSeniorMode()
	const [scene, setScene] = useState('去医院')
	const [items, setItems] = useState<Item[]>(() => read('去医院'))
	const [input, setInput] = useState('')
	const update = (next: Item[]) => {
		setItems(next)
		Taro.setStorageSync(key(scene), next)
	}
	const add = () => {
		const name = input.trim()
		if (!name) return
		if (items.length >= 60) {
			Taro.showToast({ title: '最多添加 60 项', icon: 'none' })
			return
		}
		if (items.some((item) => item.name === name)) {
			Taro.showToast({ title: '已经在清单里了', icon: 'none' })
			return
		}
		update([...items, { name, checked: false }])
		setInput('')
	}
	const checked = items.filter((item) => item.checked).length
	const selectScene = (next: string) => {
		if (next === scene) return
		setScene(next)
		setItems(read(next))
		setInput('')
	}
	const reset = () =>
		Taro.showModal({
			title: '恢复默认清单？',
			content: '当前场景自定义的物品和勾选会被替换。',
			success: (result) => {
				if (result.confirm)
					update(templates[scene].map((name) => ({ name, checked: false })))
			},
		})

	return (
		<View
			className={`care-tool care-tool--packing${
				seniorMode ? ' senior-mode' : ''
			}`}
		>
			<HelperHeader
				icon={icon}
				title="按场景收拾行李"
				detail="各场景可以单独增删物品，清单保存在此设备。"
			/>
			<HelperSegments
				value={scene}
				onChange={selectScene}
				options={Object.keys(templates).map((value) => ({
					value,
					label: value,
				}))}
			/>
			<View className="care-tool__panel">
				<View className="care-tool__panel-head">
					<Text className="care-tool__label">{scene}</Text>
					<Text className="care-tool__muted">
						已准备 {checked} / {items.length} 项
					</Text>
				</View>
				<HelperProgress checked={checked} total={items.length} />
				<View className="care-tool__list">
					{items.length === 0 && (
						<Text className="care-tool__muted">
							清单是空的，可以先添加一项。
						</Text>
					)}
					{items.map((item, index) => (
						<HelperCheckRow
							key={item.name}
							title={item.name}
							checked={item.checked}
							onToggle={() =>
								update(
									items.map((entry, i) =>
										i === index ? { ...entry, checked: !entry.checked } : entry,
									),
								)
							}
							onRemove={() => update(items.filter((_, i) => i !== index))}
						/>
					))}
				</View>
				<View className="care-tool__add-row">
					<Input
						className="care-tool__input"
						maxlength={30}
						value={input}
						onInput={(event) => setInput(event.detail.value)}
						placeholder="添加物品"
						confirmType="done"
						onConfirm={add}
					/>
					<HelperButton
						variant="secondary"
						onClick={add}
						disabled={!input.trim()}
					>
						添加
					</HelperButton>
				</View>
			</View>
			<View className="care-tool__actions">
				<HelperButton
					variant="secondary"
					onClick={() =>
						update(items.map((item) => ({ ...item, checked: false })))
					}
					disabled={!checked}
				>
					清除勾选
				</HelperButton>
				<HelperButton variant="quiet" onClick={reset}>
					恢复默认清单
				</HelperButton>
			</View>
		</View>
	)
}
