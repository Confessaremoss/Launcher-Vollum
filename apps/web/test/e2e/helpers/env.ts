import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const toolsEnv = fileURLToPath(new URL('../../../../../tools/.env', import.meta.url))
if (existsSync(toolsEnv)) process.loadEnvFile(toolsEnv)
