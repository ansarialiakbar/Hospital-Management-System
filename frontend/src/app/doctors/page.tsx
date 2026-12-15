import Link from 'next/link';

export default function PublicDoctorsDirectoryPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <Link href="/" className="text-lg font-bold text-teal-700">
            HMS Health
          </Link>
          <Link href="/login" className="text-sm font-medium text-teal-700 hover:underline">
            Sign in
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-12">
        <h1 className="text-2xl font-bold text-slate-900">Doctor Directory</h1>
        <p className="mt-2 text-sm text-slate-600">
          Verified doctors and real-time consultation slots will appear here once Phase 5 &amp; Phase 6
          scheduling and search modules are active.
        </p>
      </main>
    </div>
  );
}
