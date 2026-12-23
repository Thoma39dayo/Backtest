import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import { DataImportService } from './data-import.service';
import { ImportPriceDataDto } from './data-import.dto';
import type {
  ImportPriceDataResponse,
  StoredPriceBar,
  SymbolListResponse,
} from '@shared/api.interface';

@Controller('api/data')
@NeedLogin()
export class DataImportController {
  constructor(private readonly dataImportService: DataImportService) {}

  @Get('symbols')
  async listSymbols(): Promise<SymbolListResponse> {
    const items = await this.dataImportService.listSymbols();
    return { items };
  }

  @Get('bars/:symbol')
  async getBars(
    @Param('symbol') symbol: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ): Promise<{ items: StoredPriceBar[] }> {
    const items = await this.dataImportService.getStoredBars(
      symbol,
      startDate,
      endDate,
    );
    return { items };
  }

  @Post('import')
  async importSymbol(
    @Body() dto: ImportPriceDataDto,
  ): Promise<ImportPriceDataResponse> {
    return this.dataImportService.importSymbol(dto);
  }

  @Delete('symbols/:symbol')
  async removeSymbol(
    @Param('symbol') symbol: string,
  ): Promise<{ symbol: string; deleted: number }> {
    return this.dataImportService.removeSymbol(symbol);
  }
}
