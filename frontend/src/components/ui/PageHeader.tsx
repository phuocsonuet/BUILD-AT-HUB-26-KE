import * as React from "react";

import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  actions?: React.ReactNode;
  className?: string;
}

const headingId = "page-heading";

export function PageHeader({ title, subtitle, eyebrow, actions, className }: PageHeaderProps) {
  return (
    <header
      data-slot="page-header"
      className={cn("mx-auto max-w-[100rem] px-5 sm:px-8", className)}
    >
      <div className="flex flex-col gap-4 py-6 sm:flex-row sm:items-start sm:justify-between sm:gap-8 sm:py-8">
        <div className="flex flex-col gap-2 min-w-0">
          {eyebrow && (
            <Badge
              variant="secondary"
              className="w-fit"
              data-slot="page-header-eyebrow"
            >
              {eyebrow}
            </Badge>
          )}
          <h1
            id={headingId}
            data-slot="page-header-title"
            className="text-2xl sm:text-3xl font-bold tracking-tight"
          >
            {title}
          </h1>
          {subtitle && (
            <p
              data-slot="page-header-subtitle"
              className="text-muted-foreground mt-1.5"
            >
              {subtitle}
            </p>
          )}
        </div>
        {actions && (
          <div
            data-slot="page-header-actions"
            className="flex shrink-0 items-center gap-2"
            aria-labelledby={headingId}
          >
            {actions}
          </div>
        )}
      </div>
    </header>
  );
}
