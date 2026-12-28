import { CDN_ASSETS } from '../../config/assets'
import age from '../../assets/tool-icons/tool-age.svg'
import bag from '../../assets/tool-icons/tool-bag.svg'
import formula from '../../assets/tool-icons/tool-formula.svg'
import cost from '../../assets/tool-icons/tool-cost.svg'

export const ageTool = {
	key: 'age_calc', title: '月龄计算器', iconSrc: age, tint: 'pink',
	path: '/pages/tool/age-calc/index',
	shareTitle: '宝宝月龄与出生天数计算器 · 查满月、百天、半岁和周岁日期',
	imageUrl: CDN_ASSETS.babyBearHeart,
}

export const dailyTools = {
	formula: {
		key: 'formula_days', title: '奶粉喝多久', iconSrc: formula, tint: 'cream',
		path: '/pages/tool/formula-days/index',
		shareTitle: '一罐奶粉能喝多久？按每天用量算天数和每月用量',
		imageUrl: CDN_ASSETS.feedingBaby,
	},
	cost: {
		key: 'baby_cost', title: '奶粉尿布费', iconSrc: cost, tint: 'mint',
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
