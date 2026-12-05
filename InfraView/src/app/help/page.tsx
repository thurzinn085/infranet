import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

const sections = [
  {
    id: "locations",
    title: "Salas",
    description: "Cadastre os locais que serão usados para separar a infraestrutura. Escolha uma sala antes de cadastrar ou consultar seus equipamentos e pontos.",
  },
  {
    id: "infrastructures",
    title: "Infraestruturas",
    description: "Administradores podem consultar a infraestrutura das contas e selecionar a conta que desejam gerenciar. As alterações ficam associadas à conta selecionada.",
    adminOnly: true,
  },
  {
    id: "racks",
    title: "Racks",
    description: "Cadastre um nome para identificar cada rack e, opcionalmente, sua localização. Depois associe switches e patch panels ao rack correto.",
  },
  {
    id: "switches",
    title: "Switches",
    description: "Informe o nome, o modelo ou tipo do equipamento, a quantidade de portas e o rack. As portas são criadas pelo sistema; use a quantidade correspondente ao equipamento físico.",
  },
  {
    id: "patch-panels",
    title: "Patch panels",
    description: "Informe o nome, a quantidade de portas e o rack. As portas criadas podem ser associadas aos pontos de rede.",
  },
  {
    id: "network-points",
    title: "Pontos de rede",
    description: "Cadastre um código único, a sala e a categoria do cabo. Para documentar a ligação física, selecione o switch e o patch panel e informe o número de cada porta.",
  },
  {
    id: "certifications",
    title: "Certificação e medições",
    description: "Registre medições para um ponto. A categoria precisa corresponder à cadastrada no ponto; selecione também o modo de teste.",
    details: [
      "Comprimento: distância total do cabo em metros. O limite aplicável depende da categoria, mas ainda não há limites normativos configurados para calcular aprovação.",
      "Perda de inserção: parte do sinal que se perde ao percorrer o cabo. NEXT: interferência de um par de fios sobre outro. Return Loss: sinal que retorna por reflexões e alterações de impedância.",
      "Norma de referência e frequência identificam o critério e a faixa usados na medição; modo de teste identifica como o enlace foi testado. Informe os dados do equipamento de certificação.",
      "Responsável e observações são opcionais. As medições ficam no histórico do ponto e podem ser editadas ou excluídas enquanto não forem um resultado automático imutável.",
      "As medições novas são armazenadas como pendentes. Sem limites oficiais configurados por categoria, modo e frequência, a InfraView não declara PASS/FAIL nem apresenta um limite inventado.",
    ],
  },
  {
    id: "bom",
    title: "Materiais / BOM",
    description: "Monte a lista de materiais do projeto usando o catálogo ou descrevendo um item. Informe unidade, quantidade e custo estimado por unidade; o subtotal é quantidade × custo unitário e a margem configurada compõe o total estimado.",
  },
  {
    id: "settings",
    title: "Configurações da conta",
    description: "Edite nome, sobrenome e e-mail. A troca de e-mail só é concluída após confirmar o link enviado ao novo endereço; até lá, o e-mail confirmado continua sendo usado para entrar. O perfil é somente informativo e não pode ser alterado nesta tela.",
    details: [
      "Redefinir senha abre uma janela nesta página. Informe a senha atual e confirme a nova senha; outras sessões são encerradas, mas a sessão atual permanece ativa.",
      "O seletor de aparência alterna entre os temas claro e escuro e salva a preferência neste navegador.",
    ],
  },
] as const;

export default async function HelpPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const visibleSections = sections.filter((section) => !("adminOnly" in section) || user.role === "ADMIN");

  return (
    <main className="min-h-screen bg-ink-100">
      <header className="flex items-center justify-between border-b border-line bg-white px-6 py-4">
        <Link href="/dashboard" className="font-semibold text-ink-900">InfraView</Link>
        <Link href="/dashboard" className="rounded-md px-3 py-2 text-sm font-medium text-ink-700 transition hover:bg-ink-100 hover:text-ink-900">
          Voltar ao painel
        </Link>
      </header>
      <div className="mx-auto max-w-5xl space-y-8 px-6 py-8 sm:py-10">
        <section className="rounded-xl border border-line bg-white p-6 shadow-card sm:p-8">
          <p className="text-sm font-medium text-ink-500">Ajuda da InfraView</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl">Central de ajuda</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-ink-600">
            Consulte como organizar salas, equipamentos, pontos de rede, medições e materiais.
            {user.role === "ADMIN" && " Administradores também podem gerenciar contas e consultar infraestruturas de outras contas."}
          </p>
          <div className="mt-6 grid gap-3 border-t border-line pt-5 sm:grid-cols-3">
            <HelpStep number="01" title="Organize os locais" text="Cadastre salas, racks e equipamentos." />
            <HelpStep number="02" title="Documente os pontos" text="Associe categoria, cabos e portas." />
            <HelpStep number="03" title="Registre e acompanhe" text="Salve medições e monte a lista de materiais." />
          </div>
        </section>

        {user.role === "ADMIN" && (
          <section id="users" className="rounded-lg border border-line bg-white p-5 shadow-card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Acesso administrativo</p>
                <h2 className="mt-1 text-lg font-semibold text-ink-900">Usuários</h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-ink-600">
                  Crie contas, altere nomes, e-mails e perfis, redefina senhas ou exclua contas. Alterações de e-mail exigem confirmação. Não é possível remover o próprio perfil nem excluir o último administrador.
                </p>
              </div>
              <Link href="/admin?section=users" className="rounded-md bg-brand-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-800">
                Gerenciar usuários
              </Link>
            </div>
          </section>
        )}

        <div>
          <div className="mb-4">
            <p className="text-sm font-medium text-ink-500">Guia por seção</p>
            <h2 className="mt-1 text-xl font-semibold text-ink-900">O que você pode fazer</h2>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {visibleSections.map((section, index) => (
              <section key={section.id} id={section.id} className="flex flex-col rounded-lg border border-line bg-white p-5 shadow-card">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <h3 className="text-lg font-semibold text-ink-900">{section.title}</h3>
                </div>
                <p className="mt-3 text-sm leading-6 text-ink-600">{section.description}</p>
                {"details" in section && (
                  <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-ink-600">
                    {section.details.map((detail) => <li key={detail}>{detail}</li>)}
                  </ul>
                )}
                <Link
                  href={section.id === "settings" ? "/settings" : `/admin?section=${section.id}`}
                  className="mt-5 inline-flex w-fit items-center gap-2 text-sm font-semibold text-brand-700 transition hover:text-brand-800"
                >
                  Abrir seção <span aria-hidden="true">→</span>
                </Link>
              </section>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}

function HelpStep({ number, title, text }: { number: string; title: string; text: string }) {
  return (
    <div className="flex gap-3">
      <span className="pt-0.5 text-xs font-semibold tabular-nums text-brand-700">{number}</span>
      <div>
        <p className="text-sm font-semibold text-ink-900">{title}</p>
        <p className="mt-1 text-xs leading-5 text-ink-500">{text}</p>
      </div>
    </div>
  );
}
