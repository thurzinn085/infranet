"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

type Role = "USER" | "ADMIN";
type LogoutAction = (formData: FormData) => Promise<void>;

const infrastructureLinks = [
  { href: "/admin?section=locations", label: "Localizações", key: "locations" },
  { href: "/admin?section=racks", label: "Racks", key: "racks" },
  { href: "/admin?section=switches", label: "Switches", key: "switches" },
  { href: "/admin?section=patch-panels", label: "Patch panels", key: "patch-panels" },
  { href: "/admin?section=network-points", label: "Pontos de rede", key: "network-points" },
  { href: "/admin?section=certifications", label: "Certificações", key: "certifications" },
  { href: "/admin?section=bom", label: "Materiais / BOM", key: "bom" },
];

export default function DashboardNav({
  role,
  logoutAction,
}: {
  role: Role;
  logoutAction: LogoutAction;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const navRef = useRef<HTMLElement>(null);
  const linkRefs = useRef(new Map<string, HTMLAnchorElement>());
  const [marker, setMarker] = useState({ x: 0, y: 0, width: 3, height: 0, visible: false });
  const currentSection = searchParams.get("section");
  const activeKey = pathname === "/dashboard"
    ? "dashboard"
    : pathname === "/admin"
      ? currentSection ?? "locations"
      : "dashboard";

  const updateMarker = useCallback(() => {
    const nav = navRef.current;
    const link = linkRefs.current.get(activeKey);
    if (!nav || !link) return;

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
  }, [activeKey]);

  useLayoutEffect(() => {
    updateMarker();
    window.addEventListener("resize", updateMarker);
    return () => window.removeEventListener("resize", updateMarker);
  }, [updateMarker]);

  const dashboardLinks = [
    { href: "/dashboard", label: "Painel", key: "dashboard" },
    ...(role === "ADMIN"
      ? [{ href: "/admin?section=infrastructures", label: "Visão geral", key: "infrastructures" }]
      : []),
    ...infrastructureLinks,
    ...(role === "ADMIN" ? [{ href: "/admin?section=users", label: "Usuários", key: "users" }] : []),
  ];

  return (
    <aside className="dashboard-sidebar">
      <nav ref={navRef} aria-label="Navegação principal" className="dashboard-nav relative">
        <Link href="/dashboard" className="dashboard-brand" aria-label="InfraNet, abrir painel">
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
          <p className="dashboard-nav-heading">Painel</p>
          {dashboardLinks.slice(0, role === "ADMIN" ? 2 : 1).map((item) => (
            <NavLink key={item.key} item={item} activeKey={activeKey} linkRefs={linkRefs} />
          ))}
          <p className="dashboard-nav-heading">Infraestrutura</p>
          {dashboardLinks.slice(role === "ADMIN" ? 2 : 1, role === "ADMIN" ? -1 : undefined).map((item) => (
            <NavLink key={item.key} item={item} activeKey={activeKey} linkRefs={linkRefs} />
          ))}
          {role === "ADMIN" && (
            <>
              <p className="dashboard-nav-heading">Sistema</p>
              <NavLink item={dashboardLinks[dashboardLinks.length - 1]} activeKey={activeKey} linkRefs={linkRefs} />
            </>
          )}
        </div>
        <div className="dashboard-nav-settings">
          <p className="dashboard-nav-heading">Configurações</p>
          <Link href="/help" className="dashboard-nav-link dashboard-interactive">Ajuda</Link>
          <form action={logoutAction}>
            <button type="submit" className="dashboard-nav-link dashboard-interactive w-full">Sair</button>
          </form>
        </div>
      </nav>
    </aside>
  );
}

function NavLink({
  item,
  activeKey,
  linkRefs,
}: {
  item: { href: string; label: string; key: string };
  activeKey: string;
  linkRefs: React.MutableRefObject<Map<string, HTMLAnchorElement>>;
}) {
  return (
    <Link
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
  );
}
