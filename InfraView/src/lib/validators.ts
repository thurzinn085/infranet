import { z } from "zod";
import { isPasswordValid } from "./password-rules";

const passwordSchema = z
  .string()
  .refine(isPasswordValid, {
    message: "A senha nao atende aos requisitos minimos.",
  });

const emailSchema = z.string().trim().toLowerCase().email("Informe um e-mail valido.");

export const registerSchema = z
  .object({
    firstName: z.string().trim().min(1, "Informe seu nome."),
    lastName: z.string().trim().optional(),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "As senhas nao coincidem.",
    path: ["confirmPassword"],
  });

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Informe sua senha."),
  rememberMe: z.boolean().optional().default(false),
});

export const emailRequestSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z
  .object({
    token: z.string().min(1, "Link inválido ou expirado."),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "As senhas nao coincidem.",
    path: ["confirmPassword"],
  });

