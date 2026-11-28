import AuthShell from "@/components/auth/AuthShell";

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ modo?: string }>;
}) {
  const { modo } = await searchParams;
  return <AuthShell initialMode={modo === "entrar" ? "login" : "signup"} />;
}
