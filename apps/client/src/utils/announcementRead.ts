import Taro from '@tarojs/taro'

// 键名沿用老版本的 `announcement:seen:{id}`：升级后老用户的弹窗去重继续生效
const readKey = (id: string) => `announcement:seen:${id}`

/** 本机已读（游客的已读来源；登录态只做弹窗去重兜底） */
export const isAnnouncementLocallyRead = (id: string) => !!Taro.getStorageSync(readKey(id))

export const markAnnouncementLocallyRead = (id: string) => Taro.setStorageSync(readKey(id), true)
