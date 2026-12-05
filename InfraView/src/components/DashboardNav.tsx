"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

type Role = "USER" | "ADMIN";
type LogoutAction = (formData: FormData) => Promise<void>;
type NavKey =
  | "dashboard"
  | "infrastructures"
  | "locations"
  | "racks"
  | "switches"
  | "patch-panels"
  | "network-points"
  | "certifications"
  | "bom"
  | "users"
  | "settings";

const locationScopedSections = new Set<NavKey>([
  "infrastructures",
  "racks",
  "switches",
  "patch-panels",
  "network-points",
]);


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
  const initialized = useRef(false);
  const [marker, setMarker] = useState({ x: 0, y: 0, width: 3, height: 0, visible: false });
  const [animateMarker, setAnimateMarker] = useState(false);
  const currentSection = searchParams.get("section");
  const selectedLocationId = searchParams.get("locationId");
  const selectedLocationName = searchParams.get("location");
  const activeKey = pathname === "/dashboard"
    ? "dashboard"
    : pathname === "/settings"
    ? "settings"
    : pathname === "/admin"
      ? currentSection ?? "locations"
      : "dashboard";

  const measureMarker = useCallback((key: string) => {
    const nav = navRef.current;
    const link = linkRefs.current.get(key);
    if (!nav || !link) return null;

    const navRect = nav.getBoundingClientRect();
    const linkRect = link.getBoundingClientRect();
    const isDesktop = window.matchMedia("(min-width: 768px)").matches;
    return {
      x: isDesktop ? linkRect.left - navRect.left : linkRect.left - navRect.left + (linkRect.width - 26) / 2,
      y: isDesktop ? linkRect.top - navRect.top + 8 : navRect.height - 5,
      width: isDesktop ? 3 : 26,
      height: isDesktop ? linkRect.height - 16 : 3,
      visible: true,
    };
  }, []);

  const updateMarker = useCallback(() => {
    const next = measureMarker(activeKey);
    if (next) setMarker(next);
  }, [activeKey, measureMarker]);

  useLayoutEffect(() => {
    const initialMount = !initialized.current;
    initialized.current = true;
    if (initialMount) {
      const previousKey = window.sessionStorage.getItem("infraview-active-nav");
      const previousMarker = previousKey && previousKey !== activeKey
        ? measureMarker(previousKey)
        : null;
      setMarker(previousMarker ?? measureMarker(activeKey) ?? {
        x: 0,
        y: 0,
        width: 3,
        height: 0,
        visible: false,
      });
      window.sessionStorage.setItem("infraview-active-nav", activeKey);
      window.requestAnimationFrame(() => {
        setAnimateMarker(true);
        if (previousMarker) updateMarker();
      });
    } else {
      updateMarker();
      window.sessionStorage.setItem("infraview-active-nav", activeKey);
    }

    window.addEventListener("resize", updateMarker);
    return () => window.removeEventListener("resize", updateMarker);
  }, [activeKey, measureMarker, updateMarker]);

  const dashboardLinks: { href: string; label: string; key: NavKey }[] = [
    { href: "/dashboard", label: "Dashboard", key: "dashboard" },
    { href: "/admin?section=bom", label: "Materiais (BOM)", key: "bom" },
    { href: "/admin?section=certifications", label: "Certificações", key: "certifications" },
    ...(role === "ADMIN" ? [{ href: "/admin?section=users", label: "Usuários", key: "users" as const }] : []),
    { href: "/settings", label: "Configurações", key: "settings" },
  ];

  function getHref(item: { href: string; key: NavKey }) {
    if (!locationScopedSections.has(item.key)) return item.href;
    if (!selectedLocationId && !selectedLocationName) {
      return `/admin?section=locations&nextSection=${item.key}`;
    }
    if (selectedLocationId) {
      return `/admin?section=${item.key}&locationId=${encodeURIComponent(selectedLocationId)}`;
    }
    return `/admin?section=${item.key}&location=${encodeURIComponent(selectedLocationName ?? "")}`;
  }

  return (
    <aside className="dashboard-sidebar">
      <nav ref={navRef} aria-label="Navegação principal" className="dashboard-nav relative">
        <Link href="/dashboard" className="dashboard-brand" aria-label="InfraView, abrir dashboard">
          <span className="dashboard-brand-mark" aria-hidden="true">I</span>
          <span>InfraView</span>
        </Link>
        <span
          aria-hidden="true"
          className={`dashboard-nav-marker${animateMarker ? " is-ready" : ""}`}
          style={{
            width: marker.width,
            height: marker.height,
            transform: `translate3d(${marker.x}px, ${marker.y}px, 0)`,
            opacity: marker.visible ? 1 : 0,
          }}
        />
        <div className="dashboard-nav-links">
          {dashboardLinks.map((item) => (
            <NavLink key={item.key} item={item} href={getHref(item)} activeKey={activeKey} linkRefs={linkRefs} />
          ))}
        </div>
        <div className="dashboard-nav-settings">
          <p className="dashboard-nav-heading">Configurações</p>
          <Link href="/help" className="dashboard-nav-link dashboard-interactive">
            <NavIcon name="help" />
            <span>Ajuda</span>
          </Link>
          <form action={logoutAction}>
            <button type="submit" className="dashboard-nav-link dashboard-interactive w-full">
              <NavIcon name="logout" />
              <span>Sair</span>
            </button>
          </form>
        </div>
      </nav>
    </aside>
  );
}

function NavLink({
  item,
  href,
  activeKey,
  linkRefs,
}: {
  item: { label: string; key: NavKey };
  href: string;
  activeKey: string;
  linkRefs: React.MutableRefObject<Map<string, HTMLAnchorElement>>;
}) {
  return (
    <Link
      ref={(node) => {
        if (node) linkRefs.current.set(item.key, node);
        else linkRefs.current.delete(item.key);
      }}
      href={href}
      aria-current={item.key === activeKey ? "page" : undefined}
      className={`dashboard-nav-link dashboard-interactive${item.key === activeKey ? " is-active" : ""}`}
    >
      <NavIcon name={item.key} />
      <span>{item.label}</span>
    </Link>
  );
}

function NavIcon({ name }: { name: NavKey | "help" | "logout" }) {
  const iconClass = "dashboard-nav-icon";

  return (
    <svg
      aria-hidden="true"
      className={iconClass}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {name === "dashboard" && (
        <>
          <rect x="3" y="3" width="8" height="8" rx="2" />
          <rect x="13" y="3" width="8" height="5" rx="2" />
          <rect x="13" y="10" width="8" height="11" rx="2" />
          <rect x="3" y="13" width="8" height="8" rx="2" />
        </>
      )}
      {name === "infrastructures" && (
        <>
          <path d="M4 20V8l8-4 8 4v12M2 20h20" />
          <path d="M8 11h2M14 11h2M8 15h2M14 15h2M10 20v-3h4v3" />
        </>
      )}
      {name === "locations" && (
        <>
          <path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" />
          <circle cx="12" cy="10" r="2" />
        </>
      )}
      {name === "racks" && (
        <>
          <rect x="5" y="3" width="14" height="18" rx="2" />
          <path d="M8 7h8M8 12h8M8 17h8" />
          <circle cx="7.2" cy="7" r=".3" fill="currentColor" />
          <circle cx="7.2" cy="12" r=".3" fill="currentColor" />
          <circle cx="7.2" cy="17" r=".3" fill="currentColor" />
        </>
      )}
      {name === "switches" && (
        <>
          <rect x="3" y="7" width="18" height="10" rx="2" />
          <path d="M7 11h.01M10 11h.01M13 11h.01M16 11h.01M8 14h8" />
        </>
      )}
      {name === "patch-panels" && (
        <>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="M7 9h.01M10 9h.01M13 9h.01M16 9h.01M7 14h.01M10 14h.01M13 14h.01M16 14h.01" />
        </>
      )}
      {name === "network-points" && (
        <>
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="2" />
          <path d="M12 4v6M20 12h-6M12 20v-6M4 12h6" />
        </>
      )}
      {name === "certifications" && (
        <>
          <path d="M12 3 19 6v5c0 4.5-3 7.5-7 10-4-2.5-7-5.5-7-10V6l7-3Z" />
          <path d="m9 12 2 2 4-4" />
        </>
      )}
      {name === "bom" && (
        <>
          <path d="M9 5h10M9 12h10M9 19h10" />
          <path d="m4 5 1 1 2-2M4 12l1 1 2-2M4 19l1 1 2-2" />
        </>
      )}
      {name === "users" && (
        <>
          <circle cx="9" cy="8" r="3" />
          <path d="M3.5 19v-1.5a5.5 5.5 0 0 1 11 0V19M16 5.3a3 3 0 0 1 0 5.8M17 14a5 5 0 0 1 3.5 4.8V19" />
        </>
      )}
      {name === "settings" && (
        <>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.8 1.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-2.6V20a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L7.6 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 6.4 14H6.2v-2.6h.2A1.7 1.7 0 0 0 8 10.4a1.7 1.7 0 0 0-.3-1.9L7.6 8.4l1.8-1.8.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 12.4 5v-.2H15V5a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1 1.8 1.8-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2V14H21a1.7 1.7 0 0 0-1.6 1Z" />
        </>
      )}
      {name === "help" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M9.6 9a2.5 2.5 0 1 1 4.3 1.7c-1.1 1-1.9 1.3-1.9 2.8M12 17h.01" />
        </>
      )}
      {name === "logout" && (
        <>
          <path d="M10 17l5-5-5-5M15 12H3" />
          <path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" />
        </>
      )}
    </svg>
  );
}
