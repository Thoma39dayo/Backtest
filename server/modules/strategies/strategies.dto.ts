import {
  IsBoolean,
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
import type {
  CreateStrategyRequest,
  StrategyExtraParams,
  UpdateStrategyRequest,
} from '@shared/api.interface';

export class CreateStrategyDto implements CreateStrategyRequest {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(200)
  emaFast!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(300)
  emaMid!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(500)
  emaSlow!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  riskPerTrade!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  maxExposure!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  adrMin!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(-100)
  @Max(1000)
  gainMin1m!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(50)
  stopPctMin!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(50)
  stopPctMax!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  trimAtR!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  trimPct!: number;

  @IsBoolean()
  allowShort!: boolean;

  @IsOptional()
  @IsObject()
  params?: StrategyExtraParams;
}

export class UpdateStrategyDto implements UpdateStrategyRequest {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(200)
  emaFast?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(300)
  emaMid?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(500)
  emaSlow?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  riskPerTrade?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  maxExposure?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  adrMin?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-100)
  @Max(1000)
  gainMin1m?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(50)
  stopPctMin?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(50)
  stopPctMax?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  trimAtR?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  trimPct?: number;

  @IsOptional()
  @IsBoolean()
  allowShort?: boolean;

  @IsOptional()
  @IsObject()
  params?: StrategyExtraParams;
}
