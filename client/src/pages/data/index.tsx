import { Database } from "lucide-react";

const DataPage = () => {
  return (
    <div className="rise space-y-5">
      <div className="pb-4">
        <h1 className="font-display text-2xl font-semibold">数据管理</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          上传并管理历史 OHLCV 行情数据
        </p>
        <div className="paper-rule mt-4" />
      </div>
      <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card px-6 py-16 text-center">
        <Database className="mb-3 h-8 w-8 text-muted-foreground" />
        <p className="text-sm font-medium">还没有行情数据</p>
        <p className="mt-1 text-sm text-muted-foreground">
          导入 CSV 行情数据后即可开始回测
        </p>
      </div>
    </div>
  );
};

export default DataPage;
