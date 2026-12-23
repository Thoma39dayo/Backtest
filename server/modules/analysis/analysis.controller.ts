import { Body, Controller, Post } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import { BacktestService } from '@server/modules/backtest/backtest.service';
import type { CompareBenchmarksResponse } from '@shared/api.interface';
import { CompareBenchmarksDto } from './analysis.dto';

@Controller('api/analysis')
@NeedLogin()
export class AnalysisController {
  constructor(private readonly backtestService: BacktestService) {}

  @Post('compare')
  compare(@Body() dto: CompareBenchmarksDto): Promise<CompareBenchmarksResponse> {
    return this.backtestService.compareBenchmarks({
      strategyId: dto.strategyId,
      symbols: dto.symbols,
      startDate: dto.startDate,
      endDate: dto.endDate,
      initialCapital: dto.initialCapital,
      executionMode: dto.executionMode,
      costs: dto.costs,
      persistRuns: dto.persistRuns,
    });
  }
}
