import * as React from "react";
import { TriangleAlert } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export interface ErrorStateProps {
  title?: string;
  description?: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

const DEFAULT_TITLE = "Có lỗi xảy ra";
const DEFAULT_DESCRIPTION = "Bạn vui lòng thử lại hoặc nhờ người thân hỗ trợ.";
const DEFAULT_RETRY_LABEL = "Thử lại";

export function ErrorState({
  title = DEFAULT_TITLE,
  description = DEFAULT_DESCRIPTION,
  onRetry,
  retryLabel = DEFAULT_RETRY_LABEL,
  className,
}: ErrorStateProps) {
  return (
    <div
      data-slot="error-state"
      role="alert"
      aria-live="assertive"
      className={cn(
        "rounded-xl border border-urgent/40 bg-urgent-soft p-6 sm:p-8",
        className
      )}
    >
      <div className="flex flex-col items-center text-center gap-2">
        <TriangleAlert
          className="h-8 w-8 text-urgent mb-4 shrink-0"
          strokeWidth={1.75}
          aria-hidden
        />
        <h2
          data-slot="error-state-title"
          className="font-semibold text-urgent"
        >
          {title}
        </h2>
        {description && (
          <p
            data-slot="error-state-description"
            className="mt-2 text-sm text-foreground/80 max-w-md"
          >
            {description}
          </p>
        )}
        {onRetry && (
          <Button
            data-slot="error-state-retry"
            variant="outline"
            className="pressable mt-6"
            onClick={onRetry}
          >
            {retryLabel}
          </Button>
        )}
      </div>
    </div>
  );
}
