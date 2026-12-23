import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import { BacktestService } from './backtest.service';
import { CreateBacktestDto } from './backtest.dto';
import type {
  BacktestListResponse,
  BacktestRunDetail,
  BacktestRunSummary,
} from '@shared/api.interface';

@Controller('api/backtest')
@NeedLogin()
export class BacktestController {
  constructor(private readonly backtestService: BacktestService) {}

  @Get('runs')
  async list(): Promise<BacktestListResponse> {
    const items: BacktestRunSummary[] = await this.backtestService.list();
    return { items };
  }

  @Get('runs/:id')
  async getDetail(@Param('id') id: string): Promise<BacktestRunDetail> {
    return this.backtestService.getDetail(id);
  }

  @Post('runs')
  async create(@Body() dto: CreateBacktestDto): Promise<BacktestRunDetail> {
    return this.backtestService.execute({
      strategyId: dto.strategyId,
      symbol: dto.symbol,
      startDate: dto.startDate,
      endDate: dto.endDate,
      initialCapital: dto.initialCapital,
      executionMode: dto.executionMode,
      costs: dto.costs,
    });
  }

  @Delete('runs/:id')
  async remove(@Param('id') id: string): Promise<{ ok: true }> {
    await this.backtestService.remove(id);
    return { ok: true };
  }
}
