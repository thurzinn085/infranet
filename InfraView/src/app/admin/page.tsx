import { CableCategory, Role, TestMode, TestResult } from "@prisma/client";
import Link from "next/link";
import { redirect } from "next/navigation";
import { destroyCurrentSession, getCurrentUser, normalizeRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { switchPortCountSuggestions, switchTypeSuggestions } from "@/lib/catalogs";
import { findBomPriceReference } from "@/lib/bom-reference";
import DashboardNav from "@/components/DashboardNav";
import ThemeToggle from "@/components/ThemeToggle";
import BomItemForm from "./BomItemForm";
import AdminSectionNav from "./AdminSectionNav";
import ConfirmButton from "./ConfirmButton";
import {
  createBomItem,
  createCertification,
  createLocation,
  createNetworkPoint,
  createPatchPanel,
  createRack,
  createSwitch,
  createUser,
  deleteBomItem,
  deleteCertification,
  deleteLocation,
  deleteNetworkPoint,
  deletePatchPanel,
  deleteRack,
  deleteSwitch,
  deleteUser,
  resetUserPassword,
  updateBomItem,
  updateBomMargin,
  updateCertification,
  updateNetworkPoint,
  updatePatchPanel,
  updateRack,
  updateSwitch,
  updateUser,
} from "./actions";

const inputClass =
  "min-w-0 rounded-md border border-line bg-white px-3 py-2 text-sm text-ink-900 outline-none transition focus:border-brand-600 focus:ring-2 focus:ring-brand-100";
const buttonClass =
  "dashboard-interactive rounded-md bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800 focus:outline-none focus:ring-2 focus:ring-brand-600 focus:ring-offset-2";
const locationScopedSections = new Set([
  "infrastructures",
  "racks",
  "switches",
  "patch-panels",
  "network-points",
]);

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{
    section?: string;
    notice?: string;
    error?: string;
    location?: string;
    locationId?: string;
    nextSection?: string;
    q?: string;
    userId?: string;
  }>;
}) {
  const params = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  async function logout() {
    "use server";
    await destroyCurrentSession();
    redirect("/login");
  }

  const [users, racks, switches, patchPanels, points, tests, bomItems, bomSettings, locationRecords] =
    await Promise.all([
      user.role === Role.ADMIN ? db.user.findMany({
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          emailVerified: true,
          role: true,
          isDeveloper: true,
          createdAt: true,
        },
        orderBy: { createdAt: "asc" },
      }) : [],
      db.rack.findMany({ where: user.role === Role.ADMIN ? {} : { ownerId: user.id }, orderBy: { name: "asc" } }),
      db.switch.findMany({ where: user.role === Role.ADMIN ? {} : { ownerId: user.id }, include: { rack: true }, orderBy: { name: "asc" } }),
      db.patchPanel.findMany({ where: user.role === Role.ADMIN ? {} : { ownerId: user.id }, include: { rack: true }, orderBy: { name: "asc" } }),
      db.networkPoint.findMany({
        where: user.role === Role.ADMIN ? {} : { ownerId: user.id },
        include: {
          patchPanelPort: { include: { patchPanel: { include: { rack: true } } } },
          switchPort: { include: { switch: { include: { rack: true } } } },
        },
        orderBy: { code: "asc" },
      }),
      db.certificationTest.findMany({
        where: user.role === Role.ADMIN ? {} : { networkPoint: { ownerId: user.id } },
        include: { networkPoint: true },
        orderBy: { performedAt: "desc" },
      }),
      db.bomItem.findMany({ where: user.role === Role.ADMIN ? {} : { ownerId: user.id }, orderBy: { name: "asc" } }),
      user.role === Role.ADMIN
        ? db.bomSettings.findFirst({ where: { OR: [{ userId: user.id }, { userId: null }] } })
        : db.bomSettings.findUnique({ where: { userId: user.id } }),
      db.infrastructureLocation.findMany({
        where: user.role === Role.ADMIN ? {} : { ownerId: user.id },
        orderBy: { name: "asc" },
      }),
    ]);

  const availableSections = [
    ...(user.role === Role.ADMIN ? [{ id: "infrastructures", label: "Infraestruturas" }] : []),
    ...(user.role === Role.ADMIN ? [{ id: "users", label: "Usuários" }] : []),
    { id: "locations", label: "Salas" },
    { id: "racks", label: "Racks" },
    { id: "switches", label: "Switches" },
    { id: "patch-panels", label: "Patch Panels" },
    { id: "network-points", label: "Pontos de Rede" },
    { id: "certifications", label: "Certificações" },
    { id: "bom", label: "Materiais / BOM" },
  ];
  const defaultSection = "locations";
  const section = availableSections.some((item) => item.id === params.section)
    ? params.section!
    : defaultSection;
  const userLocations = locationRecords.filter((location) => location.ownerId === user.id);
  const availableLocations = user.role === Role.ADMIN ? locationRecords : userLocations;
  const requestedNextSection = availableSections.some(
    (item) => item.id === params.nextSection && locationScopedSections.has(item.id)
  )
    ? params.nextSection!
    : "racks";
  const selectedLocationRecord = locationScopedSections.has(section) || (section === "certifications" && params.locationId)
    ? params.locationId
      ? availableLocations.find((location) => location.id === params.locationId)
      : params.location
        ? availableLocations.find((location) => location.name === params.location?.trim())
        : undefined
    : undefined;
  const selectedLocation = selectedLocationRecord?.name;
  if (locationScopedSections.has(section) && !selectedLocationRecord) {
    redirect(`/admin?section=locations&nextSection=${section}`);
  }
  const visibleRacks = selectedLocationRecord
    ? racks.filter((rack) =>
        rack.ownerId === selectedLocationRecord.ownerId &&
        rack.location === selectedLocationRecord.name
      )
    : [];
  const visibleRackIds = new Set(visibleRacks.map((rack) => rack.id));
  const visibleSwitches = switches.filter((item) =>
    item.ownerId === selectedLocationRecord?.ownerId &&
    item.rackId !== null &&
    visibleRackIds.has(item.rackId)
  );
  const visiblePatchPanels = patchPanels.filter((panel) =>
    panel.ownerId === selectedLocationRecord?.ownerId &&
    panel.rackId !== null &&
    visibleRackIds.has(panel.rackId)
  );
  const visiblePoints = points.filter((point) =>
    point.ownerId === selectedLocationRecord?.ownerId &&
    (
      point.location === selectedLocationRecord?.name ||
      (point.patchPanelPort?.patchPanel.rackId != null && visibleRackIds.has(point.patchPanelPort.patchPanel.rackId)) ||
      (point.switchPort?.switch.rackId != null && visibleRackIds.has(point.switchPort.switch.rackId))
    )
  );
  const visiblePointIds = new Set(visiblePoints.map((point) => point.id));
  const visibleTests = section === "certifications" && !selectedLocationRecord
    ? tests
    : tests.filter((test) => visiblePointIds.has(test.networkPointId));
  const userSearch = (params.q ?? "").trim().toLocaleLowerCase("pt-BR");
  const filteredUsers = users.filter((account) =>
    `${account.firstName} ${account.lastName ?? ""} ${account.email}`.toLocaleLowerCase("pt-BR").includes(userSearch)
  );
  const selectedUser = params.userId ? users.find((account) => account.id === params.userId) : undefined;
  const selectedUserLocations = selectedUser
    ? locationRecords.filter((location) => location.ownerId === selectedUser.id)
    : [];
  const selectedUserRacks = selectedUser ? racks.filter((rack) => rack.ownerId === selectedUser.id) : [];
  const selectedUserSwitches = selectedUser ? switches.filter((item) => item.ownerId === selectedUser.id) : [];
  const selectedUserPatchPanels = selectedUser ? patchPanels.filter((item) => item.ownerId === selectedUser.id) : [];
  const selectedUserPoints = selectedUser ? points.filter((point) => point.ownerId === selectedUser.id) : [];
  const infrastructureOverview = user.role === Role.ADMIN && selectedLocationRecord
    ? users.filter((account) => account.id === selectedLocationRecord.ownerId).map((account) => ({
        id: account.id,
        name: `${account.firstName} ${account.lastName ?? ""}`.trim(),
        email: account.email,
        role: normalizeRole(account.role),
        locations: [selectedLocationRecord.name],
        racks: visibleRacks.length,
        switches: visibleSwitches.length,
        patchPanels: visiblePatchPanels.length,
        points: visiblePoints.length,
      }))
    : [];
  const locationsForOwner = (ownerId: string | null) => locationRecords
    .filter((location) => location.ownerId === ownerId)
    .map((location) => location.name);
  const bomSubtotal = bomItems.reduce((sum, item) => sum + item.estimatedCost * item.quantity, 0);
  const bomMargin = bomSettings?.marginPercent ?? 0;
  const bomTotal = bomSubtotal * (1 + bomMargin / 100);

  return (
    <main className={`dashboard-page dashboard-management min-h-screen ${user.role === Role.ADMIN ? "admin-console" : "bg-ink-100"}`}>
      <DashboardNav role={user.role} logoutAction={logout} />
      <header className="dashboard-topbar flex items-center justify-between border-b border-line bg-white px-4 py-3 sm:px-6">
        <div>
          {user.role === Role.ADMIN && (
            <span className="hidden items-center gap-2 rounded-full border border-cyan-400/20 bg-cyan-400/10 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-cyan-300 sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 shadow-[0_0_10px_#22d3ee]" />
              Admin console
            </span>
          )}
        </div>
        <ThemeToggle />
      </header>

      <div className="dashboard-content mx-auto max-w-6xl space-y-6 px-4 py-7 sm:px-6 sm:py-10">
        <datalist id="switch-model-suggestions">
          {switchTypeSuggestions.map((suggestion) => <option key={suggestion} value={suggestion} />)}
        </datalist>
        <datalist id="switch-port-count-suggestions">
          {switchPortCountSuggestions.map((suggestion) => <option key={suggestion} value={suggestion} />)}
        </datalist>
        <div>
          <p className={`text-sm font-medium text-ink-500 ${user.role === Role.ADMIN ? "font-mono uppercase tracking-[0.16em]" : ""}`}>
            {user.role === Role.ADMIN ? "System / Access control" : "Sua infraestrutura"}
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-ink-900">
            {user.role === Role.ADMIN ? "Gerenciar sistema" : "Gerenciar minha infraestrutura"}
          </h1>
          <p className="mt-2 text-sm text-ink-500">
            {user.role === Role.ADMIN
              ? "Administre usuários e gerencie todas as infraestruturas cadastradas."
              : "Crie e gerencie seus equipamentos, pontos de rede, certificações e materiais."}
          </p>
        </div>

          {selectedLocationRecord && (
            <>
            <div className="location-context flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-white px-4 py-3">
              <p className="text-sm text-ink-500">
                Infraestrutura em <strong className="font-semibold text-ink-900">{selectedLocationRecord.name}</strong>
              </p>
              <Link
                href={`/admin?section=locations&nextSection=${section}`}
                className="dashboard-interactive rounded-md border border-line px-3 py-2 text-sm font-semibold text-ink-700"
              >
                Trocar sala
              </Link>
            </div>
            <AdminSectionNav
              locationId={selectedLocationRecord.id}
              activeSection={section}
              sections={[
                { id: "racks", label: "Racks" },
                { id: "switches", label: "Switches" },
                { id: "patch-panels", label: "Patch panels" },
                { id: "network-points", label: "Pontos de rede" },
                { id: "certifications", label: "Certificações" },
              ]}
            />
            </>
          )}

          <div key={section} className="admin-section-enter min-w-0 space-y-6">
            {params.notice && (
              <p role="status" className="rounded-md border border-green-300 bg-green-50 p-3 text-sm text-green-900">
                {params.notice}
              </p>
            )}
            {params.error && (
              <p role="alert" className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900">
                {params.error}
              </p>
            )}

            {section === "locations" && <Section
              id="locations"
              title={`Salas (${availableLocations.length})`}
              description="Escolha ou cadastre uma sala primeiro. A infraestrutura e seus equipamentos ficam organizados dentro dela."
            >
              <div className="mb-5 rounded-lg border border-brand-700/30 bg-brand-50 p-4">
                <p className="font-semibold text-ink-900">Salas da infraestrutura</p>
                <p className="mt-1 text-sm leading-5 text-ink-500">
                  Escolha uma sala para abrir os racks e equipamentos vinculados a ela. O cadastro da infraestrutura começa por aqui.
                </p>
              </div>
              <form action={createLocation} className="grid gap-3 sm:grid-cols-[1fr_auto]">
                <Field name="name" label="Nome da sala" maxLength={120} required />
                <button className={buttonClass}>Adicionar Sala</button>
              </form>
              {availableLocations.length === 0 ? (
                <p className="mt-4 rounded-lg border border-dashed border-line p-4 text-sm text-ink-500">
                  Nenhuma sala cadastrada ainda. Adicione a primeira acima para habilitar a seleção nos cadastros de racks.
                </p>
              ) : (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {availableLocations.map((location) => (
                    <article key={location.id} className="rounded-lg border border-line bg-ink-50 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="font-semibold text-ink-900">{location.name}</h3>
                          <p className="mt-1 text-xs text-ink-500">
                            {racks.filter((rack) =>
                              rack.ownerId === location.ownerId && rack.location === location.name
                            ).length} racks nesta sala
                          </p>
                        </div>
                        {location.ownerId === user.id && (
                          <form action={deleteLocation}>
                            <input type="hidden" name="id" value={location.id} />
                            <ConfirmButton message={`Excluir a sala ${location.name}?`}>Excluir</ConfirmButton>
                          </form>
                        )}
                      </div>
                      <Link
                        href={`/admin?section=${requestedNextSection}&locationId=${encodeURIComponent(location.id)}`}
                        className="dashboard-interactive mt-4 inline-flex rounded-md bg-brand-700 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-800"
                      >
                        Abrir infraestrutura <span aria-hidden="true" className="ml-2">→</span>
                      </Link>
                    </article>
                  ))}
                </div>
              )}
            </Section>}

            {section === "infrastructures" && user.role === Role.ADMIN && <Section
              id="infrastructures"
              title={`Infraestrutura em ${selectedLocation} (${infrastructureOverview.length} conta)`}
              description="Resumo dos racks, switches, patch panels e pontos de rede vinculados à sala selecionada."
            >
              <div className="grid gap-3">
                {infrastructureOverview.map((infrastructure) => {
                  const totalItems =
                    infrastructure.racks +
                    infrastructure.switches +
                    infrastructure.patchPanels +
                    infrastructure.points;
                  return (
                    <article key={infrastructure.id} className="rounded-lg border border-line bg-ink-100 p-4 transition duration-200 hover:-translate-y-0.5 hover:border-ink-300">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h3 className="font-semibold text-ink-900">{infrastructure.name}</h3>
                          <p className="mt-1 text-sm text-ink-500">
                            {infrastructure.email} · {roleLabel(infrastructure.role)}
                          </p>
                        </div>
                        <span className="rounded-full border border-line px-3 py-1 text-xs font-medium text-ink-700">
                          {totalItems} {totalItems === 1 ? "item" : "itens"}
                        </span>
                      </div>
                      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <InfrastructureCount label="Racks" value={infrastructure.racks} />
                        <InfrastructureCount label="Switches" value={infrastructure.switches} />
                        <InfrastructureCount label="Patch panels" value={infrastructure.patchPanels} />
                        <InfrastructureCount label="Pontos" value={infrastructure.points} />
                      </dl>
                      <div className="mt-4 border-t border-line pt-3">
                        <p className="text-xs font-medium text-ink-500">Salas cadastradas</p>
                        {infrastructure.locations.length > 0 ? (
                          <ul className="mt-2 flex flex-wrap gap-2">
                            {infrastructure.locations.map((location) => (
                              <li key={location} className="rounded-full bg-ink-50 px-3 py-1 text-xs text-ink-700">{location}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="mt-2 text-sm text-ink-500">
                            {totalItems > 0 ? "Há equipamentos sem salas cadastradas." : "Nenhuma sala ou equipamento cadastrado."}
                          </p>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </Section>}

            {section === "users" && user.role === Role.ADMIN && <Section title={`Usuários (${users.length})`} description="Pesquise contas, confira a infraestrutura associada e gerencie acesso.">
          <form method="get" action="/admin" className="mb-4 flex flex-wrap items-end gap-3">
            <input type="hidden" name="section" value="users" />
            <Field name="q" label="Buscar por nome ou e-mail" defaultValue={params.q ?? ""} />
            <button className={buttonClass}>Buscar</button>
            {params.q && <Link href="/admin?section=users" className="rounded-md border border-line px-4 py-2 text-sm font-medium text-ink-700">Limpar</Link>}
          </form>
          <form action={createUser} className="grid gap-3 rounded-md bg-ink-100 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field name="firstName" label="Nome" required />
            <Field name="lastName" label="Sobrenome" />
            <Field name="email" label="E-mail" type="email" required />
            <Field name="password" label="Senha inicial" type="password" required />
            <RoleSelect />
            <button className={buttonClass}>Criar usuário</button>
          </form>
          {selectedUser && (
            <article className="mt-4 rounded-lg border border-brand-700/30 bg-brand-50 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-ink-900">{selectedUser.firstName} {selectedUser.lastName ?? ""}</h3>
                  <p className="mt-1 text-sm text-ink-500">{selectedUser.email} · {roleLabel(normalizeRole(selectedUser.role))}</p>
                  <p className="mt-1 text-xs text-ink-500">
                    E-mail {selectedUser.emailVerified ? "confirmado" : "não confirmado"} · conta criada em {selectedUser.createdAt.toLocaleDateString("pt-BR")}
                  </p>
                </div>
                <Link href={`/admin?section=users${params.q ? `&q=${encodeURIComponent(params.q)}` : ""}`} className="text-sm font-semibold text-brand-700 underline">Fechar detalhes</Link>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <InfrastructureCount label="Racks" value={selectedUserRacks.length} />
                <InfrastructureCount label="Switches" value={selectedUserSwitches.length} />
                <InfrastructureCount label="Patch panels" value={selectedUserPatchPanels.length} />
                <InfrastructureCount label="Pontos de rede" value={selectedUserPoints.length} />
              </dl>
              <div className="mt-4">
                <h4 className="text-sm font-semibold text-ink-900">Infraestruturas e salas</h4>
                {selectedUserLocations.length === 0 ? (
                  <p className="mt-2 text-sm text-ink-500">Esta conta ainda não cadastrou salas.</p>
                ) : (
                  <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                    {selectedUserLocations.map((location) => {
                      const roomRackIds = new Set(selectedUserRacks
                        .filter((rack) => rack.location === location.name)
                        .map((rack) => rack.id));
                      const roomRacks = roomRackIds.size;
                      const roomSwitches = selectedUserSwitches.filter((item) => item.rackId && roomRackIds.has(item.rackId)).length;
                      const roomPatchPanels = selectedUserPatchPanels.filter((panel) => panel.rackId && roomRackIds.has(panel.rackId)).length;
                      const roomPoints = selectedUserPoints.filter((point) =>
                        point.location === location.name ||
                        (point.patchPanelPort?.patchPanel.rackId != null && roomRackIds.has(point.patchPanelPort.patchPanel.rackId)) ||
                        (point.switchPort?.switch.rackId != null && roomRackIds.has(point.switchPort.switch.rackId))
                      ).length;
                      return (
                        <li key={location.id} className="rounded-md border border-line bg-white p-3">
                          <Link href={`/admin?section=racks&locationId=${encodeURIComponent(location.id)}`} className="font-medium text-brand-700 underline">
                            {location.name}
                          </Link>
                          <p className="mt-1 text-xs text-ink-500">{roomRacks} racks · {roomSwitches} switches · {roomPatchPanels} patch panels · {roomPoints} pontos</p>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </article>
          )}
          <div className="mt-4 space-y-3">
            {filteredUsers.map((account) => (
              <details key={account.id} className="rounded-md border border-line p-3">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
                  <span>
                    <span className="block font-medium text-ink-900">
                      {account.firstName} {account.lastName}
                      {account.isDeveloper && <span className="ml-2 rounded-full border border-cyan-400/30 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-cyan-300">Desenvolvedor</span>}
                    </span>
                    <span className="text-sm text-ink-500">{account.email} · {roleLabel(normalizeRole(account.role))}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    <Link href={`/admin?section=users&userId=${encodeURIComponent(account.id)}${params.q ? `&q=${encodeURIComponent(params.q)}` : ""}`} className="text-sm font-semibold text-brand-700 underline">Detalhes</Link>
                    <span className="text-sm font-medium text-ink-700">Editar <span aria-hidden="true">⌄</span></span>
                  </span>
                </summary>
                <div className="mt-4 space-y-3 border-t border-line pt-4">
                  {account.isDeveloper && account.id !== user.id ? (
                    <p className="rounded-md border border-cyan-400/20 bg-cyan-400/5 p-3 text-sm text-ink-600">
                      Conta protegida do desenvolvedor. Apenas o próprio desenvolvedor pode alterar seus dados ou senha.
                    </p>
                  ) : (
                  <>
                  <form action={updateUser} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                    <input type="hidden" name="id" value={account.id} />
                    <Field name="firstName" label="Nome" defaultValue={account.firstName} required />
                    <Field name="lastName" label="Sobrenome" defaultValue={account.lastName ?? ""} />
                    <Field name="email" label="E-mail" type="email" defaultValue={account.email} required />
                    <RoleSelect defaultValue={normalizeRole(account.role)} />
                    <button className={buttonClass}>Salvar usuário</button>
                  </form>
                  <div className="flex flex-wrap items-end gap-2">
                    <form action={resetUserPassword} className="flex flex-wrap items-end gap-2">
                      <input type="hidden" name="id" value={account.id} />
                      <Field name="password" label="Definir nova senha" type="password" required />
                      <button className={buttonClass}>Alterar senha</button>
                    </form>
                    <form action={deleteUser}>
                      <input type="hidden" name="id" value={account.id} />
                      <ConfirmButton message={`Excluir a conta ${account.email}?`}>Excluir</ConfirmButton>
                    </form>
                  </div>
                  </>
                  )}
                </div>
              </details>
            ))}
          </div>
        </Section>}

        {section === "racks" && <Section
          id="racks"
          title={`Racks${selectedLocation ? ` · ${selectedLocation}` : ""} (${visibleRacks.length})`}
          description={selectedLocation
            ? `Racks cadastrados em ${selectedLocation}.`
            : "Cadastre salas e agrupe switches e patch panels."}
        >
          {selectedLocation && (
            <Link href="/admin?section=locations&nextSection=racks" className="dashboard-interactive mb-4 inline-flex rounded-md border border-line px-3 py-2 text-sm font-medium text-ink-700">
              Trocar sala
            </Link>
          )}
          <form action={createRack} className="grid gap-3 sm:grid-cols-3">
            <Field name="name" label="Nome do rack" required />
            {user.role === Role.ADMIN && selectedLocationRecord && <OwnerSelect
              accounts={users.filter((account) => account.id === selectedLocationRecord.ownerId).map((account) => ({
                id: account.id,
                label: `${account.firstName} ${account.lastName ?? ""} · ${account.email}`,
              }))}
              defaultValue={selectedLocationRecord.ownerId}
            />}
            <LocationSelect
              locations={availableLocations
                .filter((location) => location.ownerId === selectedLocationRecord?.ownerId)
                .map((location) => location.name)}
              defaultValue={selectedLocation ?? ""}
            />
            <button className={buttonClass}>Adicionar rack</button>
          </form>
          <div className="mt-4 space-y-2">
            {visibleRacks.length === 0 ? (
              <p className="rounded-lg border border-dashed border-line p-4 text-sm text-ink-500">
                {selectedLocation ? "Nenhum rack cadastrado neste local." : "Nenhum rack cadastrado ainda."}
              </p>
            ) : visibleRacks.map((rack) => (
              <details key={rack.id} className="rounded-md border border-line p-3">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
                  <span>
                    <span className="block font-medium text-ink-900">{rack.name}</span>
                    <span className="text-sm text-ink-500">{rack.location || "Sala não informada"}</span>
                  </span>
                  <span className="text-sm font-medium text-ink-700">Editar <span aria-hidden="true">⌄</span></span>
                </summary>
                <div className="mt-4 grid gap-2 border-t border-line pt-4 sm:grid-cols-[1fr_1fr_auto_auto]">
                  <form action={updateRack} className="contents">
                    <input type="hidden" name="id" value={rack.id} />
                    <Field name="name" label="Nome" defaultValue={rack.name} required />
                    <LocationSelect
                      locations={locationsForOwner(rack.ownerId)}
                      defaultValue={rack.location ?? ""}
                    />
                    <button className={buttonClass}>Salvar</button>
                  </form>
                  <form action={deleteRack}>
                    <input type="hidden" name="id" value={rack.id} />
                    <ConfirmButton message={`Excluir o rack ${rack.name}?`}>Excluir</ConfirmButton>
                  </form>
                </div>
              </details>
            ))}
          </div>
        </Section>}

        {section === "switches" && <DeviceSection
          title={`Switches em ${selectedLocation} (${visibleSwitches.length})`}
          id="switches"
          action={createSwitch}
          updateAction={updateSwitch}
          deleteAction={deleteSwitch}
          devices={visibleSwitches}
          racks={visibleRacks}
          deleteMessage="Excluir switch"
        />}
        {section === "patch-panels" && <DeviceSection
          title={`Patch Panels em ${selectedLocation} (${visiblePatchPanels.length})`}
          id="patch-panels"
          action={createPatchPanel}
          updateAction={updatePatchPanel}
          deleteAction={deletePatchPanel}
          devices={visiblePatchPanels}
          racks={visibleRacks}
          deleteMessage="Excluir patch panel"
          showModel={false}
        />}

        {section === "network-points" && <Section id="network-points" title={`Pontos de Rede em ${selectedLocation} (${visiblePoints.length})`} description="Gerencie os pontos de rede e suas conexões dentro da sala selecionada.">
          <form action={createNetworkPoint} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <input type="hidden" name="location" value={selectedLocation ?? ""} />
            <Field name="code" label="Código" required />
            {user.role === Role.ADMIN && <OwnerSelect
              accounts={users.filter((account) => account.id === selectedLocationRecord?.ownerId).map((account) => ({
                id: account.id,
                label: `${account.firstName} ${account.lastName ?? ""} · ${account.email}`,
              }))}
              defaultValue={selectedLocationRecord?.ownerId ?? user.id}
            />}
            <CableSelect />
            <EquipmentSelect name="patchPanelId" label="Patch panel" equipments={visiblePatchPanels.map((panel) => ({
              id: panel.id,
              label: `${panel.name} · ${rackLabel(panel.rack)}`,
            }))} />
            <Field name="patchPanelPortNumber" label="Entrada do patch panel" type="number" min="1" max="512" step="1" />
            <EquipmentSelect name="switchId" label="Switch" equipments={visibleSwitches.map((item) => ({
              id: item.id,
              label: `${item.name} · ${rackLabel(item.rack)}`,
            }))} />
            <Field name="switchPortNumber" label="Entrada do switch" type="number" min="1" max="512" step="1" />
            <button className={buttonClass}>Adicionar ponto</button>
          </form>
          <div className="mt-4 space-y-3">
            {visiblePoints.map((point) => (
              <details key={point.id} className="rounded-md border border-line p-3">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
                  <span>
                    <span className="block font-medium text-ink-900">{point.code}</span>
                    <span className="text-sm text-ink-500">{point.cableCategory.replace("_", " ")}</span>
                    <span className="block text-sm text-ink-500">
                      Patch panel: {point.patchPanelPort
                        ? `${point.patchPanelPort.patchPanel.name} · ${rackLabel(point.patchPanelPort.patchPanel.rack)} · porta ${point.patchPanelPort.number}`
                        : "Sem vínculo"}
                    </span>
                    <span className="block text-sm text-ink-500">
                      Switch: {point.switchPort
                        ? `${point.switchPort.switch.name} · ${rackLabel(point.switchPort.switch.rack)} · porta ${point.switchPort.number}`
                        : "Sem vínculo"}
                    </span>
                    <span className="block text-sm text-ink-500">Sala: {point.location || selectedLocation}</span>
                  </span>
                  <span className="text-sm font-medium text-ink-700">Editar <span aria-hidden="true">⌄</span></span>
                </summary>
                <div className="mt-4 grid gap-2 border-t border-line pt-4 lg:grid-cols-[1fr_auto]">
                  <form action={updateNetworkPoint} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                    <input type="hidden" name="id" value={point.id} />
                    <input type="hidden" name="location" value={selectedLocation ?? ""} />
                    <Field name="code" label="Código" defaultValue={point.code} required />
                    <CableSelect defaultValue={point.cableCategory} />
                    <EquipmentSelect name="patchPanelId" label="Patch panel" defaultValue={point.patchPanelPort?.patchPanelId ?? ""}
                      equipments={visiblePatchPanels.map((panel) => ({
                        id: panel.id,
                        label: `${panel.name} · ${rackLabel(panel.rack)}`,
                      }))} />
                    <Field name="patchPanelPortNumber" label="Entrada do patch panel" type="number" min="1" max="512" step="1"
                      defaultValue={point.patchPanelPort?.number ?? ""} />
                    <EquipmentSelect name="switchId" label="Switch" defaultValue={point.switchPort?.switchId ?? ""}
                      equipments={visibleSwitches.map((item) => ({
                        id: item.id,
                        label: `${item.name} · ${rackLabel(item.rack)}`,
                      }))} />
                    <Field name="switchPortNumber" label="Entrada do switch" type="number" min="1" max="512" step="1"
                      defaultValue={point.switchPort?.number ?? ""} />
                    <button className={buttonClass}>Salvar ponto</button>
                  </form>
                  <form action={deleteNetworkPoint} className="flex items-end">
                    <input type="hidden" name="id" value={point.id} />
                    <ConfirmButton message={`Excluir o ponto ${point.code} e suas certificações?`}>Excluir</ConfirmButton>
                  </form>
                </div>
              </details>
            ))}
          </div>
        </Section>}

        {section === "certifications" && <Section id="certifications" title={selectedLocationRecord ? `Certificações em ${selectedLocation} (${visibleTests.length})` : `Certificações · todas as salas (${visibleTests.length})`} description={selectedLocationRecord ? "Registre medições do ponto e consulte seu histórico. Os valores medidos são armazenados separadamente do limite de referência e do resultado." : "Consulte os registros de certificação de todas as salas."}>
          <div className="mb-4 rounded-md border border-line bg-ink-50 p-4">
            <p className="text-sm font-semibold text-ink-900">Dados do teste</p>
            <p className="mt-1 text-xs leading-5 text-ink-500">
              Escolha o ponto, a categoria cadastrada e o modo usado pelo certificador. A categoria selecionada precisa ser igual à do ponto.
            </p>
          </div>
          <form action={createCertification} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <PointSelect points={selectedLocationRecord ? visiblePoints : points} />
            <CopperCableSelect />
            <TestModeSelect />
            <div className="sm:col-span-2 lg:col-span-4 rounded-md border-t border-line pt-3">
              <p className="text-sm font-semibold text-ink-900">Referência do teste</p>
              <p className="mt-1 text-xs text-ink-500">Registre a norma e a frequência informadas pelo certificador.</p>
            </div>
            <Field name="standard" label="Norma de referência" hint="Identifica o padrão técnico usado pelo certificador." maxLength={120} required />
            <Field name="frequencyMhz" label="Frequência de teste (MHz)" hint="Faixa de frequência em que a medição foi realizada." type="number" min="0.01" step="any" required />
            <div className="sm:col-span-2 lg:col-span-4 rounded-md border-t border-line pt-3">
              <p className="text-sm font-semibold text-ink-900">Medições</p>
              <p className="mt-1 text-xs text-ink-500">Informe os valores lidos no equipamento, sem comparar com limites não configurados.</p>
            </div>
            <Field name="lengthM" label="Distância do cabo (m)" hint="Comprimento total medido. O limite depende da categoria e ainda não está configurado no sistema." type="number" min="0.01" step="any" required />
            <Field name="insertionLossDb" label="Perda de sinal (dB)" hint="Perda de sinal ao percorrer o cabo. É um valor medido; o limite depende do critério técnico." type="number" min="0" step="any" required />
            <Field name="nextDb" label="Interferência entre pares · NEXT (dB)" hint="Interferência que o sinal de um par de fios causa em outro par próximo." type="number" min="0" step="any" required />
            <Field name="returnLossDb" label="Sinal refletido · Return Loss (dB)" hint="Sinal que retorna por reflexões e alterações de impedância no cabo." type="number" min="0" step="any" required />
            <Field name="performedBy" label="Realizado por" />
            <Field name="notes" label="Observações" />
            <button className={buttonClass}>Registrar medições</button>
          </form>
          <p className="mt-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="status">
            <strong>Limites de referência: não configurados.</strong> As medições serão salvas como pendentes; nenhum valor medido será apresentado como aprovação ou reprovação automática.
          </p>
          <div className="mt-4 space-y-3">
            {visibleTests.map((test) => (
              <details key={test.id} className="rounded-md border border-line p-3">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
                  <span>
                    <span className="block font-medium text-ink-900">
                      {test.networkPoint.code} · {test.isAutomaticallyEvaluated
                        ? resultLabel(test.result)
                        : test.evaluationNote
                          ? "Pendente · limite não configurado"
                          : `Histórico: ${resultLabel(test.result)}`}
                    </span>
                    <span className="block text-xs font-medium text-brand-700">{test.networkPoint.location || "Sala não informada"}</span>
                    <span className="text-sm text-ink-500">{test.performedAt.toLocaleDateString("pt-BR")} · {test.performedBy || "Responsável não informado"}</span>
                  </span>
                  <span className="text-sm font-medium text-ink-700">Medições <span aria-hidden="true">⌄</span></span>
                </summary>
                <div className="mt-4 grid gap-2 border-t border-line pt-4 lg:grid-cols-[1fr_auto]">
                  <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                    <Measurement label="Categoria do cabo" value={test.cableCategory?.replaceAll("_", " ") ?? "Não informada"} />
                    <Measurement label="Modo de teste" value={test.testMode ? test.testMode.replaceAll("_", " ") : "Não informado"} />
                    <Measurement label="Distância medida" value={test.lengthM === null ? "—" : `${test.lengthM} m`} detail="Limite de referência por categoria: não configurado." />
                    <Measurement label="Norma de referência" value={test.standard ?? "Não informada"} />
                    <Measurement label="Frequência do teste" value={test.frequencyMhz === null ? "—" : `${test.frequencyMhz} MHz`} />
                    <Measurement label="Perda de sinal medida" value={test.insertionLossDb === null ? "—" : `${test.insertionLossDb} dB`} detail="Limite de referência: não configurado." />
                    <Measurement label="Interferência entre pares · NEXT" value={test.nextDb === null ? "—" : `${test.nextDb} dB`} detail="Limite de referência: não configurado." />
                    <Measurement label="Sinal refletido · Return Loss" value={test.returnLossDb === null ? "—" : `${test.returnLossDb} dB`} detail="Limite de referência: não configurado." />
                    <Measurement label="Resultado" value={test.evaluationNote ?? (test.result === TestResult.PENDENTE ? "Pendente de avaliação" : `Histórico: ${resultLabel(test.result)}`)} />
                  </dl>
                  {isCopperCableCategory(test.cableCategory) && test.testMode && !test.isAutomaticallyEvaluated && (
                    <form action={updateCertification} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      <input type="hidden" name="id" value={test.id} />
                      <PointSelect points={selectedLocationRecord ? visiblePoints : points} defaultValue={test.networkPointId} />
                      <CopperCableSelect defaultValue={test.cableCategory} />
                      <TestModeSelect defaultValue={test.testMode} />
                      <Field name="lengthM" label="Distância do cabo (m)" type="number" min="0.01" step="any" defaultValue={test.lengthM ?? ""} required />
                      <Field name="standard" label="Norma de referência" maxLength={120} defaultValue={test.standard ?? ""} required />
                      <Field name="frequencyMhz" label="Frequência do teste (MHz)" type="number" min="0.01" step="any" defaultValue={test.frequencyMhz ?? ""} required />
                      <Field name="insertionLossDb" label="Perda de sinal (dB)" type="number" min="0" step="any" defaultValue={test.insertionLossDb ?? ""} required />
                      <Field name="nextDb" label="Interferência entre pares · NEXT (dB)" type="number" min="0" step="any" defaultValue={test.nextDb ?? ""} required />
                      <Field name="returnLossDb" label="Sinal refletido · Return Loss (dB)" type="number" min="0" step="any" defaultValue={test.returnLossDb ?? ""} required />
                      <Field name="performedBy" label="Realizado por" defaultValue={test.performedBy ?? ""} />
                      <Field name="notes" label="Observações" defaultValue={test.notes ?? ""} />
                      <button className={buttonClass}>Salvar medições</button>
                    </form>
                  )}
                  <form action={deleteCertification} className="flex items-end">
                    <input type="hidden" name="id" value={test.id} />
                    <ConfirmButton message={`Excluir o teste do ponto ${test.networkPoint.code}?`}>Excluir</ConfirmButton>
                  </form>
                </div>
              </details>
            ))}
          </div>
        </Section>}

        {section === "bom" && <Section id="bom" title={`Materiais / BOM (${bomItems.length})`} description="Monte a lista do projeto e acompanhe quanto cada item representa no orçamento.">
          <div className="mb-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-md border border-line bg-ink-50 p-4">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-xs font-semibold text-ink-700 ring-1 ring-line">1</span>
              <p className="mt-3 text-sm font-semibold text-ink-900">Escolha o material</p>
              <p className="mt-1 text-xs leading-5 text-ink-500">Busque no catálogo ou informe um item próprio.</p>
            </div>
            <div className="rounded-md border border-line bg-ink-50 p-4">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-xs font-semibold text-ink-700 ring-1 ring-line">2</span>
              <p className="mt-3 text-sm font-semibold text-ink-900">Confira a estimativa</p>
              <p className="mt-1 text-xs leading-5 text-ink-500">O catálogo sugere um preço por unidade; ajuste para a cotação que você recebeu.</p>
            </div>
            <div className="rounded-md border border-line bg-ink-50 p-4">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-xs font-semibold text-ink-700 ring-1 ring-line">3</span>
              <p className="mt-3 text-sm font-semibold text-ink-900">Confira o orçamento</p>
              <p className="mt-1 text-xs leading-5 text-ink-500">Subtotal = quantidade × preço; a margem soma uma reserva ao total.</p>
            </div>
          </div>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <article className="rounded-md bg-ink-100 p-4">
              <p className="text-sm text-ink-500">Itens cadastrados</p>
              <p className="mt-1 text-xl font-semibold text-ink-900">
                {bomItems.length}
              </p>
            </article>
            <article className="rounded-md bg-ink-100 p-4">
              <p className="text-sm text-ink-500">Subtotal (sem margem)</p>
              <p className="mt-1 text-xl font-semibold text-ink-900">
                {bomItems.length
                  ? bomSubtotal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
                  : "Adicione materiais"}
              </p>
            </article>
            <article className="rounded-md bg-ink-100 p-4">
              <p className="text-sm text-ink-500">Total estimado com margem ({bomMargin}%)</p>
              <p className="mt-1 text-xl font-semibold text-ink-900">
                {bomItems.length
                  ? bomTotal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
                  : "Adicione materiais"}
              </p>
            </article>
          </div>
          <form action={updateBomMargin} className="mb-4 flex flex-wrap items-end gap-3 rounded-md border border-line bg-ink-50 p-4">
            <Field
              name="marginPercent"
              label="Reserva adicional sobre o subtotal (%)"
              type="number"
              min="0"
              step="any"
              defaultValue={bomSettings?.marginPercent ?? 0}
              required
            />
            <button className={buttonClass}>Atualizar total</button>
          </form>
          <BomItemForm
            action={createBomItem}
            ownerAccounts={user.role === Role.ADMIN ? users.map((account) => ({
              id: account.id,
              label: `${account.firstName} ${account.lastName ?? ""} · ${account.email}`,
            })) : undefined}
            defaultOwnerId={user.id}
          />
          {bomItems.length > 0 && (
            <div className="mt-6 overflow-x-auto rounded-md border border-line">
              <div className="min-w-[600px]">
                <div className="border-b border-line bg-ink-100 p-4">
                  <h3 className="font-semibold text-ink-900">Referências dos materiais selecionados</h3>
                  <p className="mt-1 text-sm text-ink-600">
                    Esta lista mostra somente os itens que você adicionou à BOM. Os valores do catálogo são estimativas:
                    confira a referência e ajuste o preço antes de fechar o orçamento.
                  </p>
                </div>
                <table className="w-full text-left text-sm">
                  <thead className="text-ink-500">
                    <tr>
                      <th className="px-4 py-2 font-medium">Material</th>
                      <th className="px-4 py-2 font-medium">Preço usado na BOM</th>
                      <th className="px-4 py-2 font-medium">Referência</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bomItems.map((item) => {
                      const reference = findBomPriceReference(item.name, item.unit);
                      return (
                        <tr key={item.id} className="border-t border-line">
                          <td className="px-4 py-3 text-ink-900">{item.name}</td>
                          <td className="px-4 py-3 text-ink-900">
                            {item.estimatedCost.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} / {item.unit}
                          </td>
                          <td className="px-4 py-3">
                            {reference ? (
                              <a href={reference.sourceUrl} target="_blank" rel="noreferrer" className="font-medium text-brand-700 underline">
                                {reference.isVerifiedReference
                                  ? reference.sourceLabel
                                  : `Buscar cotações: ${reference.name}`}
                              </a>
                            ) : (
                              <span className="text-ink-500">Preço informado manualmente; sem referência do catálogo.</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {bomItems.length > 0 ? (
            <div className="mt-6 overflow-x-auto rounded-lg border border-line">
              <div className="min-w-[720px]">
                <div className="grid grid-cols-[minmax(230px,2fr)_100px_130px_140px_110px] gap-3 bg-ink-50 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-ink-500">
                  <span>Material</span><span>Quantidade</span><span>Preço unitário</span><span>Total do item</span><span className="text-right">Ação</span>
                </div>
                {bomItems.map((item) => (
                  <details key={item.id} className="group border-t border-line">
                    <summary className="grid cursor-pointer list-none grid-cols-[minmax(230px,2fr)_100px_130px_140px_110px] items-center gap-3 px-4 py-4 text-sm transition hover:bg-ink-50 [&::-webkit-details-marker]:hidden">
                      <span className="font-medium text-ink-900">{item.name}</span>
                      <span className="text-ink-600">{item.quantity} {item.unit}</span>
                      <span className="text-ink-600">{item.estimatedCost.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}/{item.unit}</span>
                      <span className="font-semibold tabular-nums text-ink-900">{(item.quantity * item.estimatedCost).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span>
                      <span className="text-right text-xs font-medium text-ink-600 group-open:text-ink-900">Editar <span aria-hidden="true">⌄</span></span>
                    </summary>
                    <div className="border-t border-line bg-ink-50 p-4">
                      <div className="grid gap-2 lg:grid-cols-[1fr_auto]">
                        <form action={updateBomItem} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                          <input type="hidden" name="id" value={item.id} />
                          <Field name="name" label="Material" defaultValue={item.name} required />
                          <Field name="unit" label="Unidade" defaultValue={item.unit} required />
                          <Field name="quantity" label="Quantidade" type="number" min="0.01" step="any" defaultValue={item.quantity} required />
                          <Field name="estimatedCost" label="Preço por unidade (R$)" type="number" min="0" step="any" defaultValue={item.estimatedCost} required />
                          <button className={buttonClass}>Salvar item</button>
                        </form>
                        <form action={deleteBomItem} className="flex items-end">
                          <input type="hidden" name="id" value={item.id} />
                          <ConfirmButton message={`Excluir o item ${item.name}?`}>Excluir</ConfirmButton>
                        </form>
                      </div>
                    </div>
                  </details>
                ))}
                <div className="grid grid-cols-[minmax(230px,2fr)_100px_130px_140px_110px] gap-3 border-t border-line bg-ink-50 px-4 py-3 text-sm font-semibold text-ink-900">
                  <span className="col-span-3 text-right">Subtotal</span><span className="tabular-nums">{bomSubtotal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span><span />
                </div>
                <div className="grid grid-cols-[minmax(230px,2fr)_100px_130px_140px_110px] gap-3 border-t border-line px-4 py-3 text-sm text-ink-600">
                  <span className="col-span-3 text-right">Reserva ({bomMargin}%)</span><span className="tabular-nums">{(bomTotal - bomSubtotal).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span><span />
                </div>
                <div className="grid grid-cols-[minmax(230px,2fr)_100px_130px_140px_110px] gap-3 border-t border-line bg-brand-50 px-4 py-4 text-sm font-semibold text-ink-900">
                  <span className="col-span-3 text-right">Total estimado</span><span className="tabular-nums">{bomTotal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span><span />
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-6 rounded-lg border border-dashed border-ink-300 px-5 py-8 text-center">
              <h3 className="font-semibold text-ink-900">Sua lista ainda está vazia</h3>
              <p className="mt-1 text-sm text-ink-500">Adicione o primeiro material acima para começar a estimar os custos do projeto.</p>
            </div>
          )}
        </Section>}
          </div>
      </div>
    </main>
  );
}

function Section({ id, title, description, children }: {
  id?: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-6 rounded-lg border border-line bg-white p-5 shadow-card sm:p-6">
      <h2 className="text-xl font-semibold tracking-tight text-ink-900">{title}</h2>
      <p className="mb-5 mt-1 max-w-3xl text-sm leading-6 text-ink-500">{description}</p>
      {children}
    </section>
  );
}

function Field({
  name, label, hint, suggestions, ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  name: string;
  label: string;
  hint?: string;
  suggestions?: readonly string[];
}) {
  const listId = suggestions ? "switch-model-suggestions" : undefined;

  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-ink-700">
      <span className="flex items-center gap-1">
        {label}
        {hint && <abbr title={hint} aria-label={`Informação: ${hint}`} tabIndex={0} className="cursor-help rounded-full text-[11px] font-semibold text-brand-700 no-underline">ⓘ</abbr>}
      </span>
      <input name={name} list={listId} className={inputClass} {...props} />
    </label>
  );
}

function SelectField({
  name, label, defaultValue, required, hint, children,
}: {
  name: string;
  label: string;
  defaultValue?: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-ink-700">
      <span className="flex items-center gap-1">
        {label}
        {hint && <abbr title={hint} aria-label={`Informação: ${hint}`} tabIndex={0} className="cursor-help rounded-full text-[11px] font-semibold text-brand-700 no-underline">ⓘ</abbr>}
      </span>
      <select name={name} defaultValue={defaultValue} className={inputClass} required={required}>{children}</select>
    </label>
  );
}

function LocationSelect({ locations, defaultValue = "" }: {
  locations: string[];
  defaultValue?: string;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-ink-700">
      Sala
      <select name="location" defaultValue={defaultValue} className={inputClass} required>
        <option value="">
          {locations.length > 0 ? "Selecione uma sala cadastrada" : "Cadastre salas primeiro"}
        </option>
        {defaultValue && !locations.includes(defaultValue) && (
          <option value={defaultValue}>{defaultValue} (sala atual)</option>
        )}
        {locations.map((location) => (
          <option key={location} value={location}>{location}</option>
        ))}
      </select>
    </label>
  );
}

function InfrastructureCount({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-line bg-white px-3 py-2">
      <dt className="text-xs text-ink-500">{label}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums text-ink-900">{value.toLocaleString("pt-BR")}</dd>
    </div>
  );
}

function Measurement({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded-md bg-ink-50 p-3">
      <dt className="text-xs text-ink-500">{label}</dt>
      <dd className="mt-1 break-words font-medium text-ink-900">{value}</dd>
      {detail && <dd className="mt-1 text-xs leading-5 text-ink-500">{detail}</dd>}
    </div>
  );
}

function RoleSelect({ defaultValue = "USER" }: { defaultValue?: "ADMIN" | "USER" }) {
  return (
    <SelectField name="role" label="Perfil" defaultValue={defaultValue}>
      <option value="ADMIN">Administrador</option>
      <option value="USER">Usuário</option>
    </SelectField>
  );
}

function OwnerSelect({ accounts, defaultValue, includeUnassigned = false }: {
  accounts: { id: string; label: string }[];
  defaultValue: string;
  includeUnassigned?: boolean;
}) {
  return (
    <SelectField name="ownerId" label="Conta responsável" defaultValue={defaultValue} required>
      {includeUnassigned && <option value="__unassigned">Registro legado sem titular</option>}
      {accounts.map((account) => <option key={account.id} value={account.id}>{account.label}</option>)}
    </SelectField>
  );
}

function roleLabel(role: "ADMIN" | "USER") {
  if (role === "ADMIN") return "Administrador";
  return "Usuário";
}

function resultLabel(result: TestResult) {
  if (result === TestResult.PASS) return "Aprovado";
  if (result === TestResult.FAIL) return "Reprovado";
  return "Pendente";
}

function CableSelect({ defaultValue = "CAT6" }: { defaultValue?: CableCategory }) {
  const labels: Record<CableCategory, string> = {
    CAT5: "CAT5 — cobre",
    CAT5E: "CAT5e — cobre",
    CAT6: "CAT6 — cobre",
    CAT6A: "CAT6A — cobre",
    FIBRA_OM3: "Fibra OM3 — multimodo",
    FIBRA_OM4: "Fibra OM4 — multimodo",
    FIBRA_OS2: "Fibra OS2 — monomodo",
  };

  return (
    <SelectField
      name="cableCategory"
      label="Categoria do cabo"
      defaultValue={defaultValue}
      hint="Os limites permitidos ainda não estão configurados para CAT5, CAT5e, CAT6 ou CAT6A."
    >
      {Object.values(CableCategory).map((category) => <option key={category} value={category}>{labels[category]}</option>)}
    </SelectField>
  );
}

function CopperCableSelect({ defaultValue = "CAT6" }: {
  defaultValue?: "CAT5" | "CAT5E" | "CAT6" | "CAT6A";
}) {
  const categories: { value: "CAT5" | "CAT5E" | "CAT6" | "CAT6A"; label: string }[] = [
    { value: "CAT5", label: "CAT5 — cobre" },
    { value: "CAT5E", label: "CAT5e — cobre" },
    { value: "CAT6", label: "CAT6 — cobre" },
    { value: "CAT6A", label: "CAT6A — cobre" },
  ];

  return (
    <SelectField name="cableCategory" label="Categoria do cabo" defaultValue={defaultValue}>
      {categories.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}
    </SelectField>
  );
}

function isCopperCableCategory(category: CableCategory | null): category is "CAT5" | "CAT5E" | "CAT6" | "CAT6A" {
  return category === "CAT5" || category === "CAT5E" || category === "CAT6" || category === "CAT6A";
}

function TestModeSelect({ defaultValue = "PERMANENT_LINK" }: { defaultValue?: TestMode }) {
  return (
    <SelectField name="testMode" label="Modo de teste" defaultValue={defaultValue}>
      <option value="PERMANENT_LINK">Permanent Link</option>
      <option value="CHANNEL">Channel</option>
    </SelectField>
  );
}

function EquipmentSelect({ name, label, equipments, defaultValue = "" }: {
  name: string;
  label: string;
  equipments: { id: string; label: string }[];
  defaultValue?: string;
}) {
  return (
    <SelectField name={name} label={label} defaultValue={defaultValue}>
      <option value="">Sem vínculo</option>
      {equipments.map((equipment) => <option key={equipment.id} value={equipment.id}>{equipment.label}</option>)}
    </SelectField>
  );
}

function PointSelect({ points, defaultValue }: {
  points: { id: string; code: string }[];
  defaultValue?: string;
}) {
  return (
    <SelectField name="networkPointId" label="Ponto de rede" defaultValue={defaultValue ?? points[0]?.id}>
      {points.map((point) => <option key={point.id} value={point.id}>{point.code}</option>)}
    </SelectField>
  );
}

function DeviceSection({
  id, title, action, updateAction, deleteAction, devices, racks, deleteMessage,
  showModel = true,
}: {
  id: string;
  title: string;
  action: (formData: FormData) => void;
  updateAction: (formData: FormData) => void;
  deleteAction: (formData: FormData) => void;
  devices: { id: string; name: string; model?: string | null; portCount: number; rackId: string | null }[];
  racks: { id: string; name: string; location: string | null }[];
  deleteMessage: string;
  showModel?: boolean;
}) {
  return (
    <Section id={id} title={title} description="Ajuste nome, modelo, capacidade de portas e rack associado.">
      <form action={action} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Field name="name" label="Nome" required />
        {showModel && <Field name="model" label="Tipo/modelo (ex.: Smart, L2, PoE)" suggestions={switchTypeSuggestions} />}
        <Field name="portCount" label="Quantidade de portas" type="number" min="1" max="512" suggestions={switchPortCountSuggestions} required />
        <RackSelect racks={racks} />
        <button className={buttonClass}>Adicionar</button>
      </form>
      <div className="mt-4 space-y-3">
        {devices.map((device) => (
          <details key={device.id} className="rounded-md border border-line p-3">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
              <span>
                <span className="block font-medium text-ink-900">{device.name}</span>
                <span className="text-sm text-ink-500">
                  {device.model ? `${device.model} · ` : ""}{device.portCount} portas
                </span>
                <span className="block text-sm text-ink-500">
                  {rackLabel(racks.find((rack) => rack.id === device.rackId) ?? null)}
                </span>
              </span>
              <span className="text-sm font-medium text-ink-700">Editar <span aria-hidden="true">⌄</span></span>
            </summary>
            <div className="mt-4 grid gap-2 border-t border-line pt-4 lg:grid-cols-[1fr_auto]">
              <form action={updateAction} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                <input type="hidden" name="id" value={device.id} />
                <Field name="name" label="Nome" defaultValue={device.name} required />
                {showModel && <Field name="model" label="Tipo/modelo (ex.: Smart, L2, PoE)" defaultValue={device.model ?? ""} suggestions={switchTypeSuggestions} />}
                <Field name="portCount" label="Portas" type="number" min="1" max="512" defaultValue={device.portCount} suggestions={switchPortCountSuggestions} required />
                <RackSelect racks={racks} defaultValue={device.rackId ?? ""} />
                <button className={buttonClass}>Salvar</button>
              </form>
              <form action={deleteAction} className="flex items-end">
                <input type="hidden" name="id" value={device.id} />
                <ConfirmButton message={`${deleteMessage} ${device.name}?`}>Excluir</ConfirmButton>
              </form>
            </div>
          </details>
        ))}
      </div>
    </Section>
  );
}

function RackSelect({ racks, defaultValue = "" }: {
  racks: { id: string; name: string; location: string | null }[];
  defaultValue?: string;
}) {
  return (
    <SelectField name="rackId" label="Rack" defaultValue={defaultValue} required>
      <option value="">Selecione um rack</option>
      {racks.map((rack) => (
        <option key={rack.id} value={rack.id}>{rack.name} · {rack.location || "Sala não informada"}</option>
      ))}
    </SelectField>
  );
}

function rackLabel(rack: { name: string; location: string | null } | null) {
  return rack
    ? `${rack.name} · ${rack.location || "Sala não informada"}`
    : "Sem rack";
}
