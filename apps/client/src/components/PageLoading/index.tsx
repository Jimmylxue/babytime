import { View, Text } from '@tarojs/components'
import './index.scss'

interface PageLoadingProps {
	/** 兜底文案；不传用「加载中…」 */
	text?: string
}

/**
 * 页面级加载态：配置确认前/提审模式下敏感页面先渲染这个，避免白屏。
 * 只放中性品牌加载，不出现任何功能名（审核可直达页面路径）。
 */
export default function PageLoading({ text = '加载中…' }: PageLoadingProps) {
	return (
		<View className="page-loading">
			<View className="page-loading-ring" />
			<Text className="page-loading-text">{text}</Text>
		</View>
	)
}