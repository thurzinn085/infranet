import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { randomBytes, createHash } from "crypto";
import { db } from "./db";
import type { Role } from "@prisma/client";

const COOKIE_NAME = "infranet_session";

// Sessao curta quando "lembrar de mim" NAO esta marcado.
const SHORT_SESSION_HOURS = 12;
// Sessao longa quando "lembrar de mim" esta marcado.
const LONG_SESSION_DAYS = 30;

function getSecret() {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET nao configurado");
  return new TextEncoder().encode(secret);
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function splitSessionCookie(value: string) {
  const separator = value.lastIndexOf(".");
  if (separator <= 0 || separator === value.length - 1) return null;

  return {
    jwt: value.slice(0, separator),
    rawToken: value.slice(separator + 1),
  };
}

export type SessionUser = {
  id: string;
  firstName: string;
  lastName: string | null;
  email: string;
  pendingEmail: string | null;
  role: "ADMIN" | "USER";
  isDeveloper: boolean;
};

export function normalizeRole(role: Role): "ADMIN" | "USER" {
  return role === "ADMIN" ? "ADMIN" : "USER";
}

// Cria uma sessao no banco (guardando so o hash do token) e devolve o token
// opaco que sera colocado no cookie. O JWT carrega apenas o id da sessao,
// para que ela possa ser revogada a qualquer momento no banco de dados.
export async function createSession(userId: string, rememberMe: boolean) {
  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);

  const expiresAt = new Date();
  if (rememberMe) {
    expiresAt.setDate(expiresAt.getDate() + LONG_SESSION_DAYS);
  } else {
    expiresAt.setHours(expiresAt.getHours() + SHORT_SESSION_HOURS);
  }

  const session = await db.session.create({
    data: { userId, tokenHash, rememberMe, expiresAt },
  });

  const jwt = await new SignJWT({ sid: session.id })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(getSecret());

  // O token real fica no cookie httpOnly; o JWT so referencia a sessao.
  const cookieValue = `${jwt}.${rawToken}`;

  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, cookieValue, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });

  return session;
}

export async function destroyCurrentSession() {
  const cookieStore = await cookies();
  const raw = cookieStore.get(COOKIE_NAME)?.value;
  if (raw) {
    const parsed = splitSessionCookie(raw);
    if (parsed) {
      const tokenHash = hashToken(parsed.rawToken);
      await db.session.updateMany({
        where: { tokenHash },
        data: { revokedAt: new Date() },
      });
    }
  }
  cookieStore.delete(COOKIE_NAME);
}

// Valida o cookie de sessao atual: verifica assinatura do JWT, confere que o
// hash do token bate com o que esta no banco, e que a sessao nao expirou nem
// foi revogada. Retorna o usuario autenticado ou null.
export async function getCurrentUser(): Promise<SessionUser | null> {
  const raw = (await cookies()).get(COOKIE_NAME)?.value;
  if (!raw) return null;

  const parsed = splitSessionCookie(raw);
  if (!parsed) return null;

  const secret = getSecret();
  let sessionId: unknown;
  try {
    const { payload } = await jwtVerify(parsed.jwt, secret);
    sessionId = payload.sid;
  } catch {
    return null;
  }
  if (typeof sessionId !== "string") return null;

  const session = await db.session.findUnique({
    where: { id: sessionId },
    include: { user: true },
  });

  if (!session) return null;
  if (session.revokedAt) return null;
  if (session.expiresAt < new Date()) return null;
  if (session.tokenHash !== hashToken(parsed.rawToken)) return null;
  if (!session.user.emailVerified) return null;

  const { user } = session;
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    pendingEmail: user.pendingEmail,
    role: normalizeRole(user.role),
    isDeveloper: user.isDeveloper,
  };
}

export async function updatePasswordKeepingCurrentSession(userId: string, passwordHash: string) {
  const raw = (await cookies()).get(COOKIE_NAME)?.value;
  const parsed = raw ? splitSessionCookie(raw) : null;
  if (!parsed) throw new Error("A sessão atual não está disponível.");

  const session = await db.session.findFirst({
    where: {
      userId,
      tokenHash: hashToken(parsed.rawToken),
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: { id: true },
  });
  if (!session) throw new Error("A sessão expirou. Entre novamente para alterar a senha.");

  const now = new Date();
  await db.$transaction(async (tx) => {
    const activeSession = await tx.session.findFirst({
      where: { id: session.id, userId, revokedAt: null, expiresAt: { gt: now } },
      select: { id: true },
    });
    if (!activeSession) throw new Error("A sessão expirou. Entre novamente para alterar a senha.");

    await tx.user.update({ where: { id: userId }, data: { passwordHash } });
    await tx.session.updateMany({
      where: { userId, id: { not: activeSession.id }, revokedAt: null },
      data: { revokedAt: now },
    });
  });
}
