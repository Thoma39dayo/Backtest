import { useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { AlertCircle, Loader2, RotateCcw, Save } from 'lucide-react';
import { Alert, AlertDescription } from '@client/src/components/ui/alert';
import { Button } from '@client/src/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@client/src/components/ui/card';
import { Input } from '@client/src/components/ui/input';
import { Label } from '@client/src/components/ui/label';
import { Switch } from '@client/src/components/ui/switch';
import { Textarea } from '@client/src/components/ui/textarea';
import { fmtDate } from '@client/src/lib/format';
import type { Strategy, UpdateStrategyRequest } from '@shared/api.interface';
import {
  buildUpdateRequest,
  toFormValues,
  type StrategyFormValues,
} from './strategy-form';

interface StrategyFormProps {
  strategy: Strategy;
  saving: boolean;
  errorMessage: string | null;
  onSubmit: (dto: UpdateStrategyRequest) => void;
}

interface NumberFieldProps {
  id: string;
  label: string;
  unit: string;
  value: string;
  step?: string;
  onChange: (value: string) => void;
}

const NumberField = ({
  id,
  label,
  unit,
  value,
  step = 'any',
  onChange,
}: NumberFieldProps) => {
  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    onChange(event.target.value);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        <span className="text-xs text-muted-foreground">{unit}</span>
      </div>
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        step={step}
        value={value}
        onChange={handleChange}
        className="tnum"
      />
    </div>
  );
};

interface FormSectionProps {
  title: string;
  description: string;
  children: ReactNode;
}

const FormSection = ({ title, description, children }: FormSectionProps) => (
  <section className="space-y-3 border-t border-border pt-5 first:border-t-0 first:pt-0">
    <div>
      <h3 className="text-sm font-medium text-foreground">{title}</h3>
      <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
    </div>
    {children}
  </section>
);

const StrategyForm = ({
  strategy,
  saving,
  errorMessage,
  onSubmit,
}: StrategyFormProps) => {
  const [values, setValues] = useState<StrategyFormValues>(() =>
    toFormValues(strategy),
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  const patch = (partial: Partial<StrategyFormValues>): void => {
    setValues((prev: StrategyFormValues): StrategyFormValues => ({
      ...prev,
      ...partial,
    }));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const result = buildUpdateRequest(strategy, values);
    if (result.ok === false) {
      setValidationError(result.message);
      return;
    }
    setValidationError(null);
    onSubmit(result.dto);
  };

  const handleReset = (): void => {
    setValues(toFormValues(strategy));
    setValidationError(null);
  };

  const shownError: string | null = validationError ?? errorMessage;

  return (
    <Card className="rounded-lg border-border bg-card shadow-sm">
      <CardHeader className="p-5 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="font-display text-lg">策略参数</CardTitle>
          <span className="text-xs text-muted-foreground">
            最近更新 <span className="tnum">{fmtDate(strategy.updatedAt)}</span>
          </span>
        </div>
        <CardDescription>
          修改后保存即生效，后续回测与回归测试将使用新的参数
        </CardDescription>
      </CardHeader>
      <CardContent className="p-5 pt-0">
        <form noValidate onSubmit={handleSubmit} className="space-y-5">
          {shownError ? (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertDescription>{shownError}</AlertDescription>
            </Alert>
          ) : null}

          <FormSection
            title="基础信息"
            description="策略名称用于在回测与回归测试中区分不同参数组合"
          >
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="strategy-name">策略名称</Label>
                <Input
                  id="strategy-name"
                  value={values.name}
                  onChange={(event: ChangeEvent<HTMLInputElement>): void =>
                    patch({ name: event.target.value })
                  }
                  placeholder="例如：Martin Luk 回调策略"
                  className="max-w-md"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="strategy-description">策略说明</Label>
                <Textarea
                  id="strategy-description"
                  rows={3}
                  value={values.description}
                  onChange={(event: ChangeEvent<HTMLTextAreaElement>): void =>
                    patch({ description: event.target.value })
                  }
                  placeholder="记录这组参数的调整思路与适用场景"
                />
              </div>
            </div>
          </FormSection>

          <FormSection
            title="均线趋势过滤"
            description="要求价格 > 快线 > 中线 > 慢线，多头排列时才考虑入场"
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <NumberField
                id="emaFast"
                label="快线 EMA 周期"
                unit="周期"
                step="1"
                value={values.emaFast}
                onChange={(value: string): void => patch({ emaFast: value })}
              />
              <NumberField
                id="emaMid"
                label="中线 EMA 周期"
                unit="周期"
                step="1"
                value={values.emaMid}
                onChange={(value: string): void => patch({ emaMid: value })}
              />
              <NumberField
                id="emaSlow"
                label="慢线 EMA 周期"
                unit="周期"
                step="1"
                value={values.emaSlow}
                onChange={(value: string): void => patch({ emaSlow: value })}
              />
            </div>
          </FormSection>

          <FormSection
            title="动量与波动过滤"
            description="先筛掉波动不足或近期涨幅不够的标的"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField
                id="adrMin"
                label="最低 ADR"
                unit="%"
                value={values.adrMin}
                onChange={(value: string): void => patch({ adrMin: value })}
              />
              <NumberField
                id="gainMin1m"
                label="1 个月涨幅下限"
                unit="%"
                value={values.gainMin1m}
                onChange={(value: string): void => patch({ gainMin1m: value })}
              />
            </div>
          </FormSection>

          <FormSection
            title="风险与出场"
            description="控制单笔风险、总敞口与止盈节奏，并设定做空与精准触发参数"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField
                id="riskPerTrade"
                label="单笔风险"
                unit="%"
                value={values.riskPerTrade}
                onChange={(value: string): void =>
                  patch({ riskPerTrade: value })
                }
              />
              <NumberField
                id="maxExposure"
                label="最大总敞口"
                unit="%"
                value={values.maxExposure}
                onChange={(value: string): void =>
                  patch({ maxExposure: value })
                }
              />
              <NumberField
                id="stopPctMin"
                label="最小止损幅度"
                unit="%"
                value={values.stopPctMin}
                onChange={(value: string): void =>
                  patch({ stopPctMin: value })
                }
              />
              <NumberField
                id="stopPctMax"
                label="最大止损幅度"
                unit="%"
                value={values.stopPctMax}
                onChange={(value: string): void =>
                  patch({ stopPctMax: value })
                }
              />
              <NumberField
                id="trimAtR"
                label="减仓触发 R 倍数"
                unit="R"
                value={values.trimAtR}
                onChange={(value: string): void => patch({ trimAtR: value })}
              />
              <NumberField
                id="trimPct"
                label="减仓比例"
                unit="%"
                value={values.trimPct}
                onChange={(value: string): void => patch({ trimPct: value })}
              />
              <NumberField
                id="anchorLookback"
                label="锚定回看周期"
                unit="根 K 线"
                step="1"
                value={values.anchorLookback}
                onChange={(value: string): void =>
                  patch({ anchorLookback: value })
                }
              />
              <NumberField
                id="emaConvergePct"
                label="EMA 收敛阈值"
                unit="%"
                value={values.emaConvergePct}
                onChange={(value: string): void =>
                  patch({ emaConvergePct: value })
                }
              />
            </div>

            <div className="flex items-start justify-between gap-4 rounded-md border border-border bg-background px-3 py-2.5">
              <div className="min-w-0 space-y-1">
                <Label htmlFor="allowShort">允许做空</Label>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  关闭后只做多；开启后按空头排列的镜像规则做空，止损设当日高点
                </p>
              </div>
              <Switch
                id="allowShort"
                checked={values.allowShort}
                onCheckedChange={(checked: boolean): void =>
                  patch({ allowShort: checked })
                }
              />
            </div>
          </FormSection>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={handleReset}
              disabled={saving}
            >
              <RotateCcw />
              重置
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? (
                <Loader2 className="animate-spin" />
              ) : (
                <Save />
              )}
              {saving ? '保存中…' : '保存修改'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
};

export default StrategyForm;
