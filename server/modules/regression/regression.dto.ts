import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import type { CreateRegressionRequest } from '@shared/api.interface';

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
}
