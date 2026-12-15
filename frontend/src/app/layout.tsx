import type { Metadata } from 'next';
import { AuthProvider } from '@/hooks/useAuth';
import '../styles/globals.css';

export const metadata: Metadata = {
  title: 'HMS Health | Doctor Appointment Booking Platform',
  description: 'Book verified doctor appointments, manage schedules, and track live queue status.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
