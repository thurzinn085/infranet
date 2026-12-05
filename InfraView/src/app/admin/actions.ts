"use server";

import { CableCategory, Prisma, Role, TestMode } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { normalizeInfrastructureLocation } from "@/lib/locations";
import { hashPassword, isPasswordValid } from "@/lib/password";
import { sendVerificationEmail } from "@/lib/email";

const idSchema = z.string().trim().min(1);
const nameSchema = z.string().trim().min(1).max(120);
const optionalText = z.string().trim().max(500).transform((value) => value || null);
const optionalId = z.string().trim().transform((value) => value || null);
const portCountSchema = z.coerce.number().int().min(1).max(512);
const locationNameSchema = z.string().trim().min(1).max(120).refine(
  (value) => normalizeInfrastructureLocation(value).length > 0
);
const adminSections = new Set([
  "locations",
  "infrastructures",
  "users",
  "racks",
  "switches",
  "patch-panels",
  "network-points",
  "certifications",
  "bom",
]);

async function currentAdminContext() {
  const referer = (await headers()).get("referer");
  const query = referer?.split("?")[1]?.split("#")[0] ?? "";
  const params = new URLSearchParams(query);
  const requestedSection = params.get("section");
  const context = new URLSearchParams({
    section: requestedSection && adminSections.has(requestedSection) ? requestedSection : "locations",
  });
  const locationId = params.get("locationId")?.trim();
  const location = params.get("location")?.trim();
  const nextSection = params.get("nextSection");
  if (locationId) context.set("locationId", locationId);
  else if (location) context.set("location", location);
  if (nextSection && adminSections.has(nextSection)) context.set("nextSection", nextSection);
  const userId = params.get("userId")?.trim();
  const search = params.get("q")?.trim();
  if (userId) context.set("userId", userId);
  if (search) context.set("q", search);
  return context.toString();
}

async function report(kind: "notice" | "error", message: string): Promise<never> {
  redirect(`/admin?${await currentAdminContext()}&${kind}=${encodeURIComponent(message)}`);
}

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect("/dashboard");
  return user;
}

async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

function ownerScope(user: Awaited<ReturnType<typeof requireUser>>) {
  return user.role === "ADMIN" ? {} : { ownerId: user.id };
}

async function ensureRackAccess(user: Awaited<ReturnType<typeof requireUser>>, rackId: string) {
  const rack = await db.rack.findFirst({
    where: { id: rackId, ...ownerScope(user) },
    select: { id: true, ownerId: true },
  });
  if (!rack) {
    return await report("error", "Rack não encontrado na sua infraestrutura.");
  }
  return rack.ownerId;
}

async function ensureLocationAccess(
  user: Awaited<ReturnType<typeof requireUser>>,
  location: string,
  ownerId: string | null
) {
  if (!ownerId || !await db.infrastructureLocation.findFirst({
    where: {
      ownerId: user.role === "ADMIN" ? ownerId : user.id,
      normalizedName: normalizeInfrastructureLocation(location),
    },
    select: { id: true },
  })) {
    return await report("error", "Selecione uma sala cadastrada para esta infraestrutura.");
  }
}

const optionalPortNumber = z.string().trim().transform((value) => value ? Number(value) : null)
  .refine((value) => value === null || (Number.isInteger(value) && value >= 1 && value <= 512));

async function resolveSwitchPort(
  user: Awaited<ReturnType<typeof requireUser>>,
  switchId: string | null,
  portNumber: number | null
) {
  if (!switchId && portNumber === null) return null;
  if (!switchId || portNumber === null) return await report("error", "Selecione o switch e informe o número da entrada.");
  const port = await db.switchPort.findFirst({
    where: { switchId, number: portNumber, switch: ownerScope(user) },
    select: { id: true, switch: { select: { ownerId: true, rack: { select: { location: true } } } } },
  });
  if (!port) return await report("error", "Entrada não encontrada no switch selecionado.");
  return { id: port.id, ownerId: port.switch.ownerId, location: port.switch.rack?.location ?? null };
}

async function resolvePatchPanelPort(
  user: Awaited<ReturnType<typeof requireUser>>,
  patchPanelId: string | null,
  portNumber: number | null
) {
  if (!patchPanelId && portNumber === null) return null;
  if (!patchPanelId || portNumber === null) return await report("error", "Selecione o patch panel e informe o número da entrada.");
  const port = await db.patchPanelPort.findFirst({
    where: { patchPanelId, number: portNumber, patchPanel: ownerScope(user) },
    select: { id: true, patchPanel: { select: { ownerId: true, rack: { select: { location: true } } } } },
  });
  if (!port) return await report("error", "Entrada não encontrada no patch panel selecionado.");
  return { id: port.id, ownerId: port.patchPanel.ownerId, location: port.patchPanel.rack?.location ?? null };
}

async function refreshAdmin(message: string) {
  revalidatePath("/admin");
  revalidatePath("/dashboard");
  return await report("notice", message);
}

async function updateSwitchPortRows(tx: Prisma.TransactionClient, switchId: string, portCount: number) {
  const occupiedPort = await tx.switchPort.findFirst({
    where: { switchId, number: { gt: portCount }, networkPoint: { isNot: null } },
    select: { number: true },
  });
  if (occupiedPort) return occupiedPort.number;

  await tx.switchPort.deleteMany({ where: { switchId, number: { gt: portCount } } });
  await tx.switchPort.createMany({
    data: Array.from({ length: portCount }, (_, index) => ({ switchId, number: index + 1 })),
    skipDuplicates: true,
  });
  return null;
}

async function updatePatchPanelPortRows(
  tx: Prisma.TransactionClient,
  patchPanelId: string,
  portCount: number
) {
  const occupiedPort = await tx.patchPanelPort.findFirst({
    where: { patchPanelId, number: { gt: portCount }, networkPoint: { isNot: null } },
    select: { number: true },
  });
  if (occupiedPort) return occupiedPort.number;

  await tx.patchPanelPort.deleteMany({ where: { patchPanelId, number: { gt: portCount } } });
  await tx.patchPanelPort.createMany({
    data: Array.from({ length: portCount }, (_, index) => ({ patchPanelId, number: index + 1 })),
    skipDuplicates: true,
  });
  return null;
}

const userFields = z.object({
  firstName: nameSchema,
  lastName: z.string().trim().max(120).transform((value) => value || null),
  email: z.string().trim().email().transform((value) => value.toLowerCase()),
  role: z.enum(["ADMIN", "USER"]),
});

export async function createUser(formData: FormData) {
  await requireAdmin();
  const parsed = userFields.extend({
    password: z.string().refine(isPasswordValid, "Use 6 caracteres, uma letra maiúscula e um número."),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", parsed.error.issues[0]?.message ?? "Dados inválidos.");

  const { firstName, lastName, email, role, password } = parsed.data;
  if (await db.user.findFirst({
    where: { OR: [{ email }, { pendingEmail: email }] },
    select: { id: true },
  })) {
    return await report("error", "Já existe uma conta cadastrada com este e-mail.");
  }
  const passwordHash = await hashPassword(password);
  const createdUser = await db.user.create({
    data: {
      firstName,
      lastName,
      email,
      emailVerified: false,
      role: role === "ADMIN" ? Role.ADMIN : Role.LEITOR,
      passwordHash,
    },
    select: { id: true, email: true },
  });
  try {
    const requestHeaders = await headers();
    const origin = requestHeaders.get("origin");
    const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
    const protocol = requestHeaders.get("x-forwarded-proto") ?? "http";
    await sendVerificationEmail(createdUser.id, createdUser.email, origin ?? (host ? `${protocol}://${host}` : ""));
  } catch (error) {
    console.error(
      "Falha ao enviar confirmação da conta criada pelo administrador:",
      error instanceof Error ? error.message : "erro desconhecido"
    );
    return await report("error", "A conta foi criada, mas o envio do e-mail de confirmação falhou. Confira a configuração de e-mail e reenvie a confirmação.");
  }
  await refreshAdmin("Usuário criado. Uma mensagem de confirmação foi enviada.");
}

export async function updateUser(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = userFields.extend({ id: idSchema }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", parsed.error.issues[0]?.message ?? "Dados inválidos.");
  const { id, firstName, lastName, email, role } = parsed.data;
  if (await db.user.findFirst({
    where: { id: { not: id }, OR: [{ email }, { pendingEmail: email }] },
    select: { id: true },
  })) {
    return await report("error", "Outro usuário já está usando este e-mail.");
  }

  const outcome = await db.$transaction(async (tx) => {
    const target = await tx.user.findUnique({
      where: { id },
      select: { role: true, isDeveloper: true, email: true },
    });
    if (!target) return { error: "Usuário não encontrado.", emailChanged: false };
    if (target.isDeveloper && role !== Role.ADMIN) {
      return { error: "A conta do desenvolvedor deve permanecer administradora.", emailChanged: false };
    }
    if (target.isDeveloper && id !== admin.id) {
      return { error: "A conta do desenvolvedor não pode ser alterada por outro administrador.", emailChanged: false };
    }
    if (id === admin.id && role !== Role.ADMIN) {
      return { error: "Não é possível remover seu próprio perfil de administrador.", emailChanged: false };
    }
    if (target.role === Role.ADMIN && role !== Role.ADMIN) {
      const admins = await tx.user.count({ where: { role: Role.ADMIN } });
      if (admins <= 1) return { error: "Não é possível remover o último administrador.", emailChanged: false };
    }
    const emailChanged = target.email !== email;
    await tx.user.update({
      where: { id },
      data: {
        firstName,
        lastName,
        email,
        role: role === "ADMIN" ? Role.ADMIN : Role.LEITOR,
        ...(emailChanged ? { emailVerified: false, pendingEmail: null } : {}),
      },
    });
    if (emailChanged) {
      await tx.emailVerification.deleteMany({ where: { userId: id } });
      await tx.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return { error: null, emailChanged };
  }, { isolationLevel: "Serializable" });
  if (outcome.error) return await report("error", outcome.error);
  if (outcome.emailChanged) {
    try {
      const requestHeaders = await headers();
      const origin = requestHeaders.get("origin");
      const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
      const protocol = requestHeaders.get("x-forwarded-proto") ?? "http";
      await sendVerificationEmail(id, email, origin ?? (host ? `${protocol}://${host}` : ""));
    } catch (error) {
      console.error(
        "Falha ao enviar confirmação do novo e-mail:",
        error instanceof Error ? error.message : "erro desconhecido"
      );
      return await report("error", "Os dados foram atualizados, mas a confirmação do novo e-mail não foi enviada. A conta continuará desativada até a confirmação.");
    }
  }
  await refreshAdmin("Usuário atualizado.");
}

export async function deleteUser(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z.object({ id: idSchema }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", "Usuário inválido.");
  if (parsed.data.id === admin.id) return await report("error", "Você não pode excluir sua própria conta.");

  const error = await db.$transaction(async (tx) => {
    const target = await tx.user.findUnique({ where: { id: parsed.data.id }, select: { role: true, isDeveloper: true } });
    if (!target) return "Usuário não encontrado.";
    if (target.isDeveloper) return "A conta do desenvolvedor é protegida e não pode ser excluída.";
    if (target.role === Role.ADMIN && await tx.user.count({ where: { role: Role.ADMIN } }) <= 1) {
      return "Não é possível excluir o último administrador.";
    }
    await tx.user.delete({ where: { id: parsed.data.id } });
    return null;
  }, { isolationLevel: "Serializable" });
  if (error) return await report("error", error);
  await refreshAdmin("Usuário excluído.");
}

export async function resetUserPassword(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z.object({
    id: idSchema,
    password: z.string().refine(isPasswordValid, "Use 6 caracteres, uma letra maiúscula e um número."),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", parsed.error.issues[0]?.message ?? "Senha inválida.");

  const target = await db.user.findUnique({
    where: { id: parsed.data.id },
    select: { isDeveloper: true },
  });
  if (!target) return await report("error", "Usuário não encontrado.");
  if (target.isDeveloper && parsed.data.id !== admin.id) {
    return await report("error", "A senha da conta do desenvolvedor só pode ser alterada pelo próprio desenvolvedor.");
  }

  const passwordHash = await hashPassword(parsed.data.password);
  await db.$transaction([
    db.user.update({ where: { id: parsed.data.id }, data: { passwordHash } }),
    db.session.updateMany({
      where: { userId: parsed.data.id, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);
  await refreshAdmin("Senha alterada; sessões antigas do usuário foram encerradas.");
}

const locationFields = z.object({ name: locationNameSchema });
export async function createLocation(formData: FormData) {
  const user = await requireUser();
  const parsed = locationFields.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", "Informe um nome válido para a sala.");

  const normalizedName = normalizeInfrastructureLocation(parsed.data.name);
  if (await db.infrastructureLocation.findFirst({
    where: { ownerId: user.id, normalizedName },
    select: { id: true },
  })) {
    return await report("error", "Esta sala já está cadastrada. Escolha-a na lista em vez de cadastrá-la novamente.");
  }

  try {
    await db.infrastructureLocation.create({
      data: { name: parsed.data.name, normalizedName, ownerId: user.id },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return await report("error", "Esta sala já está cadastrada. Escolha-a na lista em vez de cadastrá-la novamente.");
    }
    throw error;
  }
  await refreshAdmin("Sala cadastrada.");
}

export async function deleteLocation(formData: FormData) {
  const user = await requireUser();
  const parsed = z.object({ id: idSchema }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", "Sala inválida.");

  const location = await db.infrastructureLocation.findFirst({
    where: { id: parsed.data.id, ownerId: user.id },
  });
  if (!location) return await report("error", "Sala não encontrada.");

  const racks = await db.rack.count({ where: { ownerId: user.id, location: location.name } });
  if (racks > 0) {
    return await report("error", "Esta sala está sendo usada por racks. Altere esses registros antes de excluí-la.");
  }

  await db.infrastructureLocation.delete({ where: { id: location.id } });
  await refreshAdmin("Sala excluída.");
}

const rackFields = z.object({
  name: nameSchema,
  location: locationNameSchema,
  ownerId: idSchema.optional(),
});
export async function createRack(formData: FormData) {
  const user = await requireUser();
  const parsed = rackFields.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", "Informe um nome válido para o rack.");
  const ownerId = user.role === "ADMIN" ? parsed.data.ownerId ?? user.id : user.id;
  await ensureLocationAccess(user, parsed.data.location, ownerId);
  const room = await db.infrastructureLocation.findFirst({
    where: { ownerId, normalizedName: normalizeInfrastructureLocation(parsed.data.location) },
    select: { id: true },
  });
  await db.rack.create({
    data: { name: parsed.data.name, location: parsed.data.location, locationId: room?.id, ownerId },
  });
  await refreshAdmin("Rack criado.");
}
export async function updateRack(formData: FormData) {
  const user = await requireUser();
  const parsed = rackFields.extend({ id: idSchema }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", "Dados do rack inválidos.");
  const rack = await db.rack.findFirst({
    where: { id: parsed.data.id, ...ownerScope(user) },
    select: { id: true, ownerId: true, location: true },
  });
  if (!rack) {
    return await report("error", "Rack não encontrado na sua infraestrutura.");
  }
  if (!rack.ownerId) return await report("error", "Rack sem conta responsável.");
  if (parsed.data.location !== rack.location) {
    await ensureLocationAccess(user, parsed.data.location, rack.ownerId);
  }
  const room = await db.infrastructureLocation.findFirst({
    where: { ownerId: rack.ownerId, normalizedName: normalizeInfrastructureLocation(parsed.data.location) },
    select: { id: true },
  });
  await db.rack.update({ where: { id: parsed.data.id }, data: { name: parsed.data.name, location: parsed.data.location, locationId: room?.id } });
  await refreshAdmin("Rack atualizado.");
}
export async function deleteRack(formData: FormData) {
  const user = await requireUser();
  const parsed = z.object({ id: idSchema }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", "Rack inválido.");
  if (!await db.rack.findFirst({ where: { id: parsed.data.id, ...ownerScope(user) }, select: { id: true } })) {
    return await report("error", "Rack não encontrado na sua infraestrutura.");
  }
  const [switches, panels] = await Promise.all([
    db.switch.count({ where: { rackId: parsed.data.id } }),
    db.patchPanel.count({ where: { rackId: parsed.data.id } }),
  ]);
  if (switches + panels > 0) return await report("error", "Mova ou exclua os equipamentos deste rack antes de removê-lo.");
  await db.rack.delete({ where: { id: parsed.data.id } });
  await refreshAdmin("Rack excluído.");
}

const deviceFields = z.object({
  name: nameSchema,
  model: optionalText,
  portCount: portCountSchema,
  rackId: idSchema,
});
const patchPanelFields = z.object({
  name: nameSchema,
  portCount: portCountSchema,
  rackId: idSchema,
});
export async function createSwitch(formData: FormData) {
  const user = await requireUser();
  const parsed = deviceFields.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", "Confira os dados e o número de portas do switch.");
  const ownerId = await ensureRackAccess(user, parsed.data.rackId);
  const rack = await db.rack.findUnique({ where: { id: parsed.data.rackId }, select: { locationId: true } });
  await db.$transaction(async (tx) => {
    const device = await tx.switch.create({ data: { ...parsed.data, ownerId, locationId: rack?.locationId } });
    await tx.switchPort.createMany({
      data: Array.from({ length: parsed.data.portCount }, (_, index) => ({ switchId: device.id, number: index + 1 })),
    });
  });
  await refreshAdmin("Switch criado com suas portas.");
}
export async function updateSwitch(formData: FormData) {
  const user = await requireUser();
  const parsed = deviceFields.extend({ id: idSchema }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", "Confira os dados e o número de portas do switch.");
  const { id, ...data } = parsed.data;
  const existing = await db.switch.findFirst({
    where: { id, ...ownerScope(user) },
    select: { id: true, ownerId: true },
  });
  if (!existing) {
    return await report("error", "Switch não encontrado na sua infraestrutura.");
  }
  const ownerId = await ensureRackAccess(user, data.rackId);
  if (existing.ownerId !== ownerId && await db.switchPort.findFirst({
    where: { switchId: id, networkPoint: { isNot: null } },
    select: { id: true },
  })) {
    return await report("error", "Desvincule os pontos de rede antes de mover este switch para outra conta.");
  }
  const occupiedPort = await db.$transaction(async (tx) => {
    const blockedPort = await updateSwitchPortRows(tx, id, data.portCount);
    if (blockedPort) return blockedPort;
    const rack = await tx.rack.findUnique({ where: { id: data.rackId }, select: { locationId: true } });
    await tx.switch.update({ where: { id }, data: { ...data, ownerId, locationId: rack?.locationId } });
    return null;
  });
  if (occupiedPort) return await report("error", `A porta ${occupiedPort} está vinculada a um ponto de rede.`);
  await refreshAdmin("Switch atualizado.");
}
export async function deleteSwitch(formData: FormData) {
  const user = await requireUser();
  const parsed = z.object({ id: idSchema }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", "Switch inválido.");
  if (!await db.switch.findFirst({ where: { id: parsed.data.id, ...ownerScope(user) }, select: { id: true } })) {
    return await report("error", "Switch não encontrado na sua infraestrutura.");
  }
  const occupied = await db.switchPort.findFirst({
    where: { switchId: parsed.data.id, networkPoint: { isNot: null } },
    select: { number: true },
  });
  if (occupied) return await report("error", `Desvincule o ponto conectado à porta ${occupied.number} antes de excluir o switch.`);
  await db.switch.delete({ where: { id: parsed.data.id } });
  await refreshAdmin("Switch excluído.");
}

export async function createPatchPanel(formData: FormData) {
  const user = await requireUser();
  const parsed = patchPanelFields.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", "Confira os dados e o número de portas do patch panel.");
  const ownerId = await ensureRackAccess(user, parsed.data.rackId);
  const rack = await db.rack.findUnique({ where: { id: parsed.data.rackId }, select: { locationId: true } });
  await db.$transaction(async (tx) => {
    const panel = await tx.patchPanel.create({ data: { ...parsed.data, ownerId, locationId: rack?.locationId } });
    await tx.patchPanelPort.createMany({
      data: Array.from({ length: parsed.data.portCount }, (_, index) => ({ patchPanelId: panel.id, number: index + 1 })),
    });
  });
  await refreshAdmin("Patch panel criado com suas portas.");
}
export async function updatePatchPanel(formData: FormData) {
  const user = await requireUser();
  const parsed = patchPanelFields.extend({ id: idSchema }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", "Confira os dados e o número de portas do patch panel.");
  const { id, ...data } = parsed.data;
  const existing = await db.patchPanel.findFirst({
    where: { id, ...ownerScope(user) },
    select: { id: true, ownerId: true },
  });
  if (!existing) {
    return await report("error", "Patch panel não encontrado na sua infraestrutura.");
  }
  const ownerId = await ensureRackAccess(user, data.rackId);
  if (existing.ownerId !== ownerId && await db.patchPanelPort.findFirst({
    where: { patchPanelId: id, networkPoint: { isNot: null } },
    select: { id: true },
  })) {
    return await report("error", "Desvincule os pontos de rede antes de mover este patch panel para outra conta.");
  }
  const occupiedPort = await db.$transaction(async (tx) => {
    const blockedPort = await updatePatchPanelPortRows(tx, id, data.portCount);
    if (blockedPort) return blockedPort;
    const rack = await tx.rack.findUnique({ where: { id: data.rackId }, select: { locationId: true } });
    await tx.patchPanel.update({ where: { id }, data: { ...data, ownerId, locationId: rack?.locationId } });
    return null;
  });
  if (occupiedPort) return await report("error", `A porta ${occupiedPort} está vinculada a um ponto de rede.`);
  await refreshAdmin("Patch panel atualizado.");
}
export async function deletePatchPanel(formData: FormData) {
  const user = await requireUser();
  const parsed = z.object({ id: idSchema }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", "Patch panel inválido.");
  if (!await db.patchPanel.findFirst({ where: { id: parsed.data.id, ...ownerScope(user) }, select: { id: true } })) {
    return await report("error", "Patch panel não encontrado na sua infraestrutura.");
  }
  const occupied = await db.patchPanelPort.findFirst({
    where: { patchPanelId: parsed.data.id, networkPoint: { isNot: null } },
    select: { number: true },
  });
  if (occupied) return await report("error", `Desvincule o ponto conectado à porta ${occupied.number} antes de excluir o patch panel.`);
  await db.patchPanel.delete({ where: { id: parsed.data.id } });
  await refreshAdmin("Patch panel excluído.");
}

const pointFields = z.object({
  code: nameSchema,
  location: locationNameSchema,
  cableCategory: z.nativeEnum(CableCategory),
  patchPanelId: optionalId,
  patchPanelPortNumber: optionalPortNumber,
  switchId: optionalId,
  switchPortNumber: optionalPortNumber,
});
export async function createNetworkPoint(formData: FormData) {
  const user = await requireUser();
  const parsed = pointFields.extend({
    ownerId: z.string().trim().transform((value) => {
      if (value === "__unassigned") return null;
      return value || null;
    }).optional(),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", "Confira o código, categoria e entradas do ponto.");
  const ownerId = user.role === "ADMIN"
    ? parsed.data.ownerId === undefined ? user.id : parsed.data.ownerId
    : user.id;
  if (!ownerId) return await report("error", "Selecione uma conta responsável para este ponto de rede.");
  if (
    user.role === "ADMIN" &&
    !(await db.user.findUnique({
      where: { id: ownerId },
      select: { id: true },
    }))
  ) {
    return await report("error", "Selecione uma conta válida para este ponto de rede.");
  }
  if (await db.networkPoint.findFirst({
    where: { code: parsed.data.code, ownerId },
    select: { id: true },
  })) {
    return await report("error", "Já existe um ponto com este código.");
  }
  const [patchPanelPort, switchPort] = await Promise.all([
    resolvePatchPanelPort(user, parsed.data.patchPanelId, parsed.data.patchPanelPortNumber),
    resolveSwitchPort(user, parsed.data.switchId, parsed.data.switchPortNumber),
  ]);
  if (patchPanelPort && patchPanelPort.ownerId !== ownerId) {
    return await report("error", "O patch panel selecionado pertence a outra conta.");
  }
  if (switchPort && switchPort.ownerId !== ownerId) {
    return await report("error", "O switch selecionado pertence a outra conta.");
  }
  await ensureLocationAccess(user, parsed.data.location, ownerId);
  const room = await db.infrastructureLocation.findFirst({
    where: { ownerId, normalizedName: normalizeInfrastructureLocation(parsed.data.location) },
    select: { id: true },
  });
  if (
    (patchPanelPort && normalizeInfrastructureLocation(patchPanelPort.location ?? "") !== normalizeInfrastructureLocation(parsed.data.location)) ||
    (switchPort && normalizeInfrastructureLocation(switchPort.location ?? "") !== normalizeInfrastructureLocation(parsed.data.location))
  ) {
    return await report("error", "Vincule o ponto a equipamentos do mesmo local selecionado.");
  }
  if (patchPanelPort && await db.networkPoint.findFirst({
    where: { patchPanelPortId: patchPanelPort.id }, select: { id: true },
  })) return await report("error", "A porta do patch panel já está vinculada a outro ponto.");
  if (switchPort && await db.networkPoint.findFirst({
    where: { switchPortId: switchPort.id }, select: { id: true },
  })) return await report("error", "A porta do switch já está vinculada a outro ponto.");
  await db.networkPoint.create({
    data: {
      code: parsed.data.code,
      location: parsed.data.location,
      cableCategory: parsed.data.cableCategory,
      patchPanelPortId: patchPanelPort?.id ?? null,
      switchPortId: switchPort?.id ?? null,
      ownerId,
      locationId: room?.id,
    },
  });
  await refreshAdmin("Ponto de rede criado.");
}
export async function updateNetworkPoint(formData: FormData) {
  const user = await requireUser();
  const parsed = pointFields.extend({ id: idSchema }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", "Confira o código, categoria e entradas do ponto.");
  const { id, ...data } = parsed.data;
  const existing = await db.networkPoint.findFirst({
    where: { id, ...ownerScope(user) },
    select: { id: true, ownerId: true },
  });
  if (!existing) return await report("error", "Ponto não encontrado na sua infraestrutura.");
  if (!existing.ownerId) return await report("error", "Ponto sem conta responsável.");
  await ensureLocationAccess(user, data.location, existing.ownerId);
  const room = await db.infrastructureLocation.findFirst({
    where: { ownerId: existing.ownerId, normalizedName: normalizeInfrastructureLocation(data.location) },
    select: { id: true },
  });
  if (await db.networkPoint.findFirst({
    where: { code: data.code, ownerId: existing.ownerId, id: { not: id } },
    select: { id: true },
  })) {
    return await report("error", "Já existe um ponto com este código.");
  }
  const [patchPanelPortId, switchPortId] = await Promise.all([
    resolvePatchPanelPort(user, data.patchPanelId, data.patchPanelPortNumber),
    resolveSwitchPort(user, data.switchId, data.switchPortNumber),
  ]);
  if (patchPanelPortId && patchPanelPortId.ownerId !== existing.ownerId) {
    return await report("error", "O patch panel selecionado pertence a outra conta.");
  }
  if (switchPortId && switchPortId.ownerId !== existing.ownerId) {
    return await report("error", "O switch selecionado pertence a outra conta.");
  }
  if (
    (patchPanelPortId && normalizeInfrastructureLocation(patchPanelPortId.location ?? "") !== normalizeInfrastructureLocation(data.location)) ||
    (switchPortId && normalizeInfrastructureLocation(switchPortId.location ?? "") !== normalizeInfrastructureLocation(data.location))
  ) {
    return await report("error", "Vincule o ponto a equipamentos do mesmo local selecionado.");
  }
  if (patchPanelPortId && await db.networkPoint.findFirst({
    where: { patchPanelPortId: patchPanelPortId.id, id: { not: id } }, select: { id: true },
  })) return await report("error", "A porta do patch panel já está vinculada a outro ponto.");
  if (switchPortId && await db.networkPoint.findFirst({
    where: { switchPortId: switchPortId.id, id: { not: id } }, select: { id: true },
  })) return await report("error", "A porta do switch já está vinculada a outro ponto.");
  await db.networkPoint.update({
    where: { id },
    data: {
      code: data.code,
      location: data.location,
      cableCategory: data.cableCategory,
      patchPanelPortId: patchPanelPortId?.id ?? null,
      switchPortId: switchPortId?.id ?? null,
      locationId: room?.id,
    },
  });
  await refreshAdmin("Ponto de rede atualizado.");
}
export async function deleteNetworkPoint(formData: FormData) {
  const user = await requireUser();
  const parsed = z.object({ id: idSchema }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", "Ponto inválido.");
  if (!await db.networkPoint.findFirst({ where: { id: parsed.data.id, ...ownerScope(user) }, select: { id: true } })) {
    return await report("error", "Ponto não encontrado na sua infraestrutura.");
  }
  await db.networkPoint.delete({ where: { id: parsed.data.id } });
  await refreshAdmin("Ponto de rede e certificações relacionadas excluídos.");
}

const certificationFields = z.object({
  networkPointId: idSchema,
  cableCategory: z.enum(["CAT5", "CAT5E", "CAT6", "CAT6A"]),
  testMode: z.nativeEnum(TestMode),
  lengthM: z.coerce.number().finite().positive(),
  standard: z.string().trim().min(1).max(120),
  frequencyMhz: z.coerce.number().finite().positive(),
  insertionLossDb: z.coerce.number().finite().min(0),
  nextDb: z.coerce.number().finite().min(0),
  returnLossDb: z.coerce.number().finite().min(0),
  performedBy: optionalText,
  notes: optionalText,
});
export async function createCertification(formData: FormData) {
  const user = await requireUser();
  const parsed = certificationFields.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", parsed.error.issues[0]?.message ?? "Confira os dados da medição.");
  const point = await db.networkPoint.findFirst({
    where: { id: parsed.data.networkPointId, ...ownerScope(user) },
    select: { id: true, cableCategory: true },
  });
  if (!point) return await report("error", "Ponto não encontrado na sua infraestrutura.");
  if (point.cableCategory !== parsed.data.cableCategory) {
    return await report("error", "A categoria da medição deve corresponder à categoria cadastrada no ponto de rede.");
  }
  await db.certificationTest.create({
    data: {
      ...parsed.data,
      result: "PENDENTE",
      evaluationNote: "Limites normativos oficiais não configurados; resultado PASS/FAIL não calculado.",
    },
  });
  await refreshAdmin("Medições registradas como pendentes de avaliação normativa.");
}
export async function updateCertification(formData: FormData) {
  const user = await requireUser();
  const parsed = certificationFields.extend({ id: idSchema }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", parsed.error.issues[0]?.message ?? "Confira os dados da medição.");
  const { id, ...data } = parsed.data;
  const existing = await db.certificationTest.findFirst({
    where: { id, networkPoint: ownerScope(user) },
    select: { id: true, isAutomaticallyEvaluated: true },
  });
  if (!existing) return await report("error", "Medição não encontrada na sua infraestrutura.");
  if (existing.isAutomaticallyEvaluated) {
    return await report("error", "Um resultado avaliado automaticamente é imutável; registre uma nova medição para reavaliar o ponto.");
  }
  const point = await db.networkPoint.findFirst({
    where: { id: data.networkPointId, ...ownerScope(user) },
    select: { id: true, cableCategory: true },
  });
  if (!point) return await report("error", "Ponto não encontrado na sua infraestrutura.");
  if (point.cableCategory !== data.cableCategory) {
    return await report("error", "A categoria da medição deve corresponder à categoria cadastrada no ponto de rede.");
  }
  await db.certificationTest.update({
    where: { id },
    data: {
      ...data,
      result: "PENDENTE",
      failReasons: null,
      evaluationNote: "Limites normativos oficiais não configurados; resultado PASS/FAIL não calculado.",
      isAutomaticallyEvaluated: false,
    },
  });
  await refreshAdmin("Medições atualizadas e mantidas como pendentes de avaliação normativa.");
}
export async function deleteCertification(formData: FormData) {
  const user = await requireUser();
  const parsed = z.object({ id: idSchema }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", "Certificação inválida.");
  if (!await db.certificationTest.findFirst({
    where: { id: parsed.data.id, networkPoint: ownerScope(user) },
    select: { id: true },
  })) return await report("error", "Certificação não encontrada na sua infraestrutura.");
  await db.certificationTest.delete({ where: { id: parsed.data.id } });
  await refreshAdmin("Certificação excluída.");
}

const bomFields = z.object({
  name: nameSchema,
  unit: z.string().trim().min(1).max(40),
  quantity: z.coerce.number().finite().positive(),
  estimatedCost: z.coerce.number().finite().min(0),
});
export async function createBomItem(formData: FormData) {
  const user = await requireUser();
  const parsed = bomFields.extend({
    ownerId: z.string().trim().transform((value) => value || null).optional(),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", "Confira nome, unidade, quantidade e custo do item.");
  const ownerId = user.role === "ADMIN" ? parsed.data.ownerId ?? user.id : user.id;
  if (user.role === "ADMIN" && !await db.user.findUnique({
    where: { id: ownerId },
    select: { id: true },
  })) {
    return await report("error", "Selecione uma conta válida para este item da BOM.");
  }
  const itemData = {
    name: parsed.data.name,
    unit: parsed.data.unit,
    quantity: parsed.data.quantity,
    estimatedCost: parsed.data.estimatedCost,
  };
  await db.bomItem.create({ data: { ...itemData, ownerId } });
  await refreshAdmin("Item da BOM criado.");
}
export async function updateBomItem(formData: FormData) {
  const user = await requireUser();
  const parsed = bomFields.extend({ id: idSchema }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", "Confira os dados do item da BOM.");
  const { id, ...data } = parsed.data;
  if (!await db.bomItem.findFirst({ where: { id, ...ownerScope(user) }, select: { id: true } })) {
    return await report("error", "Item da BOM não encontrado na sua infraestrutura.");
  }
  await db.bomItem.update({ where: { id }, data });
  await refreshAdmin("Item da BOM atualizado.");
}
export async function deleteBomItem(formData: FormData) {
  const user = await requireUser();
  const parsed = z.object({ id: idSchema }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", "Item da BOM inválido.");
  if (!await db.bomItem.findFirst({ where: { id: parsed.data.id, ...ownerScope(user) }, select: { id: true } })) {
    return await report("error", "Item da BOM não encontrado na sua infraestrutura.");
  }
  await db.bomItem.delete({ where: { id: parsed.data.id } });
  await refreshAdmin("Item da BOM excluído.");
}

export async function updateBomMargin(formData: FormData) {
  const user = await requireUser();
  const parsed = z.object({ marginPercent: z.coerce.number().finite().min(0) })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return await report("error", "Informe uma margem válida, igual ou maior que zero.");

  await db.$transaction(async (tx) => {
    const settings = user.role === "ADMIN"
      ? await tx.bomSettings.findFirst({ where: { OR: [{ userId: user.id }, { userId: null }] } })
      : await tx.bomSettings.findUnique({ where: { userId: user.id } });
    if (settings) {
      await tx.bomSettings.update({
        where: { id: settings.id },
        data: { marginPercent: parsed.data.marginPercent },
      });
    } else {
      await tx.bomSettings.create({
        data: { userId: user.id, marginPercent: parsed.data.marginPercent },
      });
    }
  });
  await refreshAdmin("Margem de custo atualizada.");
}
