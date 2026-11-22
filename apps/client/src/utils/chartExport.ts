/** 图表导出：生成分享海报并保存/分享 */
import Taro from '@tarojs/taro'
import { getSystemConfig } from './systemConfig'
import {
  renderChartPoster,
  ChartPosterOptions,
  POSTER_CANVAS_ID,
} from './chartPoster'
import {
  renderDailyPoster,
  DailyPosterOptions,
  DAILY_POSTER_CANVAS_ID,
} from './dailyPoster'
import { renderAlbumPoster, ALBUM_CANVAS_ID } from './albumPoster'
import {
  renderMilestonePoster,
  MilestonePosterOptions,
  MILESTONE_CANVAS_ID,
} from './milestonePoster'
import {
  renderWeeklyPoster,
  WEEKLY_POSTER_CANVAS_ID,
} from './weeklyPoster'
import type { AlbumData } from './albumData'
import type { WeeklyReportData } from './weeklyReportData'

export type { ChartPosterOptions }

/**
 * 将页面上的 Canvas 画布导出为临时图片文件。
 *
 * ⚠️ 必须显式传 `destWidth/destHeight = 位图尺寸`：
 * 微信文档里这俩的默认值是 `width × 屏幕像素密度`，而 2d 画布不传 width 时
 * 取的是**位图宽度**（已是 dpr 放大过的）—— 相当于把位图再插值放大 dpr 倍，
 * 照片类内容会明显发虚（纯色图表看不出来，纪念册这种带照片的一眼假）。
 * 显式 1:1 导出不做任何重采样，位图上是什么样导出来就是什么样。
 * fileType 显式给 png（默认值，但别依赖默认）。
 */
export function exportChartCanvas(canvasId: string): Promise<string> {
  return new Promise((resolve, reject) => {
    Taro.createSelectorQuery()
      .select(`#${canvasId}`)
      .fields({ node: true })
      .exec(res => {
        const r = (Array.isArray(res) ? res[0] : res) as { node?: any } | null
        if (!r || !r.node) {
          reject(new Error('图表未就绪'))
          return
        }
        const node = r.node
        // 不传 x/y/width/height：默认导出整张位图，
        // 导出结果与画布的 CSS 尺寸/位置完全解耦
        const options = {
          canvas: node,
          fileType: 'png' as const,
          destWidth: node.width,
          destHeight: node.height,
          success: (out: { tempFilePath: string }) => resolve(out.tempFilePath),
          fail: (err: { errMsg?: string }) =>
            reject(new Error(err?.errMsg || '导出失败')),
        }
        // 全局 API（基础库 2.7.0+）兼容性最好；部分环境没有 node.toTempFilePath
        if (typeof Taro.canvasToTempFilePath === 'function') {
          ;(Taro.canvasToTempFilePath as any)(options)
          return
        }
        if (typeof node.toTempFilePath === 'function') {
          node.toTempFilePath(options)
          return
        }
        reject(new Error('当前环境不支持导出图表'))
      })
  })
}

async function saveToAlbum(filePath: string) {
  try {
    await Taro.saveImageToPhotosAlbum({ filePath })
    Taro.showToast({ title: '已保存到相册', icon: 'success' })
  } catch (error) {
    const msg = String((error as Error)?.message || error)
    if (msg.includes('auth') || msg.includes('deny')) {
      const res = await Taro.showModal({
        title: '未获得相册权限',
        content: '保存图表需要相册权限，请在设置中开启',
        confirmText: '去设置',
      })
      if (res.confirm) {
        Taro.openSetting({})
      }
      return
    }
    Taro.showToast({ title: '保存失败，请重试', icon: 'none' })
  }
}

async function shareImage(filePath: string) {
  // 分享面板总闸（一键提审模式会强制视为关闭）：关闭时所有海报只保存到相册，
  // 导出能力保留——「分享给好友/朋友圈」才是审核点名的社交传播特征
  const config = await getSystemConfig()
  if (!config.shareEnabled) {
    await saveToAlbum(filePath)
    Taro.showToast({ title: '已保存到相册（分享暂未开启）', icon: 'none' })
    return
  }
  // 低版本基础库不支持分享图片菜单时，退化为保存到相册
  if (!Taro.canIUse('showShareImageMenu')) {
    await saveToAlbum(filePath)
    Taro.showToast({ title: '已保存，可在相册中分享', icon: 'none' })
    return
  }
  try {
    // menus 需要基础库 2.22.1+：shareAppMessage 发送给朋友、shareTimeline 分享到朋友圈
    // （朋友圈项仅 Android 出现，iOS 微信未开放，面板里只有发送给朋友/保存等）
    await Taro.showShareImageMenu({
      path: filePath,
      menus: ['shareAppMessage', 'shareTimeline'],
    } as any)
  } catch (error) {
    // 用户取消不提示；其他失败兜底为保存
    const msg = String((error as Error)?.message || '')
    if (msg.includes('cancel')) return
    await saveToAlbum(filePath)
    Taro.showToast({ title: '已保存，可在相册中分享', icon: 'none' })
  }
}

/** 海报投递的统一管线：loading → 渲染 → 导出 → 保存/分享 */
async function deliverPoster(
  render: () => Promise<void>,
  canvasId: string,
  action: 'save' | 'share',
  loadingTitle = '生成图片中',
) {
  Taro.showLoading({ title: loadingTitle, mask: true })
  let filePath: string
  try {
    await render()
    filePath = await exportChartCanvas(canvasId)
  } catch (error) {
    Taro.hideLoading()
    throw error
  }
  Taro.hideLoading()
  if (action === 'save') {
    await saveToAlbum(filePath)
  } else {
    await shareImage(filePath)
  }
}

/** 生成单图表分享海报，并执行保存或分享 */
export function deliverChartPoster(opts: ChartPosterOptions, action: 'save' | 'share') {
  return deliverPoster(() => renderChartPoster(opts), POSTER_CANVAS_ID, action)
}

/** 生成宝宝日报海报，并执行保存或分享 */
export function deliverDailyPoster(opts: DailyPosterOptions, action: 'save' | 'share') {
  return deliverPoster(() => renderDailyPoster(opts), DAILY_POSTER_CANVAS_ID, action)
}

/** 生成成长纪念册长图，并执行保存或分享 */
export function deliverAlbumPoster(
  data: AlbumData,
  action: 'save' | 'share',
  miniProgramCodeUrl?: string,
) {
  return deliverPoster(
    () => renderAlbumPoster(data, miniProgramCodeUrl),
    ALBUM_CANVAS_ID,
    action,
    '生成纪念册中',
  )
}

/** 生成里程碑纪念海报，并执行保存或分享 */
export function deliverMilestonePoster(
  opts: MilestonePosterOptions,
  action: 'save' | 'share',
) {
  return deliverPoster(
    () => renderMilestonePoster(opts),
    MILESTONE_CANVAS_ID,
    action,
    '生成纪念海报中',
  )
}

/** 生成成长周报长图，并执行保存或分享 */
export function deliverWeeklyPoster(
  data: WeeklyReportData,
  action: 'save' | 'share',
  miniProgramCodeUrl?: string,
) {
  return deliverPoster(
    () => renderWeeklyPoster(data, miniProgramCodeUrl),
    WEEKLY_POSTER_CANVAS_ID,
    action,
    '生成周报中',
  )
}
