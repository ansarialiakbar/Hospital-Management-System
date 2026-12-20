import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

describe('shadcn/ui setup', () => {
  it('merges conflicting Tailwind classes cleanly via cn', () => {
    expect(cn('px-2 py-1 text-sm', 'px-4')).toBe('py-1 text-sm px-4');
  });

  it('renders Button with variant and asChild Slot support', () => {
    const { rerender } = render(<Button variant="outline">Book Visit</Button>);
    expect(screen.getByRole('button', { name: 'Book Visit' })).toHaveClass(
      'border',
      'border-input',
    );

    rerender(
      <Button asChild size="sm">
        <a href="/doctors">Browse Doctors</a>
      </Button>,
    );
    const link = screen.getByRole('link', { name: 'Browse Doctors' });
    expect(link).toHaveAttribute('href', '/doctors');
    expect(link).toHaveClass('h-9', 'sm:h-8');
  });
});
