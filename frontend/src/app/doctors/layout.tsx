import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Find Verified Doctors | HMS Health',
  description:
    'Search verified doctors by specialization, location, consultation fees, and real-time slot availability.',
};

export default function DoctorsLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
