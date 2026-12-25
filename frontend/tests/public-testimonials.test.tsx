import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

const MOCK_ITEMS: PublicTestimonialItem[] = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    type: 'TEXT',
    patientDisplayName: 'Riya Patel',
    title: 'Smooth booking and clear live queue updates',
    content: 'Booked my dermatology visit in two minutes and arrived right on my token turn.',
    doctorName: 'Dr. Kavita Iyer · Dermatology',
    patientAvatarUrl: null,
    videoSecureUrl: null,
    videoThumbnailUrl: null,
    videoDuration: null,
    videoFormat: null,
    videoWidth: null,
    videoHeight: null,
    isFeatured: false,
    displayOrder: 2,
    publishedAt: '2026-12-20T10:00:00.000Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    type: 'VIDEO',
    patientDisplayName: 'Arjun Verma',
    title: 'Zero waiting room confusion during surgery follow-up',
    content: 'Tracking the token queue from home made the clinic visit stress-free.',
    doctorName: 'Dr. Ali Akbar · Cardiology',
    patientAvatarUrl: 'https://res.cloudinary.com/demo/image/upload/v1/arjun.jpg',
    videoSecureUrl:
      'https://res.cloudinary.com/demo/video/upload/v1/hms/testimonials/arjun_story.mp4',
    videoThumbnailUrl:
      'https://res.cloudinary.com/demo/video/upload/so_0/hms/testimonials/arjun_story.jpg',
    videoDuration: 45,
    videoFormat: 'mp4',
    videoWidth: 1280,
    videoHeight: 720,
    isFeatured: true,
    displayOrder: 1,
    publishedAt: '2026-12-21T10:00:00.000Z',
  },
];

describe('Public Homepage Testimonials Section', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders nothing when no published testimonials exist (no hardcoded fallback)', async () => {
    vi.spyOn(testimonialsService, 'listPublic').mockResolvedValue([]);

    const { container } = render(<TestimonialsSection />);

    await waitFor(() => {
      expect(testimonialsService.listPublic).toHaveBeenCalledWith({ limit: 12 });
    });
    expect(container).toBeEmptyDOMElement();
  });

  it('displays dynamic published text & video testimonials on HomePage with lazy video playback modal', async () => {
    vi.spyOn(testimonialsService, 'listPublic').mockResolvedValue(MOCK_ITEMS);

    render(<HomePage />);

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /trusted experiences shared by real patients/i }),
      ).toBeInTheDocument();
    });

    // Featured video card and written card are rendered with metadata
    expect(
      screen.getByText('Zero waiting room confusion during surgery follow-up'),
    ).toBeInTheDocument();
    expect(screen.getByText('Smooth booking and clear live queue updates')).toBeInTheDocument();
    expect(screen.getByText('Arjun Verma')).toBeInTheDocument();
    expect(screen.getByText('Riya Patel')).toBeInTheDocument();
    expect(screen.getByText('Dr. Ali Akbar · Cardiology')).toBeInTheDocument();
    expect(screen.getByText('Dr. Kavita Iyer · Dermatology')).toBeInTheDocument();
    expect(screen.getByText('0:45')).toBeInTheDocument();
    expect(screen.getByText('Featured')).toBeInTheDocument();

    // Thumbnail is lazy-loaded and NO <video> element is mounted before clicking play
    const thumbnail = screen.getByAltText(
      'Zero waiting room confusion during surgery follow-up video thumbnail',
    );
    expect(thumbnail).toHaveAttribute('loading', 'lazy');
    expect(document.querySelector('video')).toBeNull();

    // Filtering tabs show Video vs Written properly
    fireEvent.click(screen.getByRole('button', { name: 'Written (1)' }));
    expect(
      screen.queryByText('Zero waiting room confusion during surgery follow-up'),
    ).not.toBeInTheDocument();
    expect(screen.getByText('Smooth booking and clear live queue updates')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Video (1)' }));
    expect(
      screen.getByText('Zero waiting room confusion during surgery follow-up'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Smooth booking and clear live queue updates'),
    ).not.toBeInTheDocument();

    // Clicking Play mounts the responsive <video> player inside the modal
    fireEvent.click(
      screen.getByRole('button', { name: 'Play video testimonial from Arjun Verma' }),
    );

    const videoEl = await screen.findByLabelText('Patient testimonial video from Arjun Verma');
    expect(videoEl.tagName.toLowerCase()).toBe('video');
    expect(videoEl).toHaveAttribute(
      'src',
      'https://res.cloudinary.com/demo/video/upload/v1/hms/testimonials/arjun_story.mp4',
    );
    expect(videoEl).toHaveAttribute(
      'poster',
      'https://res.cloudinary.com/demo/video/upload/so_0/hms/testimonials/arjun_story.jpg',
    );
    expect(videoEl).toHaveAttribute('controls');

    // Closing the modal unmounts the video player
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    await waitFor(() => {
      expect(document.querySelector('video')).toBeNull();
    });
  });
});
