import Link from 'next/link';
import { FileQuestion } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-md">
        <EmptyState
          icon={<FileQuestion className="h-5 w-5" />}
          title="Page not found"
          description="The page you requested could not be found or may have moved."
          action={
            <>
              <Button asChild>
                <Link href="/">Go Home</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/doctors">Find Doctors</Link>
              </Button>
            </>
          }
        />
      </div>
    </div>
  );
}
