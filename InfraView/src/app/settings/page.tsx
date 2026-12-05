import { Role } from "@prisma/client";
import { redirect } from "next/navigation";
import DashboardNav from "@/components/DashboardNav";
import SettingsAccountForm from "@/components/SettingsAccountForm";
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
          <SettingsAccountForm
            firstName={user.firstName}
            lastName={user.lastName}
            email={user.email}
            pendingEmail={user.pendingEmail}
            roleLabel={user.role === Role.ADMIN ? "Administrador" : "Usuário"}
          />
        </section>
      </div>
    </main>
  );
}
