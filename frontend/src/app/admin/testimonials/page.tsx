'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  FileText,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Video,
} from 'lucide-react';
import type {
  PaginatedResponse,
  TestimonialItem,
  TestimonialStatus,
  TestimonialType,
} from '@hms/shared';
import { AuthGuard } from '@/components/AuthGuard';
import { PortalShell } from '@/components/PortalShell';
import { useToast } from '@/components/ToastProvider';
import { TestimonialFormDialog } from '@/components/admin/TestimonialFormDialog';
import {
  TestimonialPreviewDialog,
  type TestimonialPreviewData,
} from '@/components/admin/TestimonialPreviewDialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ApiClientError } from '@/lib/api-client';
import { formatAppointmentDate } from '@/lib/format';
import { testimonialsService } from '@/services/testimonials.service';

export default function AdminTestimonialsPage() {
  const toast = useToast();

  const [data, setData] = useState<PaginatedResponse<TestimonialItem> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState('');
  const [typeFilter, setTypeFilter] = useState<'' | TestimonialType>('');
  const [statusFilter, setStatusFilter] = useState<'' | TestimonialStatus>('');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<TestimonialItem | null>(null);
  const [previewItem, setPreviewItem] = useState<TestimonialPreviewData | null>(null);
  const [deletingItem, setDeletingItem] = useState<TestimonialItem | null>(null);
  const [isMutating, setIsMutating] = useState(false);

  const loadTestimonials = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await testimonialsService.listAdmin({
        q: q.trim() || undefined,
        type: typeFilter || undefined,
        status: statusFilter || undefined,
        page,
        limit: 15,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.getReadableMessage() : 'Unable to load testimonials');
    } finally {
      setIsLoading(false);
    }
  }, [page, q, statusFilter, typeFilter]);

  useEffect(() => {
    void loadTestimonials();
  }, [loadTestimonials]);

  const handleTogglePublish = async (item: TestimonialItem) => {
    const nextStatus: TestimonialStatus = item.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED';
    if (nextStatus === 'PUBLISHED' && !item.consentConfirmed) {
      toast.error(
        'Consent confirmation required',
        'Open Edit and confirm patient consent before publishing.',
      );
      setEditingItem(item);
      setFormOpen(true);
      return;
    }

    setIsMutating(true);
    try {
      await testimonialsService.updateTestimonial(item.id, { status: nextStatus });
      toast.success(nextStatus === 'PUBLISHED' ? 'Testimonial published' : 'Moved to draft');
      await loadTestimonials();
    } catch (err) {
      toast.error(
        'Update failed',
        err instanceof ApiClientError ? err.getReadableMessage() : 'Unable to update status',
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleToggleFeatured = async (item: TestimonialItem) => {
    setIsMutating(true);
    try {
      await testimonialsService.updateTestimonial(item.id, { isFeatured: !item.isFeatured });
      toast.success(item.isFeatured ? 'Removed featured highlight' : 'Marked as featured');
      await loadTestimonials();
    } catch (err) {
      toast.error(
        'Update failed',
        err instanceof ApiClientError ? err.getReadableMessage() : 'Unable to update featured flag',
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleAdjustOrder = async (item: TestimonialItem, delta: number) => {
    const nextOrder = Math.max(0, item.displayOrder + delta);
    if (nextOrder === item.displayOrder) return;
    setIsMutating(true);
    try {
      await testimonialsService.updateTestimonial(item.id, { displayOrder: nextOrder });
      await loadTestimonials();
    } catch (err) {
      toast.error(
        'Reorder failed',
        err instanceof ApiClientError ? err.getReadableMessage() : 'Unable to update order',
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingItem) return;
    setIsMutating(true);
    try {
      await testimonialsService.deleteTestimonial(deletingItem.id);
      toast.success('Testimonial deleted');
      setDeletingItem(null);
      await loadTestimonials();
    } catch (err) {
      toast.error(
        'Delete failed',
        err instanceof ApiClientError ? err.getReadableMessage() : 'Unable to delete testimonial',
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleCleanupOrphans = async () => {
    setIsMutating(true);
    try {
      const result = await testimonialsService.cleanupOrphans();
      toast.success(
        'Orphan upload cleanup completed',
        `Cleaned ${result.cleanedCount} of ${result.scannedCount} expired unattached upload(s).`,
      );
    } catch (err) {
      toast.error(
        'Cleanup failed',
        err instanceof ApiClientError ? err.getReadableMessage() : 'Unable to clean orphaned uploads',
      );
    } finally {
      setIsMutating(false);
    }
  };

  const openPreview = (item: TestimonialItem) => {
    setPreviewItem({
      type: item.type,
      patientDisplayName: item.patientDisplayName,
      title: item.title,
      content: item.content,
      doctorName: item.doctorName,
      patientAvatarUrl: item.patientAvatarUrl,
      videoSecureUrl: item.videoSecureUrl,
      videoThumbnailUrl: item.videoThumbnailUrl,
      status: item.status,
      isFeatured: item.isFeatured,
      consentConfirmed: item.consentConfirmed,
    });
  };

  return (
    <AuthGuard allowedRoles={['ADMIN']}>
      <PortalShell
        title="Patient Testimonials"
        subtitle="Manage consented text and direct-to-Cloudinary video testimonials displayed on the homepage."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isMutating}
              onClick={() => void handleCleanupOrphans()}
            >
              <Sparkles className="h-4 w-4 text-primary" />
              <span>Cleanup Orphaned Videos</span>
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setEditingItem(null);
                setFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              <span>Add Testimonial</span>
            </Button>
          </div>
        }
      >
        <div className="space-y-5">
          {/* Search & Filter Toolbar */}
          <Card>
            <CardContent className="p-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setPage(1);
                  void loadTestimonials();
                }}
                className="grid gap-3 md:grid-cols-12"
              >
                <div className="md:col-span-5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      type="search"
                      aria-label="Search testimonials"
                      placeholder="Search patient name, title, or doctor..."
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      className="pl-9"
                    />
                  </div>
                </div>

                <div className="md:col-span-3">
                  <select
                    aria-label="Filter by type"
                    value={typeFilter}
                    onChange={(e) => {
                      setTypeFilter(e.target.value as '' | TestimonialType);
                      setPage(1);
                    }}
                    className="flex h-9 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">All Types</option>
                    <option value="TEXT">Text Testimonials</option>
                    <option value="VIDEO">Video Testimonials</option>
                  </select>
                </div>

                <div className="md:col-span-2">
                  <select
                    aria-label="Filter by status"
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value as '' | TestimonialStatus);
                      setPage(1);
                    }}
                    className="flex h-9 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">All Statuses</option>
                    <option value="PUBLISHED">Published</option>
                    <option value="DRAFT">Draft</option>
                  </select>
                </div>

                <div className="flex gap-2 md:col-span-2">
                  <Button type="submit" variant="outline" className="w-full">
                    Filter
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full rounded-xl" />
              <Skeleton className="h-24 w-full rounded-xl" />
            </div>
          ) : !data || data.items.length === 0 ? (
            <EmptyState
              icon={<Video className="h-5 w-5" />}
              title="No testimonials found"
              description="Create a consented text quote or upload a patient video testimonial directly to Cloudinary."
              action={
                <Button
                  type="button"
                  onClick={() => {
                    setEditingItem(null);
                    setFormOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" />
                  <span>Add First Testimonial</span>
                </Button>
              }
            />
          ) : (
            <>
              {/* Desktop Table */}
              <Card className="hidden overflow-hidden lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Testimonial</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Order</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.items.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            {item.type === 'VIDEO' && item.videoThumbnailUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={item.videoThumbnailUrl}
                                alt={`${item.patientDisplayName} video thumbnail`}
                                loading="lazy"
                                className="h-12 w-20 shrink-0 rounded-lg border border-border object-cover"
                              />
                            ) : (
                              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                                {item.type === 'VIDEO' ? (
                                  <Video className="h-5 w-5" />
                                ) : (
                                  <FileText className="h-5 w-5" />
                                )}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-navy">
                                  {item.patientDisplayName}
                                </span>
                                {item.isFeatured && (
                                  <Badge variant="teal" className="gap-1 px-1.5 py-0 text-[10px]">
                                    <Star className="h-2.5 w-2.5" />
                                    <span>Featured</span>
                                  </Badge>
                                )}
                              </div>
                              <div className="truncate text-xs font-medium text-foreground">
                                {item.title}
                              </div>
                              {item.doctorName && (
                                <div className="truncate text-[11px] text-muted-foreground">
                                  {item.doctorName}
                                </div>
                              )}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={item.type === 'VIDEO' ? 'info' : 'neutral'}>
                            {item.type}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col gap-1">
                            <Badge variant={item.status === 'PUBLISHED' ? 'success' : 'warning'}>
                              {item.status}
                            </Badge>
                            {!item.consentConfirmed && (
                              <span className="text-[11px] text-warning">Consent needed</span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            <span className="tabular-metric w-6 text-xs text-navy">
                              {item.displayOrder}
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              aria-label={`Move ${item.title} up`}
                              disabled={isMutating || item.displayOrder === 0}
                              onClick={() => void handleAdjustOrder(item, -1)}
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              aria-label={`Move ${item.title} down`}
                              disabled={isMutating}
                              onClick={() => void handleAdjustOrder(item, 1)}
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {formatAppointmentDate(item.createdAt)}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => openPreview(item)}
                            >
                              <Eye className="h-3.5 w-3.5" />
                              <span>Preview</span>
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setEditingItem(item);
                                setFormOpen(true);
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Edit</span>
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isMutating}
                              onClick={() => void handleToggleFeatured(item)}
                            >
                              <Star className="h-3.5 w-3.5" />
                              <span>{item.isFeatured ? 'Unfeature' : 'Feature'}</span>
                            </Button>
                            <Button
                              type="button"
                              variant={item.status === 'PUBLISHED' ? 'outline' : 'default'}
                              size="sm"
                              disabled={isMutating}
                              onClick={() => void handleTogglePublish(item)}
                            >
                              {item.status === 'PUBLISHED' ? 'Unpublish' : 'Publish'}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-destructive hover:text-destructive"
                              aria-label={`Delete ${item.title}`}
                              disabled={isMutating}
                              onClick={() => setDeletingItem(item)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>

              {/* Mobile & Tablet Card View */}
              <div className="grid gap-4 lg:hidden">
                {data.items.map((item) => (
                  <Card key={item.id}>
                    <CardContent className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          {item.type === 'VIDEO' && item.videoThumbnailUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={item.videoThumbnailUrl}
                              alt={`${item.patientDisplayName} video thumbnail`}
                              loading="lazy"
                              className="h-14 w-24 shrink-0 rounded-lg border border-border object-cover"
                            />
                          ) : (
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                              {item.type === 'VIDEO' ? (
                                <Video className="h-5 w-5" />
                              ) : (
                                <FileText className="h-5 w-5" />
                              )}
                            </div>
                          )}
                          <div>
                            <div className="font-semibold text-navy">{item.patientDisplayName}</div>
                            <div className="text-sm font-medium text-foreground">{item.title}</div>
                            <div className="mt-1 flex flex-wrap gap-1.5">
                              <Badge variant={item.type === 'VIDEO' ? 'info' : 'neutral'}>
                                {item.type}
                              </Badge>
                              <Badge variant={item.status === 'PUBLISHED' ? 'success' : 'warning'}>
                                {item.status}
                              </Badge>
                              {item.isFeatured && <Badge variant="teal">Featured</Badge>}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 border-t border-border/80 pt-3">
                        <Button type="button" variant="outline" size="sm" onClick={() => openPreview(item)}>
                          Preview
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setEditingItem(item);
                            setFormOpen(true);
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={item.status === 'PUBLISHED' ? 'outline' : 'default'}
                          disabled={isMutating}
                          onClick={() => void handleTogglePublish(item)}
                        >
                          {item.status === 'PUBLISHED' ? 'Unpublish' : 'Publish'}
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          disabled={isMutating}
                          onClick={() => setDeletingItem(item)}
                        >
                          Delete
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>

              {data.pagination.totalPages > 1 && (
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                  <span>
                    Page {data.pagination.page} of {data.pagination.totalPages} ({data.pagination.total} total)
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={page >= data.pagination.totalPages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <TestimonialFormDialog
          open={formOpen}
          onOpenChange={setFormOpen}
          editingItem={editingItem}
          onSaved={() => void loadTestimonials()}
          onPreview={(previewData) => setPreviewItem(previewData)}
        />

        <TestimonialPreviewDialog
          open={Boolean(previewItem)}
          onOpenChange={(next) => !next && setPreviewItem(null)}
          item={previewItem}
        />

        <AlertDialog open={Boolean(deletingItem)} onOpenChange={(next) => !next && setDeletingItem(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete Testimonial?</AlertDialogTitle>
              <AlertDialogDescription>
                {deletingItem?.type === 'VIDEO'
                  ? `Deleting "${deletingItem.title}" will remove the record and permanently delete its video asset from Cloudinary.`
                  : `This will permanently delete "${deletingItem?.title ?? 'this testimonial'}".`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isMutating}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => void handleConfirmDelete()}
                disabled={isMutating}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {isMutating ? 'Deleting...' : 'Delete Testimonial'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PortalShell>
    </AuthGuard>
  );
}
