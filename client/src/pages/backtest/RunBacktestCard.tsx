import { useState } from 'react';
import dayjs from 'dayjs';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type SubmitHandler } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  CalendarIcon,
  ChevronDown,
  Loader2,
  Play,
  SlidersHorizontal,
} from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { logger } from '@lark-apaas/client-toolkit/logger';

import { Alert, AlertDescription } from '@client/src/components/ui/alert';
import { Button, buttonVariants } from '@client/src/components/ui/button';
import { Calendar } from '@client/src/components/ui/calendar';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@client/src/components/ui/card';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@client/src/components/ui/collapsible';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@client/src/components/ui/form';
import { Input } from '@client/src/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@client/src/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import { extractErrorMessage } from '@client/src/lib/api-error';
import { fmtDate } from '@client/src/lib/format';
import {
  DEFAULT_COST_ASSUMPTIONS,
  EXECUTION_MODE_HINTS,
  EXECUTION_MODE_LABELS,
  EXECUTION_MODES,
  isExecutionMode,
  type BacktestRunDetail,
  type CreateBacktestRequest,
  type ExecutionMode,
  type Strategy,
  type SymbolSummary,
} from '@shared/api.interface';
import { useCreateBacktest } from './useBacktests';

interface RunBacktestCardProps {
  strategies: Strategy[];
  symbols: SymbolSummary[];
}

const nonNegativeNumber = (label: string) =>
  z.string().refine(
    (text: string): boolean => {
      const value: number = Number(text);
      return text.trim() !== '' && Number.isFinite(value) && value >= 0;
    },
    `${label}必须为不小于 0 的数值`,
  );

const runBacktestSchema = z
  .object({
    strategyId: z.string().min(1, '请选择策略'),
    symbol: z.string().min(1, '请选择标的'),
    startDate: z.string().min(1, '请选择开始日期'),
    endDate: z.string().min(1, '请选择结束日期'),
    initialCapital: z.string().refine(
      (text: string): boolean => {
        const value: number = Number(text);
        return text.trim() !== '' && Number.isFinite(value) && value > 0;
      },
      '初始资金必须大于 0',
    ),
    executionMode: z.enum(EXECUTION_MODES),
    costs: z.object({
      commissionPerOrder: nonNegativeNumber('每笔佣金'),
      commissionPct: nonNegativeNumber('佣金比例'),
      slippagePct: nonNegativeNumber('滑点'),
      spreadPct: nonNegativeNumber('买卖价差'),
      borrowRateAnnualPct: nonNegativeNumber('借券年化利率'),
      riskFreeRatePct: nonNegativeNumber('无风险利率'),
    }),
  })
  .refine(
    (values): boolean =>
      values.startDate === '' ||
      values.endDate === '' ||
      values.startDate <= values.endDate,
    { message: '开始日期不能晚于结束日期', path: ['endDate'] },
  );

type RunBacktestFormValues = z.input<typeof runBacktestSchema>;
type RunBacktestFormOutput = z.output<typeof runBacktestSchema>;

type CostFieldName =
  | 'commissionPerOrder'
  | 'commissionPct'
  | 'slippagePct'
  | 'spreadPct'
  | 'borrowRateAnnualPct'
  | 'riskFreeRatePct';

interface CostFieldConfig {
  name: CostFieldName;
  label: string;
  hint: string;
}

const COST_FIELDS: CostFieldConfig[] = [
  {
    name: 'commissionPerOrder',
    label: '每笔佣金（美元）',
    hint: '按订单收取的固定佣金',
  },
  {
    name: 'commissionPct',
    label: '佣金比例（%）',
    hint: '按成交金额计提的佣金百分比',
  },
  {
    name: 'slippagePct',
    label: '滑点（%/次）',
    hint: '每次成交的滑点成本，默认 0.05',
  },
  {
    name: 'spreadPct',
    label: '买卖价差（%）',
    hint: '按买卖价差计提的成交成本',
  },
  {
    name: 'borrowRateAnnualPct',
    label: '借券年化（%）',
    hint: '做空持仓的年化借券费率',
  },
  {
    name: 'riskFreeRatePct',
    label: '无风险利率（%）',
    hint: '用于夏普 / 索提诺等比率计算',
  },
];

const executionHint = (mode: string): string => {
  if (isExecutionMode(mode)) return EXECUTION_MODE_HINTS[mode];
  return '';
};

const RunBacktestCard = ({ strategies, symbols }: RunBacktestCardProps) => {
  const navigate = useNavigate();
  const createMutation = useCreateBacktest();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [costsOpen, setCostsOpen] = useState<boolean>(false);

  const defaultStrategy: Strategy | undefined =
    strategies.find((item: Strategy): boolean => item.isDefault) ??
    strategies[0];
  const defaultSymbol: SymbolSummary | undefined = symbols[0];

  const form = useForm<RunBacktestFormValues, unknown, RunBacktestFormOutput>({
    resolver: zodResolver(runBacktestSchema),
    defaultValues: {
      strategyId: defaultStrategy?.id ?? '',
      symbol: defaultSymbol?.symbol ?? '',
      startDate: defaultSymbol ? fmtDate(defaultSymbol.startDate) : '',
      endDate: defaultSymbol ? fmtDate(defaultSymbol.endDate) : '',
      initialCapital: '100000',
      executionMode: 'next_open',
      costs: {
        commissionPerOrder: String(DEFAULT_COST_ASSUMPTIONS.commissionPerOrder),
        commissionPct: String(DEFAULT_COST_ASSUMPTIONS.commissionPct),
        slippagePct: String(DEFAULT_COST_ASSUMPTIONS.slippagePct),
        spreadPct: String(DEFAULT_COST_ASSUMPTIONS.spreadPct),
        borrowRateAnnualPct: String(DEFAULT_COST_ASSUMPTIONS.borrowRateAnnualPct),
        riskFreeRatePct: String(DEFAULT_COST_ASSUMPTIONS.riskFreeRatePct),
      },
    },
  });

  const handleSymbolChange = (
    value: string,
    onChange: (next: string) => void,
  ): void => {
    onChange(value);
    const summary: SymbolSummary | undefined = symbols.find(
      (item: SymbolSummary): boolean => item.symbol === value,
    );
    if (summary) {
      form.setValue('startDate', fmtDate(summary.startDate), {
        shouldValidate: true,
      });
      form.setValue('endDate', fmtDate(summary.endDate), {
        shouldValidate: true,
      });
    }
  };

  const handleSubmit: SubmitHandler<RunBacktestFormOutput> = (values): void => {
    setSubmitError(null);
    const payload: CreateBacktestRequest = {
      strategyId: values.strategyId,
      symbol: values.symbol,
      startDate: values.startDate,
      endDate: values.endDate,
      initialCapital: Number(values.initialCapital),
      executionMode: values.executionMode,
      costs: {
        commissionPerOrder: Number(values.costs.commissionPerOrder),
        commissionPct: Number(values.costs.commissionPct),
        slippagePct: Number(values.costs.slippagePct),
        spreadPct: Number(values.costs.spreadPct),
        borrowRateAnnualPct: Number(values.costs.borrowRateAnnualPct),
        riskFreeRatePct: Number(values.costs.riskFreeRatePct),
      },
    };
    createMutation.mutate(payload, {
      onSuccess: (detail: BacktestRunDetail): void => {
        toast.success('回测已完成');
        void navigate(`/backtest/${detail.id}`);
      },
      onError: (error: Error): void => {
        const message: string = extractErrorMessage(
          error,
          '运行回测失败，请稍后重试',
        );
        logger.error('运行回测失败', error);
        setSubmitError(message);
        toast.error(message);
      },
    });
  };

  if (strategies.length === 0 || symbols.length === 0) {
    return (
      <Card className="rounded-lg border-border bg-card p-5 shadow-sm">
        <div className="space-y-0.5">
          <h2 className="font-display text-lg font-semibold">运行回测</h2>
          <p className="text-sm text-muted-foreground">
            选择策略与标的区间，运行一次单窗口回测
          </p>
        </div>
        <div className="mt-4 space-y-3">
          {strategies.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-dashed border-border bg-muted/30 px-4 py-3 text-sm">
              <span className="text-muted-foreground">
                还没有可用的策略配置，先准备一组策略参数再运行回测
              </span>
              <Link
                to="/strategy"
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                去配置策略
              </Link>
            </div>
          ) : null}
          {symbols.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-dashed border-border bg-muted/30 px-4 py-3 text-sm">
              <span className="text-muted-foreground">
                还没有导入行情数据，先上传历史 OHLCV 再运行回测
              </span>
              <Link
                to="/data"
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                去导入行情
              </Link>
            </div>
          ) : null}
        </div>
      </Card>
    );
  }

  return (
    <Card className="rounded-lg border-border bg-card shadow-sm">
      <CardHeader className="p-5 pb-3">
        <CardTitle className="font-display text-lg">运行回测</CardTitle>
        <CardDescription>
          选择策略与标的区间，回测完成后进入详情查看绩效指标、权益曲线与交易明细
        </CardDescription>
      </CardHeader>
      <CardContent className="p-5 pt-0">
        <Form {...form}>
          <form
            noValidate
            onSubmit={form.handleSubmit(handleSubmit)}
            className="space-y-4"
          >
            {submitError ? (
              <Alert variant="destructive">
                <AlertCircle />
                <AlertDescription>{submitError}</AlertDescription>
              </Alert>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="strategyId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      策略{' '}
                      <span aria-hidden="true" className="text-destructive">
                        *
                      </span>
                    </FormLabel>
                    <Select
                      value={field.value}
                      onValueChange={field.onChange}
                    >
                      <FormControl>
                        <SelectTrigger
                          ref={field.ref}
                          onBlur={field.onBlur}
                          className="w-full"
                        >
                          <SelectValue placeholder="请选择策略" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {strategies.map((strategy: Strategy) => (
                          <SelectItem key={strategy.id} value={strategy.id}>
                            {strategy.name}
                            {strategy.isDefault ? '（默认）' : ''}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="symbol"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      标的{' '}
                      <span aria-hidden="true" className="text-destructive">
                        *
                      </span>
                    </FormLabel>
                    <Select
                      value={field.value}
                      onValueChange={(value: string): void =>
                        handleSymbolChange(value, field.onChange)
                      }
                    >
                      <FormControl>
                        <SelectTrigger
                          ref={field.ref}
                          onBlur={field.onBlur}
                          className="w-full"
                        >
                          <SelectValue placeholder="请选择标的" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {symbols.map((item: SymbolSummary) => (
                          <SelectItem key={item.symbol} value={item.symbol}>
                            <span className="tnum">{item.symbol}</span>
                            <span className="tnum text-xs text-muted-foreground">
                              · {fmtDate(item.startDate)} ~ {fmtDate(item.endDate)}
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="startDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      开始日期{' '}
                      <span aria-hidden="true" className="text-destructive">
                        *
                      </span>
                    </FormLabel>
                    <Popover>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            type="button"
                            variant="outline"
                            className="w-full justify-start gap-2 font-normal"
                          >
                            <CalendarIcon className="h-4 w-4 text-muted-foreground" />
                            <span
                              className={
                                field.value
                                  ? 'tnum'
                                  : 'text-muted-foreground'
                              }
                            >
                              {field.value || '请选择开始日期'}
                            </span>
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={
                            field.value
                              ? dayjs(field.value).toDate()
                              : undefined
                          }
                          defaultMonth={
                            field.value
                              ? dayjs(field.value).toDate()
                              : undefined
                          }
                          onSelect={(date?: Date): void => {
                            if (date) {
                              field.onChange(dayjs(date).format('YYYY-MM-DD'));
                            }
                          }}
                        />
                      </PopoverContent>
                    </Popover>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="endDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      结束日期{' '}
                      <span aria-hidden="true" className="text-destructive">
                        *
                      </span>
                    </FormLabel>
                    <Popover>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            type="button"
                            variant="outline"
                            className="w-full justify-start gap-2 font-normal"
                          >
                            <CalendarIcon className="h-4 w-4 text-muted-foreground" />
                            <span
                              className={
                                field.value
                                  ? 'tnum'
                                  : 'text-muted-foreground'
                              }
                            >
                              {field.value || '请选择结束日期'}
                            </span>
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={
                            field.value
                              ? dayjs(field.value).toDate()
                              : undefined
                          }
                          defaultMonth={
                            field.value
                              ? dayjs(field.value).toDate()
                              : undefined
                          }
                          onSelect={(date?: Date): void => {
                            if (date) {
                              field.onChange(dayjs(date).format('YYYY-MM-DD'));
                            }
                          }}
                        />
                      </PopoverContent>
                    </Popover>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="initialCapital"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      初始资金（美元）{' '}
                      <span aria-hidden="true" className="text-destructive">
                        *
                      </span>
                    </FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="any"
                        placeholder="100000"
                        className="tnum"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="executionMode"
                render={({ field }) => {
                  const hint: string = executionHint(field.value);
                  const isSameClose: boolean = field.value === 'same_close';
                  return (
                    <FormItem className="sm:col-span-2">
                      <FormLabel>执行模式</FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl>
                          <SelectTrigger
                            ref={field.ref}
                            onBlur={field.onBlur}
                            className="w-full"
                          >
                            <SelectValue placeholder="请选择执行模式" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {EXECUTION_MODES.map((mode: ExecutionMode) => (
                            <SelectItem key={mode} value={mode}>
                              {EXECUTION_MODE_LABELS[mode]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {hint ? (
                        <p className="text-xs text-muted-foreground">{hint}</p>
                      ) : null}
                      {isSameClose ? (
                        <Alert variant="warning" className="mt-1">
                          <AlertTriangle />
                          <AlertDescription>
                            含前视偏差，仅研究对照：信号与成交都发生在同一收盘价，实盘无法复现该成交价。
                          </AlertDescription>
                        </Alert>
                      ) : null}
                      <FormMessage />
                    </FormItem>
                  );
                }}
              />
            </div>

            <Collapsible
              open={costsOpen}
              onOpenChange={setCostsOpen}
              className="rounded-md border border-border bg-muted/20"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div className="space-y-0.5">
                  <h3 className="flex items-center gap-1.5 text-sm font-medium">
                    <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />
                    交易成本假设
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    默认佣金为 0、单次滑点 0.05%，可按实际券商费率与借贷成本调整
                  </p>
                </div>
                <CollapsibleTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={
                      costsOpen ? '收起交易成本假设' : '展开交易成本假设'
                    }
                  >
                    {costsOpen ? '收起' : '展开'}
                    <ChevronDown
                      className={
                        costsOpen
                          ? 'h-4 w-4 rotate-180 transition-transform'
                          : 'h-4 w-4 transition-transform'
                      }
                    />
                  </Button>
                </CollapsibleTrigger>
              </div>
              <CollapsibleContent>
                <div className="grid gap-4 border-t border-border px-4 py-4 sm:grid-cols-2 lg:grid-cols-3">
                  {COST_FIELDS.map((item: CostFieldConfig) => (
                    <FormField
                      key={item.name}
                      control={form.control}
                      name={`costs.${item.name}`}
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{item.label}</FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              inputMode="decimal"
                              min={0}
                              step="any"
                              placeholder="0"
                              className="tnum"
                              {...field}
                            />
                          </FormControl>
                          <p className="text-xs text-muted-foreground">
                            {item.hint}
                          </p>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  ))}
                </div>
              </CollapsibleContent>
            </Collapsible>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
                {createMutation.isPending ? '回测运行中…' : '运行回测'}
              </Button>
            </div>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
};

export default RunBacktestCard;
