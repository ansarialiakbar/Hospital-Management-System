import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PublicTestimonialItem } from '@hms/shared';
import HomePage from '@/app/(public)/page';
import { TestimonialsSection } from '@/components/public/TestimonialsSection';
import { testimonialsService } from '@/services/testimonials.service';

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

function makeTextItem(index: number, overrides: Partial<PublicTestimonialItem> = {}): PublicTestimonialItem {
  return {
    id: `00000000-0000-4000-8000-00000000000${index}`,
    type: 'TEXT',
    patientDisplayName: `Patient ${index}`,
    title: `Testimonial Title ${index}`,
    content: `Detailed patient experience story #${index} about transparent booking and live clinic updates.`,
    doctorName: `Dr. Specialist ${index}`,
    patientAvatarUrl: null,
    videoSecureUrl: null,
    videoThumbnailUrl: null,
    videoDuration: null,
    videoFormat: null,
    videoWidth: null,
    videoHeight: null,
    isFeatured: index === 1,
    displayOrder: index,
    publishedAt: '2026-12-20T10:00:00.000Z',
    ...overrides,
  };
}

describe('Public Homepage Stacked Testimonials Section', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('hides the section when 0 published testimonials exist', async () => {
    vi.spyOn(testimonialsService, 'listPublic').mockResolvedValue([]);

    const { container } = render(<TestimonialsSection />);

    await waitFor(() => {
      expect(testimonialsService.listPublic).toHaveBeenCalledWith({ limit: 12 });
    });
    expect(container).toBeEmptyDOMElement();
  });

  it('renders only the featured card when exactly 1 testimonial exists', () => {
    const onlyOne = makeTextItem(1, { patientDisplayName: 'Riya Patel' });
    render(<TestimonialsSection initialItems={[onlyOne]} />);

    expect(screen.getByTestId('featured-testimonial-card')).toHaveTextContent('Riya Patel');
    expect(
      screen.queryByRole('region', { name: 'Queued patient testimonials' }),
    ).not.toBeInTheDocument();
  });

  it('caps the stack at 4 visible cards, rotates queue [1,2,3,4,5]->[2,3,4,5,1]->[4,3,5,1,2], and locks clicks during animation', async () => {
    vi.useFakeTimers();

    const items = [1, 2, 3, 4, 5, 6].map((n) => makeTextItem(n));
    render(<TestimonialsSection initialItems={items} />);

    const featuredCard = screen.getByTestId('featured-testimonial-card');
    expect(featuredCard).toHaveAttribute('data-testimonial-id', items[0]!.id);
    expect(featuredCard).toHaveTextContent('Patient 1');

    // Only 4 cards rendered in the visible stack (items 2, 3, 4, 5), keeping 6 queued behind
    const stackRegion = screen.getByRole('region', { name: 'Queued patient testimonials' });
    const buttonsBefore = within(stackRegion).getAllByRole('button');
    expect(buttonsBefore).toHaveLength(4);
    expect(buttonsBefore.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Show testimonial from Patient 2',
      'Show testimonial from Patient 3',
      'Show testimonial from Patient 4',
      'Show testimonial from Patient 5',
    ]);
    // Stacked cards show only photo/initials and name (no quotes/doctor labels inside stack buttons)
    expect(buttonsBefore[0]).not.toHaveTextContent('Detailed patient experience');
    expect(buttonsBefore[0]).not.toHaveTextContent('Dr. Specialist 2');

    // Click card 2 -> [2, 3, 4, 5, 6, 1] -> visible stack becomes [3, 4, 5, 6]
    fireEvent.click(screen.getByRole('button', { name: 'Show testimonial from Patient 2' }));
    expect(screen.getByTestId('featured-testimonial-card')).toHaveTextContent('Patient 2');

    // Click while 450ms animation is still running -> must be ignored
    fireEvent.click(screen.getByRole('button', { name: 'Show testimonial from Patient 4' }));
    expect(screen.getByTestId('featured-testimonial-card')).toHaveTextContent('Patient 2');

    // Finish animation window
    act(() => {
      vi.advanceTimersByTime(500);
    });

    const buttonsAfterFirstClick = within(stackRegion).getAllByRole('button');
    expect(buttonsAfterFirstClick.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Show testimonial from Patient 3',
      'Show testimonial from Patient 4',
      'Show testimonial from Patient 5',
      'Show testimonial from Patient 6',
    ]);

    // Click card 4 -> [4, 3, 5, 6, 1, 2] -> visible stack becomes [3, 5, 6, 1]
    fireEvent.click(screen.getByRole('button', { name: 'Show testimonial from Patient 4' }));
    expect(screen.getByTestId('featured-testimonial-card')).toHaveTextContent('Patient 4');

    const buttonsAfterSecondClick = within(stackRegion).getAllByRole('button');
    expect(buttonsAfterSecondClick.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Show testimonial from Patient 3',
      'Show testimonial from Patient 5',
      'Show testimonial from Patient 6',
      'Show testimonial from Patient 1',
    ]);
  });

  it('integrates with HomePage and plays featured video testimonials lazily in a modal', async () => {
    const items: PublicTestimonialItem[] = [
      makeTextItem(1, {
        type: 'VIDEO',
        patientDisplayName: 'Arjun Verma',
        title: 'Zero waiting room confusion during surgery follow-up',
        doctorName: 'Dr. Ali Akbar · Cardiology',
        videoSecureUrl:
          'https://res.cloudinary.com/demo/video/upload/v1/hms/testimonials/arjun_story.mp4',
        videoThumbnailUrl:
          'https://res.cloudinary.com/demo/video/upload/so_0/hms/testimonials/arjun_story.jpg',
        videoDuration: 45,
      }),
      makeTextItem(2, { patientDisplayName: 'Riya Patel' }),
    ];

    vi.spyOn(testimonialsService, 'listPublic').mockResolvedValue(items);

    render(<HomePage />);

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /trusted experiences shared by real patients/i }),
      ).toBeInTheDocument();
    });

    const thumbnail = screen.getByAltText(
      'Zero waiting room confusion during surgery follow-up video thumbnail',
    );
    expect(thumbnail).toHaveAttribute('loading', 'lazy');
    expect(document.querySelector('video')).toBeNull();

    fireEvent.click(
      screen.getByRole('button', { name: 'Play video testimonial from Arjun Verma' }),
    );

    const videoEl = await screen.findByLabelText('Patient testimonial video from Arjun Verma');
    expect(videoEl).toHaveAttribute(
      'src',
      'https://res.cloudinary.com/demo/video/upload/v1/hms/testimonials/arjun_story.mp4',
    );
    expect(videoEl).toHaveAttribute(
      'poster',
      'https://res.cloudinary.com/demo/video/upload/so_0/hms/testimonials/arjun_story.jpg',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    await waitFor(() => {
      expect(document.querySelector('video')).toBeNull();
    });
  });
});
