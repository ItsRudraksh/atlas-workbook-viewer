import * as React from 'react'
import { cn } from '@/lib/format'

export type BadgeVariant =
  | 'default'
  | 'secondary'
  | 'outline'
  | 'accent'
  | 'success'
  | 'warning'
  | 'destructive'

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant
}

const variantClasses: Record<BadgeVariant, string> = {
  default: 'bg-ink text-surface border-transparent',
  secondary: 'bg-surface-subtle text-ink-secondary border-border/70',
  outline: 'bg-transparent text-ink-secondary border-border',
  accent: 'bg-accent-soft text-accent border-accent/20',
  success: 'bg-success-soft text-success border-success/20',
  warning: 'bg-warning-soft text-warning border-warning/25',
  destructive: 'bg-danger-soft text-danger border-danger/25',
}

export function Badge({ className, variant = 'secondary', ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-4 whitespace-nowrap',
        variantClasses[variant],
        className,
      )}
      {...props}
    />
  )
}
