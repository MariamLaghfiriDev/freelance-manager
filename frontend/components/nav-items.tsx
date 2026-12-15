/**
 * The four app sections, shared by the top bar and the phone tab bar so the
 * two can never drift apart. Icons are the ones from design/screens
 * (ProjectMobile.html): 22px, stroked in currentColor.
 */
export interface NavItem {
  href: string;
  label: string;
  icon: (props: { className?: string }) => React.ReactElement;
}

function Icon({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden="true"
      className={className}
    >
      {children}
    </svg>
  );
}

export const NAV: NavItem[] = [
  {
    href: "/dashboard",
    label: "Dashboard",
    icon: (props) => (
      <Icon {...props}>
        <path d="M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 4v3h6V4z" />
      </Icon>
    ),
  },
  {
    href: "/clients",
    label: "Clients",
    icon: (props) => (
      <Icon {...props}>
        <circle cx="9" cy="8" r="3.5" />
        <path d="M3 20c.8-3.5 3.2-5.5 6-5.5s5.2 2 6 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.6.8 2.7 2.6 3 5.2" />
      </Icon>
    ),
  },
  {
    href: "/projects",
    label: "Projects",
    icon: (props) => (
      <Icon {...props}>
        <path d="M3 7h7l2 2h9v10H3z" />
      </Icon>
    ),
  },
  {
    href: "/invoices",
    label: "Invoices",
    icon: (props) => (
      <Icon {...props} >
        <path d="M6 3h9l4 4v14H6z" strokeLinejoin="round" />
        <path d="M9 12h7M9 16h5" />
      </Icon>
    ),
  },
];

/** A section owns its own pages too: /projects/<id> keeps Projects marked. */
export function isCurrent(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}
