import * as React from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/format'

export interface SelectOption {
  value: string
  label: string
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  options?: SelectOption[]
  wrapperClassName?: string
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, wrapperClassName, options, children, ...props }, ref) => {
    return (
      <div className={cn('relative inline-flex items-center', wrapperClassName)}>
        <select
          ref={ref}
          className={cn(
            'h-8 w-full appearance-none rounded-md border border-border bg-surface pl-2.5 pr-7 text-xs font-medium text-ink',
            'atlas-transition cursor-pointer',
            'hover:border-border-strong focus-visible:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/25',
            'disabled:cursor-not-allowed disabled:opacity-50',
            className,
          )}
          {...props}
        >
          {options
            ? options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))
            : children}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-ink-muted"
        />
      </div>
    )
  },
)

Select.displayName = 'Select'
