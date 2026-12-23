import { IsNotEmpty, IsNumber, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';
import type { CreateBacktestRequest } from '@shared/api.interface';

export class CreateBacktestDto implements CreateBacktestRequest {
  @IsString()
  @IsNotEmpty()
  strategyId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  symbol!: string;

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
}
