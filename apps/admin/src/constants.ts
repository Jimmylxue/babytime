// 与 apps/server/src/modules/record/entities/record.entity.ts 的 RecordType 保持一致
export const RECORD_TYPE_LABELS: Record<string, string> = {
	feeding: '喂奶',
	diaper: '尿布',
	sleep: '睡觉',
	food: '辅食',
	water: '喝水',
	temperature: '体温',
	height_weight: '身高体重',
	medicine: '用药',
	vaccine: '疫苗',
	bath: '洗澡',
	outdoor: '户外活动',
	other: '其他',
};

export const GENDER_LABELS: Record<string, string> = {
	male: '男宝宝',
	female: '女宝宝',
};

// 与 apps/server record.entity.ts 的 FeedingMethod / DiaperStatus 保持一致
export const FEEDING_METHOD_LABELS: Record<string, string> = {
	breast: '母乳',
	formula: '奶粉',
	mixed: '混合',
};

export const DIAPER_STATUS_LABELS: Record<string, string> = {
	wet: '尿了',
	dirty: '拉了',
	both: '都有',
};

// 与 packages/shared/src/milestoneCatalog.ts 的 MilestoneCategory 保持一致
export const MILESTONE_CATEGORY_LABELS: Record<string, string> = {
	motor: '大运动',
	fine: '精细动作',
	language: '语言',
	cognitive: '认知',
	social: '社交情感',
	daily: '生活能力',
	custom: '自定义',
};

// 与 apps/server 的 acquire 白名单保持一致：
// user.service 的 normalizeAcquisitionSource / notification.service 的 POSTER_QR_SCENES
export const ACQUISITION_SOURCE_LABELS: Record<string, string> = {
	album: '纪念册',
	daily: '日报',
	chart: '图表',
	family: '家庭邀请',
	milestone: '里程碑',
	weekly: '成长周报',
	handoff: '交接班',
};

/** 来源的中文名；null / 未知值一律显示为自然流入 */
export function formatSourceLabel(source: string | null | undefined): string {
	if (!source) return '自然流入';
	return ACQUISITION_SOURCE_LABELS[source] || source;
}

// 按出生日期计算月龄文案，如 "5个月" / "1岁3个月"
export function formatAge(birthday: string | null | undefined): string {
	if (!birthday) return '-';
	const birth = new Date(birthday);
	if (Number.isNaN(birth.getTime())) return '-';
	const now = new Date();
	let months = (now.getFullYear() - birth.getFullYear()) * 12 + (now.getMonth() - birth.getMonth());
	if (now.getDate() < birth.getDate()) months -= 1;
	if (months < 0) return '未出生';
	if (months === 0) return '不满1个月';
	if (months < 12) return `${months}个月`;
	const years = Math.floor(months / 12);
	const rest = months % 12;
	return rest === 0 ? `${years}岁` : `${years}岁${rest}个月`;
}
