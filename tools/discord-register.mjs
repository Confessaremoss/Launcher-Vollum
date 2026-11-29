#!/usr/bin/env node
// Registra o comando /key do bot do VELLUM no Discord. Rode uma vez (ou quando mudar o comando):
//   DISCORD_APP_ID=... DISCORD_BOT_TOKEN=... [DISCORD_GUILD_ID=...] node tools/discord-register.mjs
// O token do bot NÃO vai para o repositório nem para a Edge Function; só é usado aqui, na sua máquina.
const app = process.env.DISCORD_APP_ID
const token = process.env.DISCORD_BOT_TOKEN
const guild = process.env.DISCORD_GUILD_ID
if (!app || !token) {
  console.error('Defina DISCORD_APP_ID e DISCORD_BOT_TOKEN.')
  process.exit(1)
}
const url = guild
  ? `https://discord.com/api/v10/applications/${app}/guilds/${guild}/commands`
  : `https://discord.com/api/v10/applications/${app}/commands`
const res = await fetch(url, {
  method: 'PUT',
  headers: { authorization: `Bot ${token}`, 'content-type': 'application/json' },
  body: JSON.stringify([{ name: 'key', description: 'Gera sua key grátis do VELLUM (uma por conta)', type: 1, dm_permission: false }]),
})
console.log(res.status, res.ok ? 'comando /key registrado' : await res.text())
process.exit(res.ok ? 0 : 1)
