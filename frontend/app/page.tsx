import Link from "next/link";
import { Logo } from "@/components/Logo";
import { InvoiceHero } from "@/components/InvoiceHero";
import { statusPill } from "@/lib/status";

/** The four numbers the dashboard actually shows, as a preview. */
const stats = [
  { label: "Earned this year", value: "48,250.00", note: "31 paid invoices", tone: "text-ink" },
  { label: "Still owed", value: "6,900.00", note: "2 overdue", tone: "text-due" },
  { label: "Active projects", value: "5", note: "12 open tasks", tone: "text-ink" },
  { label: "Clients", value: "14", note: "in your records", tone: "text-ink" },
];

const features = [
  {
    name: "Clients",
    text: "Contact details, company and notes for everyone you work with, with what each one still owes.",
    pills: [
      { label: "Atlas Café", status: "draft" },
      { label: "Owes 180.00", status: "overdue" },
    ],
  },
  {
    name: "Projects",
    text: "Budget, dates and status for each job, with a budget bar that shows what you have spent and billed.",
    pills: [
      { label: "Pending", status: "pending" },
      { label: "In progress", status: "in_progress" },
      { label: "Completed", status: "completed" },
    ],
  },
  {
    name: "Tasks",
    text: "A checklist under every project. Tick work off as you go, then bill it.",
    pills: [
      { label: "To do", status: "todo" },
      { label: "Done", status: "done" },
    ],
  },
  {
    name: "Expenses",
    text: "Hosting, software and travel, logged against the project they belong to.",
    pills: [{ label: "Hosting 25.50", status: "draft" }],
  },
  {
    name: "Invoices",
    text: "Numbered for you and totalled line by line. Sent invoices turn overdue on their own once the due date passes.",
    pills: [
      { label: "Draft", status: "draft" },
      { label: "Sent", status: "sent" },
      { label: "Paid", status: "paid" },
      { label: "Overdue", status: "overdue" },
    ],
  },
];

const steps = [
  { title: "Add the client", text: "Name, email and company. It takes a few seconds." },
  { title: "Run the project", text: "Set a budget and dates, tick tasks off and log expenses as they happen." },
  { title: "Send the invoice", text: "Create it from the project. Finished tasks and expenses are ready to bill." },
  { title: "Get paid", text: "Mark it paid, close the project, and watch your earnings update." },
];

const faq = [
  {
    q: "Who is it for?",
    a: "Independent freelancers — developers, designers, writers — who juggle a few clients at a time and bill per project.",
  },
  {
    q: "Can other people see my clients?",
    a: "No. Every client, project and invoice belongs to your account only.",
  },
  {
    q: "Can I send invoices as PDF?",
    a: "Open any invoice and choose Print or save as PDF.",
  },
  {
    q: "What does it cost?",
    a: "Free while in early access.",
  },
];

export default function Home() {
  return (
    <>
      <header className="mx-auto flex w-full max-w-[1200px] flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-8">
        <Logo className="text-[19px]" />
        <nav className="flex items-center gap-1 text-[15px]" aria-label="Main">
          <a href="#features" className="hidden rounded-md px-3.5 py-2.5 hover:bg-paper sm:inline-block">
            Features
          </a>
          <a href="#how" className="hidden rounded-md px-3.5 py-2.5 hover:bg-paper sm:inline-block">
            How it works
          </a>
          <a href="#faq" className="hidden rounded-md px-3.5 py-2.5 hover:bg-paper sm:inline-block">
            Questions
          </a>
          <Link href="/login" className="whitespace-nowrap rounded-md px-3.5 py-2.5 hover:bg-paper">
            Sign in
          </Link>
          <Link
            href="/register"
            className="whitespace-nowrap rounded-[9px] bg-ink px-4 py-2.5 font-semibold text-paper hover:bg-ink/90"
          >
            Create account
          </Link>
        </nav>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto grid w-full max-w-[1200px] items-center gap-14 px-5 pb-20 pt-10 sm:px-8 md:grid-cols-[1.05fr_1fr] md:pb-24 md:pt-14 lg:gap-[72px]">
          <div>
            <h1 className="font-display text-[2.75rem] font-extrabold leading-[1.02] tracking-[-0.03em] sm:text-6xl lg:text-[76px]">
              From first brief to paid invoice.
            </h1>
            <p className="mt-7 max-w-[520px] text-[19px] leading-[1.6] text-ink-soft">
              Keep clients, projects, tasks and expenses in one place. Turn finished work into an
              invoice in a minute, and always know who still owes you.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-x-5 gap-y-4">
              <Link
                href="/register"
                className="rounded-[10px] bg-ink px-6 py-4 text-base font-semibold text-paper shadow-[0_2px_0_rgba(27,37,80,0.25)] hover:bg-ink/90"
              >
                Create your free account
              </Link>
              <a
                href="#how"
                className="text-base font-semibold underline decoration-rule decoration-2 underline-offset-[5px] hover:decoration-ink"
              >
                See how it works
              </a>
            </div>
          </div>
          <InvoiceHero />
        </section>

        {/* What the dashboard shows */}
        <section aria-label="Product preview" className="px-5 pb-20 sm:px-8 md:pb-24">
          <div className="mx-auto grid w-full max-w-[1136px] grid-cols-1 gap-px rounded-2xl border border-rule bg-paper p-7 shadow-[0_30px_60px_-40px_rgba(27,37,80,0.5)] sm:grid-cols-2 lg:grid-cols-4">
            {stats.map((s, i) => (
              <div
                key={s.label}
                className={`px-5 py-4 ${i < stats.length - 1 ? "lg:border-r lg:border-ledger" : ""}`}
              >
                <p className="text-sm text-ink-soft">{s.label}</p>
                <p className={`num mt-1.5 font-display text-[34px] font-bold leading-none ${s.tone}`}>
                  {s.value}
                </p>
                <p className="mt-1 text-sm text-ink-soft">{s.note}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Features as a ledger */}
        <section id="features" className="border-y border-rule bg-paper">
          <div className="mx-auto w-full max-w-[1200px] px-5 py-20 sm:px-8 md:py-24">
            <h2 className="max-w-[640px] font-display text-3xl font-bold tracking-[-0.02em] sm:text-4xl lg:text-[44px]">
              One record for every client job
            </h2>
            <p className="mt-3.5 max-w-[560px] text-[17px] leading-[1.6] text-ink-soft">
              Each piece links to the next, so an expense lands on the right project and an invoice
              already knows its client.
            </p>

            <dl className="mt-12 border-t-2 border-ink">
              {features.map((f) => (
                <div
                  key={f.name}
                  className="grid gap-x-8 gap-y-3 border-b border-rule py-6 md:grid-cols-[220px_1fr_300px] md:items-center"
                >
                  <dt className="font-display text-[22px] font-semibold">{f.name}</dt>
                  <dd className="max-w-[46ch] leading-[1.55] text-ink-soft">{f.text}</dd>
                  <dd className="flex flex-wrap gap-1.5 md:justify-end">
                    {f.pills.map((p) => (
                      <span key={p.label} className={statusPill(p.status)}>
                        {p.label}
                      </span>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="mx-auto w-full max-w-[1200px] px-5 py-20 sm:px-8 md:py-24">
          <h2 className="font-display text-3xl font-bold tracking-[-0.02em] sm:text-4xl lg:text-[44px]">
            How it works
          </h2>
          <ol className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((s, i) => (
              <li key={s.title} className="border-t-2 border-ink pt-4.5">
                <p className="num font-display text-[15px] font-extrabold text-ink-soft">
                  Step {i + 1}
                </p>
                <h3 className="mt-2 font-display text-[21px] font-semibold">{s.title}</h3>
                <p className="mt-2 leading-[1.55] text-ink-soft">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Questions */}
        <section id="faq" className="mx-auto w-full max-w-[1200px] px-5 pb-20 sm:px-8 md:pb-24">
          <div className="grid gap-10 md:grid-cols-[1fr_2fr] md:gap-12">
            <h2 className="font-display text-3xl font-bold tracking-[-0.02em] sm:text-4xl lg:text-[44px]">
              Questions
            </h2>
            <div className="border-t-2 border-ink">
              {faq.map((item) => (
                <div key={item.q} className="border-b border-rule py-5">
                  <h3 className="text-lg font-semibold">{item.q}</h3>
                  <p className="mt-2 leading-[1.55] text-ink-soft">{item.a}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Closing banner */}
        <section className="px-5 pb-24 sm:px-8 md:pb-28">
          <div className="mx-auto flex w-full max-w-[1136px] flex-col items-start gap-7 rounded-[18px] bg-ink px-7 py-12 text-paper sm:px-14 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="font-display text-3xl font-bold tracking-[-0.02em] sm:text-[42px]">
                Start with your next client.
              </h2>
              <p className="mt-2.5 text-[17px] text-rule">Free to use. No card needed.</p>
            </div>
            <Link
              href="/register"
              className="shrink-0 whitespace-nowrap rounded-[10px] bg-paper px-6 py-4 font-bold text-ink hover:bg-paper/90"
            >
              Create your free account
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-rule">
        <div className="mx-auto flex w-full max-w-[1200px] flex-wrap items-center justify-between gap-4 px-5 py-7 text-sm text-ink-soft sm:px-8">
          <Logo className="text-base" />
          <p className="flex flex-wrap items-center gap-5">
            <Link href="/login" className="text-ink-soft hover:text-ink">
              Sign in
            </Link>
            <Link href="/register" className="text-ink-soft hover:text-ink">
              Create account
            </Link>
            <span>© {new Date().getFullYear()}</span>
          </p>
        </div>
      </footer>
    </>
  );
}
