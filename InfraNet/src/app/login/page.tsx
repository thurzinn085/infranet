import AuthShell from "@/components/auth/AuthShell";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ modo?: string; verification?: string }>;
}) {
  const { modo, verification } = await searchParams;
  const initialNotice = verification === "success"
    ? "E-mail confirmado. Agora você já pode entrar."
    : verification === "invalid"
      ? "O link de confirmação é inválido ou expirou. Entre e solicite um novo."
      : null;
  return <AuthShell initialMode={modo === "cadastro" ? "signup" : "login"} initialNotice={initialNotice} />;
}
