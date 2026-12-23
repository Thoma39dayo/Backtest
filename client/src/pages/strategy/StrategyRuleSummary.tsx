import type { ReactNode } from 'react';
import {
  ArrowDownUp,
  Filter,
  Layers,
  Scissors,
  ShieldAlert,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@client/src/components/ui/card';

interface RuleItemProps {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}

const RuleItem = ({ icon: Icon, title, children }: RuleItemProps) => (
  <li className="flex gap-3 border-t border-border pt-3 first:border-t-0 first:pt-0">
    <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-sm bg-accent text-primary">
      <Icon className="size-3.5" />
    </span>
    <div className="min-w-0 space-y-0.5">
      <p className="text-[13px] font-medium text-foreground">{title}</p>
      <p className="text-xs leading-relaxed text-muted-foreground">{children}</p>
    </div>
  </li>
);

const StrategyRuleSummary = () => {
  return (
    <Card className="rounded-lg border-border bg-card shadow-sm">
      <CardHeader className="p-5 pb-3">
        <CardTitle className="font-display text-lg">策略规则摘要</CardTitle>
        <CardDescription>
          Martin Luk 回调策略的核心逻辑，对照上方参数理解每一步在做什么
        </CardDescription>
      </CardHeader>
      <CardContent className="p-5 pt-0">
        <ul className="space-y-3">
          <RuleItem icon={Filter} title="选股过滤">
            热门板块中，ADR 大于 <span className="tnum">5%</span>、近{' '}
            <span className="tnum">1 / 3 / 6</span> 个月涨幅不低于{' '}
            <span className="tnum">30%</span>，且保持更高的高点与更高的低点
          </RuleItem>
          <RuleItem icon={Layers} title="三层过滤入场">
            ① 价格 &gt; 快线 &gt; 中线 &gt; 慢线多头排列；② 回调到锚定 VWAP
            附近；③ 内包日、ORH 突破、EMA 收敛或收复支撑触发精准买点
          </RuleItem>
          <RuleItem icon={ShieldAlert} title="紧止损">
            止损设在入场当日低点或 5 分钟入场 K 线低点，典型止损{' '}
            <span className="tnum">1%–4%</span>，单笔风险控制在资金的{' '}
            <span className="tnum">0.5%</span>
          </RuleItem>
          <RuleItem icon={TrendingUp} title="9EMA 移动止损">
            走弱时以 <span className="tnum">9</span> EMA 移动止损保护利润，强趋势中交给{' '}
            <span className="tnum">21 / 50</span> EMA 跟随
          </RuleItem>
          <RuleItem icon={Scissors} title="3R 减仓">
            盈利达到 <span className="tnum">3R</span> 以上时减持{' '}
            <span className="tnum">10%–15%</span> 仓位，总敞口不超过{' '}
            <span className="tnum">35%</span>
          </RuleItem>
          <RuleItem icon={ArrowDownUp} title="做空镜像">
            空头排列下，反弹至下降锚定 VWAP 被拒即可做空，止损设在当日高点
          </RuleItem>
        </ul>
      </CardContent>
    </Card>
  );
};

export default StrategyRuleSummary;
