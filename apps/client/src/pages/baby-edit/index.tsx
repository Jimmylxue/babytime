import { View, Text, Input, Picker, Image } from '@tarojs/components';
import Taro, { useRouter, useDidShow } from '@tarojs/taro';
import { useState, useEffect, useRef } from 'react';
import { useBabyStore, type Baby } from '../../stores/babyStore';
import { babyApi, recordApi, trackEvent } from '../../utils/request';
import { chooseAndUploadImage } from '../../utils/upload';
import { formatDate } from '../../utils/date';
import { onboardingIntent, recordUrl } from '../../utils/onboarding';
import { getSystemConfig } from '../../utils/systemConfig';
import { CDN_ASSETS } from '../../config/assets';
const editIllustration = CDN_ASSETS.editIllustration;
const avatarBoy = CDN_ASSETS.avatarBoy;
const avatarGirl = CDN_ASSETS.avatarGirl;

import cameraPinkIcon from '../../assets/icons/camera-pink.svg';
import calendarPinkIcon from '../../assets/icons/calendar-pink.svg';
import scaleGrayIcon from '../../assets/icons/scale-gray.svg';
import rulerGrayIcon from '../../assets/icons/ruler-gray.svg';
import { useSeniorMode } from '../../stores/settingsStore';
import './index.scss';

// 预设头像（男宝/女宝）：avatar 状态存 'preset:xxx' 标记，保存时落成真实 URL
const PRESET_AVATARS = [
  { key: 'boy', src: avatarBoy, gender: 'male' as const },
  { key: 'girl', src: avatarGirl, gender: 'female' as const },
];

export default function BabyEditPage() {
  const seniorMode = useSeniorMode();
  const router = useRouter();
  const { babyId } = router.params;
  const isEdit = !!babyId;
  const intent = isEdit ? null : onboardingIntent(router.params.intent, router.params.birthday);
  const [expanded, setExpanded] = useState(isEdit);
  const [invalid, setInvalid] = useState('');
  const initialized = useRef(false);
  const started = useRef(false);
  const { addBaby, updateBaby, babies } = useBabyStore();
  const firstProfile = !isEdit && !babies.length;
  const [familyAvailable, setFamilyAvailable] = useState(false);

  const [name, setName] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | ''>('');
  const [birthday, setBirthday] = useState(intent?.birthday || '');
  const [avatar, setAvatar] = useState('');
  // 已上传的自定义照片：与「选中」解耦，切回预设后照片格保留
  const [customPhoto, setCustomPhoto] = useState('');
  const [birthWeight, setBirthWeight] = useState('');
  const [birthHeight, setBirthHeight] = useState('');
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false); // 同步锁，避免 state 异步更新导致连点漏拦截
  const createdRef = useRef(false);

  useEffect(() => {
    if (!isEdit) void trackEvent('profile_view', { intent: intent?.key || 'none' });
  }, []);

  const touchField = (field: string) => {
    if (isEdit || started.current) return;
    started.current = true;
    void trackEvent('profile_started', { field });
  };

  // 自定义导航：返回按钮与微信胶囊同带对称
  const [menuBand] = useState(() => {
    let top = (Taro.getSystemInfoSync().statusBarHeight || 20) + 4;
    let height = 32;
    let leftInset = 10;
    try {
      const menu = Taro.getMenuButtonBoundingClientRect();
      if (menu && menu.height) {
        const si = Taro.getSystemInfoSync();
        top = menu.top;
        height = menu.height;
        leftInset = Math.max(6, si.windowWidth - menu.right);
      }
    } catch (error) {
      // 取不到胶囊信息时用默认值
    }
    return { top, height, leftInset };
  });

  const today = formatDate(new Date());
  const previous = new Date();
  previous.setDate(previous.getDate() - 1);
  const yesterday = formatDate(previous);

  useDidShow(() => {
    if (firstProfile) {
      void getSystemConfig().then(config => setFamilyAvailable(config.familyInviteEnabled));
    }
    // 选照片也会触发 onShow，不覆盖尚未保存的表单。
    if (initialized.current) return;
    initialized.current = true;
    if (isEdit && babyId) {
      const baby = babies.find((b) => b.id === babyId);
      if (baby) fillForm(baby);
      else void fetchBaby(babyId);
    }
  });

  const fillForm = (baby: Baby) => {
    setName(baby.name);
    setGender(baby.gender);
    setBirthday(baby.birthday);
    const preset = PRESET_AVATARS.find((item) => item.src === baby.avatar);
    if (baby.avatar && !preset) {
      setCustomPhoto(baby.avatar);
      setAvatar(baby.avatar);
    } else {
      setAvatar(baby.gender === 'male' ? 'preset:boy' : 'preset:girl');
    }
  };

  const fetchBaby = async (id: string) => {
    try {
      const res = await babyApi.getOne(id);
      fillForm(res.data);
    } catch (error) {
      // 错误提示由全局拦截器统一 toast
    }
  };

  const handleChooseAvatar = async () => {
    const imageUrl = await chooseAndUploadImage();
    if (imageUrl) {
      // 重复上传只替换「我的照片」这一格，并自动选中
      setCustomPhoto(imageUrl);
      setAvatar(imageUrl);
    }
  };

  // 切换性别：未上传自定义照片时，默认头像跟随性别；已上传则不动
  const handleGenderChange = (next: 'male' | 'female') => {
    touchField('gender');
    setInvalid('');
    setGender(next);
    if (!avatar || avatar.startsWith('preset:')) {
      setAvatar(next === 'male' ? 'preset:boy' : 'preset:girl');
    }
  };

  const home = () => Taro.switchTab({ url: '/pages/index/index' });
  const back = () => (Taro.getCurrentPages().length > 1 ? Taro.navigateBack() : home());
  const handleBack = () => {
    if (submittingRef.current) return;
    if (!isEdit) void trackEvent('profile_skip', { started: started.current });
    void back();
  };

  const selectDate = (value: string) => {
    touchField('birthday');
    setBirthday(value);
    setInvalid('');
  };

  const handleSubmit = async () => {
    if (submittingRef.current || createdRef.current) return;
    const badMeasure = [birthHeight, birthWeight].some(
      (value) => value && (!Number.isFinite(Number(value)) || Number(value) <= 0),
    );
    const problem =
      !birthday || birthday > today
        ? 'birthday'
        : !gender
        ? 'gender'
        : isEdit && !name.trim()
        ? 'name'
        : !isEdit && badMeasure
        ? 'measure'
        : '';
    if (problem || !gender) {
      setInvalid(problem);
      if (problem === 'measure') setExpanded(true);
      if (!isEdit) void trackEvent('profile_invalid', { field: problem });
      Taro.nextTick(
        () =>
          void Taro.pageScrollTo({
            selector: '#field-' + problem,
            offsetTop: -110,
            duration: 200,
          }).catch(() => {}),
      );
      return;
    }
    submittingRef.current = true;
    setLoading(true);
    const preset = PRESET_AVATARS.find((item) => avatar === 'preset:' + item.key);
    const data = { name: name.trim() || '宝宝', gender, birthday, avatar: preset?.src || avatar };
    try {
      if (isEdit && babyId) {
        await updateBaby(babyId, data);
        await back();
        Taro.showToast({ title: '更新成功', icon: 'success' });
        return;
      }
      void trackEvent('profile_submit');
      const baby = await addBaby(data);
      createdRef.current = true;
      void trackEvent('baby_created', { source: 'onboarding', babyId: baby.id });
      if (birthWeight || birthHeight) {
        const [year, month, day] = birthday.split('-').map(Number);
        try {
          await recordApi.create({
            babyId: baby.id,
            type: 'height_weight',
            startTime: new Date(year, month - 1, day).toISOString(),
            weight: birthWeight ? Number(birthWeight) : undefined,
            height: birthHeight ? Number(birthHeight) : undefined,
          });
        } catch {
          void trackEvent('profile_measure_failed');
          await Taro.showModal({
            title: '档案已保存',
            content: '出生身高或体重未保存，可从首页的身高、体重入口补记。',
            showCancel: false,
          });
        }
      }
      if (intent?.birthday) useBabyStore.getState().setCurrentBaby(baby);
      if (intent?.key === 'birthday') {
        await home();
      } else if (intent && Taro.getCurrentPages().length > 1) {
        if (!intent.viewing) void trackEvent('first_record_resume', { type: intent.key });
        await Taro.redirectTo({ url: recordUrl(baby.id, intent.key, true) });
      } else if (babies.length) {
        await back();
      } else {
        await home();
      }
    } catch {
      if (createdRef.current) {
        // 建档已提交，跳转失败不能让用户重建一份。
        await home();
      } else if (!isEdit) {
        void trackEvent('profile_failed');
      }
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <View className={`edit-page${seniorMode ? ' senior-mode' : ''}`}>
      {/* 返回按钮：与微信胶囊同带对称、fixed 不随滚动 */}
      <View
        className="edit-back"
        style={{
          top: `${menuBand.top}px`,
          left: `${menuBand.leftInset}px`,
          width: `${menuBand.height}px`,
          height: `${menuBand.height}px`,
        }}
        onClick={handleBack}
      >
        <Text className="edit-back-icon">‹</Text>
      </View>

      <View className="edit-header" style={{ paddingTop: `${menuBand.top + menuBand.height + 14}px` }}>
        <View className="edit-header-copy">
          <Text className="edit-title">{isEdit ? '编辑宝宝' : '宝宝的小档案'}</Text>
          <Text className="edit-subtitle">
            {isEdit ? '修改资料后记得保存' : '选好生日和性别，就能开始记录。'}
          </Text>
        </View>
        <Image className="edit-illustration" src={editIllustration} mode="aspectFit" />
      </View>

      {firstProfile && familyAvailable && (
        <View
          className="profile-expand"
          onClick={() => {
            if (!submittingRef.current && !createdRef.current) {
              void Taro.navigateTo({ url: '/pages/family-join/index?from=profile' });
            }
          }}
        >
          <Text>家人已建档？一起用同一份记录</Text>
          <Text className="profile-expand-action">输入邀请码加入 ›</Text>
        </View>
      )}

      <View className="edit-card profile-main">
        <View id="field-birthday" className="profile-field">
          <View className="edit-label-row">
            <View className="edit-label-dot" />
            <Text className="edit-label">出生日期</Text>
            <Text className="profile-hint">用来计算月龄</Text>
          </View>
          <Picker
            mode="date"
            end={today}
            onChange={(e) => selectDate(e.detail.value)}
            value={birthday || today}
          >
            <View className="date-field">
              <Image className="date-field-icon" src={calendarPinkIcon} />
              <Text className={`date-field-text${birthday ? '' : ' placeholder'}`}>
                {birthday || '选择出生日期'}
              </Text>
              <Text className="date-field-arrow">›</Text>
            </View>
          </Picker>
          {!isEdit && (
            <View className="birthday-options">
              <View
                className={`birthday-choice${birthday === today ? ' active' : ''}`}
                onClick={() => selectDate(today)}
              >
                今天出生
              </View>
              <View
                className={`birthday-choice${birthday === yesterday ? ' active' : ''}`}
                onClick={() => selectDate(yesterday)}
              >
                昨天出生
              </View>
            </View>
          )}
          {invalid === 'birthday' && <Text className="field-error">请选择出生日期，不能晚于今天</Text>}
        </View>

        {/* 宝宝性别 */}
        <View id="field-gender" className="profile-field">
          <View className="edit-label-row">
            <View className="edit-label-dot" />
            <Text className="edit-label">宝宝性别</Text>
          </View>
          <View className="gender-row">
            <View
              className={`gender-option${gender === 'male' ? ' active' : ''}`}
              onClick={() => handleGenderChange('male')}
            >
              <Image className="gender-thumb" src={avatarBoy} mode="aspectFill" />
              <Text className={`gender-text${gender === 'male' ? ' active' : ''}`}>男孩</Text>
            </View>
            <View
              className={`gender-option${gender === 'female' ? ' active' : ''}`}
              onClick={() => handleGenderChange('female')}
            >
              <Image className="gender-thumb" src={avatarGirl} mode="aspectFill" />
              <Text className={`gender-text${gender === 'female' ? ' active' : ''}`}>女孩</Text>
            </View>
          </View>
          {invalid === 'gender' && <Text className="field-error">请选择宝宝性别</Text>}
        </View>

        {/* 宝宝昵称 */}
        <View id="field-name" className="profile-field">
          <View className="edit-label-row">
            <View className="edit-label-dot" />
            <Text className="edit-label">宝宝昵称{!isEdit && '（选填）'}</Text>
          </View>
          <View className="nickname-input-wrap">
            <Input
              className="nickname-input"
              placeholder={isEdit ? '请输入宝宝昵称' : '留空默认叫「宝宝」'}
              placeholderClass="nickname-placeholder"
              value={name}
              maxlength={10}
              onInput={(e) => {
                touchField('name');
                setName(e.detail.value);
                setInvalid('');
              }}
            />
            <Text className="nickname-count">{name.length}/10</Text>
          </View>
          {invalid === 'name' && <Text className="field-error">请填写宝宝昵称</Text>}
        </View>
      </View>

      {!isEdit && (
        <View className="profile-expand" onClick={() => setExpanded(!expanded)}>
          <Text>宝宝照片、出生身高体重（选填）</Text>
          <Text className="profile-expand-action">{expanded ? '收起' : '展开'}</Text>
        </View>
      )}
      {expanded && (
        <>
          {/* 宝宝头像 */}
          <View className="edit-card">
            <View className="edit-label-row">
              <View className="edit-label-dot" />
              <Text className="edit-label">宝宝头像</Text>
            </View>
            <View className="avatar-row">
              <View className="avatar-upload" onClick={handleChooseAvatar}>
                <View className="avatar-upload-circle">
                  <Image className="avatar-upload-icon" src={cameraPinkIcon} />
                </View>
                <Text className="avatar-upload-text">上传照片</Text>
              </View>
              {PRESET_AVATARS.map((preset) => {
                const active = avatar === `preset:${preset.key}`;
                return (
                  <View
                    key={preset.key}
                    className={`avatar-option${active ? ' active' : ''}`}
                    onClick={() => {
                      setAvatar(`preset:${preset.key}`);
                      handleGenderChange(preset.gender);
                    }}
                  >
                    <Image className="avatar-option-img" src={preset.src} mode="aspectFill" />
                    {active && (
                      <View className="avatar-check">
                        <Text className="avatar-check-icon">✓</Text>
                      </View>
                    )}
                  </View>
                );
              })}
              {/* 我的照片：上传后常驻一格（切回预设也不消失），重复上传只替换此格 */}
              {customPhoto !== '' && (
                <View
                  className={`avatar-option${avatar === customPhoto ? ' active' : ''}`}
                  onClick={() => setAvatar(customPhoto)}
                >
                  <Image className="avatar-option-img" src={customPhoto} mode="aspectFill" />
                  {avatar === customPhoto && (
                    <View className="avatar-check">
                      <Text className="avatar-check-icon">✓</Text>
                    </View>
                  )}
                </View>
              )}
            </View>
          </View>

          {!isEdit && (
            <View id="field-measure" className="edit-card">
              <View className="edit-label-row">
                <View className="edit-label-dot" />
                <Text className="edit-label">出生时的身高体重（选填）</Text>
              </View>
              <View className="birth-info-row">
                <View className="birth-info-field">
                  <Image className="birth-info-icon" src={scaleGrayIcon} />
                  <Input
                    className="birth-info-input"
                    type="digit"
                    placeholder="体重（kg）"
                    placeholderClass="birth-info-placeholder"
                    value={birthWeight}
                    onInput={(e) => setBirthWeight(e.detail.value)}
                  />
                </View>
                <View className="birth-info-field">
                  <Image className="birth-info-icon" src={rulerGrayIcon} />
                  <Input
                    className="birth-info-input"
                    type="digit"
                    placeholder="身高（cm）"
                    placeholderClass="birth-info-placeholder"
                    value={birthHeight}
                    onInput={(e) => setBirthHeight(e.detail.value)}
                  />
                </View>
              </View>
              {invalid === 'measure' && <Text className="field-error">请填写大于 0 的数字，或留空</Text>}
            </View>
          )}
        </>
      )}
      <View className="edit-footer">
        <View className="edit-submit" onClick={handleSubmit}>
          <Text className="edit-submit-text">
            {loading
              ? '正在保存…'
              : isEdit
              ? '保存修改'
              : intent?.submitText || '保存并开始记录'}
          </Text>
        </View>
        {firstProfile && (
          <View className="profile-later" onClick={handleBack}>
            暂不建档，先逛逛
          </View>
        )}
      </View>
    </View>
  );
}
