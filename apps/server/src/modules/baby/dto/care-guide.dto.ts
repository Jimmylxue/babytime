import { IsInt, IsString, Max, MaxLength, Min } from 'class-validator';

export class CareGuideDto {
  @IsString()
  @MaxLength(4000)
  content: string;

  @IsInt()
  @Min(0)
  @Max(2147483646)
  version: number;
}
