import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { hashEmailToken } from "@/lib/email";

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  const loginUrl = new URL("/login", req.url);

  if (!token) {
    loginUrl.searchParams.set("verification", "invalid");
    return NextResponse.redirect(loginUrl);
  }

  const verification = await db.emailVerification.findUnique({
    where: { tokenHash: hashEmailToken(token) },
    select: { id: true, userId: true, expiresAt: true, usedAt: true },
  });
  if (!verification || verification.usedAt || verification.expiresAt <= new Date()) {
    loginUrl.searchParams.set("verification", "invalid");
    return NextResponse.redirect(loginUrl);
  }

  const now = new Date();
  const verified = await db.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: verification.userId },
      select: { pendingEmail: true },
    });
    if (!user) return false;
    if (user.pendingEmail && await tx.user.findUnique({
      where: { email: user.pendingEmail },
      select: { id: true },
    })) {
      return false;
    }

    const claimed = await tx.emailVerification.updateMany({
      where: { id: verification.id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (claimed.count !== 1) return false;

    await tx.user.update({
      where: { id: verification.userId },
      data: {
        emailVerified: true,
        ...(user.pendingEmail ? { email: user.pendingEmail, pendingEmail: null } : {}),
      },
    });
    await tx.emailVerification.deleteMany({
      where: { userId: verification.userId, id: { not: verification.id } },
    });
    return true;
  });

  loginUrl.searchParams.set("verification", verified ? "success" : "invalid");
  return NextResponse.redirect(loginUrl);
}
