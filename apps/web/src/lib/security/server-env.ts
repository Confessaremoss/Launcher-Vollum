import 'server-only'
import { parseEnv } from './env.ts'

export const env = parseEnv(process.env)
