import {
  MARTIN_LUK_DEFAULT,
  type Strategy,
  type UpdateStrategyRequest,
} from '@shared/api.interface';

export interface StrategyFormValues {
  name: string;
  description: string;
  emaFast: string;
  emaMid: string;
  emaSlow: string;
  riskPerTrade: string;
  maxExposure: string;
  adrMin: string;
  gainMin1m: string;
  stopPctMin: string;
  stopPctMax: string;
  trimAtR: string;
  trimPct: string;
  allowShort: boolean;
  anchorLookback: string;
  emaConvergePct: string;
}

interface ParsedFields {
  emaFast: number;
  emaMid: number;
  emaSlow: number;
  riskPerTrade: number;
  maxExposure: number;
  adrMin: number;
  gainMin1m: number;
  stopPctMin: number;
  stopPctMax: number;
  trimAtR: number;
  trimPct: number;
  anchorLookback: number;
  emaConvergePct: number;
}

interface NumberRule {
  label: string;
  min: number;
  max?: number;
  integer?: boolean;
}

type NumberResult = { ok: true; value: number } | { ok: false; message: string };

type FieldsResult =
  | { ok: true; fields: ParsedFields }
  | { ok: false; message: string };

export type UpdateRequestResult =
  | { ok: true; dto: UpdateStrategyRequest }
  | { ok: false; message: string };

export function toFormValues(strategy: Strategy): StrategyFormValues {
  return {
    name: strategy.name,
    description: strategy.description ?? '',
    emaFast: String(strategy.emaFast),
    emaMid: String(strategy.emaMid),
    emaSlow: String(strategy.emaSlow),
    riskPerTrade: String(strategy.riskPerTrade),
    maxExposure: String(strategy.maxExposure),
    adrMin: String(strategy.adrMin),
    gainMin1m: String(strategy.gainMin1m),
    stopPctMin: String(strategy.stopPctMin),
    stopPctMax: String(strategy.stopPctMax),
    trimAtR: String(strategy.trimAtR),
    trimPct: String(strategy.trimPct),
    allowShort: strategy.allowShort,
    anchorLookback: String(
      strategy.params?.anchorLookback ?? MARTIN_LUK_DEFAULT.params.anchorLookback,
    ),
    emaConvergePct: String(
      strategy.params?.emaConvergePct ?? MARTIN_LUK_DEFAULT.params.emaConvergePct,
    ),
  };
}

function parseNumber(raw: string, rule: NumberRule): NumberResult {
  const text: string = raw.trim();
  if (text === '') {
    return { ok: false, message: `${rule.label}不能为空` };
  }
  const value: number = Number(text);
  if (!Number.isFinite(value)) {
    return { ok: false, message: `${rule.label}必须是数字` };
  }
  if (value < rule.min) {
    return { ok: false, message: `${rule.label}不能小于 ${rule.min}` };
  }
  if (rule.max !== undefined && value > rule.max) {
    return { ok: false, message: `${rule.label}不能大于 ${rule.max}` };
  }
  if (rule.integer === true && !Number.isInteger(value)) {
    return { ok: false, message: `${rule.label}必须是整数` };
  }
  return { ok: true, value };
}

function parseFields(values: StrategyFormValues): FieldsResult {
  const emaFast = parseNumber(values.emaFast, {
    label: '快线 EMA 周期',
    min: 1,
    max: 500,
    integer: true,
  });
  if (emaFast.ok === false) return { ok: false, message: emaFast.message };

  const emaMid = parseNumber(values.emaMid, {
    label: '中线 EMA 周期',
    min: 1,
    max: 500,
    integer: true,
  });
  if (emaMid.ok === false) return { ok: false, message: emaMid.message };

  const emaSlow = parseNumber(values.emaSlow, {
    label: '慢线 EMA 周期',
    min: 1,
    max: 500,
    integer: true,
  });
  if (emaSlow.ok === false) return { ok: false, message: emaSlow.message };

  const riskPerTrade = parseNumber(values.riskPerTrade, {
    label: '单笔风险',
    min: 0,
    max: 100,
  });
  if (riskPerTrade.ok === false) return { ok: false, message: riskPerTrade.message };

  const maxExposure = parseNumber(values.maxExposure, {
    label: '最大总敞口',
    min: 0,
    max: 100,
  });
  if (maxExposure.ok === false) return { ok: false, message: maxExposure.message };

  const adrMin = parseNumber(values.adrMin, {
    label: '最低 ADR',
    min: 0,
    max: 100,
  });
  if (adrMin.ok === false) return { ok: false, message: adrMin.message };

  const gainMin1m = parseNumber(values.gainMin1m, {
    label: '1 个月涨幅下限',
    min: -100,
    max: 100000,
  });
  if (gainMin1m.ok === false) return { ok: false, message: gainMin1m.message };

  const stopPctMin = parseNumber(values.stopPctMin, {
    label: '最小止损幅度',
    min: 0,
    max: 100,
  });
  if (stopPctMin.ok === false) return { ok: false, message: stopPctMin.message };

  const stopPctMax = parseNumber(values.stopPctMax, {
    label: '最大止损幅度',
    min: 0,
    max: 100,
  });
  if (stopPctMax.ok === false) return { ok: false, message: stopPctMax.message };

  const trimAtR = parseNumber(values.trimAtR, {
    label: '减仓触发 R 倍数',
    min: 0,
    max: 100,
  });
  if (trimAtR.ok === false) return { ok: false, message: trimAtR.message };

  const trimPct = parseNumber(values.trimPct, {
    label: '减仓比例',
    min: 0,
    max: 100,
  });
  if (trimPct.ok === false) return { ok: false, message: trimPct.message };

  const anchorLookback = parseNumber(values.anchorLookback, {
    label: '锚定回看周期',
    min: 1,
    max: 500,
    integer: true,
  });
  if (anchorLookback.ok === false) {
    return { ok: false, message: anchorLookback.message };
  }

  const emaConvergePct = parseNumber(values.emaConvergePct, {
    label: 'EMA 收敛阈值',
    min: 0,
    max: 100,
  });
  if (emaConvergePct.ok === false) {
    return { ok: false, message: emaConvergePct.message };
  }

  if (!(emaFast.value < emaMid.value && emaMid.value < emaSlow.value)) {
    return { ok: false, message: '均线周期需满足：快线 < 中线 < 慢线' };
  }
  if (stopPctMin.value > stopPctMax.value) {
    return { ok: false, message: '最小止损幅度不能大于最大止损幅度' };
  }

  return {
    ok: true,
    fields: {
      emaFast: emaFast.value,
      emaMid: emaMid.value,
      emaSlow: emaSlow.value,
      riskPerTrade: riskPerTrade.value,
      maxExposure: maxExposure.value,
      adrMin: adrMin.value,
      gainMin1m: gainMin1m.value,
      stopPctMin: stopPctMin.value,
      stopPctMax: stopPctMax.value,
      trimAtR: trimAtR.value,
      trimPct: trimPct.value,
      anchorLookback: anchorLookback.value,
      emaConvergePct: emaConvergePct.value,
    },
  };
}

export function buildUpdateRequest(
  strategy: Strategy,
  values: StrategyFormValues,
): UpdateRequestResult {
  const name: string = values.name.trim();
  if (name === '') {
    return { ok: false, message: '策略名称不能为空' };
  }

  const parsed = parseFields(values);
  if (parsed.ok === false) {
    return { ok: false, message: parsed.message };
  }

  const dto: UpdateStrategyRequest = {
    name,
    description: values.description.trim(),
    emaFast: parsed.fields.emaFast,
    emaMid: parsed.fields.emaMid,
    emaSlow: parsed.fields.emaSlow,
    riskPerTrade: parsed.fields.riskPerTrade,
    maxExposure: parsed.fields.maxExposure,
    adrMin: parsed.fields.adrMin,
    gainMin1m: parsed.fields.gainMin1m,
    stopPctMin: parsed.fields.stopPctMin,
    stopPctMax: parsed.fields.stopPctMax,
    trimAtR: parsed.fields.trimAtR,
    trimPct: parsed.fields.trimPct,
    allowShort: values.allowShort,
    params: {
      ...strategy.params,
      anchorLookback: parsed.fields.anchorLookback,
      emaConvergePct: parsed.fields.emaConvergePct,
    },
  };

  return { ok: true, dto };
}
