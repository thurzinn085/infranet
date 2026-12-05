import { Role } from "@prisma/client";
import Link from "next/link";
import { redirect } from "next/navigation";
import DashboardNav from "@/components/DashboardNav";
import ThemeToggle from "@/components/ThemeToggle";
import { destroyCurrentSession, getCurrentUser } from "@/lib/auth";

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  async function logout() {
    "use server";
    await destroyCurrentSession();
    redirect("/login");
  }

  return (
    <main className={`dashboard-page min-h-screen ${user.role === Role.ADMIN ? "admin-console" : ""}`}>
      <DashboardNav role={user.role === Role.ADMIN ? "ADMIN" : "USER"} logoutAction={logout} />
      <header className="dashboard-topbar flex items-center justify-between border-b border-line px-4 py-3 sm:px-6">
        <h1 className="text-sm font-semibold text-ink-700">Configurações</h1>
      </header>
      <div className="dashboard-content mx-auto max-w-4xl space-y-5 px-4 py-7 sm:px-6 sm:py-10">
        <section className="rounded-xl border border-line bg-white p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-ink-900">Aparência</h2>
          <p className="mt-1 text-sm text-ink-500">
            Escolha entre os temas claro e escuro. A preferência fica salva neste navegador.
          </p>
          <div className="mt-4"><ThemeToggle /></div>
        </section>
        <section className="rounded-xl border border-line bg-white p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-ink-900">Sua conta</h2>
          <dl className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-500">Nome</dt>
              <dd className="mt-1 text-sm text-ink-900">{user.firstName} {user.lastName ?? ""}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-500">E-mail</dt>
              <dd className="mt-1 text-sm text-ink-900">{user.email}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-500">Perfil</dt>
              <dd className="mt-1 text-sm text-ink-900">{user.role === Role.ADMIN ? "Administrador" : "Usuário"}</dd>
            </div>
          </dl>
          <p className="mt-4 text-sm text-ink-500">
            Para alterar sua senha ou recuperar o acesso, use o fluxo de redefinição na tela de entrada.
          </p>
          <Link href="/forgot-password" className="mt-3 inline-flex text-sm font-semibold text-brand-700 underline">
            Redefinir senha
          </Link>
        </section>
      </div>
    </main>
  );
}
