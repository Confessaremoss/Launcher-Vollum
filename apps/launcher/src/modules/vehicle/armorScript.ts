// Script FiveM gerado na exportação para blindagens finitas (17 a 128 tiros por vidro).
// O vidro vai como CAR_GLASS_BULLETPROOF (123) no .yft (o 122 nativo quebra antes dos 32) e o
// contador estilhaça o vidro com SmashVehicleWindow ao chegar no número escolhido.

/** Índices do SmashVehicleWindow por osso do vidro. */
export const WINDOW_INDEX: Record<string, number> = {
  window_lf: 0, window_rf: 1, window_lr: 2, window_rr: 3, window_lm: 4, window_rm: 5, windscreen: 6, windscreen_r: 7,
}

export function armorFiles(model: string, hits: Record<string, number>): Array<{ path: string; text: string }> {
  const entries = Object.entries(hits).filter(([bone]) => bone in WINDOW_INDEX)
  const config = entries.map(([bone, n]) => `    [${WINDOW_INDEX[bone]}] = { bone = '${bone}', hits = ${Math.round(n)} },`).join('\n')
  const client = `-- Gerado pelo VELLUM: blindagem finita por vidro (${model}).
-- Quem atira conta o impacto (posição exata do tiro) e o servidor guarda o total por veículo.
local MODEL = \`${model}\`
local WINDOWS = {
${config}
}

AddEventHandler('gameEventTriggered', function(name, args)
  if name ~= 'CEventNetworkEntityDamage' then return end
  local victim, attacker = args[1], args[2]
  local ped = PlayerPedId()
  if attacker ~= ped or not DoesEntityExist(victim) or not IsEntityAVehicle(victim) then return end
  if GetEntityModel(victim) ~= MODEL then return end
  local hit, impact = GetPedLastWeaponImpactCoord(ped)
  if not hit then return end
  local best, bestDist = nil, 1.2
  for index, w in pairs(WINDOWS) do
    local bone = GetEntityBoneIndexByName(victim, w.bone)
    if bone ~= -1 then
      local d = #(GetWorldPositionOfEntityBone(victim, bone) - impact)
      if d < bestDist then best, bestDist = index, d end
    end
  end
  if best then TriggerServerEvent('vellum_armor:hit', VehToNet(victim), best) end
end)

RegisterNetEvent('vellum_armor:smash', function(netId, index)
  local veh = NetToVeh(netId)
  if DoesEntityExist(veh) then SmashVehicleWindow(veh, index) end
end)
`
  const server = `-- Gerado pelo VELLUM: total de impactos por vidro, guardado no servidor.
local LIMITS = {
${entries.map(([bone, n]) => `  [${WINDOW_INDEX[bone]}] = ${Math.round(n)}, -- ${bone}`).join('\n')}
}
local hits = {}
local last = {}

RegisterNetEvent('vellum_armor:hit', function(netId, index)
  local src = source
  local limit = LIMITS[index]
  if type(netId) ~= 'number' or not limit then return end
  -- Trava simples: no máximo 20 impactos por segundo por jogador.
  local now = GetGameTimer()
  last[src] = last[src] or { t = now, n = 0 }
  if now - last[src].t > 1000 then last[src] = { t = now, n = 0 } end
  last[src].n = last[src].n + 1
  if last[src].n > 20 then return end
  local key = netId .. ':' .. index
  hits[key] = (hits[key] or 0) + 1
  if hits[key] >= limit then
    hits[key] = nil
    TriggerClientEvent('vellum_armor:smash', -1, netId, index)
  end
end)

AddEventHandler('entityRemoved', function(entity)
  local netId = NetworkGetNetworkIdFromEntity(entity)
  for index in pairs(LIMITS) do hits[netId .. ':' .. index] = nil end
end)
`
  return [{ path: 'client/vellum_armor.lua', text: client }, { path: 'server/vellum_armor.lua', text: server }]
}

/** fxmanifest do pacote: stream automático, metas registrados e scripts de blindagem se houver. */
export function fxmanifest(metas: string[], withArmor: boolean): string {
  const kind: Record<string, string> = {
    'handling.meta': 'HANDLING_FILE', 'vehicles.meta': 'VEHICLE_METADATA_FILE', 'carcols.meta': 'CARCOLS_FILE',
    'carvariations.meta': 'VEHICLE_VARIATION_FILE', 'vehiclelayouts.meta': 'VEHICLE_LAYOUTS_FILE',
  }
  const lines = metas.map((m) => kind[m.toLowerCase()] ? `data_file '${kind[m.toLowerCase()]}' 'data/${m}'` : null).filter(Boolean)
  return `-- Gerado pelo VELLUM
fx_version 'cerulean'
game 'gta5'

files {
${metas.map((m) => `  'data/${m}',`).join('\n')}
}

${lines.join('\n')}
${withArmor ? "\nclient_script 'client/vellum_armor.lua'\nserver_script 'server/vellum_armor.lua'\n" : ''}`
}
