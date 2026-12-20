import { BottomTabs, TopBar } from "@/components/app-nav";
import { PAGE_WIDTH } from "@/components/page-width";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-ledger">
      <TopBar />
      {/* One container for every page, the same one the top bar uses, so the
          logo and the page title share a left edge (roadmap 4.4b). pb-28
          keeps the last row clear of the fixed tab bar on phones. */}
      <main className={`${PAGE_WIDTH} min-w-0 flex-1 pt-6 pb-28 md:pt-10 md:pb-18`}>
        {children}
      </main>
      <BottomTabs />
    </div>
  );
}
