import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";

const BacktestDetailPage = () => {
  return (
    <div className="rise space-y-5">
      <Link
        to="/backtest"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        返回回测列表
      </Link>
      <div className="pb-4">
        <h1 className="font-display text-2xl font-semibold">回测详情</h1>
        <div className="paper-rule mt-4" />
      </div>
      <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card px-6 py-16 text-center">
        <p className="text-sm text-muted-foreground">未找到该回测记录</p>
      </div>
    </div>
  );
};

export default BacktestDetailPage;
