import Link from "next/link";
import { Logo } from "@/components/Logo";
import { InvoiceHero } from "@/components/InvoiceHero";

const pill = {
  neutral: "bg-ledger text-ink-soft",
  active: "bg-mark/60 text-ink",
  paid: "bg-paid-soft text-paid",
  due: "bg-due-soft text-due",
};

function Pill({ tone, children }: { tone: keyof typeof pill; children: React.ReactNode }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${pill[tone]}`}>
      {children}
    </span>
  );
}

const features = [
  {
    name: "Clients",
    text: "Contact details, company and notes for everyone you work with.",
    sample: (
      <span className="text-sm">
        <span className="font-medium">Atlas Café</span>
        <span className="text-ink-soft"> — Salma B., +212 6…</span>
      </span>
    ),
  },
  {
    name: "Projects and tasks",
    text: "Budget, dates and status for each project, with its to-do list underneath.",
    sample: (
      <span className="flex flex-wrap gap-1.5">
        <Pill tone="neutral">To do</Pill>
        <Pill tone="active">In progress</Pill>
        <Pill tone="paid">Done</Pill>
      </span>
    ),
  },
  {
    name: "Expenses",
    text: "Log hosting, software and travel against the project they belong to.",
    sample: (
      <span className="num text-sm">
        Hosting <span className="text-ink-soft">(Dec 2)</span>{" "}
        <span className="font-medium">25.50</span>
      </span>
    ),
  },
  {
    name: "Invoices",
    text: "Numbered for you, totalled line by line, and flagged overdue once the due date passes.",
    sample: (
      <span className="flex flex-wrap gap-1.5">
        <Pill tone="neutral">Draft</Pill>
        <Pill tone="active">Sent</Pill>
        <Pill tone="paid">Paid</Pill>
        <Pill tone="due">Overdue</Pill>
      </span>
    ),
  },
  {
    name: "Dashboard",
    text: "What you've earned, what you're still owed, and what's in progress, on one screen.",
    sample: (
      <span className="num text-sm">
        Earned <span className="font-medium">4,820.00</span>
        <span className="ml-3">Owed</span> <span className="font-medium text-due">755.00</span>
      </span>
    ),
  },
];

const steps = [
  { title: "Add the client", text: "Name, email, company. Takes a few seconds." },
  { title: "Track the project", text: "Set a budget and dates, add tasks, log expenses as they happen." },
  { title: "Send the invoice", text: "Add the billable lines; the number and total are filled in for you." },
  { title: "Get paid", text: "Mark it paid and it moves into your earnings. Late ones are flagged." },
];

export default function Home() {
  return (
    <>
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Logo />
        <nav className="flex items-center gap-1 text-sm sm:gap-2" aria-label="Main">
          <a href="#features" className="hidden rounded-md px-3 py-2 hover:bg-paper sm:inline-block">
            Features
          </a>
          <a href="#how" className="hidden rounded-md px-3 py-2 hover:bg-paper sm:inline-block">
            How it works
          </a>
          <Link href="/login" className="whitespace-nowrap rounded-md px-3 py-2 hover:bg-paper">
            Sign in
          </Link>
          <Link
            href="/register"
            className="hidden whitespace-nowrap rounded-md bg-ink px-4 py-2 font-medium text-paper hover:bg-ink/90 sm:inline-block"
          >
            Create account
          </Link>
        </nav>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto grid w-full max-w-6xl items-center gap-14 px-5 pb-20 pt-10 sm:px-8 md:grid-cols-[1.05fr_1fr] md:pt-16 lg:gap-20">
          <div>
            <h1 className="font-display text-[2.75rem] font-extrabold leading-[1.02] tracking-[-0.025em] sm:text-6xl lg:text-7xl">
              From first brief to paid invoice.
            </h1>
            <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-ink-soft">
              Freelance Manager keeps your clients, projects, hours and expenses in one place,
              turns the work into an invoice, and shows you who still owes you.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-4">
              <Link
                href="/register"
                className="rounded-lg bg-ink px-6 py-3.5 text-base font-medium text-paper shadow-[0_2px_0_rgba(27,37,80,0.25)] hover:bg-ink/90"
              >
                Create your free account
              </Link>
              <a href="#how" className="text-base font-medium underline decoration-rule decoration-2 underline-offset-4 hover:decoration-ink">
                See how it works
              </a>
            </div>
          </div>
          <InvoiceHero />
        </section>

        {/* Features as a ledger */}
        <section id="features" className="border-y border-rule bg-paper">
          <div className="mx-auto w-full max-w-6xl px-5 py-20 sm:px-8">
            <h2 className="max-w-xl font-display text-3xl font-bold tracking-tight sm:text-4xl">
              One record for every client job
            </h2>
            <p className="mt-3 max-w-xl text-ink-soft">
              Each piece links to the next, so an expense lands on the right project and an invoice
              knows which client it&apos;s for.
            </p>

            <dl className="mt-12 border-t-2 border-ink">
              {features.map((f) => (
                <div
                  key={f.name}
                  className="grid gap-x-8 gap-y-2 border-b border-rule py-6 md:grid-cols-[13rem_1fr_17rem] md:items-center"
                >
                  <dt className="font-display text-xl font-semibold">{f.name}</dt>
                  <dd className="max-w-[46ch] text-ink-soft">{f.text}</dd>
                  <dd className="md:justify-self-end">{f.sample}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* How it works — a real sequence, so it's numbered */}
        <section id="how" className="mx-auto w-full max-w-6xl px-5 py-20 sm:px-8">
          <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">How it works</h2>
          <ol className="mt-12 grid gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
            {steps.map((s, i) => (
              <li key={s.title} className="relative">
                <span className="num font-display text-5xl font-extrabold text-ink/25" aria-hidden="true">
                  {i + 1}
                </span>
                <h3 className="mt-2 font-display text-lg font-semibold">{s.title}</h3>
                <p className="mt-1.5 text-ink-soft">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Closing CTA */}
        <section className="px-5 pb-24 sm:px-8">
          <div className="mx-auto flex w-full max-w-6xl flex-col items-start gap-6 rounded-xl border border-rule bg-paper px-7 py-12 sm:px-12 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="font-display text-3xl font-bold tracking-tight">Start with your next client.</h2>
              <p className="mt-2 text-ink-soft">Free to use. No card needed.</p>
            </div>
            <Link
              href="/register"
              className="shrink-0 rounded-lg bg-ink px-6 py-3.5 font-medium text-paper hover:bg-ink/90"
            >
              Create your free account
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-rule">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-5 py-8 text-sm text-ink-soft sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <Logo className="text-base" />
          <p>© {new Date().getFullYear()} Freelance Manager</p>
        </div>
      </footer>
    </>
  );
}
