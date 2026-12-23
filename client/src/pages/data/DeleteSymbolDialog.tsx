import React, { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { Alert, AlertDescription, AlertTitle } from '@client/src/components/ui/alert';
import { Button } from '@client/src/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@client/src/components/ui/dialog';
import { extractErrorMessage } from '@client/src/lib/api-error';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { useDeleteSymbol } from './useData';
import type { DeleteSymbolResult } from './useData';

interface DeleteSymbolDialogProps {
  symbol: string | null;
  onClose: () => void;
}

const DeleteSymbolDialog: React.FC<DeleteSymbolDialogProps> = ({
  symbol,
  onClose,
}) => {
  const deleteSymbolMutation = useDeleteSymbol();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setErrorMessage(null);
  }, [symbol]);

  const handleOpenChange = (open: boolean): void => {
    if (open || deleteSymbolMutation.isPending) return;
    onClose();
  };

  const handleConfirm = (): void => {
    if (!symbol) return;
    setErrorMessage(null);
    deleteSymbolMutation.mutate(symbol, {
      onSuccess: (result: DeleteSymbolResult): void => {
        toast.success(`已删除 ${result.symbol} 的 ${result.deleted} 条行情数据`);
        onClose();
      },
      onError: (error: unknown): void => {
        const message: string = extractErrorMessage(error, '删除失败，请稍后重试');
        logger.error('删除行情数据失败', error);
        setErrorMessage(message);
      },
    });
  };

  return (
    <Dialog open={symbol !== null} onOpenChange={handleOpenChange}>
      <DialogContent className="rounded-lg border-border bg-card">
        <DialogHeader>
          <DialogTitle className="font-display">删除行情数据</DialogTitle>
          <DialogDescription>
            确定删除标的{' '}
            <span className="tnum font-medium text-foreground">
              {symbol ?? ''}
            </span>{' '}
            的全部历史行情吗？删除后无法恢复。
          </DialogDescription>
        </DialogHeader>
        {errorMessage ? (
          <Alert variant="destructive" className="rounded-md">
            <AlertTriangle />
            <AlertTitle>删除失败</AlertTitle>
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        ) : null}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={deleteSymbolMutation.isPending}
          >
            取消
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={handleConfirm}
            disabled={deleteSymbolMutation.isPending}
          >
            {deleteSymbolMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
            {deleteSymbolMutation.isPending ? '删除中…' : '确认删除'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default DeleteSymbolDialog;
