import * as React from "react";
import { Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";

export interface LoadingStateProps {
  label?: string;
  className?: string;
}

const DEFAULT_LABEL = "Đang tải thông tin...";

export function LoadingState({ label = DEFAULT_LABEL, className }: LoadingStateProps) {
  return (
    <div
      data-slot="loading-state"
      role="status"
      aria-live="polite"
      className={cn(
        "flex flex-col items-center justify-center gap-2 py-12",
        className
      )}
    >
      <Loader2
        className="h-6 w-6 text-primary animate-spin shrink-0"
        aria-hidden
      />
      {label && (
        <p
          data-slot="loading-state-label"
          className="text-sm text-muted-foreground mt-3"
        >
          {label}
        </p>
      )}
    </div>
  );
}
