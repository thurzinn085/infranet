import { createHash, randomBytes } from "crypto";
import { db } from "@/lib/db";

const EMAIL_VERIFICATION_HOURS = 24;
const PASSWORD_RESET_HOURS = 1;

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function createActionUrl(path: string, token: string, origin: string) {
  const appUrl = process.env.APP_URL;
  if (!appUrl && process.env.NODE_ENV === "production") {
    throw new Error("APP_URL precisa estar configurada em produção.");
  }
  const url = new URL(path, appUrl || origin);
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("APP_URL precisa usar HTTP ou HTTPS.");
  }
  url.searchParams.set("token", token);
  return url.toString().replace(/&/g, "&amp;");
}

async function sendEmail(to: string, subject: string, html: string) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) {
    throw new Error("Configure RESEND_API_KEY e EMAIL_FROM para enviar e-mails.");
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to: [to], subject, html }),
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Resend retornou ${response.status}: ${details}`);
  }
}

export async function sendVerificationEmail(userId: string, email: string, origin: string) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_HOURS * 60 * 60 * 1000);

  await db.$transaction(async (tx) => {
    await tx.emailVerification.deleteMany({ where: { userId } });
    await tx.emailVerification.create({
      data: { userId, tokenHash: hashToken(token), expiresAt },
    });
  });

  const url = createActionUrl("/api/auth/verify-email", token, origin);
  await sendEmail(
    email,
    "Confirme seu e-mail - InfraView",
    `<p>Para confirmar seu e-mail e ativar sua conta InfraView, acesse o link abaixo:</p>
     <p><a href="${url}">Confirmar e-mail</a></p>
     <p>Este link expira em 24 horas. Se você não criou esta conta, ignore esta mensagem.</p>`
  );
}

export async function sendPasswordResetEmail(userId: string, email: string, origin: string) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_HOURS * 60 * 60 * 1000);

  await db.$transaction(async (tx) => {
    await tx.passwordReset.deleteMany({ where: { userId } });
    await tx.passwordReset.create({
      data: { userId, codeHash: hashToken(token), expiresAt },
    });
  });

  const url = createActionUrl("/reset-password", token, origin);
  await sendEmail(
    email,
    "Redefinição de senha - InfraView",
    `<p>Recebemos uma solicitação para redefinir a senha da sua conta InfraView.</p>
     <p><a href="${url}">Redefinir senha</a></p>
     <p>Este link expira em 1 hora. Se você não solicitou a redefinição, ignore esta mensagem.</p>`
  );
}

export function hashEmailToken(token: string) {
  return hashToken(token);
}
