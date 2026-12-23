import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { AlertCircle, Loader2, Plus } from 'lucide-react';
import { Alert, AlertDescription } from '@client/src/components/ui/alert';
import { Button } from '@client/src/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@client/src/components/ui/dialog';
import { Input } from '@client/src/components/ui/input';
import { Label } from '@client/src/components/ui/label';
import {
  MARTIN_LUK_DEFAULT,
  type CreateStrategyRequest,
} from '@shared/api.interface';

interface CreateStrategyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  creating: boolean;
  errorMessage: string | null;
  onCreate: (dto: CreateStrategyRequest) => void;
}

const CreateStrategyDialog = ({
  open,
  onOpenChange,
  creating,
  errorMessage,
  onCreate,
}: CreateStrategyDialogProps) => {
  const [name, setName] = useState<string>('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setName('');
      setValidationError(null);
    }
  }, [open]);

  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    setName(event.target.value);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const trimmed: string = name.trim();
    if (trimmed === '') {
      setValidationError('策略名称不能为空');
      return;
    }
    setValidationError(null);
    const dto: CreateStrategyRequest = {
      name: trimmed,
      emaFast: MARTIN_LUK_DEFAULT.emaFast,
      emaMid: MARTIN_LUK_DEFAULT.emaMid,
      emaSlow: MARTIN_LUK_DEFAULT.emaSlow,
      riskPerTrade: MARTIN_LUK_DEFAULT.riskPerTrade,
      maxExposure: MARTIN_LUK_DEFAULT.maxExposure,
      adrMin: MARTIN_LUK_DEFAULT.adrMin,
      gainMin1m: MARTIN_LUK_DEFAULT.gainMin1m,
      stopPctMin: MARTIN_LUK_DEFAULT.stopPctMin,
      stopPctMax: MARTIN_LUK_DEFAULT.stopPctMax,
      trimAtR: MARTIN_LUK_DEFAULT.trimAtR,
      trimPct: MARTIN_LUK_DEFAULT.trimPct,
      allowShort: MARTIN_LUK_DEFAULT.allowShort,
      params: { ...MARTIN_LUK_DEFAULT.params },
    };
    onCreate(dto);
  };

  const shownError: string | null = validationError ?? errorMessage;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-lg">
        <DialogHeader>
          <DialogTitle className="font-display">新建策略</DialogTitle>
          <DialogDescription>
            新策略将以 Martin Luk 默认参数初始化，创建后可继续微调各项参数
          </DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="new-strategy-name">策略名称</Label>
            <Input
              id="new-strategy-name"
              value={name}
              onChange={handleChange}
              placeholder="例如：Martin Luk 默认参数"
              autoFocus
            />
          </div>
          {shownError ? (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertDescription>{shownError}</AlertDescription>
            </Alert>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={(): void => onOpenChange(false)}
              disabled={creating}
            >
              取消
            </Button>
            <Button type="submit" disabled={creating}>
              {creating ? <Loader2 className="animate-spin" /> : <Plus />}
              {creating ? '创建中…' : '创建策略'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default CreateStrategyDialog;
