import {
	Entity,
	PrimaryGeneratedColumn,
	Column,
	Index,
	CreateDateColumn,
	UpdateDateColumn,
	ManyToOne,
	JoinColumn,
} from 'typeorm'
import { Baby } from '../../baby/entities/baby.entity'
import { decimalTransformer } from '../../../common/decimal.transformer'

// 记录类型
export enum RecordType {
	FEEDING = 'feeding', // 喂奶
	DIAPER = 'diaper', // 尿布
	SLEEP = 'sleep', // 睡觉
	FOOD = 'food', // 辅食
	WATER = 'water', // 喝水
	TEMPERATURE = 'temperature', // 体温
	HEIGHT_WEIGHT = 'height_weight', // 身高体重
	MEDICINE = 'medicine', // 用药
	VACCINE = 'vaccine', // 疫苗
	BATH = 'bath', // 洗澡
	OUTDOOR = 'outdoor', // 户外活动
	OTHER = 'other', // 其他
}

// 喂奶方式
export enum FeedingMethod {
	BREAST = 'breast', // 母乳
	FORMULA = 'formula', // 奶粉
	MIXED = 'mixed', // 混合
}

// 尿布状态
export enum DiaperStatus {
	WET = 'wet', // 尿了
	DIRTY = 'dirty', // 拉了
	BOTH = 'both', // 都有
}

@Entity('records')
@Index('idx_records_baby_type_start_time', ['babyId', 'type', 'startTime'])
// 后台看板的趋势与「今日记录数」只按 created_at 取范围，用不上上面那个以 baby_id 打头的索引
@Index('idx_records_created_at', ['createdAt'])
// 后台「记录明细」页按记录时间做全局日期范围过滤 + 倒序分页
@Index('idx_records_start_time', ['startTime'])
export class Record {
	@PrimaryGeneratedColumn('uuid')
	id: string

	@Column({ name: 'baby_id' })
	babyId: string

	@Column({ name: 'actor_user_id', nullable: true, comment: '实际创建记录的用户' })
	actorUserId: string

	@Column({
		type: 'enum',
		enum: RecordType,
	})
	type: RecordType

	@Column({ name: 'start_time', type: 'datetime' })
	startTime: Date

	@Column({ name: 'end_time', type: 'datetime', nullable: true })
	endTime: Date

	// 喂奶相关
	@Column({
		name: 'feeding_method',
		type: 'enum',
		enum: FeedingMethod,
		nullable: true,
	})
	feedingMethod: FeedingMethod

	@Column({ name: 'amount', type: 'int', nullable: true, comment: '奶量(ml)' })
	amount: number

	@Column({
		name: 'breast_amount',
		type: 'int',
		nullable: true,
		comment: '母乳量(ml)，混合喂养时使用',
	})
	breastAmount: number

	@Column({
		name: 'formula_amount',
		type: 'int',
		nullable: true,
		comment: '奶粉量(ml)，混合喂养时使用',
	})
	formulaAmount: number

	@Column({
		name: 'duration',
		type: 'int',
		nullable: true,
		comment: '时长(分钟)',
	})
	duration: number

	// 尿布相关
	@Column({
		name: 'diaper_status',
		type: 'enum',
		enum: DiaperStatus,
		nullable: true,
	})
	diaperStatus: DiaperStatus

	@Column({ name: 'diaper_image', nullable: true, comment: '尿布照片URL' })
	diaperImage: string

	@Column({
		name: 'diaper_analysis',
		type: 'json',
		nullable: true,
		comment: '便便图片观察结果',
	})
	diaperAnalysis: object

	// 辅食/饮水相关
	@Column({ name: 'food_name', nullable: true, comment: '辅食名称' })
	foodName: string

	/**
	 * 新食物观察反应（仅辅食记录有值）。
	 *
	 * 6–12 月龄加新食物要观察 3 天看过敏反应，这个字段记的就是「这次吃之后怎么样」。
	 * none/observe = 正常（继续观察）；reaction = 有反应（建议停 3 天再试或问医生）。
	 * 只记状态不记诊断 —— 具体是不是过敏由医生判断。
	 */
	@Column({
		name: 'food_reaction',
		type: 'enum',
		enum: ['none', 'observe', 'reaction'],
		nullable: true,
		comment: '新食物反应：none=无异常 / observe=继续观察 / reaction=有反应',
	})
	foodReaction: string

	/** 是否为首日尝试的新食物（前端据此算第几天） */
	@Column({
		name: 'food_is_new',
		type: 'boolean',
		default: false,
		comment: '是否为新食物首日',
	})
	foodIsNew: boolean

	// 体温
	@Column({
		name: 'temperature',
		type: 'decimal',
		precision: 4,
		scale: 1,
		nullable: true,
		comment: '体温(°C)',
		transformer: decimalTransformer,
	})
	temperature: number

	// 身高体重
	@Column({
		name: 'height',
		type: 'decimal',
		precision: 5,
		scale: 1,
		nullable: true,
		comment: '身高(cm)',
		transformer: decimalTransformer,
	})
	height: number

	@Column({
		name: 'weight',
		type: 'decimal',
		precision: 5,
		scale: 2,
		nullable: true,
		comment: '体重(kg)',
		transformer: decimalTransformer,
	})
	weight: number

	// 用药相关
	@Column({ name: 'medicine_name', nullable: true, comment: '药品名称' })
	medicineName: string

	@Column({ name: 'medicine_dose', nullable: true, comment: '用药剂量' })
	medicineDose: string

	// 疫苗相关
	@Column({ name: 'vaccine_name', nullable: true, comment: '疫苗名称' })
	vaccineName: string

	@Column({ name: 'vaccine_code', nullable: true, comment: '预置疫苗编码' })
	vaccineCode: string

	@Column({
		name: 'vaccine_dose',
		type: 'tinyint',
		nullable: true,
		comment: '疫苗剂次',
	})
	vaccineDose: number

	@Column({
		name: 'vaccine_schedule_item_id',
		nullable: true,
		comment: '疫苗计划节点ID',
	})
	vaccineScheduleItemId: string

	@Column({
		name: 'vaccine_schedule_version',
		nullable: true,
		comment: '疫苗计划版本',
	})
	vaccineScheduleVersion: string

	@Column({
		name: 'is_custom_vaccine',
		type: 'boolean',
		default: false,
		comment: '是否为自定义疫苗',
	})
	isCustomVaccine: boolean

	@Column({ name: 'vaccine_hospital', nullable: true, comment: '接种医院' })
	vaccineHospital: string

	// 户外活动
	@Column({ name: 'outdoor_location', nullable: true, comment: '活动地点' })
	outdoorLocation: string

	@Column({ name: 'note', type: 'text', nullable: true })
	note: string

	/**
	 * 记录配图（最多 9 张 URL 数组，转成 JSON 存）。
	 *
	 * 与尿布记录专门的 diaper_image 并存：diaper_image 是历史字段（尿布表单单独那张），
	 * 新配图对所有记录类型通用。删除记录时两者都要走 CDN 清理。
	 */
	@Column({
		name: 'photo_urls',
		type: 'json',
		nullable: true,
		comment: '记录配图 URL 数组（最多 9 张）',
	})
	photoUrls: string[]

	@ManyToOne(() => Baby)
	@JoinColumn({ name: 'baby_id' })
	baby: Baby

	@CreateDateColumn({ name: 'created_at' })
	createdAt: Date

	@UpdateDateColumn({ name: 'updated_at' })
	updatedAt: Date
}
