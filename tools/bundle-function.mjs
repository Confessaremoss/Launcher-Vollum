#!/usr/bin/env node
// Empacota a Edge Function launcher-api num arquivo só (para publicar pelo painel/MCP sem o monorepo).
// Uso: node tools/bundle-function.mjs  → supabase/functions/launcher-api/dist/index.ts
import { execFileSync } from 'node:child_process'
const root = new URL('..', import.meta.url).pathname
execFileSync('npx', [
  'esbuild', 'supabase/functions/launcher-api/index.ts', '--bundle', '--format=esm', '--platform=neutral', '--target=es2022',
  '--external:@supabase/supabase-js', '--external:zod', '--external:zod/v4',
  '--alias:@vellum/contracts=./packages/contracts/src/index.ts',
  '--alias:@vellum/launcher-api=./packages/launcher-api/src/index.ts',
  '--outfile=supabase/functions/launcher-api/dist/index.ts',
], { cwd: root, stdio: 'inherit' })
