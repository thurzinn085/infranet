import { redirect } from "next/navigation";
import Link from "next/link";
import type { CSSProperties } from "react";
import { getCurrentUser, destroyCurrentSession } from "@/lib/auth";
import { db } from "@/lib/db";
import DashboardNav from "@/components/DashboardNav";

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  if (user.role === "ADMIN") return renderAdminDashboard(user);
  return renderUserDashboard(user);
}

async function renderUserDashboard(user: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>) {
  const owned = { ownerId: user.id };
  const ownedTests = { networkPoint: { ownerId: user.id } };
  const [
    networkPoints,
    racks,
    switches,
    patchPanels,
    totalTests,
    passedTests,
    pendingTests,
    failedTests,
    bomItems,
    locations,
  ] = await Promise.all([
    db.networkPoint.count({ where: owned }),
    db.rack.count({ where: owned }),
    db.switch.count({ where: owned }),
    db.patchPanel.count({ where: owned }),
    db.certificationTest.count({ where: ownedTests }),
    db.certificationTest.count({ where: { ...ownedTests, result: "PASS" } }),
    db.certificationTest.count({ where: { ...ownedTests, result: "PENDENTE" } }),
    db.certificationTest.count({ where: { ...ownedTests, result: "FAIL" } }),
    db.bomItem.findMany({ where: owned, select: { quantity: true, estimatedCost: true } }),
    db.infrastructureLocation.findMany({ where: owned, orderBy: { name: "asc" } }),
  ]);

  const bomSubtotal = bomItems.reduce((sum, item) => sum + item.quantity * item.estimatedCost, 0);
  const passedPercent = totalTests ? Math.round((passedTests / totalTests) * 100) : 0;

  async function logout() {
    "use server";
    await destroyCurrentSession();
    redirect("/login");
  }

  return (
    <div className="dashboard-page min-h-screen bg-ink-100">
      <DashboardNav role="USER" />
      <header className="dashboard-topbar flex items-center justify-end border-b border-line px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2">
          <Link href="/help" aria-label="Central de ajuda" title="Central de ajuda" className="glass-control flex h-10 w-10 items-center justify-center rounded-full border border-line text-lg font-semibold text-ink-700">
            ?
          </Link>
          <form action={logout}>
            <button className="min-h-10 rounded-md border border-line px-4 text-sm font-semibold text-ink-700 transition hover:bg-ink-50">Sair</button>
          </form>
        </div>
      </header>
      <main className="dashboard-content mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-10">
        <section className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-medium text-ink-500">Minha infraestrutura</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl">Olá, {user.firstName}.</h1>
          </div>
          <Link href="/admin" className="lime-button inline-flex min-h-11 items-center justify-center rounded-md px-5 text-sm font-semibold">
            Gerenciar infraestrutura <span aria-hidden="true" className="ml-2">→</span>
          </Link>
        </section>

        <section className="mt-7 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Resumo da infraestrutura">
          <DashboardStat label="Racks" value={racks} href="/admin?section=racks" />
          <DashboardStat label="Switches" value={switches} href="/admin?section=switches" />
          <DashboardStat label="Patch Panels" value={patchPanels} href="/admin?section=patch-panels" />
          <DashboardStat label="Pontos de Rede" value={networkPoints} href="/admin?section=network-points" />
        </section>

        <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,.85fr)]">
          <NetworkStatus passed={passedTests} pending={pendingTests} failed={failedTests} total={totalTests} percent={passedPercent} />
          <BomSummary itemCount={bomItems.length} subtotal={bomSubtotal} />
        </div>

        <LocationsPanel locations={locations.map((location) => location.name)} />
      </main>
    </div>
  );
}

async function renderAdminDashboard(user: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>) {
  const [
    users,
    locations,
    racks,
    switches,
    patchPanels,
    networkPoints,
    bomItems,
  ] = await Promise.all([
    db.user.count(),
    db.infrastructureLocation.count(),
    db.rack.count(),
    db.switch.count(),
    db.patchPanel.count(),
    db.networkPoint.count(),
    db.bomItem.count(),
  ]);
  const equipmentCount = racks + switches + patchPanels + networkPoints;

  async function logout() {
    "use server";
    await destroyCurrentSession();
    redirect("/login");
  }

  return (
    <div className="dashboard-page admin-console min-h-screen">
      <DashboardNav role="ADMIN" />
      <header className="dashboard-topbar flex items-center justify-between border-b border-line px-4 py-3 sm:px-6">
        <span className="hidden items-center gap-2 rounded-full border border-blue-400/20 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-blue-300 sm:flex">
          <span className="h-1.5 w-1.5 rounded-full bg-blue-400" /> Admin console
        </span>
        <div className="ml-auto flex items-center gap-2">
          <Link href="/help" aria-label="Central de ajuda" title="Central de ajuda" className="glass-control flex h-10 w-10 items-center justify-center rounded-full border border-line text-lg font-semibold">?</Link>
          <form action={logout}><button className="min-h-10 rounded-md border border-line px-4 text-sm font-semibold transition hover:bg-ink-50">Sair</button></form>
        </div>
      </header>
      <main className="dashboard-content mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-10">
        <section className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-blue-300">Visão geral administrativa</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Olá, {user.firstName}.</h1>
          </div>
          <Link href="/admin?section=infrastructures" className="admin-primary-button inline-flex min-h-11 items-center justify-center rounded-md px-5 text-sm font-semibold">
            Gerenciar sistema <span aria-hidden="true" className="ml-2">→</span>
          </Link>
        </section>
        <section className="mt-7 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Indicadores administrativos">
          <DashboardStat label="Localizações" value={locations} href="/admin?section=locations" />
          <DashboardStat label="Usuários" value={users} href="/admin?section=users" />
          <DashboardStat label="Equipamentos" value={equipmentCount} href="/admin?section=infrastructures" />
          <DashboardStat label="Materiais na BOM" value={bomItems} href="/admin?section=bom" />
        </section>
        <section className="mt-6 grid gap-3 sm:grid-cols-2">
          <AdminAccessCard title="Infraestruturas" detail={`${racks} racks · ${switches} switches · ${patchPanels} patch panels`} href="/admin?section=infrastructures" />
          <AdminAccessCard title="Usuários" detail="Contas, perfis e acessos" href="/admin?section=users" />
          <AdminAccessCard title="Localizações" detail="Todos os locais cadastrados" href="/admin?section=locations" />
          <AdminAccessCard title="Materiais / BOM" detail="Itens e estimativas cadastradas" href="/admin?section=bom" />
        </section>
      </main>
    </div>
  );
}

function DashboardStat({ label, value, href }: { label: string; value: number; href: string }) {
  return (
    <Link href={href} className="dashboard-stat dashboard-interactive block rounded-xl border border-line bg-white p-4 sm:p-5">
      <p className="text-xs font-medium text-ink-500 sm:text-sm">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums text-ink-900 sm:text-3xl">{value.toLocaleString("pt-BR")}</p>
    </Link>
  );
}

function NetworkStatus({ passed, pending, failed, total, percent }: { passed: number; pending: number; failed: number; total: number; percent: number }) {
  const passedWidth = total ? (passed / total) * 100 : 0;
  const pendingWidth = total ? (pending / total) * 100 : 0;
  const failedWidth = total ? (failed / total) * 100 : 0;
  return (
    <section className="rounded-xl border border-line bg-white p-5 sm:p-6" aria-labelledby="network-status-heading">
      <p className="text-sm font-medium text-ink-500">Status da Rede</p>
      <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row">
        <div
          className="network-ring flex h-36 w-36 shrink-0 items-center justify-center rounded-full"
          style={{ "--network-percent": `${passedPercent(percent)}deg` } as CSSProperties}
          role="img"
          aria-label={`${percent}% dos testes aprovados`}
        >
          <div className="flex h-[104px] w-[104px] flex-col items-center justify-center rounded-full bg-ink-100">
            <strong className="text-3xl tabular-nums text-ink-900">{percent}%</strong>
            <span className="mt-1 text-xs text-ink-500">geral</span>
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex h-2 overflow-hidden rounded-full bg-ink-50" aria-label={`${passed} aprovados, ${pending} pendentes, ${failed} reprovados`}>
            <span className="bg-emerald-500" style={{ width: `${passedWidth}%` }} />
            <span className="bg-amber-500" style={{ width: `${pendingWidth}%` }} />
            <span className="bg-red-500" style={{ width: `${failedWidth}%` }} />
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <StatusValue label="Aprovados" value={passed} tone="text-emerald-600" />
            <StatusValue label="Pendentes" value={pending} tone="text-amber-500" />
            <StatusValue label="Reprovados" value={failed} tone="text-red-500" />
          </div>
          <p id="network-status-heading" className="mt-4 text-sm leading-6 text-ink-500">
            {total === 0
              ? "Ainda não há testes de certificação registrados."
              : `${passed} aprovados, ${pending} pendentes e ${failed} reprovados em ${total} testes registrados.`}
          </p>
        </div>
      </div>
    </section>
  );
}

function passedPercent(percent: number) {
  return percent * 3.6;
}

function StatusValue({ label, value, tone }: { label: string; value: number; tone: string }) {
  return <div className="rounded-lg bg-ink-50 px-3 py-3"><p className="text-xs text-ink-500">{label}</p><p className={`mt-1 text-lg font-semibold tabular-nums ${tone}`}>{value}</p></div>;
}

function BomSummary({ itemCount, subtotal }: { itemCount: number; subtotal: number }) {
  return (
    <section className="rounded-xl border border-line bg-white p-5 sm:p-6">
      <p className="text-sm font-medium text-ink-500">Materiais / BOM</p>
      <h2 className="mt-2 text-xl font-semibold text-ink-900">Resumo existente</h2>
      <dl className="mt-5 grid grid-cols-2 gap-3">
        <div className="rounded-lg bg-ink-50 p-4"><dt className="text-xs text-ink-500">Itens</dt><dd className="mt-1 text-2xl font-semibold tabular-nums text-ink-900">{itemCount}</dd></div>
        <div className="rounded-lg bg-ink-50 p-4"><dt className="text-xs text-ink-500">Subtotal</dt><dd className="mt-1 text-lg font-semibold tabular-nums text-ink-900">R$ {subtotal.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</dd></div>
      </dl>
      <Link href="/admin?section=bom" className="mt-5 inline-flex text-sm font-semibold text-brand-700">Abrir BOM →</Link>
    </section>
  );
}

function LocationsPanel({ locations }: { locations: string[] }) {
  return (
    <section className="mt-6 rounded-xl border border-line bg-white p-5 sm:p-6" aria-labelledby="locations-heading">
      <div className="flex items-end justify-between gap-4">
        <div><p className="text-sm font-medium text-ink-500">Acesso rápido</p><h2 id="locations-heading" className="mt-1 text-xl font-semibold text-ink-900">Localizações</h2></div>
        <Link href="/admin?section=locations" className="text-sm font-semibold text-brand-700">Ver todas</Link>
      </div>
      {locations.length === 0 ? (
        <p className="mt-4 text-sm text-ink-500">Nenhuma localização cadastrada.</p>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {locations.slice(0, 6).map((location) => (
            <Link key={location} href={`/admin?section=racks&location=${encodeURIComponent(location)}`} className="dashboard-location dashboard-interactive flex min-h-20 items-center justify-between rounded-lg border border-line bg-ink-50 px-4 transition hover:border-brand-700">
              <span className="font-medium text-ink-900">{location}</span><span aria-hidden="true" className="text-brand-700">→</span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

function AdminAccessCard({ title, detail, href }: { title: string; detail: string; href: string }) {
  return <Link href={href} className="dashboard-interactive rounded-xl border border-line bg-white p-5"><p className="font-semibold text-ink-900">{title}</p><p className="mt-2 text-sm text-ink-500">{detail}</p></Link>;
}
