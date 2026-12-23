import {
  ArrayMaxSize,
  IsArray,
  IsNotEmpty,
  IsNumber,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import type { ImportPriceDataRequest, PriceBar } from '@shared/api.interface';

export class PriceBarDto implements PriceBar {
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'tradeDate 需为 YYYY-MM-DD' })
  tradeDate!: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  open!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  high!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  low!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  close!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  volume!: number;
}

export class ImportPriceDataDto implements ImportPriceDataRequest {
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  symbol!: string;

  @IsArray()
  @ArrayMaxSize(5000)
  @ValidateNested({ each: true })
  @Type(() => PriceBarDto)
  rows!: PriceBarDto[];
}
