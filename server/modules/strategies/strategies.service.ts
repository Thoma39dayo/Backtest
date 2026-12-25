import { ConflictException, Inject, Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PG_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, asc, desc, eq } from 'drizzle-orm';
import { strategy } from '@server/database/schema';
import type { Strategy, StrategyExtraParams } from '@shared/api.interface';
import { CreateStrategyDto, UpdateStrategyDto } from './strategies.dto';

type StrategyRow = typeof strategy.$inferSelect;

function toExtraParams(raw: unknown): StrategyExtraParams {
  const result: StrategyExtraParams = {};
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (typeof obj.anchorLookback === 'number') result.anchorLookback = obj.anchorLookback;
    if (typeof obj.emaConvergePct === 'number') result.emaConvergePct = obj.emaConvergePct;
    if (typeof obj.volumeSpikeRatio === 'number') result.volumeSpikeRatio = obj.volumeSpikeRatio;
  }
  return result;
}

function validateParams(params: StrategyExtraParams = {}): StrategyExtraParams {
  const { anchorLookback, emaConvergePct, volumeSpikeRatio } = params;
  if (anchorLookback !== undefined && (!Number.isInteger(anchorLookback) ||
      anchorLookback < 1 || anchorLookback > 500)) {
    throw new BadRequestException('锚定回看周期必须是 1 至 500 的整数');
  }
  if (emaConvergePct !== undefined && (!Number.isFinite(emaConvergePct) ||
      emaConvergePct < 0 || emaConvergePct > 100)) {
    throw new BadRequestException('EMA 收敛阈值须在 0 至 100 之间');
  }
  if (volumeSpikeRatio !== undefined && !Number.isFinite(volumeSpikeRatio)) {
    throw new BadRequestException('成交量倍数须为有效数字');
  }
  return toExtraParams(params);
}

function mapRow(row: StrategyRow): Strategy {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? null,
    version: row.version ?? '1.0',
    emaFast: row.emaFast,
    emaMid: row.emaMid,
    emaSlow: row.emaSlow,
    riskPerTrade: Number(row.riskPerTrade),
    maxExposure: Number(row.maxExposure),
    adrMin: Number(row.adrMin),
    gainMin1m: Number(row.gainMin1m),
    stopPctMin: Number(row.stopPctMin),
    stopPctMax: Number(row.stopPctMax),
    trimAtR: Number(row.trimAtR),
    trimPct: Number(row.trimPct),
    allowShort: row.allowShort,
    isDefault: row.isDefault,
    params: toExtraParams(row.params),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class StrategiesService {
  constructor(@Inject(PG_DATABASE) private readonly db: PostgresJsDatabase) {}

  async list(): Promise<Strategy[]> {
    const rows: StrategyRow[] = await this.db
      .select()
      .from(strategy)
      .orderBy(desc(strategy.isDefault), asc(strategy.createdAt));
    return rows.map(mapRow);
  }

  async get(id: string): Promise<Strategy> {
    const rows: StrategyRow[] = await this.db
      .select()
      .from(strategy)
      .where(eq(strategy.id, id))
      .limit(1);
    if (rows.length === 0) {
      throw new NotFoundException('策略不存在');
    }
    return mapRow(rows[0]);
  }

  async create(dto: CreateStrategyDto): Promise<Strategy> {
    if (dto.emaFast >= dto.emaMid || dto.emaMid >= dto.emaSlow) {
      throw new BadRequestException('均线周期需满足 快线 < 中线 < 慢线');
    }
    if (dto.stopPctMin > dto.stopPctMax) {
      throw new BadRequestException('最小止损需不大于最大止损');
    }
    const inserted: StrategyRow[] = await this.db
      .insert(strategy)
      .values({
        name: dto.name,
        description: dto.description ?? null,
        emaFast: dto.emaFast,
        emaMid: dto.emaMid,
        emaSlow: dto.emaSlow,
        riskPerTrade: String(dto.riskPerTrade),
        maxExposure: String(dto.maxExposure),
        adrMin: String(dto.adrMin),
        gainMin1m: String(dto.gainMin1m),
        stopPctMin: String(dto.stopPctMin),
        stopPctMax: String(dto.stopPctMax),
        trimAtR: String(dto.trimAtR),
        trimPct: String(dto.trimPct),
        allowShort: dto.allowShort,
        isDefault: false,
        params: validateParams(dto.params ?? {}),
      })
      .returning();
    return mapRow(inserted[0]);
  }

  async update(id: string, dto: UpdateStrategyDto): Promise<Strategy> {
    const existing = await this.get(id);
    const nextFast = dto.emaFast ?? existing.emaFast;
    const nextMid = dto.emaMid ?? existing.emaMid;
    const nextSlow = dto.emaSlow ?? existing.emaSlow;
    if (nextFast >= nextMid || nextMid >= nextSlow) {
      throw new BadRequestException('均线周期需满足 快线 < 中线 < 慢线');
    }
    const nextMin = dto.stopPctMin ?? existing.stopPctMin;
    const nextMax = dto.stopPctMax ?? existing.stopPctMax;
    if (nextMin > nextMax) {
      throw new BadRequestException('最小止损需不大于最大止损');
    }

    const patch: Partial<typeof strategy.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.description !== undefined) patch.description = dto.description;
    if (dto.emaFast !== undefined) patch.emaFast = dto.emaFast;
    if (dto.emaMid !== undefined) patch.emaMid = dto.emaMid;
    if (dto.emaSlow !== undefined) patch.emaSlow = dto.emaSlow;
    if (dto.riskPerTrade !== undefined) patch.riskPerTrade = String(dto.riskPerTrade);
    if (dto.maxExposure !== undefined) patch.maxExposure = String(dto.maxExposure);
    if (dto.adrMin !== undefined) patch.adrMin = String(dto.adrMin);
    if (dto.gainMin1m !== undefined) patch.gainMin1m = String(dto.gainMin1m);
    if (dto.stopPctMin !== undefined) patch.stopPctMin = String(dto.stopPctMin);
    if (dto.stopPctMax !== undefined) patch.stopPctMax = String(dto.stopPctMax);
    if (dto.trimAtR !== undefined) patch.trimAtR = String(dto.trimAtR);
    if (dto.trimPct !== undefined) patch.trimPct = String(dto.trimPct);
    if (dto.allowShort !== undefined) patch.allowShort = dto.allowShort;
    if (dto.params !== undefined) {
      patch.params = validateParams({ ...existing.params, ...dto.params });
    }

    const parametersChanged = Object.entries(patch).some(([key, value]) => {
      if (key === 'name' || key === 'description' || key === 'updatedAt') return false;
      if (key === 'params') return JSON.stringify(existing.params) !== JSON.stringify(value);
      return String(existing[key as keyof Strategy]) !== String(value);
    });
    if (parametersChanged) {
      const version = /^(\d+)\.(\d+)$/.exec(existing.version);
      if (!version) throw new ConflictException('无法递增旧版本号，请复制为新策略');
      patch.version = version[1] + '.' + (Number(version[2]) + 1);
      if (patch.version.length > 16) throw new ConflictException('版本号过长，请复制为新策略');
    }

    const updated: StrategyRow[] = await this.db
      .update(strategy)
      .set(patch)
      .where(and(eq(strategy.id, id), eq(strategy.version, existing.version)))
      .returning();
    if (updated.length === 0) {
      throw new ConflictException('策略已更改或删除，请刷新后重试');
    }
    return mapRow(updated[0]);
  }

  async remove(id: string): Promise<void> {
    const deleted: { id: string }[] = await this.db
      .delete(strategy)
      .where(eq(strategy.id, id))
      .returning({ id: strategy.id });
    if (deleted.length === 0) {
      throw new NotFoundException('策略不存在');
    }
  }
}
