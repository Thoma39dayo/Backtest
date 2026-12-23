import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@client/src/components/ui/alert';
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
import { fmtDate } from '@client/src/lib/format';
import type { BacktestRunSummary } from '@shared/api.interface';
import { useDeleteBacktest } from './useBacktests';

interface DeleteBacktestDialogProps {
  target: BacktestRunSummary | null;
  onClose: () => void;
}

const DeleteBacktestDialog = ({
  target,
  onClose,
}: DeleteBacktestDialogProps) => {
  const deleteMutation = useDeleteBacktest();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setErrorMessage(null);
  }, [target]);

  const handleOpenChange = (open: boolean): void => {
    if (open || deleteMutation.isPending) return;
    onClose();
  };

  const handleConfirm = (): void => {
    if (!target) return;
    const current: BacktestRunSummary = target;
    setErrorMessage(null);
    deleteMutation.mutate(current.id, {
      onSuccess: (): void => {
        toast.success('已删除该回测记录');
        onClose();
      },
      onError: (error: Error): void => {
        const message: string = extractErrorMessage(
          error,
          '删除回测记录失败，请稍后重试',
        );
        logger.error('删除回测记录失败', error);
        setErrorMessage(message);
      },
    });
  };

  return (
    <Dialog open={target !== null} onOpenChange={handleOpenChange}>
      <DialogContent className="rounded-lg border-border bg-card">
        <DialogHeader>
          <DialogTitle className="font-display">删除回测记录</DialogTitle>
          <DialogDescription>
            确定删除策略「{target?.strategyName ?? ''}」在标的{' '}
            <span className="tnum font-medium text-foreground">
              {target?.symbol ?? ''}
            </span>
            （
            <span className="tnum">
              {target
                ? `${fmtDate(target.startDate)} ~ ${fmtDate(target.endDate)}`
                : ''}
            </span>
            ）上的回测记录吗？删除后权益曲线与交易明细将一并移除，无法恢复。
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
            disabled={deleteMutation.isPending}
          >
            取消
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={handleConfirm}
            disabled={deleteMutation.isPending}
          >
            {deleteMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
            {deleteMutation.isPending ? '删除中…' : '确认删除'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default DeleteBacktestDialog;
