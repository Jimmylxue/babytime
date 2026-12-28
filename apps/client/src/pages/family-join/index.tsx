import { View, Text, Image, Input } from '@tarojs/components'
import Taro, { useDidShow, useRouter } from '@tarojs/taro'
import { useRef, useState } from 'react'
import { useAuthStore } from '../../stores/authStore'
import { useBabyStore } from '../../stores/babyStore'
import FamilyScope from '../../components/FamilyInvite/Scope'
import { familyApi, trackEvent } from '../../utils/request'
import { getSystemConfig } from '../../utils/systemConfig'
import babyFacePink from '../../assets/icons/baby-face-pink.svg'
import babyFaceBlue from '../../assets/icons/baby-face-blue.svg'
import { useSeniorMode } from '../../stores/settingsStore'
import PageLoading from '../../components/PageLoading'
import './index.scss'

/**
 * 家庭邀请落地页：从首次建档输入邀请码，或点分享卡片进入
 * 流程：未登录 → 去登录（带回流参数）→ 查邀请信息 → 确认加入 → 回首页
 */
export default function FamilyJoinPage() {
  const seniorMode = useSeniorMode()
  const router = useRouter()
  const inviteCode = (router.params.invite || '').trim().toUpperCase()
  const [inputCode, setInputCode] = useState('')

  const { isLoggedIn } = useAuthStore()
  const [available, setAvailable] = useState(false)
  const requestId = useRef(0)
  const [loading, setLoading] = useState(false)
  const [joining, setJoining] = useState(false)
  const joiningRef = useRef(false)
  const [info, setInfo] = useState<{
    valid: boolean
    reason: 'invalid' | 'expired' | 'own' | 'already_member' | 'bound_other' | 'full' | null
    inviterNickname: string
    babyName: string
    babyGender?: 'male' | 'female'
    accessLevel?: 'editor' | 'viewer'
  } | null>(null)

  useDidShow(() => {
    const id = ++requestId.current
    setAvailable(false)
    setInfo(null)
    // 只有创建者在家庭成员页主动发送邀请。落地页不提供二次转发。
    void Taro.hideShareMenu()
    void getSystemConfig(true).then(config => {
      if (id !== requestId.current) return
      if (!config.familyInviteEnabled) {
        goHome()
        return
      }
      setAvailable(true)
      void Taro.setNavigationBarTitle({ title: '加入家庭' })
      if (isLoggedIn && inviteCode) void fetchInviteInfo(id)
    })
  })

  const fetchInviteInfo = async (id = requestId.current) => {
    setLoading(true)
    try {
      if (!/^[A-Z0-9]{8}$/.test(inviteCode)) throw new Error('invalid')
      const res = await familyApi.getInviteInfo(inviteCode)
      if (id === requestId.current) setInfo(res.data)
    } catch {
      if (id === requestId.current) setInfo({ valid: false, reason: 'invalid', inviterNickname: '', babyName: '' })
    } finally {
      if (id === requestId.current) setLoading(false)
    }
  }

  const goLogin = () => {
    Taro.navigateTo({
      url: `/pages/login/index?redirect=family-join&invite=${encodeURIComponent(inviteCode)}`,
    })
  }

  const goHome = () => {
    Taro.switchTab({ url: '/pages/index/index' })
  }

  const previewInvite = () => {
    const code = inputCode.trim().toUpperCase()
    if (!/^[A-Z0-9]{8}$/.test(code)) {
      Taro.showToast({ title: '请输入 8 位邀请码', icon: 'none' })
      return
    }
    // 复用邀请卡确认页，返回可修改邀请码，输入阶段不创建档案或绑定家庭。
    void Taro.navigateTo({ url: `/pages/family-join/index?invite=${code}` })
  }

  const handleJoin = async () => {
    if (joiningRef.current || !available || !info?.valid) return
    joiningRef.current = true
    setJoining(true)
    try {
      const res = await familyApi.acceptInvite(inviteCode)
      void trackEvent('family_join_success')
      // 已自行建档的成员也要落在刚加入的宝宝上，保留其他档案。
      await useBabyStore.getState().fetchBabies()
      const { babies, setCurrentBaby } = useBabyStore.getState()
      const joined = babies.find(baby => baby.id === res.data.babyId)
      if (!joined) {
        await Taro.showModal({
          title: '已加入家庭',
          content: '档案暂未刷新，请到「我的 → 宝贝信息」选择刚加入的宝宝再记录。',
          showCancel: false,
        })
      } else {
        setCurrentBaby(joined)
      }
      goHome()
      Taro.showToast({ title: '加入成功', icon: 'success' })
    } catch (error) {
      joiningRef.current = false
      setJoining(false)
      fetchInviteInfo()
    }
  }

  const renderBody = () => {
    // 未登录（文案对准长辈：先说能看到什么，再说登录）
    if (!isLoggedIn) {
      return (
        <View className="fj-state">
          <Text className="fj-state-icon">👶</Text>
          <Text className="fj-state-title">登录后查看家庭邀请</Text>
          <Text className="fj-state-desc">先核对宝宝和共享范围，确认后才会加入家庭。</Text>
          <View className="fj-primary-btn" onClick={goLogin}>
            <Text className="fj-primary-btn-text">微信一键登录</Text>
          </View>
        </View>
      )
    }

    // 加载中
    if (loading || (!info && inviteCode)) {
      return (
        <View className="fj-state">
          <Text className="fj-state-desc">正在获取邀请信息...</Text>
        </View>
      )
    }

    if (!inviteCode && router.params.from === 'profile') {
      return (
        <View className="fj-state">
          <Text className="fj-state-title">和家人一起记录</Text>
          <Text className="fj-state-desc">
            请家人打开「我的 → 家庭成员」，复制宝宝的邀请码发给你。加入后就能共用已有档案。
          </Text>
          <Input
            className="fj-code"
            placeholder="输入 8 位邀请码"
            maxlength={8}
            value={inputCode}
            onInput={e => setInputCode(e.detail.value)}
            onConfirm={previewInvite}
          />
          <View className="fj-primary-btn" onClick={previewInvite}>
            <Text className="fj-primary-btn-text">查看邀请</Text>
          </View>
        </View>
      )
    }

    // 缺少邀请参数
    if (!inviteCode) {
      return (
        <View className="fj-state">
          <Text className="fj-state-title">邀请链接无效</Text>
          <Text className="fj-state-desc">请让家人重新分享邀请卡</Text>
        </View>
      )
    }

    // 有效邀请：确认页
    if (info?.valid) {
      return (
        <View className="fj-invite-card">
          <Text className="fj-invite-hello">
            {info.inviterNickname} 想请你一起看 {info.babyName} 长大
          </Text>
          <View className="fj-baby">
            <View className="fj-baby-avatar">
              <Image
                className="fj-baby-avatar-icon"
                src={info.babyGender === 'male' ? babyFaceBlue : babyFacePink}
              />
            </View>
            <Text className="fj-baby-name">{info.babyName}</Text>
          </View>
          <FamilyScope readOnly={info.accessLevel === 'viewer'} />
          <Text className="fj-invite-desc">加入后共用这份档案。你已有的档案不会自动合并或共享。</Text>
          <View className="fj-primary-btn" onClick={handleJoin}>
            <Text className="fj-primary-btn-text">
              {joining ? '加入中...' : '确认加入家庭'}
            </Text>
          </View>
        </View>
      )
    }

    // 各种不可加入的状态
    const stateMap = {
      expired: {
        icon: '⏰',
        title: '邀请已过期',
        desc: `请联系 ${info?.inviterNickname || '家人'} 重新分享邀请卡`,
      },
      full: {
        icon: '👨‍👩‍👧‍👦',
        title: '家庭成员已满',
        desc: '一个家庭最多 8 位成员',
      },
      already_member: {
        icon: '✅',
        title: '你已经在该家庭中',
        desc: '无需重复加入，直接去看宝宝吧',
      },
      bound_other: {
        icon: '🏠',
        title: '无法加入新家庭',
        desc: '一个账号只能加入一个家庭',
      },
      own: {
        icon: '📎',
        title: '这是你自己分享的邀请卡',
        desc: '请只发给信任的家人，确认加入后即可共同记录',
      },
      invalid: {
        icon: '🚫',
        title: '邀请无效',
        desc: '邀请卡不存在或已被撤销，请联系邀请人重新分享',
      },
    }
    const state = stateMap[info?.reason || 'invalid'] || stateMap.invalid
    return (
      <View className="fj-state">
        <Text className="fj-state-icon">{state.icon}</Text>
        <Text className="fj-state-title">{state.title}</Text>
        <Text className="fj-state-desc">{state.desc}</Text>
        {(info?.reason === 'already_member' || info?.reason === 'own') && (
          <View className="fj-primary-btn" onClick={goHome}>
            <Text className="fj-primary-btn-text">进入首页</Text>
          </View>
        )}
      </View>
    )
  }

  // 配置回来前/提审模式下只显示中性加载态：提审模式会直接跳首页，既不会暴露家庭共享，也不是白屏
  if (!available) {
    return <PageLoading />
  }

  return (
    <View className={`fj-page${seniorMode ? ' senior-mode' : ''}`}>
      {renderBody()}
    </View>
  )
}
