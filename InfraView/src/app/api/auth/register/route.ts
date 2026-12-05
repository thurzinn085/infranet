import { NextRequest, NextResponse } from "next/server";
import { Prisma, Role } from "@prisma/client";
import { db } from "@/lib/db";
import { registerSchema } from "@/lib/validators";
import { hashPassword } from "@/lib/password";
import { sendVerificationEmail } from "@/lib/email";

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
    }
    throw error;
  }
  const parsed = registerSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dados inválidos.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { firstName, lastName, email, password } = parsed.data;

  const passwordHash = await hashPassword(password);
  let createdUser: { id: string; email: string } | null = null;

  try {
    const user = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(1481510504)`;

      if (await tx.user.findFirst({
        where: { OR: [{ email }, { pendingEmail: email }] },
        select: { id: true },
      })) {
        return null;
      }

      const isDeveloper = (await tx.user.count()) === 0;
      return tx.user.create({
        data: {
          firstName,
          lastName,
          email,
          emailVerified: false,
          passwordHash,
          role: isDeveloper ? Role.ADMIN : Role.LEITOR,
          isDeveloper,
        },
      });
    });

    if (!user) {
      return NextResponse.json(
        { error: "Já existe uma conta cadastrada com este e-mail." },
        { status: 409 }
      );
    }
    createdUser = { id: user.id, email: user.email };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      if (await db.user.findFirst({
        where: { OR: [{ email }, { pendingEmail: email }] },
        select: { id: true },
      })) {
        return NextResponse.json(
          { error: "Já existe uma conta cadastrada com este e-mail." },
          { status: 409 }
        );
      }
    }
    throw error;
  }

  if (!createdUser) throw new Error("A conta não foi criada.");

  try {
    await sendVerificationEmail(createdUser.id, createdUser.email, req.nextUrl.origin);
  } catch (error) {
    console.error(
      "Falha ao enviar confirmação de e-mail:",
      error instanceof Error ? error.message : "erro desconhecido"
    );
    return NextResponse.json(
      { error: "A conta foi criada, mas não foi possível enviar o e-mail. Tente reenviar pela tela de login." },
      { status: 503 }
    );
  }

  return NextResponse.json({ message: "Conta criada. Verifique seu e-mail para ativá-la." });
}
