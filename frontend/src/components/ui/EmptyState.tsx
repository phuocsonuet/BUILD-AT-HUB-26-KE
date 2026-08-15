import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { Inbox } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: LucideIcon;
  action?: {
    label: string;
    onClick: () => void;
  };
  className?: string;
}

export function EmptyState({
  title,
  description,
  icon: Icon = Inbox,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      data-slot="empty-state"
      role="region"
      aria-label={title}
      className={cn(
        "border rounded-xl bg-card p-8 sm:p-12 text-center",
        className
      )}
    >
      <div className="flex flex-col items-center gap-3">
        <Icon
          className="h-10 w-10 text-muted-foreground shrink-0"
          strokeWidth={1.5}
          aria-hidden
        />
        <h2 data-slot="empty-state-title" className="text-lg font-semibold mt-2">
          {title}
        </h2>
        {description && (
          <p
            data-slot="empty-state-description"
            className="mt-2 text-sm text-muted-foreground max-w-md"
          >
            {description}
          </p>
        )}
        {action && (
          <Button
            data-slot="empty-state-action"
            variant="default"
            size="lg"
            className="pressable min-h-12 mt-6"
            onClick={action.onClick}
          >
            {action.label}
          </Button>
        )}
      </div>
    </div>
  );
}
