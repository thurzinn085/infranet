"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";

type Role = "USER" | "ADMIN";

const adminLinks = [
  { href: "/dashboard", label: "Dashboard", key: "dashboard" },
  { href: "/admin?section=infrastructures", label: "Infraestruturas", key: "infrastructures" },
  { href: "/admin?section=users", label: "Usuários", key: "users" },
  { href: "/admin?section=locations", label: "Localizações", key: "locations" },
  { href: "/admin?section=bom", label: "BOM", key: "bom" },
];

const userLinks = [
  { href: "/dashboard", label: "Dashboard", key: "dashboard" },
  { href: "/admin?section=racks", label: "Infraestrutura", key: "infrastructure" },
  { href: "/admin?section=locations", label: "Localizações", key: "locations" },
  { href: "/admin?section=bom", label: "BOM", key: "bom" },
];

export default function DashboardNav({ role }: { role: Role }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const navRef = useRef<HTMLElement>(null);
  const linkRefs = useRef(new Map<string, HTMLAnchorElement>());
  const [marker, setMarker] = useState({ x: 0, y: 0, width: 3, height: 0, visible: false });
  const links = role === "ADMIN" ? adminLinks : userLinks;
  const currentSection = searchParams.get("section");
  const infrastructureSections = ["infrastructures", "racks", "switches", "patch-panels", "network-points", "certifications"];
  const activeKey = pathname === "/dashboard"
    ? "dashboard"
    : pathname === "/admin"
      ? currentSection === "locations" || currentSection === "users" || currentSection === "bom"
        ? currentSection
        : infrastructureSections.includes(currentSection ?? "")
          ? role === "ADMIN" ? "infrastructures" : "infrastructure"
          : "dashboard"
      : "dashboard";

  useLayoutEffect(() => {
    const nav = navRef.current;
    const link = linkRefs.current.get(activeKey);
    if (!nav || !link) return;

    const updateMarker = () => {
      const navRect = nav.getBoundingClientRect();
      const linkRect = link.getBoundingClientRect();
      const isDesktop = window.matchMedia("(min-width: 768px)").matches;
      setMarker({
        x: isDesktop ? linkRect.left - navRect.left : linkRect.left - navRect.left + (linkRect.width - 26) / 2,
        y: isDesktop ? linkRect.top - navRect.top + 8 : navRect.height - 5,
        width: isDesktop ? 3 : 26,
        height: isDesktop ? linkRect.height - 16 : 3,
        visible: true,
      });
    };
    updateMarker();
    window.addEventListener("resize", updateMarker);
    return () => window.removeEventListener("resize", updateMarker);
  }, [activeKey, links]);

  return (
    <aside className="dashboard-sidebar">
      <nav ref={navRef} aria-label="Navegação principal" className="dashboard-nav relative">
        <Link href="/dashboard" className="dashboard-brand" aria-label="InfraNet, voltar ao painel">
          <span className="dashboard-brand-mark" aria-hidden="true">I</span>
          <span>InfraNet</span>
        </Link>
        <span
          aria-hidden="true"
          className="dashboard-nav-marker"
          style={{
            width: marker.width,
            height: marker.height,
            transform: `translate3d(${marker.x}px, ${marker.y}px, 0)`,
            opacity: marker.visible ? 1 : 0,
          }}
        />
        <div className="dashboard-nav-links">
          {links.map((item) => (
            <Link
              key={item.key}
              ref={(node) => {
                if (node) linkRefs.current.set(item.key, node);
                else linkRefs.current.delete(item.key);
              }}
              href={item.href}
              aria-current={item.key === activeKey ? "page" : undefined}
              className={`dashboard-nav-link dashboard-interactive${item.key === activeKey ? " is-active" : ""}`}
            >
              {item.label}
            </Link>
          ))}
        </div>
      </nav>
    </aside>
  );
}
