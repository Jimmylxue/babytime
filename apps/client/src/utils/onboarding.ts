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
  if (key === 'photo') return '/pages/photo/index?' + params
  if (key === 'feeding' || key === 'sleep') return '/pages/' + key + '/index?' + params
  if (key === 'height' || key === 'weight') {
    return '/pages/record/index?type=height_weight&metric=' + key + '&' + params
  }
  return '/pages/record/index?type=' + encodeURIComponent(key) + '&' + params
}
