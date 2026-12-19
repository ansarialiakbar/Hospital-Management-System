import type { Metadata } from 'next';
import { ToastProvider } from '@/components/ToastProvider';
import { AuthProvider } from '@/hooks/useAuth';
import '../styles/globals.css';

export const metadata: Metadata = {
  title: 'HMS Health | Doctor Appointment Booking Platform',
  description: 'Book verified doctor appointments, manage schedules, and track live queue status.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="min-h-screen bg-background font-sans text-foreground antialiased"
      >
        <ToastProvider>
          <AuthProvider>{children}</AuthProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
