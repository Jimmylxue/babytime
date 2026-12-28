import Taro from '@tarojs/taro'
import { useRef } from 'react'
import { useAuthStore } from '../stores/authStore'
import { useBabyStore, type Baby } from '../stores/babyStore'
import { onboardingIntent, recordUrl } from './onboarding'

type ToolTarget = 'feeding' | 'sleep' | 'birthday' | 'vaccine_timeline'
type Intent = NonNullable<ReturnType<typeof onboardingIntent>>

async function confirmBirthday(birthday: string, hasProfiles: boolean) {
  const { confirm } = await Taro.showModal({
    title: hasProfiles ? '为新宝宝建档？' : '使用这个生日？',
    content: hasProfiles
      ? `已有档案的生日不同。用 ${birthday} 新建宝宝档案，已有资料不会更改。`
      : `建档时将自动填入 ${birthday}，可在保存前修改。`,
    confirmText: '继续',
  })
  return confirm
}

// 微信菜单最多六项。超过时留出一项翻页，不丢失原来的操作。
async function chooseBaby(babies: Baby[]): Promise<Baby | null> {
  for (let offset = 0; offset < babies.length; offset += 5) {
    const more = babies.length - offset > 6
    const page = babies.slice(offset, offset + (more ? 5 : 6))
    const itemList = page.map(item => `选择「${item.name}」 · ${item.birthday}`)
    if (more) itemList.push('查看更多宝宝 ›')
    const choice = await Taro.showActionSheet({ itemList }).catch(() => null)
    if (!choice) return null
    if (choice.tapIndex < page.length) return page[choice.tapIndex]
  }
  return null
}

// 直接进入工具和刚完成登录都走这里。调用前要确认档案列表加载成功。
export async function resolveToolUrl(intent: Intent, afterLogin = false) {
  const { currentBaby, babies, setCurrentBaby } = useBabyStore.getState()
  const { birthday, key } = intent
  const matches = birthday ? babies.filter(baby => baby.birthday === birthday) : babies
  if (!matches.length) {
    // 游客登录前已确认日期。若登录后发现已有其他档案，单独确认新增。
    if (birthday && (!afterLogin || babies.length > 0)) {
      if (!(await confirmBirthday(birthday, babies.length > 0))) return null
    }
    return '/pages/baby-edit/index' + intent.query
  }

  let baby = currentBaby
  // 计算器已标明当前宝宝。其他入口有多个档案时，先让用户确认操作对象。
  if (!baby || (birthday && baby.birthday !== birthday) || (babies.length > 1 && (afterLogin || !birthday))) {
    baby = await chooseBaby(matches)
    if (!baby) return null
  }
  if (key !== 'birthday' && !intent.viewing && baby.canWrite === false) {
    void Taro.showToast({ title: '当前档案仅可查看', icon: 'none' })
    return null
  }
  if (baby.id !== currentBaby?.id) setCurrentBaby(baby)
  if (key === 'birthday') {
    void Taro.showToast({ title: '生日已保存在档案中', icon: 'none' })
    return null
  }
  return recordUrl(baby.id, key)
}

export function useToolEntry() {
  const busy = useRef(false)
  return async (target: ToolTarget, birthday?: string) => {
    const intent = onboardingIntent(target, birthday)
    if (!intent || busy.current) return
    busy.current = true
    try {
      if (!useAuthStore.getState().isLoggedIn) {
        if (intent.birthday && !(await confirmBirthday(intent.birthday, false))) return
        await Taro.navigateTo({ url: '/pages/login/index' + intent.query })
        return
      }
      const { currentBaby, fetchBabies } = useBabyStore.getState()
      if (!currentBaby && !(await fetchBabies())) return
      const url = await resolveToolUrl(intent)
      if (url) await Taro.navigateTo({ url })
    } catch {
      void Taro.showToast({ title: '打开失败，请重试', icon: 'none' })
    } finally {
      busy.current = false
    }
  }
}
