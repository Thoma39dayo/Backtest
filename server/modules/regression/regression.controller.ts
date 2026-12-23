import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import { RegressionService } from './regression.service';
import { CreateRegressionDto } from './regression.dto';
import type {
  RegressionListResponse,
  RegressionRunDetail,
  RegressionRunSummary,
} from '@shared/api.interface';

@Controller('api/regression')
@NeedLogin()
export class RegressionController {
  constructor(private readonly regressionService: RegressionService) {}

  @Get('runs')
  async list(): Promise<RegressionListResponse> {
    const items: RegressionRunSummary[] = await this.regressionService.list();
    return { items };
  }

  @Get('runs/:id')
  async getDetail(@Param('id') id: string): Promise<RegressionRunDetail> {
    return this.regressionService.getDetail(id);
  }

  @Post('runs')
  async create(@Body() dto: CreateRegressionDto): Promise<RegressionRunDetail> {
    return this.regressionService.create(dto);
  }

  @Delete('runs/:id')
  async remove(@Param('id') id: string): Promise<{ ok: true }> {
    await this.regressionService.remove(id);
    return { ok: true };
  }
}
