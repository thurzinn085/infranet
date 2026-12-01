import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { emailRequestSchema } from "@/lib/validators";
import { sendPasswordResetEmail } from "@/lib/email";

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

  const parsed = emailRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Informe um e-mail válido." }, { status: 400 });
  }

  const user = await db.user.findUnique({
    where: { email: parsed.data.email },
    select: { id: true, email: true, emailVerified: true },
  });
  if (user?.emailVerified) {
    try {
      await sendPasswordResetEmail(user.id, user.email, req.nextUrl.origin);
    } catch (error) {
      console.error(
        "Falha ao enviar redefinição de senha:",
        error instanceof Error ? error.message : "erro desconhecido"
      );
      return NextResponse.json(
        { error: "Não foi possível enviar o e-mail agora. Tente novamente mais tarde." },
        { status: 503 }
      );
    }
  }

  return NextResponse.json({
    message: "Se o e-mail estiver cadastrado e confirmado, enviaremos um link para redefinir a senha.",
  });
}
