import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { redirect } from "next/navigation";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");

  return (
    <main className="landing-page min-h-[100svh]">
      <nav className="landing-nav" aria-label="Navegação principal">
        <Link href="/" className="landing-brand" aria-label="InfraView">
          <span className="landing-brand-mark">I</span>
          <span>InfraView</span>
        </Link>
        <div className="landing-nav-actions">
          <Link href="/login" className="landing-login">Entrar</Link>
          <Link href="/register" className="landing-cta">Criar conta</Link>
        </div>
      </nav>
      <section className="landing-hero">
        <div className="landing-copy">
          <p className="landing-kicker">Infraestrutura em foco</p>
          <h1>Seu ecossistema de rede, organizado em uma só visão.</h1>
          <p className="landing-lead">
            Mapeie salas, racks e equipamentos, acompanhe pontos de rede e centralize certificações com dados atualizados.
          </p>
          <div className="landing-actions">
            <Link href="/login" className="landing-cta">Acessar plataforma</Link>
            <Link href="/register" className="landing-secondary">Criar conta</Link>
          </div>
        </div>
        <div className="landing-console" aria-label="Resumo visual da InfraView">
          <div className="landing-console-bar"><span /><span /><span /></div>
          <div className="landing-console-grid">
            <div><span>Salas</span><strong>Organizadas</strong></div>
            <div><span>Equipamentos</span><strong>Mapeados</strong></div>
            <div><span>Certificações</span><strong>Centralizadas</strong></div>
            <div><span>BOM</span><strong>Calculada</strong></div>
          </div>
        </div>
      </section>
    </main>
  );
}
