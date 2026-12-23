import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import {
  EXECUTION_MODES,
  type CompareBenchmarksRequest,
  type EngineCostAssumptions,
} from '@shared/api.interface';

export class CompareBenchmarksDto implements CompareBenchmarksRequest {
  @IsString()
  @IsNotEmpty()
  strategyId!: string;

  @Transform(({ value }) => (Array.isArray(value) ? value : [value]))
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsString({ each: true })
  symbols!: string[];

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'startDate 需为 YYYY-MM-DD' })
  startDate!: string;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'endDate 需为 YYYY-MM-DD' })
  endDate!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1000)
  initialCapital?: number;

  @IsOptional()
  @IsString()
  @IsIn(EXECUTION_MODES)
  executionMode?: 'next_open' | 'same_close';

  @IsOptional()
  @IsObject()
  costs?: Partial<EngineCostAssumptions>;

  @IsOptional()
  @Transform(({ obj, key }) =>
    obj[key] === 'true' ? true : obj[key] === 'false' ? false : obj[key],
  )
  @IsBoolean()
  persistRuns?: boolean;
}
