import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

export type StatusTone = "ok" | "attention" | "urgent" | "neutral";

export interface StatusIndicatorProps
  extends Omit<React.HTMLAttributes<HTMLSpanElement>, "children"> {
  tone: StatusTone;
  label: string;
  size?: "sm" | "md" | "lg";
}

const statusDotClasses = cva(
  "inline-block shrink-0 rounded-full border-2 border-current",
  {
    variants: {
      tone: {
        ok: "bg-ok-soft text-ok",
        attention: "bg-attention-soft text-attention",
        urgent: "bg-urgent-soft text-urgent",
        neutral: "bg-muted text-muted-foreground",
      },
    },
    defaultVariants: {
      tone: "neutral",
    },
  }
);

const statusLabelClasses = cva("font-medium", {
  variants: {
    size: {
      sm: "text-sm",
      md: "text-lg",
      lg: "text-xl",
    },
  },
  defaultVariants: {
    size: "sm",
  },
});

const dotSize: Record<NonNullable<StatusIndicatorProps["size"]>, string> = {
  sm: "size-3",
  md: "size-4",
  lg: "size-5",
};

const gapSize: Record<NonNullable<StatusIndicatorProps["size"]>, string> = {
  sm: "gap-1.5",
  md: "gap-2",
  lg: "gap-2.5",
};

export function StatusIndicator({
  tone,
  label,
  size = "sm",
  className,
  ...props
}: StatusIndicatorProps) {
  return (
    <span
      data-slot="status-indicator"
      data-tone={tone}
      data-size={size}
      className={cn("inline-flex items-center", gapSize[size], className)}
      {...props}
    >
      <span
        data-slot="status-indicator-dot"
        className={cn(statusDotClasses({ tone }), dotSize[size])}
        aria-hidden
      />
      <span
        data-slot="status-indicator-label"
        className={statusLabelClasses({ size })}
      >
        {label}
      </span>
    </span>
  );
}
