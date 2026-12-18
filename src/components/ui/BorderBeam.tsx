import { cn } from '@/lib/format'

export interface BorderBeamProps {
  className?: string
  size?: number
}

/**
 * Subtle CSS-only animated border highlight reserved exclusively for the Unlock card.
 * Automatically degrades under prefers-reduced-motion.
 */
export function BorderBeam({ className, size = 140 }: BorderBeamProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-0 rounded-[inherit] border border-transparent overflow-hidden',
        '[mask-clip:padding-box,border-box] [mask-composite:intersect]',
        '[mask-image:linear-gradient(transparent,transparent),linear-gradient(#000,#000)]',
        className,
      )}
    >
      <div
        className="atlas-border-beam absolute aspect-square"
        style={{
          width: `${size}px`,
          background:
            'radial-gradient(circle at center, var(--accent-primary) 0%, transparent 72%)',
        }}
      />
    </div>
  )
}
