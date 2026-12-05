"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { emailRequestSchema } from "@/lib/validators";
import { formatValidationMessage } from "@/lib/validation-messages";
import TextField from "@/components/ui/TextField";
import Button from "@/components/ui/Button";

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setFieldError("");

    const parsed = emailRequestSchema.safeParse({ email });
    if (!parsed.success) {
      setFieldError(formatValidationMessage(parsed.error.issues[0]?.message ?? "Informe um e-mail válido."));
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? "Não foi possível solicitar a redefinição.");
        return;
      }
      setMessage(data.message);
    } catch {
      setError("Falha de conexão. Verifique a internet e tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
      <p className="text-sm leading-6 text-[#999]">
        Informe o e-mail da sua conta. Se ela estiver cadastrada e confirmada, enviaremos um link para redefinir a senha.
      </p>
      {error && <p role="alert" className="rounded-xl border border-white/30 bg-white/5 px-4 py-3 text-sm text-white">{error}</p>}
      {message && <p role="status" className="rounded-xl border border-[#D99A57]/40 bg-[#D99A57]/10 px-4 py-3 text-sm text-[#F0CC9E]">{message}</p>}

      <TextField
        label="E-mail"
        type="email"
        name="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        disabled={loading}
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
          setFieldError("");
        }}
        error={fieldError}
      />
      <Button type="submit" loading={loading}>Enviar link de redefinição</Button>
      <Link href="/login" className="text-center text-sm font-medium text-[#D99A57] underline-offset-4 hover:underline">
        Voltar para o login
      </Link>
    </form>
  );
}
