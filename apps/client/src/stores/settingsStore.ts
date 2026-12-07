import { create } from 'zustand'
import Taro from '@tarojs/taro'

const SENIOR_MODE_KEY = 'seniorMode'

interface SettingsState {
	/** 大字模式（老年模式）：开启后全站字号按 app.scss 的 --fs-* 规则放大 */
	seniorMode: boolean
	setSeniorMode: (enabled: boolean) => void
}

export const useSettingsStore = create<SettingsState>(set => ({
	seniorMode: !!Taro.getStorageSync(SENIOR_MODE_KEY),
	setSeniorMode: (enabled: boolean) => {
		Taro.setStorageSync(SENIOR_MODE_KEY, enabled)
		set({ seniorMode: enabled })
	},
}))

/** 页面根节点用：seniorMode ? ' senior-mode' : '' */
export const useSeniorMode = () => useSettingsStore(state => state.seniorMode)