import { AlertCircle, RefreshCw } from 'lucide-react';
import { Alert, AlertDescription } from '@client/src/components/ui/alert';
import { Button } from '@client/src/components/ui/button';

interface ErrorRetryAlertProps {
  message: string;
  retrying: boolean;
  onRetry: () => void;
}

const ErrorRetryAlert = ({
  message,
  retrying,
  onRetry,
}: ErrorRetryAlertProps) => {
  return (
    <Alert variant="destructive">
      <AlertCircle />
      <AlertDescription>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>{message}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRetry}
            disabled={retrying}
          >
            <RefreshCw className={retrying ? 'animate-spin' : undefined} />
            重试
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  );
};

export default ErrorRetryAlert;
