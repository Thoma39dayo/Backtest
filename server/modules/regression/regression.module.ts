import { Module } from '@nestjs/common';
import { RegressionController } from './regression.controller';
import { RegressionService } from './regression.service';
import { StrategiesModule } from '@server/modules/strategies/strategies.module';
import { DataImportModule } from '@server/modules/data-import/data-import.module';
import { BacktestModule } from '@server/modules/backtest/backtest.module';

@Module({
  imports: [StrategiesModule, DataImportModule, BacktestModule],
  controllers: [RegressionController],
  providers: [RegressionService],
})
export class RegressionModule {}
