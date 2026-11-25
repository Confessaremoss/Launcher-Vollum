import { z } from 'zod/v4'

const email = z.string().trim().toLowerCase().pipe(z.email().max(254))

// Espelha password_requirements = "lower_upper_letters_digits" do Supabase (config.toml).
const newPassword = z
  .string()
  .min(10)
  .max(128)
  .regex(/[a-z]/, 'minuscula')
  .regex(/[A-Z]/, 'maiuscula')
  .regex(/[0-9]/, 'digito')

export const SignUpInput = z.object({ email, password: newPassword })
export const SignInInput = z.object({ email, password: z.string().min(1).max(128) })
export const ChangePasswordInput = z.object({ password: newPassword })
export const MfaCodeInput = z.object({ code: z.string().regex(/^\d{6}$/) })

export type SignUpInput = z.infer<typeof SignUpInput>
export type SignInInput = z.infer<typeof SignInInput>
export type MfaCodeInput = z.infer<typeof MfaCodeInput>

export const MfaEnrollConfirmInput = z.object({ factorId: z.uuid(), code: z.string().regex(/^\d{6}$/) })
export type MfaEnrollConfirmInput = z.infer<typeof MfaEnrollConfirmInput>
