import { SlidersHorizontal } from "lucide-react";

const StrategyPage = () => {
  return (
    <div className="rise space-y-5">
      <div className="pb-4">
        <h1 className="font-display text-2xl font-semibold">策略配置</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          配置 Martin Luk 回调策略的均线、风险与过滤参数
        </p>
        <div className="paper-rule mt-4" />
      </div>
      <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card px-6 py-16 text-center">
        <SlidersHorizontal className="mb-3 h-8 w-8 text-muted-foreground" />
        <p className="text-sm font-medium">还没有策略配置</p>
        <p className="mt-1 text-sm text-muted-foreground">
          创建策略后即可调整参数并用于回测
        </p>
      </div>
    </div>
  );
};

export default StrategyPage;
