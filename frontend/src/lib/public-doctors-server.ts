import type { ApiSuccessResponse, PublicDoctorDetail } from '@hms/shared';

const SERVER_API_BASE =
  process.env.INTERNAL_API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export async function fetchPublicDoctorServer(slug: string): Promise<PublicDoctorDetail | null> {
  try {
    const res = await fetch(`${SERVER_API_BASE}/doctors/${encodeURIComponent(slug)}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const body = (await res.json()) as ApiSuccessResponse<PublicDoctorDetail>;
    return body.success ? body.data : null;
  } catch {
    return null;
  }
}
