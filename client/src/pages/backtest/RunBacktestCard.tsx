import { useState } from 'react';
import dayjs from 'dayjs';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type SubmitHandler } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, CalendarIcon, Loader2, Play } from 'lucide-react';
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
import type {
  BacktestRunDetail,
  CreateBacktestRequest,
  Strategy,
  SymbolSummary,
} from '@shared/api.interface';
import { useCreateBacktest } from './useBacktests';

interface RunBacktestCardProps {
  strategies: Strategy[];
  symbols: SymbolSummary[];
}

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

const RunBacktestCard = ({ strategies, symbols }: RunBacktestCardProps) => {
  const navigate = useNavigate();
  const createMutation = useCreateBacktest();
  const [submitError, setSubmitError] = useState<string | null>(null);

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
            </div>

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
