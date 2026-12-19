import type { Metadata } from 'next';
import { PublicDoctorProfileClient } from '@/components/doctor/PublicDoctorProfileClient';
import { fetchPublicDoctorServer } from '@/lib/public-doctors-server';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const doctor = await fetchPublicDoctorServer(slug);

  if (!doctor) {
    return {
      title: 'Doctor Profile | HMS Health',
      description: 'View verified doctor qualifications, clinic details, and open appointment slots.',
    };
  }

  const spec = doctor.primarySpecialization ?? 'Medical Specialist';
  const description = `${doctor.fullName} — ${spec} (${doctor.experienceYears} yrs experience) at ${doctor.clinicName}, ${doctor.city}. Consultation fee INR ${(doctor.consultationFeePaise / 100).toFixed(0)}.`;

  return {
    title: `${doctor.fullName} — ${spec} in ${doctor.city} | HMS Health`,
    description,
    openGraph: {
      title: `${doctor.fullName} — ${spec}`,
      description,
      type: 'profile',
    },
  };
}

export default async function PublicDoctorDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const doctor = await fetchPublicDoctorServer(slug);

  const jsonLd = doctor
    ? JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'Physician',
        name: doctor.fullName,
        medicalSpecialty: doctor.specializations,
        address: {
          '@type': 'PostalAddress',
          streetAddress: doctor.clinicAddress,
          addressLocality: doctor.city,
          addressRegion: doctor.state,
          postalCode: doctor.postalCode ?? undefined,
        },
        priceRange: `INR ${(doctor.consultationFeePaise / 100).toFixed(0)}`,
      })
        .replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e')
        .replace(/&/g, '\\u0026')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029')
    : null;

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd }}
        />
      )}
      <PublicDoctorProfileClient slug={slug} initialDoctor={doctor} />
    </>
  );
}
