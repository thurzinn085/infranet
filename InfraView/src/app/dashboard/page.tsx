import { redirect } from "next/navigation";
import Link from "next/link";
import type { CSSProperties } from "react";
import { getCurrentUser, destroyCurrentSession } from "@/lib/auth";
import { db } from "@/lib/db";
import DashboardNav from "@/components/DashboardNav";
import ThemeToggle from "@/components/ThemeToggle";

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  if (user.role === "ADMIN") return renderAdminDashboard(user);
  return renderUserDashboard(user);
}

async function renderUserDashboard(user: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>) {
  const owned = { ownerId: user.id };
  const [
    networkPoints,
    bomItems,
    locations,
  ] = await Promise.all([
    db.networkPoint.findMany({
      where: owned,
      select: {
        certifications: {
          where: { isAutomaticallyEvaluated: true },
          orderBy: { performedAt: "desc" },
          take: 1,
          select: { result: true },
        },
      },
    }),
    db.bomItem.findMany({ where: owned, select: { quantity: true, estimatedCost: true } }),
    db.infrastructureLocation.findMany({ where: owned, orderBy: { name: "asc" } }),
  ]);

  const bomSubtotal = bomItems.reduce((sum, item) => sum + item.quantity * item.estimatedCost, 0);
  const passedTests = networkPoints.filter((point) => point.certifications[0]?.result === "PASS").length;
  const failedTests = networkPoints.filter((point) => point.certifications[0]?.result === "FAIL").length;
  const pendingTests = networkPoints.length - passedTests - failedTests;
  const passedPercent = networkPoints.length ? Math.round((passedTests / networkPoints.length) * 100) : 0;

  async function logout() {
    "use server";
    await destroyCurrentSession();
    redirect("/login");
  }

  return (
    <div className="dashboard-page min-h-screen bg-ink-100">
      <DashboardNav role="USER" logoutAction={logout} />
      <header className="dashboard-topbar flex items-center justify-end border-b border-line px-4 py-3 sm:px-6">
        <ThemeToggle />
      </header>
      <main className="dashboard-content mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-10">
        <section className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl">Olá, {user.firstName}</h1>
          </div>
        </section>

        <div className="mt-7 grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,.85fr)]">
          <NetworkStatus passed={passedTests} pending={pendingTests} failed={failedTests} total={networkPoints.length} percent={passedPercent} />
          <BomSummary itemCount={bomItems.length} subtotal={bomSubtotal} />
        </div>

        <LocationsPanel locations={locations.map(({ id, name }) => ({ id, name }))} />
      </main>
    </div>
  );
}

async function renderAdminDashboard(user: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>) {
  const [
    locations,
    bomItems,
    networkPoints,
  ] = await Promise.all([
    db.infrastructureLocation.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.bomItem.findMany({ select: { quantity: true, estimatedCost: true } }),
    db.networkPoint.findMany({
      select: {
        certifications: {
          where: { isAutomaticallyEvaluated: true },
          orderBy: { performedAt: "desc" },
          take: 1,
          select: { result: true },
        },
      },
    }),
  ]);
  const passedTests = networkPoints.filter((point) => point.certifications[0]?.result === "PASS").length;
  const failedTests = networkPoints.filter((point) => point.certifications[0]?.result === "FAIL").length;
  const pendingTests = networkPoints.length - passedTests - failedTests;
  const bomSubtotal = bomItems.reduce((sum, item) => sum + item.quantity * item.estimatedCost, 0);

  async function logout() {
    "use server";
    await destroyCurrentSession();
    redirect("/login");
  }

  return (
    <div className="dashboard-page admin-console min-h-screen">
      <DashboardNav role="ADMIN" logoutAction={logout} />
      <header className="dashboard-topbar flex items-center justify-between border-b border-line px-4 py-3 sm:px-6">
        <span className="hidden items-center gap-2 rounded-full border border-cyan-400/20 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-cyan-300 sm:flex">
          <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" /> Admin console
        </span>
        <div className="ml-auto"><ThemeToggle /></div>
      </header>
      <main className="dashboard-content mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-10">
        <section className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-cyan-300">Visão geral administrativa</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Olá, {user.firstName}</h1>
          </div>
          <Link href="/admin?section=infrastructures" className="admin-primary-button inline-flex min-h-11 items-center justify-center rounded-md px-5 text-sm font-semibold">
            Gerenciar sistema <span aria-hidden="true" className="ml-2">→</span>
          </Link>
        </section>
        <div className="mt-7 grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,.85fr)]">
          <NetworkStatus passed={passedTests} pending={pendingTests} failed={failedTests} total={networkPoints.length} percent={networkPoints.length ? Math.round((passedTests / networkPoints.length) * 100) : 0} />
          <BomSummary itemCount={bomItems.length} subtotal={bomSubtotal} />
        </div>
        <LocationsPanel locations={locations.map(({ id, name }) => ({ id, name }))} />
      </main>
    </div>
  );
}

function NetworkStatus({ passed, pending, failed, total, percent }: { passed: number; pending: number; failed: number; total: number; percent: number }) {
  const passedWidth = total ? (passed / total) * 100 : 0;
  const pendingWidth = total ? (pending / total) * 100 : 0;
  const failedWidth = total ? (failed / total) * 100 : 0;
  return (
    <Link
      href="/admin?section=certifications"
      aria-label="Abrir página global de certificações"
      className="dashboard-interactive block rounded-xl"
    >
      <section className="h-full rounded-xl border border-line bg-white p-5 sm:p-6" aria-labelledby="network-status-heading">
      <p className="text-sm font-medium text-ink-500">Status Geral das Certificações</p>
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
              ? "Ainda não há pontos de rede cadastrados."
              : `${passed} aprovados, ${pending} pendentes e ${failed} reprovados em ${total} pontos de rede.`}
          </p>
        </div>
      </div>
      </section>
    </Link>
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
    <Link href="/admin?section=bom" aria-label="Abrir materiais e BOM" className="dashboard-interactive block rounded-xl">
      <section className="h-full rounded-xl border border-line bg-white p-5 sm:p-6">
      <p className="text-sm font-medium text-ink-500">Materiais / BOM</p>
      <h2 className="mt-2 text-xl font-semibold text-ink-900">Resumo existente</h2>
      <dl className="mt-5 grid grid-cols-2 gap-3">
        <div className="rounded-lg bg-ink-50 p-4"><dt className="text-xs text-ink-500">Itens</dt><dd className="mt-1 text-2xl font-semibold tabular-nums text-ink-900">{itemCount}</dd></div>
        <div className="rounded-lg bg-ink-50 p-4"><dt className="text-xs text-ink-500">Subtotal</dt><dd className="mt-1 text-lg font-semibold tabular-nums text-ink-900">R$ {subtotal.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</dd></div>
      </dl>
      <p className="mt-5 inline-flex text-sm font-semibold text-brand-700">Abrir BOM →</p>
      </section>
    </Link>
  );
}

function LocationsPanel({ locations }: { locations: { id: string; name: string }[] }) {
  return (
    <section className="mt-6 rounded-xl border border-line bg-white p-5 sm:p-6" aria-labelledby="locations-heading">
      <div className="flex items-end justify-between gap-4">
        <div><p className="text-sm font-medium text-ink-500">Acesso rápido</p><h2 id="locations-heading" className="mt-1 text-xl font-semibold text-ink-900">Salas</h2></div>
        <Link href="/admin?section=locations" className="text-sm font-semibold text-brand-700">Ver todas</Link>
      </div>
      {locations.length === 0 ? (
        <div className="mt-4 flex flex-col items-start gap-3">
          <p className="text-sm text-ink-500">Nenhuma sala cadastrada.</p>
          <Link href="/admin?section=locations" className="lime-button inline-flex min-h-11 items-center justify-center rounded-md px-4 text-sm font-semibold">+ Adicionar Sala</Link>
        </div>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {locations.slice(0, 6).map((location) => (
            <Link key={location.id} href={`/admin?section=racks&locationId=${encodeURIComponent(location.id)}`} className="dashboard-location dashboard-interactive flex min-h-20 items-center justify-between rounded-lg border border-line bg-ink-50 px-4 transition hover:border-brand-700">
              <span className="font-medium text-ink-900">{location.name}</span><span aria-hidden="true" className="text-brand-700">→</span>
            </Link>
          ))}
          <Link href="/admin?section=locations" className="dashboard-interactive flex min-h-20 items-center justify-center rounded-lg border border-dashed border-brand-700 px-4 text-sm font-semibold text-brand-700">
            + Adicionar Sala
          </Link>
        </div>
      )}
    </section>
  );
}

