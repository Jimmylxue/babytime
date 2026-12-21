import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export const FEATURE_CATEGORIES = ['idea', 'improvement', 'problem'] as const;
export const FEATURE_STATUSES = [
  'evaluating',
  'planned',
  'in_progress',
  'shipped',
  'not_planned',
  'hidden',
] as const;
export type FeatureCategory = (typeof FEATURE_CATEGORIES)[number];
export type FeatureStatus = (typeof FEATURE_STATUSES)[number];

export class CreateFeatureRequestDto {
  @IsIn(FEATURE_CATEGORIES, { message: '请选择需求类型' })
  category: FeatureCategory;

  @IsString()
  @MinLength(4, { message: '标题至少 4 个字' })
  @MaxLength(60, { message: '标题最多 60 个字' })
  title: string;

  @IsString()
  @MinLength(10, { message: '请至少用 10 个字说明想法' })
  @MaxLength(1500, { message: '说明最多 1500 个字' })
  content: string;
}

export class UpdateFeatureRequestDto {
  @IsOptional()
  @IsIn(FEATURE_STATUSES, { message: '需求状态不正确' })
  status?: FeatureStatus;

  @IsOptional()
  @IsString()
  @MaxLength(2000, { message: '官方回复最多 2000 个字' })
  officialReply?: string;
}
