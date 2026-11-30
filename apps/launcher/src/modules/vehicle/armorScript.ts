// Script FiveM gerado na exportação para blindagens finitas (17 a 128 tiros por vidro).
// O vidro vai como CAR_GLASS_BULLETPROOF (123) no .yft (o 122 nativo quebra antes dos 32) e o
// contador estilhaça o vidro com SmashVehicleWindow ao chegar no número escolhido.

/** Índices do SmashVehicleWindow por osso do vidro. */
export const WINDOW_INDEX: Record<string, number> = {
  window_lf: 0, window_rf: 1, window_lr: 2, window_rr: 3, window_lm: 4, window_rm: 5, windscreen: 6, windscreen_r: 7,
}

/**
 * Índice do SmashVehicleWindow para o osso do vidro, aceitando as variações comuns dos modelos
 * (window_lf1, windscreen_f, windshield, window_lm1...). undefined = vidro sem índice no jogo.
 */
export function windowIndex(bone: string): number | undefined {
  const b = bone.toLowerCase()
  if (b in WINDOW_INDEX) return WINDOW_INDEX[b]
  const side = /^window_([lr])([fmr])\d*$/.exec(b)
  if (side) return WINDOW_INDEX[`window_${side[1]}${side[2]}`]
  if (/^(windscreen|windshield)(_f(ront)?)?\d*$/.test(b)) return WINDOW_INDEX.windscreen
  if (/^(windscreen|windshield)_r(ear)?\d*$/.test(b)) return WINDOW_INDEX.windscreen_r
  return undefined
}

/** Limite exato por índice de vidro (o mesmo índice nos dois scripts). Vidro sem índice fica fora (e é bloqueado antes). */
export function armorLimits(hits: Record<string, number>): Array<{ index: number; bone: string; hits: number }> {
  const out = new Map<number, { index: number; bone: string; hits: number }>()
  for (const [bone, n] of Object.entries(hits)) {
    const index = windowIndex(bone)
    if (index === undefined || !Number.isFinite(n) || n < 1) continue
    out.set(index, { index, bone, hits: Math.round(n) })
  }
  return [...out.values()].sort((a, b) => a.index - b.index)
}

export function armorFiles(model: string, hits: Record<string, number>): Array<{ path: string; text: string }> {
  const entries = armorLimits(hits)
  const config = entries.map((e) => `    [${e.index}] = { bone = '${e.bone}', hits = ${e.hits} },`).join('\n')
  const client = `-- Gerado pelo VELLUM: blindagem finita por vidro (${model}).
-- Quem atira conta o impacto (posição exata do tiro) e o servidor guarda o total por veículo.
-- O vidro 123 segura a bala sem dano no carro, então o evento de dano nem sempre vem: conta pelo próprio tiro.
local MODEL = \`${model}\`
local WINDOWS = {
${config}
}

local function nearestWindow(impact)
  local best, bestDist, bestVeh = nil, 1.2, nil
  for _, veh in ipairs(GetGamePool('CVehicle')) do
    if GetEntityModel(veh) == MODEL and #(GetEntityCoords(veh) - impact) < 8.0 then
      for index, w in pairs(WINDOWS) do
        local bone = GetEntityBoneIndexByName(veh, w.bone)
        if bone ~= -1 then
          local d = #(GetWorldPositionOfEntityBone(veh, bone) - impact)
          if d < bestDist then best, bestDist, bestVeh = index, d, veh end
        end
      end
    end
  end
  return bestVeh, best
end

CreateThread(function()
  local last = vector3(0.0, 0.0, 0.0)
  while true do
    local ped = PlayerPedId()
    if IsPedArmed(ped, 4) then
      Wait(0)
      if IsPedShooting(ped) then
        local hit, impact = GetPedLastWeaponImpactCoord(ped)
        if hit and #(impact - last) > 0.001 then
          last = impact
          local veh, index = nearestWindow(impact)
          if veh and NetworkGetEntityIsNetworked(veh) then TriggerServerEvent('vellum_armor:hit', VehToNet(veh), index) end
        end
      end
    else
      Wait(250)
    end
  end
end)

RegisterNetEvent('vellum_armor:smash', function(netId, index)
  local veh = NetToVeh(netId)
  if DoesEntityExist(veh) then SmashVehicleWindow(veh, index) end
end)
`
  const server = `-- Gerado pelo VELLUM: total de impactos por vidro, guardado e validado no servidor.
-- O cliente só "avisa" o vidro atingido; o servidor confere entidade, modelo, distância, arma,
-- taxa por jogador e (por padrão) se houve um weaponDamageEvent real do mesmo jogador nesse carro.
local MODEL = \`${model}\`
local LIMITS = {
${entries.map((e) => `  [${e.index}] = ${e.hits}, -- ${e.bone}`).join('\n')}
}
local CONFIG = {
  maxDistance = 150.0,   -- metros entre o atirador e o carro
  maxPerSecond = 12,     -- avisos por jogador por segundo
  -- true exige weaponDamageEvent do mesmo jogador no mesmo carro (anti-executor). Fica false: o vidro 123
  -- segura a bala sem dano e o jogo pode não mandar esse evento, aí o vidro nunca quebraria (vira full).
  requireDamageEvent = false,
  proofWindowMs = 1500,
  log = true,
}
local hits, rate, proof = {}, {}, {}

local function reject(src, why)
  if CONFIG.log then print(('[vellum_armor] aviso recusado de %s: %s'):format(GetPlayerName(src) or src, why)) end
end

-- Prova de tiro: cada dano de arma real (sincronizado pelo jogo) libera um aviso por alguns instantes.
AddEventHandler('weaponDamageEvent', function(sender, data)
  local id = data and data.hitGlobalId
  if not id then return end
  local key = sender .. ':' .. id
  local p = proof[key] or { n = 0, t = 0 }
  p.n, p.t = math.min(p.n + 1, 30), GetGameTimer()
  proof[key] = p
end)

RegisterNetEvent('vellum_armor:hit', function(netId, index)
  local src = source
  if type(netId) ~= 'number' or type(index) ~= 'number' then return reject(src, 'parametros') end
  local limit = LIMITS[index]
  if not limit then return reject(src, 'vidro desconhecido') end
  local veh = NetworkGetEntityFromNetworkId(netId)
  if veh == 0 or not DoesEntityExist(veh) or GetEntityType(veh) ~= 2 then return reject(src, 'entidade inexistente') end
  if GetEntityModel(veh) ~= MODEL then return reject(src, 'modelo diferente') end
  local ped = GetPlayerPed(src)
  if ped == 0 or not DoesEntityExist(ped) then return reject(src, 'sem ped') end
  if #(GetEntityCoords(ped) - GetEntityCoords(veh)) > CONFIG.maxDistance then return reject(src, 'distante') end
  if GetSelectedPedWeapon(ped) == \`WEAPON_UNARMED\` then return reject(src, 'desarmado') end

  local now = GetGameTimer()
  local r = rate[src]
  if not r or now - r.t > 1000 then r = { t = now, n = 0 } end
  r.n = r.n + 1
  rate[src] = r
  if r.n > CONFIG.maxPerSecond then return reject(src, 'taxa') end

  if CONFIG.requireDamageEvent then
    local p = proof[src .. ':' .. netId]
    if not p or p.n <= 0 or now - p.t > CONFIG.proofWindowMs then return reject(src, 'sem dano real') end
    p.n = p.n - 1
  end

  local key = netId .. ':' .. index
  hits[key] = (hits[key] or 0) + 1
  if hits[key] >= limit then
    hits[key] = nil
    TriggerClientEvent('vellum_armor:smash', -1, netId, index)
  end
end)

AddEventHandler('playerDropped', function()
  local src = source
  rate[src] = nil
  for k in pairs(proof) do if k:find('^' .. src .. ':') then proof[k] = nil end end
end)

AddEventHandler('entityRemoved', function(entity)
  local netId = NetworkGetNetworkIdFromEntity(entity)
  for index in pairs(LIMITS) do hits[netId .. ':' .. index] = nil end
end)
`
  return [{ path: 'client/vellum_armor.lua', text: client }, { path: 'server/vellum_armor_sv.lua', text: server }]
}

/** Tipo do data_file pelo conteúdo do .meta (a raiz do XML), com o nome do arquivo como reserva. */
const META_ROOT: Array<[RegExp, string]> = [
  [/<CHandlingDataMgr[\s>]/, 'HANDLING_FILE'],
  [/<CVehicleModelInfo__InitDataList[\s>]/, 'VEHICLE_METADATA_FILE'],
  [/<CVehicleModelInfoVarGlobal[\s>]/, 'CARCOLS_FILE'],
  [/<CVehicleModelInfoVariation[\s>]/, 'VEHICLE_VARIATION_FILE'],
  [/<CVehicleMetadataMgr[\s>]/, 'VEHICLE_LAYOUTS_FILE'],
]
const META_NAME: Record<string, string> = {
  'handling.meta': 'HANDLING_FILE', 'vehicles.meta': 'VEHICLE_METADATA_FILE', 'carcols.meta': 'CARCOLS_FILE',
  'carvariations.meta': 'VEHICLE_VARIATION_FILE', 'vehiclelayouts.meta': 'VEHICLE_LAYOUTS_FILE',
}
export function metaKind(name: string, text: string): string | null {
  for (const [re, kind] of META_ROOT) if (re.test(text)) return kind
  return META_NAME[name.toLowerCase()] ?? null
}

/** fxmanifest do pacote: stream automático, metas registrados (pelo conteúdo) e scripts de blindagem se houver. */
export function fxmanifest(metas: Array<{ name: string; kind: string | null }>, withArmor: boolean): string {
  // Ordem do FiveM: layouts antes dos veículos, handling antes de vehicles.meta.
  const order = ['VEHICLE_LAYOUTS_FILE', 'HANDLING_FILE', 'VEHICLE_METADATA_FILE', 'CARCOLS_FILE', 'VEHICLE_VARIATION_FILE']
  const lines = metas.filter((m) => m.kind).sort((a, b) => order.indexOf(a.kind!) - order.indexOf(b.kind!)).map((m) => `data_file '${m.kind}' 'data/${m.name}'`)
  return `-- Gerado pelo VELLUM
fx_version 'cerulean'
game 'gta5'

files {
${metas.map((m) => `  'data/${m.name}',`).join('\n')}
}

${lines.join('\n')}
${withArmor ? "\nclient_script 'client/vellum_armor.lua'\nserver_script 'server/vellum_armor_sv.lua'\n" : ''}`
}
