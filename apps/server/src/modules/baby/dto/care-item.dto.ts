import { IsBoolean, IsIn, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateCareItemDto {
  @IsIn(['task', 'supply']) kind: string;
  @IsString() @MinLength(1) @MaxLength(100) title: string;
}

export class UpdateCareItemDto {
  @IsBoolean() done: boolean;
}
