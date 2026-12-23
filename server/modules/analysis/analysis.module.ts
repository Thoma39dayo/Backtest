import { Module } from '@nestjs/common';
import { BacktestModule } from '@server/modules/backtest/backtest.module';
import { AnalysisController } from './analysis.controller';

@Module({
  imports: [BacktestModule],
  controllers: [AnalysisController],
})
export class AnalysisModule {}
