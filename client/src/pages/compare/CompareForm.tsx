import { useMemo } from 'react';
import dayjs from 'dayjs';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type SubmitHandler } from 'react-hook-form';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CalendarIcon,
  Loader2,
  Play,
} from 'lucide-react';
import { z } from 'zod';
import { Alert, AlertDescription } from '@client/src/components/ui/alert';
import { Button } from '@client/src/components/ui/button';
import { Calendar } from '@client/src/components/ui/calendar';
import { Checkbox } from '@client/src/components/ui/checkbox';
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
import { fmtDate } from '@client/src/lib/format';
import { cn } from '@client/src/lib/utils';
import {
  EXECUTION_MODES,
  EXECUTION_MODE_HINTS,
  EXECUTION_MODE_LABELS,
  type CompareBenchmarksRequest,
  type ExecutionMode,
  type Strategy,
  type SymbolSummary,
} from '@shared/api.interface';

const DEFAULT_COMPARE_SYMBOLS: string[] = [
  'NVDA',
  'MU',
  'AMD',
  'TSLA',
  'PLTR',
  'COIN',
  'SMCI',
  'META',
  'AAPL',
  'MSFT',
];

const BENCHMARK_SYMBOLS: string[] = ['SPY', 'QQQ'];
const MAX_SYMBOLS = 20;

const compareFormSchema = z
  .object({
    strategyId: z.string().min(1, '请选择策略'),
    startDate: z.string().min(1, '请选择开始日期'),
    endDate: z.string().min(1, '请选择结束日期'),
    initialCapital: z.string().refine((text: string): boolean => {
      const trimmed: string = text.trim();
      if (trimmed === '') return false;
      const value: number = Number(trimmed);
      return Number.isFinite(value) && value > 0;
    }, '初始资金需为大于 0 的数值'),
    executionMode: z.enum(EXECUTION_MODES),
    symbols: z
      .array(z.string())
      .min(1, '至少选择 1 个标的')
      .max(MAX_SYMBOLS, `最多选择 ${MAX_SYMBOLS} 个标的`),
  })
  .refine(
    (values): boolean =>
      values.startDate === '' ||
      values.endDate === '' ||
      values.startDate <= values.endDate,
    { message: '开始日期不能晚于结束日期', path: ['endDate'] },
  );

type CompareFormValues = z.input<typeof compareFormSchema>;
type CompareFormOutput = z.output<typeof compareFormSchema>;

interface SymbolOption {
  symbol: string;
  local: SymbolSummary | null;
}

interface CompareFormProps {
  strategies: Strategy[];
  symbols: SymbolSummary[];
  submitting: boolean;
  errorMessage: string | null;
  onSubmit: (dto: CompareBenchmarksRequest) => void;
}

const CompareForm = ({
  strategies,
  symbols,
  submitting,
  errorMessage,
  onSubmit,
}: CompareFormProps) => {
  const defaultStrategy: Strategy | undefined =
    strategies.find((item: Strategy): boolean => item.isDefault) ??
    strategies[0];

  const defaultRange: { startDate: string; endDate: string } = useMemo(() => {
    const localDefaults: SymbolSummary[] = symbols.filter(
      (item: SymbolSummary): boolean =>
        DEFAULT_COMPARE_SYMBOLS.includes(item.symbol),
    );
    const pool: SymbolSummary[] =
      localDefaults.length > 0 ? localDefaults : symbols;
    if (pool.length === 0) return { startDate: '', endDate: '' };
    const starts: string[] = pool
      .map((item: SymbolSummary): string => fmtDate(item.startDate))
      .sort();
    const ends: string[] = pool
      .map((item: SymbolSummary): string => fmtDate(item.endDate))
      .sort();
    return {
      startDate: starts[0],
      endDate: ends[ends.length - 1],
    };
  }, [symbols]);

  const symbolOptions: SymbolOption[] = useMemo<SymbolOption[]>(() => {
    const localMap: Map<string, SymbolSummary> = new Map<
      string,
      SymbolSummary
    >();
    symbols.forEach((item: SymbolSummary): void => {
      localMap.set(item.symbol, item);
    });
    const seen: Set<string> = new Set<string>();
    const options: SymbolOption[] = [];
    const pushOption = (symbol: string): void => {
      if (seen.has(symbol)) return;
      seen.add(symbol);
      options.push({ symbol, local: localMap.get(symbol) ?? null });
    };
    DEFAULT_COMPARE_SYMBOLS.forEach((symbol: string): void => {
      pushOption(symbol);
    });
    BENCHMARK_SYMBOLS.forEach((symbol: string): void => {
      pushOption(symbol);
    });
    symbols.forEach((item: SymbolSummary): void => {
      pushOption(item.symbol);
    });
    return options;
  }, [symbols]);

  const form = useForm<CompareFormValues, unknown, CompareFormOutput>({
    resolver: zodResolver(compareFormSchema),
    defaultValues: {
      strategyId: defaultStrategy?.id ?? '',
      startDate: defaultRange.startDate,
      endDate: defaultRange.endDate,
      initialCapital: '100000',
      executionMode: 'next_open',
      symbols: [...DEFAULT_COMPARE_SYMBOLS],
    },
  });

  const noStrategies: boolean = strategies.length === 0;
  const noSymbols: boolean = symbols.length === 0;

  const toggleSymbol = (
    symbol: string,
    current: string[],
    onChange: (value: string[]) => void,
  ): void => {
    if (current.includes(symbol)) {
      onChange(current.filter((item: string): boolean => item !== symbol));
      return;
    }
    if (current.length >= MAX_SYMBOLS) return;
    onChange([...current, symbol]);
  };

  const handleSubmit: SubmitHandler<CompareFormOutput> = (
    values: CompareFormOutput,
  ): void => {
    const dto: CompareBenchmarksRequest = {
      strategyId: values.strategyId,
      symbols: values.symbols,
      startDate: values.startDate,
      endDate: values.endDate,
      initialCapital: Number(values.initialCapital),
      executionMode: values.executionMode,
    };
    onSubmit(dto);
  };

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">运行基准对比</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            同一策略在多个标的上批量回测，并与买入持有、SPY、QQQ 同区间对比
          </p>
        </div>
        <Play className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
      </div>

      {noStrategies ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-dashed border-border bg-muted/30 px-4 py-3 text-sm">
          <span className="text-muted-foreground">
            还没有可用的策略配置，先准备一组策略参数再运行对比
          </span>
          <Link
            to="/strategy"
            className="text-primary underline-offset-4 hover:underline"
          >
            前往策略配置
          </Link>
        </div>
      ) : null}

      {noSymbols ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-dashed border-border bg-muted/30 px-4 py-3 text-sm">
          <span className="text-muted-foreground">
            本地还没有行情数据，对比会因缺少标的行情而失败，请先到数据管理下载行情
          </span>
          <Link
            to="/data"
            className="text-primary underline-offset-4 hover:underline"
          >
            前往数据管理
          </Link>
        </div>
      ) : null}

      <Form {...form}>
        <form
          noValidate
          onSubmit={form.handleSubmit(handleSubmit)}
          className="mt-4 space-y-4"
        >
          {errorMessage ? (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertDescription>{errorMessage}</AlertDescription>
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
                    disabled={noStrategies || submitting}
                  >
                    <FormControl>
                      <SelectTrigger
                        ref={field.ref}
                        onBlur={field.onBlur}
                        className="w-full"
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
                      disabled={submitting}
                      {...field}
                    />
                  </FormControl>
                  <FormDescription className="text-xs">
                    默认 100000，每个标的按同一初始资金独立回测
                  </FormDescription>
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
                          disabled={submitting}
                          className="w-full justify-start gap-2 font-normal"
                        >
                          <CalendarIcon className="h-4 w-4 text-muted-foreground" />
                          <span
                            className={
                              field.value ? 'tnum' : 'text-muted-foreground'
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
                          field.value ? dayjs(field.value).toDate() : undefined
                        }
                        defaultMonth={
                          field.value ? dayjs(field.value).toDate() : undefined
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
                          disabled={submitting}
                          className="w-full justify-start gap-2 font-normal"
                        >
                          <CalendarIcon className="h-4 w-4 text-muted-foreground" />
                          <span
                            className={
                              field.value ? 'tnum' : 'text-muted-foreground'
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
                          field.value ? dayjs(field.value).toDate() : undefined
                        }
                        defaultMonth={
                          field.value ? dayjs(field.value).toDate() : undefined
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
              name="executionMode"
              render={({ field }) => (
                <FormItem className="sm:col-span-2">
                  <FormLabel>执行模式</FormLabel>
                  <Select
                    value={field.value}
                    onValueChange={field.onChange}
                    disabled={submitting}
                  >
                    <FormControl>
                      <SelectTrigger
                        ref={field.ref}
                        onBlur={field.onBlur}
                        className="w-full"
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
          </div>

          <FormField
            control={form.control}
            name="symbols"
            render={({ field }) => (
              <FormItem>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="text-sm font-medium leading-none">
                    标的{' '}
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>
                  </div>
                  <span className="tnum text-xs text-muted-foreground">
                    已选 {field.value.length} / {MAX_SYMBOLS}
                  </span>
                </div>
                <div className="grid max-h-72 grid-cols-2 gap-2 overflow-y-auto rounded-md border border-border bg-background p-3 sm:grid-cols-3 lg:grid-cols-4">
                  {symbolOptions.map((option: SymbolOption) => {
                    const checked: boolean = field.value.includes(
                      option.symbol,
                    );
                    const local: SymbolSummary | null = option.local;
                    const atLimit: boolean =
                      !checked && field.value.length >= MAX_SYMBOLS;
                    return (
                      <label
                        key={option.symbol}
                        className={cn(
                          'flex cursor-pointer items-center gap-2 rounded-sm border px-2 py-1.5 text-sm transition-colors',
                          checked
                            ? 'border-primary/40 bg-accent text-primary'
                            : 'border-border hover:bg-muted/60',
                          submitting || atLimit
                            ? 'cursor-not-allowed opacity-60'
                            : '',
                        )}
                      >
                        <Checkbox
                          checked={checked}
                          aria-label={`选择 ${option.symbol}`}
                          disabled={submitting || atLimit}
                          onCheckedChange={(): void =>
                            toggleSymbol(
                              option.symbol,
                              field.value,
                              field.onChange,
                            )
                          }
                        />
                        <span className="min-w-0 flex-1">
                          <span className="tnum block truncate font-medium">
                            {option.symbol}
                          </span>
                          <span className="block truncate text-[11px] text-muted-foreground">
                            {local
                              ? `本地 ${local.barCount} 个交易日`
                              : '未导入行情'}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
                <FormDescription className="text-xs">
                  默认勾选工程验证的 10 个标的；可追加 SPY / QQQ 基准与本地已有标的，至少 1 个、最多 {MAX_SYMBOLS} 个
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <Button
            type="submit"
            className="w-full"
            disabled={submitting || noStrategies}
          >
            {submitting ? <Loader2 className="animate-spin" /> : <Play />}
            {submitting ? '对比运行中…' : '运行基准对比'}
          </Button>
        </form>
      </Form>
    </section>
  );
};

export default CompareForm;
