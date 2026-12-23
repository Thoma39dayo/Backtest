import React, { useState } from 'react';

import CsvUploadCard from './CsvUploadCard';
import DeleteSymbolDialog from './DeleteSymbolDialog';
import SymbolsCard from './SymbolsCard';

const DataPage: React.FC = () => {
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  const handleRequestDelete = (symbol: string): void => {
    setPendingDelete(symbol);
  };

  const handleGoUpload = (): void => {
    const section = document.getElementById('csv-upload');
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
        onRequestDelete={handleRequestDelete}
        onGoUpload={handleGoUpload}
      />
      <CsvUploadCard />
      <DeleteSymbolDialog
        symbol={pendingDelete}
        onClose={(): void => setPendingDelete(null)}
      />
    </div>
  );
};

export default DataPage;
