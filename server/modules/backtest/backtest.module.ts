import { Module } from '@nestjs/common';
import { BacktestController } from './backtest.controller';
import { BacktestService } from './backtest.service';
import { StrategiesModule } from '@server/modules/strategies/strategies.module';
import { DataImportModule } from '@server/modules/data-import/data-import.module';

@Module({
  imports: [StrategiesModule, DataImportModule],
  controllers: [BacktestController],
  providers: [BacktestService],
  exports: [BacktestService],
})
export class BacktestModule {}
