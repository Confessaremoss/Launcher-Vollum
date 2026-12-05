// Uso da pelúcia no jogo: animação nativa do GTA + encaixe (AttachEntityToEntity) num osso do personagem.
// Os presets partem de valores usados em emotes conhecidos; cada modelo é diferente, então o script gerado tem
// /<comando>_ajuste para calibrar no jogo e imprimir a linha pronta do config.lua.

import { fromOrder1 } from './plushMath.ts'

export type Vec3 = [number, number, number]
/** hang: pendurada (sem animação do personagem), balançando com o movimento. swing em graus, damping 0–1. */
export type Hang = { swing: number; damping: number }
export type Attach = { preset: string; dict: string; clip: string; flag: number; bone: number; pos: Vec3; rot: Vec3; hang?: Hang | null }

export const BONES: ReadonlyArray<{ id: number; name: string }> = [
  { id: 24817, name: 'SKEL_Spine2 (peito)' },
  { id: 24818, name: 'SKEL_Spine3 (peito alto)' },
  { id: 57005, name: 'SKEL_R_Hand (mão direita)' },
  { id: 18905, name: 'SKEL_L_Hand (mão esquerda)' },
  { id: 28422, name: 'PH_R_Hand (encaixe mão direita)' },
  { id: 60309, name: 'PH_L_Hand (encaixe mão esquerda)' },
  { id: 11816, name: 'SKEL_Pelvis (cintura)' },
  { id: 51826, name: 'SKEL_R_Thigh (coxa direita)' },
  { id: 58271, name: 'SKEL_L_Thigh (coxa esquerda)' },
  { id: 31086, name: 'SKEL_Head (cabeça)' },
]

/** rot dos presets veio de emotes com ordem de rotação 1; fromOrder1 dá a mesma orientação na ordem 2 do script. */
export const PRESETS: ReadonlyArray<{ id: string; label: string; attach: Omit<Attach, 'preset'> }> = [
  { id: 'abraco', label: 'Abraçar no peito', attach: { dict: 'impexp_int-0', clip: 'mp_m_waitingforlift_base', flag: 49, bone: 24817, pos: [-0.2, 0.46, -0.016], rot: fromOrder1([-180, -90, 0]) } },
  { id: 'duas_maos', label: 'Carregar com as duas mãos', attach: { dict: 'anim@heists@box_carry@', clip: 'idle', flag: 49, bone: 60309, pos: [0.025, 0.08, 0.255], rot: fromOrder1([-145, 290, 0]) } },
  { id: 'uma_mao', label: 'Segurar numa mão', attach: { dict: 'anim@heists@humane_labs@finale@keycards', clip: 'ped_a_enter_loop', flag: 49, bone: 18905, pos: [0.13, 0.15, 0], rot: fromOrder1([-100, 0, -20]) } },
  { id: 'sem_anim', label: 'Só encaixar (sem animação)', attach: { dict: '', clip: '', flag: 0, bone: 57005, pos: [0.1, 0.02, -0.02], rot: fromOrder1([0, 0, 0]) } },
  { id: 'costas', label: 'Pendurar nas costas (mochila)', attach: { dict: '', clip: '', flag: 0, bone: 24818, pos: [-0.25, -0.15, 0], rot: fromOrder1([0, 90, 0]), hang: { swing: 12, damping: 0.12 } } },
  { id: 'cintura', label: 'Pendurar na cintura (chaveiro)', attach: { dict: '', clip: '', flag: 0, bone: 11816, pos: [0, 0.18, -0.1], rot: fromOrder1([0, 0, 90]), hang: { swing: 20, damping: 0.08 } } },
]

export const defaultAttach = (): Attach => ({ preset: 'abraco', ...structuredClone(PRESETS[0]!.attach) })

/** Valida o que vai para o Lua: nada de aspas/quebra de linha no dict/clip, números finitos. */
export function attachProblems(name: string, a: Attach): string[] {
  const out: string[] = []
  if (a.dict && !/^[A-Za-z0-9_@.\-]{1,96}$/.test(a.dict)) out.push(`${name}: dicionário de animação inválido`)
  if (a.dict && !/^[A-Za-z0-9_@.\-]{1,96}$/.test(a.clip)) out.push(`${name}: clip de animação inválido`)
  if (!Number.isInteger(a.bone) || a.bone < 0 || a.bone > 65535) out.push(`${name}: osso inválido`)
  if (![...a.pos, ...a.rot, a.flag].every((n) => Number.isFinite(n))) out.push(`${name}: posição/rotação inválida`)
  if (a.hang && !(a.hang.swing >= 0 && a.hang.swing <= 60 && a.hang.damping > 0 && a.hang.damping < 1)) out.push(`${name}: balanço 0–60° e amortecimento entre 0 e 1`)
  return out
}

const n = (v: number) => (Math.round(v * 1000) / 1000).toString()
const lstr = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`

export function configLua(items: ReadonlyArray<{ name: string; label: string; attach: Attach }>, command: string): string {
  return `-- Gerado pelo VELLUM. Valores de encaixe: calibre no jogo com /${command}_ajuste e cole a linha impressa aqui.
Config = {}
Config.Comando = ${lstr(command)}
Config.Pelucias = {
${items.map((i) => `  [${lstr(i.name)}] = { modelo = ${lstr(i.name)}, label = ${lstr(i.label)}, dict = ${lstr(i.attach.dict)}, clip = ${lstr(i.attach.clip)}, flag = ${i.attach.flag | 0}, bone = ${i.attach.bone | 0}, pos = { x = ${n(i.attach.pos[0])}, y = ${n(i.attach.pos[1])}, z = ${n(i.attach.pos[2])} }, rot = { x = ${n(i.attach.rot[0])}, y = ${n(i.attach.rot[1])}, z = ${n(i.attach.rot[2])} }${i.attach.hang ? `, hang = { swing = ${n(i.attach.hang.swing)}, damping = ${n(i.attach.hang.damping)} }` : ''} },`).join('\n')}
}
`
}

export function clientLua(pack: string): string {
  return `-- Gerado pelo VELLUM: segura/guarda pelúcias com animação e encaixe no corpo.
-- /<Config.Comando> <nome>   segura a pelúcia      /<Config.Comando>   guarda
-- /<Config.Comando>_ajuste   calibra o encaixe: setas e PgUp/PgDn movem; com Shift giram; Enter imprime; Backspace sai
-- exports['${pack}']:usar('<nome>') · exports['${pack}']:guardar() · ox_inventory: client.export = '${pack}.usarItem'
local active = nil
local RES = GetCurrentResourceName()

local function waitLoad(check, request, ms)
  request()
  local limit = GetGameTimer() + (ms or 5000)
  while not check() do
    if GetGameTimer() > limit then return false end
    Wait(0)
  end
  return true
end

local function playAnim(cfg)
  if not cfg.dict or cfg.dict == '' then return end
  TaskPlayAnim(PlayerPedId(), cfg.dict, cfg.clip, 3.0, 3.0, -1, cfg.flag or 49, 0, false, false, false)
end

local function attach(cfg, obj)
  local ped = PlayerPedId()
  AttachEntityToEntity(obj, ped, GetPedBoneIndex(ped, cfg.bone), cfg.pos.x, cfg.pos.y, cfg.pos.z, cfg.rot.x, cfg.rot.y, cfg.rot.z, true, true, false, true, 2, true)
end

local function guardar()
  if not active then return end
  if DoesEntityExist(active.obj) then DeleteEntity(active.obj) end
  if active.cfg.dict ~= '' then
    StopAnimTask(PlayerPedId(), active.cfg.dict, active.cfg.clip, 1.0)
    RemoveAnimDict(active.cfg.dict)
  end
  active = nil
end

local function usar(nome)
  local cfg = Config.Pelucias[nome]
  if not cfg then
    print(('[%s] pelúcia "%s" não está no config.lua'):format(RES, tostring(nome)))
    return false
  end
  guardar()
  local model = joaat(cfg.modelo)
  if not IsModelInCdimage(model) or not waitLoad(function() return HasModelLoaded(model) end, function() RequestModel(model) end) then
    print(('[%s] modelo "%s" não carregou (o resource está com ensure?)'):format(RES, cfg.modelo))
    return false
  end
  if cfg.dict ~= '' and not waitLoad(function() return HasAnimDictLoaded(cfg.dict) end, function() RequestAnimDict(cfg.dict) end) then
    print(('[%s] animação "%s" não carregou'):format(RES, cfg.dict))
  end
  local ped = PlayerPedId()
  local c = GetEntityCoords(ped)
  local obj = CreateObject(model, c.x, c.y, c.z + 0.2, true, true, false)
  SetModelAsNoLongerNeeded(model)
  SetEntityCollision(obj, false, false)
  attach(cfg, obj)
  playAnim(cfg)
  active = { obj = obj, cfg = cfg, nome = nome }
  if cfg.hang then
    -- Pendurada: balança com o movimento do personagem (mola amortecida sobre a rotação do encaixe).
    CreateThread(function()
      local bone = GetPedBoneIndex(PlayerPedId(), cfg.bone)
      local pitch, vp, roll, vr = 0.0, 0.0, 0.0, 0.0
      while active and active.obj == obj do
        Wait(0)
        local p = PlayerPedId()
        local v = GetEntitySpeedVector(p, true)
        local s = cfg.hang.swing
        local tp = math.max(-s, math.min(s, -v.y * 4.0))
        local tr = math.max(-s, math.min(s, v.x * 4.0))
        vp = (vp + (tp - pitch) * 0.06) * (1.0 - cfg.hang.damping)
        vr = (vr + (tr - roll) * 0.06) * (1.0 - cfg.hang.damping)
        pitch, roll = pitch + vp, roll + vr
        if math.abs(vp) + math.abs(vr) > 0.01 or math.abs(pitch) + math.abs(roll) > 0.05 then
          AttachEntityToEntity(obj, p, bone, cfg.pos.x, cfg.pos.y, cfg.pos.z, cfg.rot.x + pitch, cfg.rot.y + roll, cfg.rot.z, true, true, false, true, 2, true)
        end
      end
    end)
  end
  -- Correr, cair ou levar soco interrompe a animação: reaplica enquanto a pelúcia estiver na mão.
  CreateThread(function()
    while active and active.obj == obj do
      Wait(500)
      local p = PlayerPedId()
      if cfg.dict ~= '' and not IsPedInAnyVehicle(p, false) and not IsEntityPlayingAnim(p, cfg.dict, cfg.clip, 3) then playAnim(cfg) end
      if IsEntityDead(p) then guardar() end
    end
  end)
  return true
end

local function ajuste()
  if not active then
    print(('[%s] segure uma pelúcia antes: /%s <nome>'):format(RES, Config.Comando))
    return
  end
  local cfg = active.cfg
  CreateThread(function()
    while active and active.cfg == cfg do
      Wait(0)
      for _, k in ipairs({ 10, 11, 172, 173, 174, 175, 177, 191 }) do DisableControlAction(0, k, true) end
      local rot = IsControlPressed(0, 21)
      local d = { x = 0, y = 0, z = 0 }
      if IsDisabledControlPressed(0, 172) then d.y = 1 end
      if IsDisabledControlPressed(0, 173) then d.y = -1 end
      if IsDisabledControlPressed(0, 175) then d.x = 1 end
      if IsDisabledControlPressed(0, 174) then d.x = -1 end
      if IsDisabledControlPressed(0, 10) then d.z = 1 end
      if IsDisabledControlPressed(0, 11) then d.z = -1 end
      if d.x ~= 0 or d.y ~= 0 or d.z ~= 0 then
        if rot then
          cfg.rot = { x = cfg.rot.x + d.y * 1.0, y = cfg.rot.y + d.z * 1.0, z = cfg.rot.z + d.x * 1.0 }
        else
          cfg.pos = { x = cfg.pos.x + d.x * 0.002, y = cfg.pos.y + d.y * 0.002, z = cfg.pos.z + d.z * 0.002 }
        end
        attach(cfg, active.obj)
      end
      SetTextFont(4)
      SetTextScale(0.35, 0.35)
      SetTextOutline()
      BeginTextCommandDisplayText('STRING')
      AddTextComponentSubstringPlayerName(('pos %.3f %.3f %.3f · rot %.1f %.1f %.1f  |  Shift gira · Enter imprime · Backspace sai'):format(cfg.pos.x, cfg.pos.y, cfg.pos.z, cfg.rot.x, cfg.rot.y, cfg.rot.z))
      EndTextCommandDisplayText(0.015, 0.75)
      if IsDisabledControlJustPressed(0, 191) then
        local line = ("pos = { x = %.3f, y = %.3f, z = %.3f }, rot = { x = %.1f, y = %.1f, z = %.1f }"):format(cfg.pos.x, cfg.pos.y, cfg.pos.z, cfg.rot.x, cfg.rot.y, cfg.rot.z)
        print(('[%s] %s → %s'):format(RES, active.nome, line))
        TriggerEvent('chat:addMessage', { args = { RES, active.nome .. ': ' .. line } })
        return
      end
      if IsDisabledControlJustPressed(0, 177) then return end
    end
  end)
end

RegisterCommand(Config.Comando, function(_, args)
  if args[1] then usar(args[1]) else guardar() end
end, false)
RegisterCommand(Config.Comando .. '_ajuste', ajuste, false)

-- qb-core (item usável no servidor): TriggerClientEvent('${pack}:usar', source, '<nome>')
RegisterNetEvent('${pack}:usar', function(nome) usar(nome) end)
RegisterNetEvent('${pack}:guardar', function() guardar() end)

exports('usar', usar)
exports('guardar', guardar)
-- ox_inventory chama exports['${pack}']:usarItem(data, slot): o nome do item é o nome da pelúcia.
exports('usarItem', function(data)
  if active and data and active.nome == data.name then guardar() else usar(data and data.name) end
end)

AddEventHandler('onResourceStop', function(res)
  if res == RES then guardar() end
end)
`
}

export function readme(pack: string, items: ReadonlyArray<{ name: string; label: string; attach: Attach }>, command: string): string {
  return [
    `${pack}: pelúcias geradas pelo VELLUM`,
    '',
    `Instalação: resources/${pack} e "ensure ${pack}" no server.cfg.`,
    '',
    'No jogo:',
    `  /${command} <nome>     segura a pelúcia (sem nome: guarda)`,
    `  /${command}_ajuste     calibra o encaixe: setas e PgUp/PgDn movem, com Shift giram, Enter imprime a linha para o config.lua`,
    '',
    'Pelúcias:',
    ...items.map((i) => `  ${i.name} — ${i.label} (${i.attach.hang ? `pendurada, balanço ${i.attach.hang.swing}°` : `anim: ${i.attach.dict ? `${i.attach.dict} / ${i.attach.clip}` : 'nenhuma'}`}, osso ${i.attach.bone})`),
    '',
    'ox_inventory (data/items.lua):',
    ...items.map((i) => `  ['${i.name}'] = { label = '${i.label.replace(/'/g, "\\'")}', weight = 200, stack = false, close = true, client = { export = '${pack}.usarItem' } },`),
    '',
    'qb-core (shared/items.lua):',
    ...items.map((i) => `  ['${i.name}'] = { name = '${i.name}', label = '${i.label.replace(/'/g, "\\'")}', weight = 200, type = 'item', image = '${i.name}.png', unique = true, useable = true, shouldClose = true, description = '' },`),
    'qb-core (num script do servidor):',
    ...items.map((i) => `  QBCore.Functions.CreateUseableItem('${i.name}', function(source) TriggerClientEvent('${pack}:usar', source, '${i.name}') end)`),
    '',
    'Confira no jogo: modelo e textura, a animação de cada preset (são valores de partida), encaixe na mão/peito e se',
    'a pelúcia some ao guardar, morrer ou parar o resource.',
  ].join('\n')
}
