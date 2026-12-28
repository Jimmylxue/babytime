import { formatDate } from './date'

// 游客点过的入口只在本次跳转中传递。只接受已知操作，不接收外部回跳地址。
const labels: Record<string, string> = {
  feeding: '喂奶', sleep: '睡眠', diaper: '尿布', food: '辅食',
  vaccine: '疫苗', temperature: '体温', weight: '体重', height: '身高',
  water: '喝水', bath: '洗澡', medicine: '用药', outdoor: '户外活动',
  photo: '相册',
}

export function recordIntent(type?: string, metric?: string) {
  const key = type === 'height_weight' ? metric : type
  if (!key || !Object.prototype.hasOwnProperty.call(labels, key)) return null
  return { key, label: labels[key], query: '?intent=' + key }
}

export function recordUrl(babyId: string, key: string, first = false) {
  const params = 'babyId=' + encodeURIComponent(babyId) + (first ? '&first=1' : '')
  if (key === 'vaccine_timeline') return '/pages/vaccine-timeline/index?babyId=' + encodeURIComponent(babyId)
  if (key === 'photo') return '/pages/photo/index?' + params
  if (key === 'feeding' || key === 'sleep') return '/pages/' + key + '/index?' + params
  if (key === 'height' || key === 'weight') {
    return '/pages/record/index?type=height_weight&metric=' + key + '&' + params
  }
  return '/pages/record/index?type=' + encodeURIComponent(key) + '&' + params
}

// 只在月龄计算器的建档和记录流程中预填生日，忽略外部传入的无效日期。
export function onboardingIntent(type?: string, birthday?: string) {
  const record = recordIntent(type)
  const label = type === 'vaccine_timeline' ? '疫苗时间轴'
    : type === 'birthday' ? '生日' : record?.label
  if (!type || !label) return null

  let prefill = ''
  if (birthday && ['birthday', 'feeding', 'sleep'].includes(type) &&
      /^\d{4}-\d{2}-\d{2}$/.test(birthday) && birthday >= '2010-01-01' && birthday <= formatDate(new Date())) {
    const [year, month, day] = birthday.split('-').map(Number)
    if (formatDate(new Date(year, month - 1, day)) === birthday) prefill = birthday
  }
  if (type === 'birthday' && !prefill) return null

  const viewing = type === 'photo' || type === 'vaccine_timeline'
  return {
    key: type, birthday: prefill, viewing,
    query: '?intent=' + type + (prefill ? '&birthday=' + prefill : ''),
    loginText: type === 'birthday' ? '登录后保存生日，自动更新月龄'
      : '登录后继续' + (viewing ? '查看' : '记录') + label,
    submitText: type === 'birthday' ? '保存生日并查看月龄'
      : '保存并' + (viewing ? '打开' : '记') + label,
  }
}
