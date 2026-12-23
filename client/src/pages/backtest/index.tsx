import { LineChart } from "lucide-react";

const BacktestPage = () => {
  return (
    <div className="rise space-y-5">
      <div className="pb-4">
        <h1 className="font-display text-2xl font-semibold">回测</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          选择策略与行情数据，运行单次回测并查看绩效
        </p>
        <div className="paper-rule mt-4" />
      </div>
      <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card px-6 py-16 text-center">
        <LineChart className="mb-3 h-8 w-8 text-muted-foreground" />
        <p className="text-sm font-medium">还没有回测记录</p>
        <p className="mt-1 text-sm text-muted-foreground">
          运行一次回测后，权益曲线与交易明细会显示在这里
        </p>
      </div>
    </div>
  );
};

export default BacktestPage;
