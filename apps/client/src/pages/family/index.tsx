import { View, Text, Image, Input, Button } from '@tarojs/components'
import Taro, { useDidShow, useShareAppMessage } from '@tarojs/taro'
import { useRef, useState } from 'react'
import { useAuthStore } from '../../stores/authStore'
import { useRecordStore } from '../../stores/recordStore'
import { useBabyStore } from '../../stores/babyStore'
import FamilyScope from '../../components/FamilyInvite/Scope'
import { familyApi } from '../../utils/request'
import { getSystemConfig } from '../../utils/systemConfig'
import { CDN_ASSETS } from '../../config/assets'
const familyIllustration = CDN_ASSETS.familyIllustration
import personPinkIcon from '../../assets/icons/person-pink.svg'
import logoutWhiteIcon from '../../assets/icons/logout-white.svg'
import { useSeniorMode } from '../../stores/settingsStore'
import PageLoading from '../../components/PageLoading'
import './index.scss'

definePageConfig({
  navigationStyle: 'custom',
  backgroundColor: '#FEF8F7',
})

/** /family/members 的返回形状：服务端只投影展示字段，不再外发 openId/unionId 等 */
interface Member {
  id: string
  userId: string
  babyId?: string
  role: string
  /** 权限级别：owner=创建者 / editor=可记录 / viewer=只读 */
  accessLevel?: 'owner' | 'editor' | 'viewer'
  /** 本家庭内的备注名（家庭昵称），未设置时为 null，前端回落到微信昵称 */
  nickname?: string | null
  user?: {
    id: string
    nickname?: string | null
    avatar?: string | null
    role?: string | null
  }
}

interface InviteInfo {
  inviteCode: string
  expiresAt: string
}

// 权限展示：与「称谓」分开，称谓在 member.user?.role，权限在 accessLevel
const ACCESS_LABEL: Record<string, string> = {
  owner: '创建者',
  editor: '可记录',
  viewer: '只读',
}

const ROLE_MAP: Record<string, string> = {
  father: '爸爸',
  mother: '妈妈',
  grandfather: '爷爷',
  grandmother: '奶奶',
  other: '家人',
  owner: '创建者',
}

export default function FamilyPage() {
	const seniorMode = useSeniorMode()
  const { userInfo } = useAuthStore()
  const { currentBaby, babies, fetchBabies } = useBabyStore()
  const [members, setMembers] = useState<Member[]>([])
  const [isBound, setIsBound] = useState(false)
  const [isOwner, setIsOwner] = useState(false)

  const [familyAvailable, setFamilyAvailable] = useState(false)
  const [inviteEnabled, setInviteEnabled] = useState(false)
  const [shareEnabled, setShareEnabled] = useState(false)
  const [inviteInfo, setInviteInfo] = useState<InviteInfo | null>(null)
  const preparingRef = useRef(false)
  const [preparing, setPreparing] = useState(false)
  const [inputInviteCode, setInputInviteCode] = useState('')
  const version = useRef(0)
  const canInvite = inviteEnabled && isOwner && currentBaby?.isOwner === true

  // 成员操作弹层 / 修改昵称弹层
  const [actionMember, setActionMember] = useState<Member | null>(null)
  const [renameMember, setRenameMember] = useState<Member | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [savingRename, setSavingRename] = useState(false)

  // 自定义导航：返回按钮与微信胶囊同带对称
  const [menuBand] = useState(() => {
    let top = (Taro.getSystemInfoSync().statusBarHeight || 20) + 4
    let height = 32
    let leftInset = 10
    try {
      const menu = Taro.getMenuButtonBoundingClientRect()
      if (menu && menu.height) {
        const si = Taro.getSystemInfoSync()
        top = menu.top
        height = menu.height
        leftInset = Math.max(6, si.windowWidth - menu.right)
      }
    } catch (error) {
      // 取不到胶囊信息时用默认值
    }
    return { top, height, leftInset }
  })

  const handleBack = () => {
    const pages = Taro.getCurrentPages()
    if (pages.length > 1) {
      Taro.navigateBack();
    } else {
      Taro.switchTab({ url: '/pages/mine/index' });
    }
  }

  useDidShow(() => {
    setFamilyAvailable(false)
    setInviteEnabled(false)
    setShareEnabled(false)
    setInviteInfo(null)
    preparingRef.current = false
    setPreparing(false)
    // 仅开放邀请卡按钮，避免右上角菜单把成员列表截图带出去。
    void Taro.hideShareMenu()
    void loadData()
  })

  // 列表展示名：优先本家庭备注名，其次微信昵称
  const getDisplayName = (member: Member) =>
    member.nickname || member.user?.nickname || '未知用户'

  const isSelf = (member: Member) => member.userId === userInfo?.id

  // 备注名是给「别人」看的：只能由创建者改其他成员，谁都不能改自己
  // （自己的名字去「我的」页改，那是全局昵称）
  const canRename = (member: Member) => isOwner && !isSelf(member)

  // 创建者可移除除自己以外的成员
  const canRemove = (member: Member) => isOwner && !isSelf(member)

  // 创建者可调整其他成员的权限（不能改自己，自己是 owner）
  const canToggleAccess = (member: Member) => isOwner && !isSelf(member)

  // 切换成员的「可记录 / 只读」。家人常见场景：老人只想看不想误改
  const handleToggleAccess = async (member: Member) => {
    const next = member.accessLevel === 'viewer' ? 'editor' : 'viewer'
    const name = getDisplayName(member)
    const res = await Taro.showModal({
      title: next === 'viewer' ? '改为只读' : '改为可记录',
      content:
        next === 'viewer'
          ? `${name} 不能再增删改记录和照片。仍可编辑宝宝资料和已开放的账本。`
          : `${name} 将可增删改宝宝的记录和照片。`,
      confirmText: '确定',
    })
    if (!res.confirm) return
    try {
      await familyApi.setMemberAccessLevel(member.id, next)
      Taro.showToast({
        title: next === 'viewer' ? '已设为只读' : '已设为可记录',
        icon: 'success',
      })
      setActionMember(null)
      loadData()
    } catch (error) {
      // 失败原因由全局拦截器统一 toast
    }
  }

  const loadData = async () => {
    const id = ++version.current
    try {
      const config = await getSystemConfig(true)
      if (id !== version.current) return
      if (config.reviewMode) {
        void Taro.switchTab({ url: '/pages/index/index' })
        return
      }
      const [membersRes, bindingRes, loaded] = await Promise.all([
        familyApi.getMembers(), familyApi.getBindingStatus(), fetchBabies(),
      ])
      if (id !== version.current) return
      const { isBound, reason } = bindingRes.data
      if (!config.familyInviteEnabled && !isBound) {
        void Taro.switchTab({ url: '/pages/mine/index' })
        return
      }
      setMembers(membersRes.data || [])
      setIsBound(isBound)
      setIsOwner(!isBound || reason === 'owner')
      if (!loaded && !isBound) {
        handleBack()
        return
      }
      setInviteEnabled(loaded && config.familyInviteEnabled)
      setShareEnabled(config.shareEnabled)
      setInviteInfo(null)
      preparingRef.current = false
      setPreparing(false)
      setFamilyAvailable(true)
    } catch {
      if (id === version.current) handleBack()
    }
  }

  // 用户读完共享范围后主动取码，单纯管理成员不会生成新邀请。
  const prepareInvite = async (force = false) => {
    if (!canInvite || !currentBaby || preparingRef.current) return
    preparingRef.current = true
    const id = version.current
    setPreparing(true)
    try {
      const res = await familyApi.createInvite(currentBaby.id, force)
      if (id === version.current) setInviteInfo(res.data)
    } catch {
      if (id === version.current) setInviteInfo(null)
    } finally {
      if (id === version.current) {
        preparingRef.current = false
        setPreparing(false)
      }
    }
  }

  useShareAppMessage(({ from }) => {
    if (from !== 'button' || !canInvite || !shareEnabled || !inviteInfo || preparing) {
      return { title: '育娃手记', path: '/pages/index/index', imageUrl: familyIllustration }
    }
    return {
      title: '邀请你一起记录宝宝日常，确认加入后即可查看',
      path: `/pages/family-join/index?invite=${inviteInfo.inviteCode}`,
      imageUrl: familyIllustration,
    }
  })

  const closeSheets = () => {
    setActionMember(null)
    setRenameMember(null)
  }

  const handleDeleteMember = async (member: Member) => {
    const name = getDisplayName(member)
    const res = await Taro.showModal({
      title: '移除成员',
      content: `确定要移除 ${name} 吗？移除后无法再访问，对应宝宝已发出的邀请码也会失效，其他已加入的成员不受影响。`,
    })
    if (res.confirm) {
      try {
        await familyApi.removeMember(member.id)
        setInviteInfo(null)
        Taro.showToast({ title: '已移除', icon: 'success' })
        loadData()
      } catch (error) {
        // 错误提示由全局拦截器统一 toast
      }
    }
  }

  // 点成员卡片：弹出操作层（无可用操作时不响应）
  const handleMemberTap = (member: Member) => {
    if (canRename(member) || canRemove(member) || canToggleAccess(member)) {
      setActionMember(member)
    }
  }

  const handleOpenRename = () => {
    if (!actionMember) return
    setRenameMember(actionMember)
    setRenameValue(actionMember.nickname || '')
    setActionMember(null)
  }

  // 保存备注名：空串 = 恢复默认（回落到微信昵称）
  const handleSaveRename = async () => {
    if (!renameMember || savingRename) return
    const next = renameValue.trim()
    if (next.length > 20) {
      Taro.showToast({ title: '昵称最多 20 个字', icon: 'none' })
      return
    }
    setSavingRename(true)
    try {
      await familyApi.updateMemberNickname(renameMember.userId, next)
      Taro.showToast({
        title: next ? '昵称已更新' : '已恢复默认昵称',
        icon: 'success',
      })
      setRenameMember(null)
      loadData()
    } catch (error) {
      // 失败原因（含内容安全拦截）由全局拦截器统一 toast
    } finally {
      setSavingRename(false)
    }
  }

  const handleCopyInviteCode = () => {
    if (!canInvite || !inviteInfo || preparing) return
    Taro.setClipboardData({
      data: inviteInfo.inviteCode,
      success: () => {
        Taro.showToast({ title: '已复制', icon: 'success' })
      },
    })
  }

  const handleRegenerate = async () => {
    const res = await Taro.showModal({
      title: '重新生成邀请码',
      content: '旧码和对应的邀请卡将失效，已加入的成员不受影响。确定重新生成吗？',
      confirmText: '重新生成',
    })
    if (res.confirm) {
      prepareInvite(true)
    }
  }

  const previewInvite = () => {
    const code = inputInviteCode.trim().toUpperCase()
    if (!/^[A-Z0-9]{8}$/.test(code)) {
      Taro.showToast({ title: '请输入 8 位邀请码', icon: 'none' })
      return
    }
    if (inviteEnabled && !isBound) void Taro.navigateTo({ url: `/pages/family-join/index?invite=${code}` })
  }

  const handleLeaveFamily = async () => {
    const res = await Taro.showModal({
      title: '退出家庭',
      content: '退出后将无法查看该家庭的宝贝信息，确定要退出吗？',
      confirmText: '确定退出',
      confirmColor: '#FF8A8A',
    })
    if (res.confirm) {
      try {
        await familyApi.leaveFamily()
        useBabyStore.getState().reset()
        useRecordStore.getState().reset()
        await Taro.reLaunch({ url: '/pages/index/index' })
        Taro.showToast({ title: '已退出家庭', icon: 'success' })
      } catch (error) {
        // 错误提示由全局拦截器统一 toast
      }
    }
  }

  const getRoleText = (role?: string) => ROLE_MAP[role || ''] || '家人'

  const formatExpiry = (iso: string) => {
    if (!iso) return ''
    const d = new Date(iso)
    return `${d.getMonth() + 1}月${d.getDate()}日 ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
  }

  const backStyle = {
    top: `${menuBand.top}px`,
    left: `${menuBand.leftInset}px`,
    width: `${menuBand.height}px`,
    height: `${menuBand.height}px`,
  }
  const navbarStyle = {
    paddingTop: `${menuBand.top}px`,
    height: `${menuBand.height}px`,
    marginBottom: '14px',
  }

  // 配置确认不是提审模式前只渲染中性加载态：直达页面路径也不会看到任何家庭共享内容。
  // 提审模式/配置失败时上面会直接 switchTab 回首页。
  if (!familyAvailable) {
    return <PageLoading />
  }

  return (
    <View className={`family-page${seniorMode ? ' senior-mode' : ''}`}>
      {/* 返回按钮：与微信胶囊同带对称、fixed 不随滚动 */}
      <View
        className="family-back"
        style={backStyle}
        onClick={handleBack}
      >
        <Text className="family-back-icon">‹</Text>
      </View>

      {/* 导航行：居中标题（高度=胶囊高度，与胶囊垂直居中） */}
      <View
        className="family-navbar"
        style={navbarStyle}
      >
        <Text className="family-navbar-title">家庭成员</Text>
      </View>

      {/* 头部：大标题 + 副标题 + 插画 */}
      <View className="family-hero">
        <View className="family-hero-copy">
          <Text className="family-hero-title">家庭成员</Text>
          <Text className="family-hero-desc">查看家人和记录权限</Text>
        </View>
        <Image
          className="family-hero-illustration"
          src={familyIllustration}
          mode="aspectFit"
        />
      </View>

      {/* 成员列表 */}
      {members.length > 0 && (
        <View className="family-members">
          {members.map(member => (
            <View
              key={member.id}
              className="family-card member-card"
              onClick={() => handleMemberTap(member)}
            >
              <View className="member-avatar">
                {member.user?.avatar ? (
                  <Image className="member-avatar-img" src={member.user.avatar} mode="aspectFill" />
                ) : (
                  <Image className="member-avatar-icon" src={personPinkIcon} />
                )}
              </View>
              <View className="member-info">
                <View className="member-name-row">
                  <Text className="member-name">{getDisplayName(member)}</Text>
                  {member.nickname ? (
                    <Text className="member-name-badge">备注</Text>
                  ) : null}
                </View>
                {isOwner && babies.length > 1 && member.babyId && (
                  <Text className="member-baby-name">共享档案 · {babies.find(b => b.id === member.babyId)?.name}</Text>
                )}
                <View className="member-role-row">
                  <View className="member-role-pill">
                    <Text className="member-role-pill-text">
                      {getRoleText(member.user?.role || member.role)}
                    </Text>
                  </View>
                  {member.accessLevel && (
                    <View className={`member-access-pill ${member.accessLevel}`}>
                      <Text className="member-access-pill-text">{ACCESS_LABEL[member.accessLevel]}</Text>
                    </View>
                  )}
                </View>
              </View>
              {(canRename(member) || canRemove(member)) && (
                <Text className="member-arrow">›</Text>
              )}
            </View>
          ))}
          {members.some(m => canRename(m) || canRemove(m)) && (
            <Text className="members-tip">点击其他成员可改昵称或设置权限，备注仅本家庭可见</Text>
          )}
        </View>
      )}

      {/* 邀请家人 - only for owner；一键提审模式整块隐藏 */}
      {canInvite && currentBaby && (
        <View className="family-card invite-card">
          <View className="edit-label-row">
            <View className="edit-label-dot" />
            <Text className="edit-label">邀请家人一起照顾「{currentBaby.name}」</Text>
          </View>
          <FamilyScope />
          <Text className="invite-warning">持码人可见你的昵称和宝宝的名字、性别。有效期内多人可加入，默认可记录，无需再次审批。请只发给信任的家人，发错可重新生成让旧码失效。</Text>
          {inviteInfo && !preparing ? (
            <View className="invite-panel">
              <View className="invite-code-box">
                <Text className="invite-code-text">{inviteInfo.inviteCode}</Text>
                <View className="invite-copy-btn" onClick={handleCopyInviteCode}>
                  <Text>复制</Text>
                </View>
              </View>
              <Text className="invite-expiry">
                有效期至 {formatExpiry(inviteInfo.expiresAt)}
              </Text>
              {shareEnabled && (
                <Button className="invite-share-btn" openType="share">
                  <Text className="invite-share-btn-text">微信分享邀请卡</Text>
                </Button>
              )}
              <View className="invite-regen" onClick={handleRegenerate}>
                <Text className="invite-regen-text">重新生成（旧码立即失效）</Text>
              </View>
            </View>
          ) : (
            <View className="invite-generate-btn" onClick={() => prepareInvite()}>
              <Text>{preparing ? '生成中…' : '获取邀请码'}</Text>
            </View>
          )}
        </View>
      )}

      {/* Join family - hidden if already bound；一键提审模式整块隐藏 */}
      {inviteEnabled && !isBound && (
        <View className="family-card invite-card">
          <View className="edit-label-row">
            <View className="edit-label-dot" />
            <Text className="edit-label">家人已建档？输入邀请码加入</Text>
          </View>
          <View className="invite-input-row">
            <Input
              className="invite-input"
              value={inputInviteCode}
              onInput={e => setInputInviteCode(e.detail.value)}
              placeholder="输入 8 位邀请码"
              maxlength={8}
            />
            <View className="invite-join-btn" onClick={previewInvite}>
              <Text>查看邀请</Text>
            </View>
          </View>
        </View>
      )}

      {!isOwner && isBound && <FamilyScope readOnly={members.find(isSelf)?.accessLevel === 'viewer'} />}
      {/* 退出家庭 - only for members */}
      {!isOwner && isBound && (
        <View className="leave-family-btn" onClick={handleLeaveFamily}>
          <Image className="leave-family-icon" src={logoutWhiteIcon} />
          <Text className="leave-family-text">退出家庭</Text>
        </View>
      )}

      {/* 成员操作弹层 */}
      {actionMember && (
        <View className="sheet-overlay" onClick={closeSheets}>
          <View className="sheet-panel" onClick={e => e.stopPropagation()}>
            <View className="sheet-handle" />
            <View className="sheet-header">
              <Text className="sheet-title">{getDisplayName(actionMember)}</Text>
              {actionMember.nickname ? (
                <Text className="sheet-subtitle">
                  微信昵称：{actionMember.user?.nickname || '未设置'}
                </Text>
              ) : null}
            </View>
            <View className="sheet-body">
              {canRename(actionMember) && (
                <View className="member-action" onClick={handleOpenRename}>
                  <Text className="member-action-text">修改昵称</Text>
                </View>
              )}
              {canToggleAccess(actionMember) && (
                <View
                  className="member-action"
                  onClick={() => handleToggleAccess(actionMember)}
                >
                  <Text className="member-action-text">
                    {actionMember.accessLevel === 'viewer'
                      ? '改为可记录'
                      : '改为只读'}
                  </Text>
                </View>
              )}
              {canRemove(actionMember) && (
                <View
                  className="member-action"
                  onClick={() => {
                    const target = actionMember
                    setActionMember(null)
                    handleDeleteMember(target)
                  }}
                >
                  <Text className="member-action-text member-action-danger">
                    移除成员
                  </Text>
                </View>
              )}
              <View className="sheet-actions">
                <View className="sheet-btn sheet-btn-cancel" onClick={closeSheets}>
                  <Text>取消</Text>
                </View>
              </View>
            </View>
          </View>
        </View>
      )}

      {/* 修改昵称弹层 */}
      {renameMember && (
        <View className="sheet-overlay" onClick={() => setRenameMember(null)}>
          <View className="sheet-panel" onClick={e => e.stopPropagation()}>
            <View className="sheet-handle" />
            <View className="sheet-header">
              <Text className="sheet-title">修改昵称</Text>
              <Text className="sheet-subtitle">备注仅本家庭可见，方便辨认</Text>
            </View>
            <View className="sheet-body">
              <View className="rename-field">
                <Input
                  className="rename-input"
                  value={renameValue}
                  onInput={e => setRenameValue(e.detail.value)}
                  placeholder={renameMember.user?.nickname || '请输入昵称'}
                  maxlength={20}
                  focus
                />
                <Text className="rename-count">{renameValue.length}/20</Text>
              </View>
              {renameMember.nickname ? (
                <View
                  className="rename-restore"
                  onClick={() => setRenameValue('')}
                >
                  <Text className="rename-restore-text">
                    恢复默认（使用微信昵称）
                  </Text>
                </View>
              ) : null}
              <View className="sheet-actions">
                <View
                  className="sheet-btn sheet-btn-cancel"
                  onClick={() => setRenameMember(null)}
                >
                  <Text>取消</Text>
                </View>
                <View
                  className={`sheet-btn sheet-btn-confirm${savingRename ? ' is-disabled' : ''}`}
                  onClick={handleSaveRename}
                >
                  <Text>{savingRename ? '保存中…' : '保存'}</Text>
                </View>
              </View>
            </View>
          </View>
        </View>
      )}
    </View>
  )
}
