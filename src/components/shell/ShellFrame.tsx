"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { SkeletonFor } from "@/components/Skeletons";
import Rail from "@/components/shell/Rail";
import TopBar, { type HeaderUser } from "@/components/shell/TopBar";

/** The app frame: rail, top bar, page, footer. The construction gate renders bare. */
export default function ShellFrame({
  user,
  footer,
  children,
}: {
  user: HeaderUser | null;
  footer: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname() || "/";
  // The tab just tapped. Until its page arrives, the rail shows it as current and the page area shows that
  // page's skeleton, so a tap always answers at once, even on a slow connection.
  const [pending, setPending] = useState<string | null>(null);
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setPending(null);
  }

  // If a navigation never lands (an error, a cancelled tap), don't leave the skeleton up.
  useEffect(() => {
    if (!pending) return undefined;
    const t = window.setTimeout(() => setPending(null), 12000);
    return () => window.clearTimeout(t);
  }, [pending]);

  const go = (href: string) => {
    const path = href.split(/[?#]/)[0] || "/";
    setPending(path === pathname ? null : path);
  };

  // Any link inside the app answers at once the same way, not just the rail: cards, buttons styled as links, the
  // footer. Captured before the link's own handler, and only for plain left clicks that stay in this tab and site.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      // Pages that render without the frame, and server routes, have no skeleton here.
      if (url.pathname === "/new" || url.pathname === "/construction" || url.pathname.startsWith("/api/")) return;
      setPending(url.pathname === pathname ? null : url.pathname);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [pathname]);

  // These render bare: the construction gate, and the full-screen "review a document" page.
  if (pathname === "/construction" || pathname === "/new") return <>{children}</>;

  return (
    <div className="pt-shell">
      <Rail pendingPath={pending} onGo={go} />
      <div className="pt-main min-w-0">
        <TopBar user={user} />
        {pending ? (
          <SkeletonFor path={pending} />
        ) : (
          children
        )}
        {footer}
      </div>
    </div>
  );
}
