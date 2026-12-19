import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { STATUS_TONE_CLASSES, type StatusMeta } from '@/lib/status-tokens';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors whitespace-nowrap',
  {
    variants: {
      variant: {
        default: 'border border-transparent bg-primary text-primary-foreground',
        navy: STATUS_TONE_CLASSES.navy,
        secondary: 'border border-transparent bg-secondary text-secondary-foreground',
        outline: 'border border-border bg-background text-foreground',
        teal: STATUS_TONE_CLASSES.teal,
        success: STATUS_TONE_CLASSES.success,
        warning: STATUS_TONE_CLASSES.warning,
        info: STATUS_TONE_CLASSES.info,
        destructive: STATUS_TONE_CLASSES.destructive,
        neutral: STATUS_TONE_CLASSES.neutral,
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export interface StatusBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  meta: StatusMeta;
}

function StatusBadge({ meta, className, ...props }: StatusBadgeProps) {
  return (
    <Badge variant={meta.tone} className={className} {...props}>
      {meta.label}
    </Badge>
  );
}

export { Badge, badgeVariants, StatusBadge };
