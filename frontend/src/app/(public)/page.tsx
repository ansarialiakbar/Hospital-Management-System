import Link from 'next/link';

export default function HomePage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-teal-50/70 via-white to-slate-50">
      <header className="border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <Link href="/" className="text-xl font-bold tracking-tight text-teal-700">
            HMS Health
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/doctors"
              className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Find Doctors
            </Link>
            <Link
              href="/login"
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
            >
              Get Started
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-16">
        <div className="max-w-2xl">
          <span className="inline-flex items-center rounded-full bg-teal-100 px-3 py-1 text-xs font-semibold text-teal-800">
            Verified Specialists · Instant Slot Booking · Live Queue
          </span>
          <h1 className="mt-4 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            Trusted doctor appointments, transparent scheduling, and live clinic queues.
          </h1>
          <p className="mt-4 text-lg text-slate-600">
            Book verified doctors by specialization, location, and real-time availability with secure
            payments and instant confirmations.
          </p>
          <div className="mt-8 flex flex-wrap gap-4">
            <Link
              href="/register"
              className="rounded-xl bg-teal-700 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-teal-800"
            >
              Create Patient Account
            </Link>
            <Link
              href="/register?role=doctor"
              className="rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-800 shadow-sm hover:bg-slate-50"
            >
              Join as a Doctor
            </Link>
          </div>
        </div>

        <section className="mt-16 grid gap-6 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">Patient Portal</h2>
            <p className="mt-2 text-sm text-slate-600">
              Manage your profile, upcoming visits, downloadable payment receipts, and live queue wait times.
            </p>
            <Link href="/patient" className="mt-4 inline-block text-sm font-medium text-teal-700 hover:underline">
              Open Patient Portal →
            </Link>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">Doctor Portal</h2>
            <p className="mt-2 text-sm text-slate-600">
              Set up verified credentials, clinic details, consultation fees, availability, and daily queues.
            </p>
            <Link href="/doctor" className="mt-4 inline-block text-sm font-medium text-teal-700 hover:underline">
              Open Doctor Portal →
            </Link>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">Admin Governance</h2>
            <p className="mt-2 text-sm text-slate-600">
              Verify medical registrations, approve doctor onboarding, and monitor platform audit logs.
            </p>
            <Link href="/admin" className="mt-4 inline-block text-sm font-medium text-teal-700 hover:underline">
              Open Admin Console →
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
