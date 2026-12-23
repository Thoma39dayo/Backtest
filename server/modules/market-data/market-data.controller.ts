import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import { MarketDataService } from './market-data.service';
import { BatchDownloadDto, DownloadMarketDataDto } from './market-data.dto';
import type {
  BatchDownloadResponse,
  CompletenessReport,
  DownloadMarketDataResponse,
  MarketDataProviderListResponse,
  SymbolSearchResponse,
} from '@shared/api.interface';

@Controller('api/market-data')
@NeedLogin()
export class MarketDataController {
  constructor(private readonly marketDataService: MarketDataService) {}

  @Get('providers')
  listProviders(): MarketDataProviderListResponse {
    return this.marketDataService.listProviders();
  }

  @Get('search')
  searchSymbols(@Query('q') q?: string): Promise<SymbolSearchResponse> {
    return this.marketDataService.searchSymbols(q ?? '');
  }

  @Get('completeness/:symbol')
  completeness(@Param('symbol') symbol: string): Promise<CompletenessReport> {
    return this.marketDataService.completeness(symbol);
  }

  @Post('download')
  download(
    @Body() dto: DownloadMarketDataDto,
  ): Promise<DownloadMarketDataResponse> {
    return this.marketDataService.download({
      symbol: dto.symbol,
      startDate: dto.startDate,
      endDate: dto.endDate,
      provider: dto.provider,
      incremental: dto.incremental,
    });
  }

  @Post('download-batch')
  downloadBatch(@Body() dto: BatchDownloadDto): Promise<BatchDownloadResponse> {
    return this.marketDataService.downloadBatch({
      symbols: dto.symbols,
      startDate: dto.startDate,
      endDate: dto.endDate,
      provider: dto.provider,
      incremental: dto.incremental,
    });
  }
}
