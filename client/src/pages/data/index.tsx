import React, { useState } from 'react';

import CandlestickCard from './CandlestickCard';
import CompletenessCard from './CompletenessCard';
import CsvUploadCard from './CsvUploadCard';
import DeleteSymbolDialog from './DeleteSymbolDialog';
import DownloadPanel from './DownloadPanel';
import SymbolsCard from './SymbolsCard';

const SELECT_HINT: string = '选择一个标的查看 K 线与完整性';

const DataPage: React.FC = () => {
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);

  const handleRequestDelete = (symbol: string): void => {
    setPendingDelete(symbol);
    if (selectedSymbol === symbol) {
      setSelectedSymbol(null);
    }
  };

  const handleSelectSymbol = (symbol: string): void => {
    setSelectedSymbol(symbol);
  };

  const handleGoUpload = (): void => {
    const section = document.getElementById('csv-upload');
    section?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleGoDownload = (): void => {
    const section = document.getElementById('download-panel');
    section?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="rise space-y-6">
      <div className="pb-4">
        <h1 className="font-display text-2xl font-semibold">数据管理</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          管理回测使用的历史 OHLCV 行情数据
        </p>
        <div className="paper-rule mt-4" />
      </div>

      <SymbolsCard
        selectedSymbol={selectedSymbol}
        onSelectSymbol={handleSelectSymbol}
        onRequestDelete={handleRequestDelete}
        onGoUpload={handleGoUpload}
        onGoDownload={handleGoDownload}
      />

      {selectedSymbol ? (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
          <CandlestickCard symbol={selectedSymbol} />
          <CompletenessCard symbol={selectedSymbol} />
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-border bg-card px-4 py-4 text-sm text-muted-foreground">
          {SELECT_HINT}
        </div>
      )}

      <DownloadPanel />

      <CsvUploadCard />

      <DeleteSymbolDialog
        symbol={pendingDelete}
        onClose={(): void => setPendingDelete(null)}
      />
    </div>
  );
};

export default DataPage;
