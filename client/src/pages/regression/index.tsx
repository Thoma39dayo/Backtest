import { GitCompareArrows } from "lucide-react";

const RegressionPage = () => {
  return (
    <div className="rise space-y-5">
      <div className="pb-4">
        <h1 className="font-display text-2xl font-semibold">回归测试</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          在多个时间窗口上批量回测，对比策略稳定性
        </p>
        <div className="paper-rule mt-4" />
      </div>
      <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card px-6 py-16 text-center">
        <GitCompareArrows className="mb-3 h-8 w-8 text-muted-foreground" />
        <p className="text-sm font-medium">还没有回归测试</p>
        <p className="mt-1 text-sm text-muted-foreground">
          配置窗口参数后运行回归测试，查看各窗口对比结果
        </p>
      </div>
    </div>
  );
};

export default RegressionPage;
