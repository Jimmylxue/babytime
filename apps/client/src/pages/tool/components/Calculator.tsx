import { Input, Picker, Text, View } from '@tarojs/components'
import { formatHM } from '../../../utils/date'
import { amount } from '../quantities'
import './calculator.scss'

export function Result({ label, value, detail }: { label: string; value?: string; detail: string }) {
	return (
		<View className="calc-result">
			<Text className="care-tool__label">{label}</Text>
			{value && <Text className="calc-result__value">{value}</Text>}
			<Text className="care-tool__muted">{detail}</Text>
		</View>
	)
}

interface FieldProps {
	label: string
	value: string
	onChange: (value: string) => void
}

export function NumberField({ label, unit, value, example, onChange, integer, allowZero }: FieldProps & {
	unit: string
	example: string
	integer?: boolean
	allowZero?: boolean
}) {
	const valid = amount(value, integer, allowZero) !== null
	return (
		<View className="care-tool__field">
			<View className="calc-field">
				<Text className="care-tool__field-label">{label}</Text>
				<Input
					className="care-tool__input"
					type={integer ? 'number' : 'digit'}
					value={value}
					maxlength={8}
					placeholder={`如 ${example}`}
					onInput={e => onChange(e.detail.value)}
				/>
				<Text className="calc-unit">{unit}</Text>
			</View>
			{!!value && !valid && (
				<Text className="calc-error">
					{integer ? '请输入正整数' : `请输入${allowZero ? '非负数' : '正数'}，最多两位小数`}
				</Text>
			)}
		</View>
	)
}

export function TimeField({ label, value, onChange }: FieldProps) {
	return (
		<Picker className="calc-time" mode="time" value={value || formatHM(new Date())} onChange={e => onChange(e.detail.value)}>
			<View className="calc-time__inner">
				<Text className="care-tool__muted">{label}</Text>
				<Text className="calc-time__value">{value || '请选择'} ▾</Text>
			</View>
		</Picker>
	)
}
