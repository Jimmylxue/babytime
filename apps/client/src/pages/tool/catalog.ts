import { CDN_ASSETS } from '../../config/assets'
import age from '../../assets/tool-icons/tool-age.svg'
import bag from '../../assets/tool-icons/tool-bag.svg'
import formula from '../../assets/tool-icons/tool-formula.svg'
import cost from '../../assets/tool-icons/tool-cost.svg'
import sleep from '../../assets/ui-icons/grid/icon-sleep.svg'
import clock from '../../assets/icons/clock-coral.svg'

export const ageTool = {
	key: 'age_calc', title: '月龄计算器', badge: '百天·周岁', iconSrc: age, tint: 'pink',
	path: '/pages/tool/age-calc/index',
	shareTitle: '宝宝月龄与出生天数计算器 · 查满月、百天、半岁和周岁日期',
	imageUrl: CDN_ASSETS.babyBearHeart,
}

export const dailyTools = {
	sleep: {
		key: 'sleep_calc', title: '睡眠时长', iconSrc: sleep, tint: 'blue',
		path: '/pages/tool/sleep-calc/index',
		shareTitle: '宝宝睡眠时长计算器 · 夜觉和小睡一共睡了多久？',
		imageUrl: CDN_ASSETS.sleepBaby,
	},
	feeding: {
		key: 'feeding_interval', title: '喂奶间隔', iconSrc: clock, tint: 'rose',
		path: '/pages/tool/feeding-interval/index',
		shareTitle: '喂奶间隔计算器 · 两次喂奶隔了多久？',
		imageUrl: CDN_ASSETS.feedingBaby,
	},
	formula: {
		key: 'formula_days', title: '奶粉喝多久', iconSrc: formula, tint: 'cream',
		path: '/pages/tool/formula-days/index',
		shareTitle: '一罐奶粉能喝多久？按每天用量算天数和每月用量',
		imageUrl: CDN_ASSETS.feedingBaby,
	},
	cost: {
		key: 'baby_cost', title: '奶粉尿布月费', iconSrc: cost, tint: 'mint',
		path: '/pages/tool/baby-cost/index',
		shareTitle: '奶粉、尿布每月费用计算器 · 算算一个月花多少钱',
		imageUrl: CDN_ASSETS.diaperBaby,
	},
	bag: {
		key: 'hospital_bag', title: '待产包清单', iconSrc: bag, tint: 'pink',
		path: '/pages/tool/hospital-bag/index',
		shareTitle: '待产包清单 · 入院资料、妈妈和宝宝用品逐项勾选',
		imageUrl: CDN_ASSETS.familyIllustration,
	},
}
