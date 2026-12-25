import Taro, { useDidShow, useDidHide } from '@tarojs/taro'
import { useState } from 'react'
import { getSystemConfig } from './systemConfig'

// 仅在原本支持原生转发的页面管理右上角菜单，避免给其他页面新增分享能力。
export function usePageSharing(menu?: 'friends' | 'timeline') {
	const [enabled, setEnabled] = useState(false)
	useDidHide(() => setEnabled(false))
	useDidShow(() => {
		const page = Taro.getCurrentPages().slice(-1)[0]
		if (menu) void Taro.hideShareMenu({ menus: ['shareAppMessage', 'shareTimeline'] }).catch(() => {})
		void getSystemConfig().then(config => {
			if (Taro.getCurrentPages().slice(-1)[0] !== page) return
			setEnabled(config.shareEnabled)
			if (menu && config.shareEnabled) {
				void Taro.showShareMenu({
					showShareItems: menu === 'timeline' ? ['shareAppMessage', 'shareTimeline'] : ['shareAppMessage'],
				}).catch(() => {})
			}
		})
	})
	return enabled
}
