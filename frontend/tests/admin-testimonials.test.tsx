import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TestimonialItem } from '@hms/shared';
import AdminTestimonialsPage from '@/app/admin/testimonials/page';
import { CloudinaryVideoUploader } from '@/components/admin/CloudinaryVideoUploader';

const {
  listAdminMock,
  requestUploadSignatureMock,
  verifyUploadMock,
  createTestimonialMock,
  updateTestimonialMock,
  deleteTestimonialMock,
  cleanupOrphansMock,
} = vi.hoisted(() => ({
  listAdminMock: vi.fn(),
  requestUploadSignatureMock: vi.fn(),
  verifyUploadMock: vi.fn(),
  createTestimonialMock: vi.fn(),
  updateTestimonialMock: vi.fn(),
  deleteTestimonialMock: vi.fn(),
  cleanupOrphansMock: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/admin/testimonials',
}));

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

vi.mock('@/components/ToastProvider', () => ({
  useToast: () => ({
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  }),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    session: {
      user: {
        id: 'adm-1',
        email: 'admin@hms.local',
        phone: null,
        role: 'ADMIN',
        isActive: true,
        emailVerifiedAt: null,
        lastLoginAt: null,
      },
      patientProfile: null,
      doctorProfile: null,
    },
    isLoading: false,
    logout: vi.fn(),
  }),
  getDashboardPathForRole: () => '/admin',
}));

vi.mock('@/services/testimonials.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/testimonials.service')>();
  return {
    ...actual,
    testimonialsService: {
      ...actual.testimonialsService,
      listAdmin: listAdminMock,
      requestUploadSignature: requestUploadSignatureMock,
      verifyUpload: verifyUploadMock,
      createTestimonial: createTestimonialMock,
      updateTestimonial: updateTestimonialMock,
      deleteTestimonial: deleteTestimonialMock,
      cleanupOrphans: cleanupOrphansMock,
    },
  };
});

describe('Phase 2 Admin Testimonials Management & Direct Cloudinary Uploader', () => {
  const sampleVideoItem: TestimonialItem = {
    id: 't-video-1',
    type: 'VIDEO',
    patientDisplayName: 'Sana Kapoor',
    title: 'Zero Waiting Room Confusion',
    content: 'Tracked live clinic queue easily from home.',
    doctorName: 'Dr. Ali Akbar · Cardiology',
    patientAvatarUrl: null,
    videoProvider: 'cloudinary',
    videoPublicId: 'hms/testimonials/vid_123',
    videoSecureUrl: 'https://res.cloudinary.com/demo/video/upload/v1/hms/testimonials/vid_123.mp4',
    videoThumbnailUrl:
      'https://res.cloudinary.com/demo/video/upload/so_auto,f_jpg,q_auto,w_800/v1/hms/testimonials/vid_123.jpg',
    videoDuration: 24,
    videoFormat: 'mp4',
    videoSizeBytes: 2_097_152,
    videoWidth: 1280,
    videoHeight: 720,
    status: 'DRAFT',
    isFeatured: false,
    displayOrder: 1,
    consentConfirmed: true,
    publishedAt: null,
    createdAt: '2026-12-25T10:00:00.000Z',
    updatedAt: '2026-12-25T10:00:00.000Z',
  };

  const OriginalXhr = globalThis.XMLHttpRequest;

  beforeEach(() => {
    vi.clearAllMocks();
    listAdminMock.mockResolvedValue({
      items: [sampleVideoItem],
      pagination: { page: 1, limit: 15, total: 1, totalPages: 1 },
    });
    createTestimonialMock.mockResolvedValue({
      ...sampleVideoItem,
      id: 't-text-2',
      type: 'TEXT',
      patientDisplayName: 'Ananya R.',
      title: 'Great Outpatient Experience',
    });
    updateTestimonialMock.mockResolvedValue({
      ...sampleVideoItem,
      status: 'PUBLISHED',
    });
    deleteTestimonialMock.mockResolvedValue({ deleted: true });
    cleanupOrphansMock.mockResolvedValue({
      scannedCount: 2,
      cleanedCount: 2,
      failedCount: 0,
    });
  });

  afterEach(() => {
    globalThis.XMLHttpRequest = OriginalXhr;
  });

  it('validates video format/size, supports cancel/retry over XMLHttpRequest, and verifies direct Cloudinary upload', async () => {
    const onVerifiedMock = vi.fn();

    requestUploadSignatureMock.mockResolvedValue({
      intentId: '11111111-1111-4111-8111-111111111111',
      cloudName: 'demo-cloud',
      apiKey: 'key-123',
      uploadUrl: 'https://api.cloudinary.com/v1_1/demo-cloud/video/upload',
      timestamp: 1760000000,
      signature: 'sig-abc',
      folder: 'hms/testimonials',
      publicId: 'hms/testimonials/vid_xyz',
      allowedFormats: ['mp4', 'mov', 'webm'],
      maxFileSizeBytes: 20 * 1024 * 1024,
      expiresAt: '2026-12-25T12:00:00.000Z',
    });

    verifyUploadMock.mockResolvedValue({
      intentId: '11111111-1111-4111-8111-111111111111',
      videoProvider: 'cloudinary',
      videoPublicId: 'hms/testimonials/vid_xyz',
      videoSecureUrl: 'https://res.cloudinary.com/demo-cloud/video/upload/v1/vid_xyz.mp4',
      videoThumbnailUrl:
        'https://res.cloudinary.com/demo-cloud/video/upload/so_auto,f_jpg,q_auto,w_800/v1/vid_xyz.jpg',
      videoDuration: 18,
      videoFormat: 'mp4',
      videoSizeBytes: 1_024_000,
      videoWidth: 1280,
      videoHeight: 720,
    });

    let uploadAttempt = 0;
    const openedUrls: string[] = [];

    class MockXMLHttpRequest {
      public status = 200;
      public responseText = '';
      public upload: { onprogress: ((evt: { lengthComputable: boolean; loaded: number }) => void) | null } = {
        onprogress: null,
      };
      public onload: (() => void) | null = null;
      public onerror: (() => void) | null = null;
      public onabort: (() => void) | null = null;

      open(_method: string, url: string) {
        openedUrls.push(url);
      }
      setRequestHeader() {}
      abort() {
        this.onabort?.();
      }
      send() {
        uploadAttempt += 1;
        this.upload.onprogress?.({ lengthComputable: true, loaded: 500_000 });
        if (uploadAttempt === 1) {
          // Wait so user can click Cancel Upload
          return;
        }
        this.status = 200;
        this.responseText = JSON.stringify({
          public_id: 'hms/testimonials/vid_xyz',
          version: '1760000123',
          signature: 'response-sig-hex-1234',
        });
        this.onload?.();
      }
    }

    globalThis.XMLHttpRequest = MockXMLHttpRequest as unknown as typeof XMLHttpRequest;

    render(
      <CloudinaryVideoUploader
        maxVideoMb={20}
        verifiedAsset={null}
        onVerified={onVerifiedMock}
      />,
    );

    const fileInput = screen.getByLabelText('Select video file') as HTMLInputElement;

    // 1. Reject invalid file format
    fireEvent.change(fileInput, {
      target: { files: [new File(['bad'], 'notes.txt', { type: 'text/plain' })] },
    });
    expect(
      screen.getByText('Unsupported video format. Please select an MP4, MOV, or WebM file.'),
    ).toBeInTheDocument();

    // 2. Reject oversized video (> 20 MB)
    const oversized = new File([new Uint8Array(10)], 'huge.mp4', { type: 'video/mp4' });
    Object.defineProperty(oversized, 'size', { value: 21 * 1024 * 1024 });
    fireEvent.change(fileInput, { target: { files: [oversized] } });
    expect(screen.getByText(/Video exceeds the 20 MB limit/i)).toBeInTheDocument();

    // 3. Select valid video — does NOT auto-upload until Upload Video is clicked
    const validFile = new File([new Uint8Array(1024)], 'story.mp4', { type: 'video/mp4' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });
    expect(screen.getByText('story.mp4')).toBeInTheDocument();
    expect(requestUploadSignatureMock).not.toHaveBeenCalled();

    // 4. Click Upload Video -> shows Cancel Upload -> cancel -> Retry
    fireEvent.click(screen.getByRole('button', { name: 'Upload Video' }));
    const cancelBtn = await screen.findByRole('button', { name: 'Cancel Upload' });
    fireEvent.click(cancelBtn);

    expect(
      await screen.findByText(/Upload cancelled\. Click Upload Video to retry/i),
    ).toBeInTheDocument();

    // 5. Retry upload -> succeeds directly to Cloudinary & verifies with backend
    fireEvent.click(screen.getByRole('button', { name: 'Upload Video' }));

    await waitFor(() => {
      expect(openedUrls).toContain('https://api.cloudinary.com/v1_1/demo-cloud/video/upload');
      expect(verifyUploadMock).toHaveBeenCalledWith({
        intentId: '11111111-1111-4111-8111-111111111111',
        publicId: 'hms/testimonials/vid_xyz',
        version: '1760000123',
        signature: 'response-sig-hex-1234',
      });
      expect(onVerifiedMock).toHaveBeenCalledTimes(1);
    });
  });

  it('supports Admin listing, type/status filtering, consent enforcement, creation, preview, publish, orphan cleanup, and delete', async () => {
    render(<AdminTestimonialsPage />);

    expect(await screen.findAllByText('Sana Kapoor')).not.toHaveLength(0);

    // Filter by type & status
    fireEvent.change(screen.getByLabelText('Filter by type'), { target: { value: 'VIDEO' } });
    await waitFor(() => {
      expect(listAdminMock).toHaveBeenCalledWith(expect.objectContaining({ type: 'VIDEO' }));
    });

    // Open Add Testimonial dialog
    fireEvent.click(screen.getByRole('button', { name: 'Add Testimonial' }));
    expect(await screen.findByText('Add Patient Testimonial')).toBeInTheDocument();

    // Dynamic fields switch between TEXT and VIDEO
    expect(screen.getByLabelText(/Testimonial Content/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Video Testimonial' }));
    expect(screen.getByLabelText('Video file dropzone')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Text Testimonial' }));

    fireEvent.change(screen.getByLabelText(/Patient Display Name/i), {
      target: { value: 'Ananya R.' },
    });
    fireEvent.change(screen.getByLabelText(/Testimonial Title/i), {
      target: { value: 'Great Outpatient Experience' },
    });
    fireEvent.change(screen.getByLabelText(/Testimonial Content/i), {
      target: { value: 'Transparent fee summary and live token queue updates.' },
    });

    // Attempting to publish without consent shows validation alert
    fireEvent.change(screen.getByLabelText('Publication Status'), {
      target: { value: 'PUBLISHED' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Testimonial' }));
    expect(
      (await screen.findAllByText('Explicit patient consent must be confirmed before publishing'))
        .length,
    ).toBeGreaterThanOrEqual(1);
    expect(createTestimonialMock).not.toHaveBeenCalled();

    // Confirm consent and preview before saving
    fireEvent.click(screen.getByLabelText(/I confirm the patient gave explicit permission/i));
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    expect(await screen.findByText('Testimonial Preview')).toBeInTheDocument();
    const closeButtons = screen.getAllByRole('button', { name: 'Close dialog' });
    fireEvent.click(closeButtons[closeButtons.length - 1]!);

    fireEvent.click(screen.getByRole('button', { name: 'Save Testimonial' }));
    await waitFor(() => {
      expect(createTestimonialMock).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'TEXT',
          patientDisplayName: 'Ananya R.',
          status: 'PUBLISHED',
          consentConfirmed: true,
        }),
      );
    });

    // Publish existing draft item
    fireEvent.click(screen.getAllByRole('button', { name: 'Publish' })[0]!);
    await waitFor(() => {
      expect(updateTestimonialMock).toHaveBeenCalledWith('t-video-1', { status: 'PUBLISHED' });
    });

    // Cleanup orphans
    fireEvent.click(screen.getByRole('button', { name: 'Cleanup Orphaned Videos' }));
    await waitFor(() => expect(cleanupOrphansMock).toHaveBeenCalledTimes(1));

    // Delete video testimonial through AlertDialog confirmation
    fireEvent.click(screen.getByRole('button', { name: 'Delete Zero Waiting Room Confusion' }));
    expect(await screen.findByText('Delete Testimonial?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Testimonial' }));
    await waitFor(() => expect(deleteTestimonialMock).toHaveBeenCalledWith('t-video-1'));
  });
});
