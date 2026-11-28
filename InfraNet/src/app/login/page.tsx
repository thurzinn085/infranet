import AuthShell from "@/components/auth/AuthShell";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ modo?: string }>;
}) {
  const { modo } = await searchParams;
  return <AuthShell initialMode={modo === "cadastro" ? "signup" : "login"} />;
}
