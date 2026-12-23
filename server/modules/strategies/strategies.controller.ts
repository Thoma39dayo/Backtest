import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import { StrategiesService } from './strategies.service';
import { CreateStrategyDto, UpdateStrategyDto } from './strategies.dto';
import type { Strategy, StrategyListResponse } from '@shared/api.interface';

@Controller('api/strategies')
@NeedLogin()
export class StrategiesController {
  constructor(private readonly strategiesService: StrategiesService) {}

  @Get()
  async list(): Promise<StrategyListResponse> {
    const items: Strategy[] = await this.strategiesService.list();
    return { items };
  }

  @Get(':id')
  async get(@Param('id') id: string): Promise<Strategy> {
    return this.strategiesService.get(id);
  }

  @Post()
  async create(@Body() dto: CreateStrategyDto): Promise<Strategy> {
    return this.strategiesService.create(dto);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateStrategyDto,
  ): Promise<Strategy> {
    return this.strategiesService.update(id, dto);
  }

  @Delete(':id')
  async remove(@Param('id') id: string): Promise<{ ok: true }> {
    await this.strategiesService.remove(id);
    return { ok: true };
  }
}
