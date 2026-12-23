import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  EXECUTION_MODES,
  REGRESSION_WINDOW_MODES,
  type CreateRegressionRequest,
  type EngineCostAssumptions,
} from '@shared/api.interface';

export class CreateRegressionDto implements CreateRegressionRequest {
  @IsString()
  @IsNotEmpty()
  strategyId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  symbol!: string;

  @Type(() => Number)
  @IsInt()
  @Min(20)
  @Max(500)
  windowDays!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  stepDays!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1000)
  initialCapital?: number;

  @IsOptional()
  @IsString()
  @IsIn(REGRESSION_WINDOW_MODES)
  windowMode?: 'rolling' | 'non_overlapping' | 'expanding' | 'walk_forward';

  @IsOptional()
  @IsString()
  @IsIn(EXECUTION_MODES)
  executionMode?: 'next_open' | 'same_close';

  @IsOptional()
  @IsObject()
  costs?: Partial<EngineCostAssumptions>;
}
