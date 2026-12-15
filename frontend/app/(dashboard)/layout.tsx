import { BottomTabs, TopBar } from "@/components/app-nav";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-ledger">
      <TopBar />
      {/* pb-28 keeps the last row clear of the fixed tab bar on phones. */}
      <main className="mx-auto w-full min-w-0 max-w-[1200px] flex-1 px-4 pt-6 pb-28 md:px-8 md:pt-10 md:pb-18">
        {children}
      </main>
      <BottomTabs />
    </div>
  );
}
