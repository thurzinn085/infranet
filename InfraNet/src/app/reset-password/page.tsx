import ResetPasswordForm from "@/components/auth/ResetPasswordForm";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;

  return (
    <main className="auth-page flex min-h-[100svh] items-center justify-center px-4 py-8">
      <div className="w-full max-w-md rounded-[28px] border border-[#2b2b2b] bg-[#101010] p-6 sm:p-8">
        <h1 className="mb-6 font-display text-3xl font-semibold text-white">Redefinir senha</h1>
        <ResetPasswordForm token={token ?? ""} />
      </div>
    </main>
  );
}
