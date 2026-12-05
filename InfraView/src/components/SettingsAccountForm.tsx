"use client";

import { FormEvent, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { changeOwnPassword, updateAccount } from "@/app/settings/actions";

type Props = {
  firstName: string;
  lastName: string | null;
  email: string;
  pendingEmail: string | null;
  roleLabel: string;
};

type ActionResult = { status: "success" | "error"; message: string };

const inputClass = "w-full rounded-md border border-line bg-white px-3 py-2 text-sm text-ink-900 outline-none focus:border-brand-700 focus:ring-2 focus:ring-brand-200";
const buttonClass = "rounded-md bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-60";

export default function SettingsAccountForm({
  firstName,
  lastName,
  email,
  pendingEmail,
  roleLabel,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [passwordPending, startPasswordTransition] = useTransition();
  const [accountMessage, setAccountMessage] = useState<ActionResult | null>(null);
  const [passwordMessage, setPasswordMessage] = useState<ActionResult | null>(null);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const currentPasswordInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (passwordOpen) currentPasswordInput.current?.focus();
  }, [passwordOpen]);

  useEffect(() => {
    if (!passwordOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !passwordPending) setPasswordOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [passwordOpen, passwordPending]);

  function submitAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await updateAccount(formData);
      setAccountMessage(result);
      if (result.status === "success") router.refresh();
    });
  }

  function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    startPasswordTransition(async () => {
      const result = await changeOwnPassword(formData);
      setPasswordMessage(result);
      if (result.status === "success") {
        form.reset();
        setPasswordOpen(false);
      }
    });
  }

  return (
    <>
      <form onSubmit={submitAccount} className="mt-4 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs font-medium text-ink-700">
            Nome
            <input name="firstName" defaultValue={firstName} autoComplete="given-name" maxLength={120} required className={inputClass} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-ink-700">
            Sobrenome
            <input name="lastName" defaultValue={lastName ?? ""} autoComplete="family-name" maxLength={120} className={inputClass} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-ink-700 sm:col-span-2">
            E-mail
            <input name="email" type="email" defaultValue={pendingEmail ?? email} autoComplete="email" maxLength={254} required className={inputClass} />
          </label>
        </div>
        <div className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-ink-500">E-mail atualmente confirmado</p>
            <p className="mt-1 break-all text-ink-900">{email}</p>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Perfil</p>
            <p className="mt-1 text-ink-900">{roleLabel}</p>
          </div>
        </div>
        {pendingEmail && (
          <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="status">
            Confirme {pendingEmail} pelo link enviado. O e-mail atual continua ativo até essa confirmação.
          </p>
        )}
        {accountMessage && (
          <p className={`text-sm ${accountMessage.status === "error" ? "text-red-700" : "text-emerald-700"}`} role="status">
            {accountMessage.message}
          </p>
        )}
        <button type="submit" className={buttonClass} disabled={isPending}>
          {isPending ? "Salvando..." : "Salvar alterações"}
        </button>
      </form>

      <div className="mt-6 border-t border-line pt-5">
        <h3 className="text-sm font-semibold text-ink-900">Senha</h3>
        <p className="mt-1 text-sm text-ink-500">Altere sua senha sem sair da conta.</p>
        {passwordMessage && (
          <p className={`mt-3 text-sm ${passwordMessage.status === "error" ? "text-red-700" : "text-emerald-700"}`} role="status">
            {passwordMessage.message}
          </p>
        )}
        <button type="button" className={`${buttonClass} mt-3`} onClick={() => {
          setPasswordMessage(null);
          setPasswordOpen(true);
        }}>
          Redefinir senha
        </button>
      </div>

      {passwordOpen && (
        <div
          className="settings-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !passwordPending) setPasswordOpen(false);
          }}
        >
          <section
            aria-labelledby="password-modal-title"
            aria-modal="true"
            className="settings-modal"
            role="dialog"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="password-modal-title" className="text-lg font-semibold text-ink-900">Redefinir senha</h2>
                <p className="mt-1 text-sm text-ink-500">Confirme sua senha atual e informe uma nova senha.</p>
              </div>
              <button type="button" className="rounded-md px-2 py-1 text-ink-500 hover:bg-ink-100" onClick={() => setPasswordOpen(false)} disabled={passwordPending} aria-label="Fechar">
                ×
              </button>
            </div>
            <form onSubmit={submitPassword} className="mt-5 space-y-4">
              <label className="flex flex-col gap-1 text-xs font-medium text-ink-700">
                Senha atual
                <input ref={currentPasswordInput} name="currentPassword" type="password" autoComplete="current-password" required className={inputClass} />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-ink-700">
                Nova senha
                <input name="password" type="password" autoComplete="new-password" minLength={6} required className={inputClass} />
                <span className="text-xs font-normal text-ink-500">Use pelo menos 6 caracteres, uma letra maiúscula e um número.</span>
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-ink-700">
                Confirmar nova senha
                <input name="confirmPassword" type="password" autoComplete="new-password" minLength={6} required className={inputClass} />
              </label>
              {passwordMessage?.status === "error" && (
                <p className="text-sm text-red-700" role="alert">{passwordMessage.message}</p>
              )}
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button type="button" className="rounded-md border border-line px-4 py-2 text-sm font-medium text-ink-700 hover:bg-ink-50" onClick={() => setPasswordOpen(false)} disabled={passwordPending}>
                  Cancelar
                </button>
                <button type="submit" className={buttonClass} disabled={passwordPending}>
                  {passwordPending ? "Salvando..." : "Salvar nova senha"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
