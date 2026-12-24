import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Loader2, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useForm, type SubmitHandler } from 'react-hook-form';
import { z } from 'zod';
import { Alert, AlertDescription } from '@client/src/components/ui/alert';
import { Button } from '@client/src/components/ui/button';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@client/src/components/ui/form';
import { Input } from '@client/src/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import {
  EXECUTION_MODES,
  EXECUTION_MODE_HINTS,
  EXECUTION_MODE_LABELS,
  REGRESSION_WINDOW_MODES,
  SYNTHETIC_LABEL,
  REGRESSION_WINDOW_MODE_LABELS,
  type CreateRegressionRequest,
  type ExecutionMode,
  type RegressionWindowMode,
  type Strategy,
  type SymbolSummary,
} from '@shared/api.interface';

const integerRangeField = (label: string, min: number, max: number) =>
  z.string().refine((text: string): boolean => {
    const trimmed: string = text.trim();
    if (trimmed === '') return false;
    const value: number = Number(trimmed);
    return Number.isInteger(value) && value >= min && value <= max;
  }, `${label}需为 ${min}–${max} 的整数`);

const regressionFormSchema = z.object({
  strategyId: z.string().min(1, '请选择策略'),
  symbol: z.string().min(1, '请选择标的'),
  windowDays: integerRangeField('窗口天数', 20, 500),
  stepDays: integerRangeField('步长', 1, 200),
  windowMode: z.enum(REGRESSION_WINDOW_MODES),
  executionMode: z.enum(EXECUTION_MODES),
  initialCapital: z.string().refine((text: string): boolean => {
    const trimmed: string = text.trim();
    if (trimmed === '') return true;
    const value: number = Number(trimmed);
    return Number.isFinite(value) && value > 0;
  }, '初始资金需为大于 0 的数值'),
});

type RegressionFormValues = z.input<typeof regressionFormSchema>;

const DEFAULT_FORM_VALUES: RegressionFormValues = {
  strategyId: '',
  symbol: '',
  windowDays: '60',
  stepDays: '20',
  windowMode: 'rolling',
  executionMode: 'next_open',
  initialCapital: '100000',
};

interface RegressionRunFormProps {
  strategies: Strategy[];
  symbols: SymbolSummary[];
  submitting: boolean;
  errorMessage: string | null;
  onSubmit: (dto: CreateRegressionRequest) => void;
}

const RegressionRunForm = ({
  strategies,
  symbols,
  submitting,
  errorMessage,
  onSubmit,
}: RegressionRunFormProps) => {
  const form = useForm<RegressionFormValues>({
    resolver: zodResolver(regressionFormSchema),
    defaultValues: DEFAULT_FORM_VALUES,
  });

  const noStrategies: boolean = strategies.length === 0;
  const noSymbols: boolean = symbols.length === 0;

  useEffect(() => {
    if (strategies.length === 0) return;
    if (form.getValues('strategyId') !== '') return;
    const preferred: Strategy | undefined =
      strategies.find((item: Strategy): boolean => item.isDefault) ??
      strategies[0];
    if (preferred) {
      form.setValue('strategyId', preferred.id);
    }
  }, [strategies, form]);

  const handleSubmit: SubmitHandler<RegressionFormValues> = (
    data: RegressionFormValues,
  ): void => {
    if (data.windowMode === 'walk_forward' && Number(data.stepDays) < 2) {
      form.setError('stepDays', { type: 'manual', message: '前进分析至少需要两个样本外交易日' });
      return;
    }
    const dto: CreateRegressionRequest = {
      strategyId: data.strategyId,
      symbol: data.symbol,
      windowDays: Number(data.windowDays),
      stepDays: Number(data.stepDays),
      windowMode: data.windowMode,
      executionMode: data.executionMode,
    };
    const capitalText: string = data.initialCapital.trim();
    if (capitalText !== '') {
      dto.initialCapital = Number(capitalText);
    }
    onSubmit(dto);
  };

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">运行回归测试</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            按固定窗口长度在行情上滑动，逐段回测并对比策略稳定性
          </p>
        </div>
        <Play className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
      </div>

      <Form {...form}>
        <form
          noValidate
          onSubmit={form.handleSubmit(handleSubmit)}
          className="mt-4 space-y-4"
        >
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
                  disabled={noStrategies || submitting}
                >
                  <FormControl>
                    <SelectTrigger
                      className="w-full"
                      onBlur={field.onBlur}
                      ref={field.ref}
                    >
                      <SelectValue
                        placeholder={noStrategies ? '暂无可用策略' : '选择策略'}
                      />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {strategies.map((item: Strategy) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.name}
                        {item.isDefault ? '（默认）' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {noStrategies ? (
                  <p className="text-xs text-muted-foreground">
                    还没有策略配置，请先
                    <Link
                      to="/strategy"
                      className="px-0.5 text-primary underline-offset-4 hover:underline"
                    >
                      前往策略配置
                    </Link>
                    创建策略
                  </p>
                ) : null}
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
                  onValueChange={field.onChange}
                  disabled={noSymbols || submitting}
                >
                  <FormControl>
                    <SelectTrigger
                      className="w-full"
                      onBlur={field.onBlur}
                      ref={field.ref}
                    >
                      <SelectValue
                        placeholder={noSymbols ? '暂无可用标的' : '选择标的'}
                      />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {symbols.map((item: SymbolSummary) => (
                      <SelectItem key={item.symbol} value={item.symbol}>
                        {item.symbol}
                        {item.isSynthetic ? ' · ' + SYNTHETIC_LABEL : ''}
                        <span className="tnum text-muted-foreground">
                          {item.barCount} 个交易日
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {noSymbols ? (
                  <p className="text-xs text-muted-foreground">
                    还没有行情数据，请先
                    <Link
                      to="/data"
                      className="px-0.5 text-primary underline-offset-4 hover:underline"
                    >
                      前往数据管理
                    </Link>
                    导入行情
                  </p>
                ) : null}
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="windowMode"
            render={({ field }) => (
              <FormItem>
                <FormLabel>窗口模式</FormLabel>
                <Select
                  value={field.value}
                  onValueChange={field.onChange}
                  disabled={submitting}
                >
                  <FormControl>
                    <SelectTrigger
                      className="w-full"
                      onBlur={field.onBlur}
                      ref={field.ref}
                    >
                      <SelectValue placeholder="选择窗口模式" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {REGRESSION_WINDOW_MODES.map(
                      (mode: RegressionWindowMode) => (
                        <SelectItem key={mode} value={mode}>
                          {REGRESSION_WINDOW_MODE_LABELS[mode]}
                        </SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>
                <FormDescription className="text-xs">
                  滚动窗口步长小于窗口时会重叠，重叠窗口不是独立样本；前进分析（walk_forward）会成对生成样本内 / 样本外窗口
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="executionMode"
            render={({ field }) => (
              <FormItem>
                <FormLabel>执行模式</FormLabel>
                <Select
                  value={field.value}
                  onValueChange={field.onChange}
                  disabled={submitting}
                >
                  <FormControl>
                    <SelectTrigger
                      className="w-full"
                      onBlur={field.onBlur}
                      ref={field.ref}
                    >
                      <SelectValue placeholder="选择执行模式" />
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
                <FormDescription className="text-xs">
                  {EXECUTION_MODE_HINTS[field.value]}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <div className="grid grid-cols-2 gap-3">
            <FormField
              control={form.control}
              name="windowDays"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>窗口天数</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={20}
                      max={500}
                      step={1}
                      className="tnum"
                      disabled={submitting}
                      {...field}
                    />
                  </FormControl>
                  <FormDescription className="text-xs">
                    20–500 个交易日
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="stepDays"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>步长</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={200}
                      step={1}
                      className="tnum"
                      disabled={submitting}
                      {...field}
                    />
                  </FormControl>
                  <FormDescription className="text-xs">
                    1–200 个交易日
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <FormField
            control={form.control}
            name="initialCapital"
            render={({ field }) => (
              <FormItem>
                <FormLabel>初始资金</FormLabel>
                <FormControl>
                  <Input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step={1000}
                    className="tnum"
                    disabled={submitting}
                    {...field}
                  />
                </FormControl>
                <FormDescription className="text-xs">
                  可选，默认 100000，留空时使用默认值
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          {errorMessage ? (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          ) : null}

          <Button
            type="submit"
            className="w-full"
            disabled={submitting || noStrategies || noSymbols}
          >
            {submitting ? <Loader2 className="animate-spin" /> : <Play />}
            {submitting ? '回归测试运行中…' : '运行回归测试'}
          </Button>
        </form>
      </Form>
    </section>
  );
};

export default RegressionRunForm;
