import Taro, { useDidShow, useShareAppMessage, useShareTimeline } from '@tarojs/taro'
import { useAuthStore } from '../../stores/authStore'
import { useSeniorMode } from '../../stores/settingsStore'
import { trackEvent } from '../../utils/request'
import { usePageSharing } from '../../utils/usePageSharing'

export function usePublicTool(tool: { key: string; path: string; shareTitle: string; imageUrl: string }) {
	usePageSharing('timeline')
	useDidShow(() => {
		const name = tool.key
		if (useAuthStore.getState().isLoggedIn) {
			void trackEvent('tool_view', { name })
		} else {
			// 服务端事件需要登录，游客沿用微信自定义分析，只报工具名。
			try { Taro.reportEvent('guest_tool_view', { name }) } catch { /* 统计不可用不影响工具 */ }
		}
	})
	// 固定封面，避免分享当前页截图时带出生日、清单和输入值。
	const { shareTitle: title, imageUrl, path } = tool
	useShareAppMessage(() => ({ title, imageUrl, path }))
	useShareTimeline(() => ({ title, imageUrl, query: '' }))
	return useSeniorMode()
}
