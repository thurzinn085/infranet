"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { resetPasswordSchema } from "@/lib/validators";
import { formatValidationMessage } from "@/lib/validation-messages";
import PasswordField from "@/components/ui/PasswordField";
import Button from "@/components/ui/Button";

export default function ResetPasswordForm({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    const parsed = resetPasswordSchema.safeParse({ token, password, confirmPassword });
    if (!parsed.success) {
      setFieldErrors(Object.fromEntries(parsed.error.issues.map((issue) => [
        String(issue.path[0]),
        formatValidationMessage(issue.message),
      ])));
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? "Não foi possível redefinir a senha.");
        return;
      }
      setMessage(data.message);
    } catch {
      setError("Falha de conexão. Verifique a internet e tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  if (!token) {
    return (
      <div className="flex flex-col gap-5">
        <p role="alert" className="text-sm leading-6 text-white">
          Link inválido ou incompleto. Solicite uma nova redefinição de senha.
        </p>
        <Link href="/forgot-password" className="text-center text-sm font-medium text-[#C8FF00] underline-offset-4 hover:underline">
          Solicitar novo link
        </Link>
      </div>
    );
  }

  if (message) {
    return (
      <div className="flex flex-col gap-5">
        <p role="status" className="rounded-xl border border-[#C8FF00]/40 bg-[#C8FF00]/10 px-4 py-3 text-sm text-[#E8FF9A]">
          {message}
        </p>
        <Link href="/login" className="text-center text-sm font-medium text-[#C8FF00] underline-offset-4 hover:underline">
          Ir para o login
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
      <p className="text-sm leading-6 text-[#999]">Escolha uma nova senha para sua conta.</p>
      {error && <p role="alert" className="rounded-xl border border-white/30 bg-white/5 px-4 py-3 text-sm text-white">{error}</p>}
      <PasswordField
        label="Nova senha"
        name="password"
        autoComplete="new-password"
        disabled={loading}
        value={password}
        onChange={(event) => {
          setPassword(event.target.value);
          setFieldErrors((current) => ({ ...current, password: "" }));
        }}
        error={fieldErrors.password}
      />
      <PasswordField
        label="Confirmar nova senha"
        name="confirmPassword"
        autoComplete="new-password"
        disabled={loading}
        value={confirmPassword}
        onChange={(event) => {
          setConfirmPassword(event.target.value);
          setFieldErrors((current) => ({ ...current, confirmPassword: "" }));
        }}
        error={fieldErrors.confirmPassword}
      />
      <Button type="submit" loading={loading}>Redefinir senha</Button>
      <Link href="/login" className="text-center text-sm font-medium text-[#C8FF00] underline-offset-4 hover:underline">
        Voltar para o login
      </Link>
    </form>
  );
}
