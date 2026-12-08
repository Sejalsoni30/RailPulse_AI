import { STATUS_META } from "@/lib/theme";
import { cn } from "@/lib/utils";
import type { CrowdStatus } from "@/types/metro";
import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes, HTMLAttributes } from "react";

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border-subtle bg-bg-surface text-text-primary",
        className
      )}
      {...props}
    />
  );
}

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
  {
    variants: {
      variant: {
        default: "border-border-strong bg-bg-raised text-text-primary",
        ai: "border-border-strong bg-bg-raised text-text-primary",
        secondary: "border-border-subtle bg-bg-raised text-text-secondary",
        success: "border-[var(--status-safe-border)] bg-[var(--status-safe-bg)] text-[var(--status-safe-fg)]",
        warning: "border-[var(--status-moderate-border)] bg-[var(--status-moderate-bg)] text-[var(--status-moderate-fg)]",
        crowded: "border-[var(--status-crowded-border)] bg-[var(--status-crowded-bg)] text-[var(--status-crowded-fg)]",
        danger: "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] text-[var(--status-critical-fg)]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export function Badge({
  className,
  variant,
  ...props
}: HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export function StatusBadge({
  status,
  className,
}: {
  status: CrowdStatus;
  className?: string;
}) {
  const meta = STATUS_META[status];
  const Icon = meta.icon;
  return (
    <span
      style={meta.badgeStyle}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        className
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-base disabled:pointer-events-none disabled:text-text-disabled disabled:opacity-60 cursor-pointer",
  {
    variants: {
      variant: {
        primary: "bg-btn-primary-bg text-btn-primary-fg hover:bg-btn-primary-hover",
        ai: "bg-btn-primary-bg text-btn-primary-fg hover:bg-btn-primary-hover",
        secondary:
          "border border-btn-secondary-border bg-btn-secondary-bg text-btn-secondary-fg hover:bg-btn-secondary-hover",
        ghost: "text-text-secondary hover:bg-bg-hover hover:text-text-primary",
        danger: "bg-status-critical text-white hover:opacity-90",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-10 px-4",
        lg: "h-11 px-5 text-base",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  }
);

export function Button({
  className,
  variant,
  size,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>) {
  return <button className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-xl bg-bg-raised border border-border-subtle",
        className
      )}
    />
  );
}
