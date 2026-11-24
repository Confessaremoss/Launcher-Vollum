import { z } from 'zod/v4'

const email = z.string().trim().toLowerCase().pipe(z.email().max(254))

export const SignUpInput = z.object({ email, password: z.string().min(10).max(128) })
export const SignInInput = z.object({ email, password: z.string().min(1).max(128) })
export const MfaCodeInput = z.object({ code: z.string().regex(/^\d{6}$/) })

export type SignUpInput = z.infer<typeof SignUpInput>
export type SignInInput = z.infer<typeof SignInInput>
export type MfaCodeInput = z.infer<typeof MfaCodeInput>
