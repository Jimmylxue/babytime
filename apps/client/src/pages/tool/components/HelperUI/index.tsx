import { Button, Image, Text, View } from '@tarojs/components'
import type { ReactNode } from 'react'
import './index.scss'

export function HelperHeader({
	icon,
	title,
	detail,
}: {
	icon: string
	title: string
	detail: string
}) {
	return (
		<View className="care-tool__header">
			<View className="care-tool__icon-tile">
				<Image className="care-tool__icon" src={icon} mode="aspectFit" />
			</View>
			<View className="care-tool__header-copy">
				<Text className="care-tool__heading">{title}</Text>
				<Text className="care-tool__muted">{detail}</Text>
			</View>
		</View>
	)
}

export function HelperButton({
	children,
	onClick,
	variant = 'primary',
	disabled = false,
}: {
	children: ReactNode
	onClick: () => void
	variant?: 'primary' | 'secondary' | 'quiet'
	disabled?: boolean
}) {
	return (
		<Button
			className={`care-tool__button care-tool__button--${variant}`}
			hoverClass="care-tool__pressed"
			disabled={disabled}
			onClick={onClick}
		>
			{children}
		</Button>
	)
}

export function HelperState({
	title,
	action,
	onAction,
}: {
	title: string
	action?: string
	onAction?: () => void
}) {
	return (
		<View className="care-tool__panel care-tool__state">
			<Text className="care-tool__muted">{title}</Text>
			{action && onAction && (
				<HelperButton onClick={onAction}>{action}</HelperButton>
			)}
		</View>
	)
}

export function HelperSegments<T extends string | number>({
	options,
	value,
	onChange,
	disabled = false,
}: {
	options: { value: T; label: string }[]
	value: T
	onChange: (value: T) => void
	disabled?: boolean
}) {
	return (
		<View className="care-tool__segments">
			{options.map((option) => (
				<Button
					key={option.value}
					className={`care-tool__segment${
						option.value === value ? ' is-selected' : ''
					}`}
					hoverClass="care-tool__pressed"
					ariaLabel={option.value === value ? `${option.label}，当前选中` : option.label}
					onClick={() => onChange(option.value)}
					disabled={disabled}
				>
					{option.label}
				</Button>
			))}
		</View>
	)
}

export function HelperCheckRow({
	title,
	checked,
	onToggle,
	onRemove,
	removeLabel = '移除',
	disabled = false,
}: {
	title: string
	checked: boolean
	onToggle?: () => void
	onRemove?: () => void
	removeLabel?: string
	disabled?: boolean
}) {
	const className = `care-tool__check-row${checked ? ' is-checked' : ''}`
	const content = (
		<>
			<Text className="care-tool__check">{checked ? '✓' : ''}</Text>
			<Text className="care-tool__check-label">{title}</Text>
		</>
	)
	return (
		<View className="care-tool__list-row">
			{onToggle ? (
				<Button
					className={className}
					hoverClass="care-tool__pressed"
					ariaLabel={`${title}，${checked ? '已勾选' : '未勾选'}`}
					disabled={disabled}
					onClick={onToggle}
				>
					{content}
				</Button>
			) : (
				<View className={className}>{content}</View>
			)}
			{onRemove && (
				<Button
					className="care-tool__remove"
					disabled={disabled}
					onClick={onRemove}
					hoverClass="care-tool__pressed"
				>
					{removeLabel}
				</Button>
			)}
		</View>
	)
}

export function HelperProgress({
	checked,
	total,
}: {
	checked: number
	total: number
}) {
	return (
		<View className="care-tool__progress">
			<View
				className="care-tool__progress-fill"
				style={{ width: `${total ? (checked / total) * 100 : 0}%` }}
			/>
		</View>
	)
}
