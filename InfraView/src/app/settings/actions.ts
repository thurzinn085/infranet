"use server";

import { Prisma } from "@prisma/client";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser, updatePasswordKeepingCurrentSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { sendVerificationEmail } from "@/lib/email";
import { hashPassword, verifyPassword } from "@/lib/password";
import { isPasswordValid } from "@/lib/password-rules";

const accountSchema = z.object({
  firstName: z.string().trim().min(1, "Informe seu nome.").max(120, "O nome deve ter até 120 caracteres."),
  lastName: z.string().trim().max(120, "O sobrenome deve ter até 120 caracteres."),
  email: z.string().trim().toLowerCase().email("Informe um e-mail válido."),
});

const passwordSchema = z.object({
  currentPassword: z.string().min(1, "Informe sua senha atual."),
  password: z.string().refine(isPasswordValid, "A nova senha não atende aos requisitos mínimos."),
  confirmPassword: z.string(),
}).refine((data) => data.password === data.confirmPassword, {
  message: "As senhas não coincidem.",
  path: ["confirmPassword"],
});

type ActionResult = { status: "success" | "error"; message: string };

export async function updateAccount(formData: FormData): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: "Sua sessão expirou. Entre novamente." };

  const parsed = accountSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message ?? "Confira os dados informados." };
  }

  const { firstName, lastName, email } = parsed.data;
  const emailChanged = email !== user.email;

  try {
    const outcome = await db.$transaction(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id: user.id },
        select: { email: true },
      });
      if (!target || target.email !== user.email) {
        return { error: "Os dados da conta foram alterados. Atualize a página e tente novamente." };
      }

      const conflict = await tx.user.findFirst({
        where: {
          id: { not: user.id },
          OR: [{ email }, { pendingEmail: email }],
        },
        select: { id: true },
      });
      if (conflict) return { error: "Este e-mail já está sendo usado por outra conta." };

      await tx.user.update({
        where: { id: user.id },
        data: {
          firstName,
          lastName: lastName || null,
          pendingEmail: emailChanged ? email : null,
        },
      });
      if (!emailChanged && user.pendingEmail) {
        await tx.emailVerification.deleteMany({ where: { userId: user.id } });
      }
      return { error: null };
    }, { isolationLevel: "Serializable" });

    if (outcome.error) return { status: "error", message: outcome.error };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { status: "error", message: "Este e-mail já está sendo usado por outra conta." };
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return { status: "error", message: "A conta foi alterada ao mesmo tempo. Atualize a página e tente novamente." };
    }
    throw error;
  }

  if (emailChanged) {
    try {
      const requestHeaders = await headers();
      const origin = requestHeaders.get("origin");
      const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
      const protocol = requestHeaders.get("x-forwarded-proto") ?? "http";
      await sendVerificationEmail(user.id, email, origin ?? (host ? `${protocol}://${host}` : ""));
    } catch (error) {
      console.error(
        "Falha ao enviar confirmação do novo e-mail nas configurações:",
        error instanceof Error ? error.message : "erro desconhecido"
      );
      revalidatePath("/settings");
      return {
        status: "error",
        message: "Alterações salvas, mas não foi possível enviar a confirmação do novo e-mail. Tente salvar novamente para reenviar.",
      };
    }
  }

  revalidatePath("/settings");
  return {
    status: "success",
    message: emailChanged
      ? "Alterações salvas. Confirme o novo e-mail pelo link enviado; o endereço atual continua ativo até a confirmação."
      : "Dados da conta atualizados.",
  };
}

export async function changeOwnPassword(formData: FormData): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: "Sua sessão expirou. Entre novamente." };

  const parsed = passwordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message ?? "Confira os dados da senha." };
  }

  const account = await db.user.findUnique({
    where: { id: user.id },
    select: { passwordHash: true },
  });
  if (!account || !(await verifyPassword(parsed.data.currentPassword, account.passwordHash))) {
    return { status: "error", message: "A senha atual está incorreta." };
  }
  if (await verifyPassword(parsed.data.password, account.passwordHash)) {
    return { status: "error", message: "Escolha uma senha diferente da atual." };
  }

  await updatePasswordKeepingCurrentSession(user.id, await hashPassword(parsed.data.password));
  revalidatePath("/settings");
  return { status: "success", message: "Senha alterada. Sua sessão atual continua ativa; as outras sessões foram encerradas." };
}
