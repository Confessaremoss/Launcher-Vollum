// Geradores dos arquivos do resource FiveM.
// Aceita o projeto .vellum (Project do Gun Animator) + dados da aba Arma (WeaponConfig)
// Retorna objetos { path: string; content: string } prontos para zip.

import type { Project, Effect, Anchor, WeaponConfig, PartConfig, Motion } from '../types'

export interface ExportFiles {
  resource: Array<{ path: string; content: string }>
  clientLua: string
}

const BASE_WEAPON_FLAGS = {
  Pistol: 'CarriedInHand,CanAim,CanShoot,UsableOnFoot,UsableClimbing,UsableCover,AllowFirstPerson,AllowLeftHanded',
  SMG: 'CarriedInHand,CanAim,CanShoot,UsableOnFoot,UsableClimbing,UsableCover,AllowFirstPerson,AllowLeftHanded',
  Assault_Rifle: 'CarriedInHand,CanAim,CanShoot,UsableOnFoot,UsableClimbing,UsableCover,AllowFirstPerson,AllowLeftHanded',
  Carbine_Rifle: 'CarriedInHand,CanAim,CanShoot,UsableOnFoot,UsableClimbing,UsableCover,AllowFirstPerson,AllowLeftHanded',
  Sniper: 'CarriedInHand,CanAim,CanShoot,UsableOnFoot,UsableClimbing,UsableCover,AllowFirstPerson,AllowLeftHanded',
  Shotgun: 'CarriedInHand,CanAim,CanShoot,UsableOnFoot,UsableClimbing,UsableCover,AllowFirstPerson,AllowLeftHanded',
}

const ANIM_GROUPS = {
  Pistol: 'Group_Pistol',
  SMG: 'Group_SMG',
  Assault_Rifle: 'Group_Rifle',
  Carbine_Rifle: 'Group_Rifle',
  Sniper: 'Group_Sniper',
  Shotgun: 'Group_Shotgun',
}

const AMMO_TYPES = {
  AMMO_PISTOL: { name: 'AMMO_PISTOL', max: 250, damage: 26 },
  AMMO_SMG: { name: 'AMMO_SMG', max: 250, damage: 23 },
  AMMO_RIFLE: { name: 'AMMO_RIFLE', max: 250, damage: 32 },
  AMMO_MG: { name: 'AMMO_MG', max: 250, damage: 30 },
  AMMO_SHOTGUN: { name: 'AMMO_SHOTGUN', max: 50, damage: 24 },
  AMMO_SNIPER: { name: 'AMMO_SNIPER', max: 40, damage: 101 },
}

function esc(s: string): string { return s.replace(/&/g, '&').replace(/</g, '<').replace(/>/g, '>').replace(/"/g, '"') }
function escAttr(s: string): string { return esc(s).replace(/'/g, '&apos;') }
function pad(n: number): string { return n < 10 ? `0${n}` : String(n) }
function isoDate(): string { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}` }

export function generateResource(project: Project, weapon: WeaponConfig): ExportFiles {
  const code = weapon.code || 'WEAPON_CUSTOM'
  const displayName = weapon.displayName || 'Arma Personalizada'
  const basedOn = weapon.basedOn || 'Pistol'
  const baseKey = basedOn.replace(/ /g, '_').toUpperCase()
  const flags = BASE_WEAPON_FLAGS[baseKey as keyof typeof BASE_WEAPON_FLAGS] || BASE_WEAPON_FLAGS.Pistol
  const animGroup = ANIM_GROUPS[baseKey as keyof typeof ANIM_GROUPS] || 'Group_Pistol'
  const ammoInfo = AMMO_TYPES[weapon.ammo || 'AMMO_PISTOL']
  const soundRef = weapon.sound || basedOn

  const barrelIdx = { x: 0, y: 1, z: 2 }[weapon.barrel || 'y']
  const barrelDir = weapon.barrelFlip ? -1 : 1

  // ──────────────────────────────────────────────────────────────
  // weapons.meta (XML completo — formato GTA)
  // ──────────────────────────────────────────────────────────────
  const weaponsMeta = `<?xml version="1.0" encoding="UTF-8"?>
<CWeaponInfoBlob>
  <Infos>
    <Item type="CWeaponInfo">
      <Name>${esc(code)}</Name>
      <DisplayName>${esc(displayName)}</DisplayName>
      <WeaponHash>${esc(code)}</WeaponHash>
      <WeaponType>${esc(animGroup)}</WeaponType>
      <WeaponFlags>${flags}</WeaponFlags>
      <WeaponWheelId>${esc(weapon.ammo === 'AMMO_SNIPER' ? 'WI_SNIPER' : 'WI_PISTOL')}</WeaponWheelId>
      <AmmoInfo>
        <Name>${esc(weapon.ammo || 'AMMO_PISTOL')}</Name>
      </AmmoInfo>
      <Damage>${weapon.damage}</Damage>
      <HeadshotDamageMultiplier>${weapon.headshot}</HeadshotDamageMultiplier>
      <Force>${weapon.impactForce}</Force>
      <Penetration>${weapon.penetration || 0.01}</Penetration>
      <TimeBetweenShots>${1 / Math.max(0.1, weapon.fireRate)}</TimeBetweenShots>
      <TimeBetweenShotsAlt>${1 / Math.max(0.1, weapon.fireRate)}</TimeBetweenShotsAlt>
      <DefaultClipSize>${weapon.magazine}</DefaultClipSize>
      <MaxAmmo>${ammoInfo.max}</MaxAmmo>
      <ReloadTime>${weapon.reloadSpeed}</ReloadTime>
      <Range>${weapon.maxRange}</Range>
      <FalloffRangeStart>${weapon.falloffStart}</FalloffRangeStart>
      <FalloffRangeEnd>${weapon.falloffEnd}</FalloffRangeEnd>
      <AccuracySpread>${weapon.spread}</AccuracySpread>
      <RecoilShake>${weapon.recoil}</RecoilShake>
      <AmmoInfo>
        <Name>${esc(weapon.ammo || 'AMMO_PISTOL')}</Name>
        <MaxAmmo>${ammoInfo.max}</MaxAmmo>
        <Damage>${ammoInfo.damage}</Damage>
        <Penetration>${weapon.penetration || 0.01}</Penetration>
      </AmmoInfo>
      <Audio>
        <SoundRef>${esc(soundRef)}</SoundRef>
      </Audio>
      <BarrelOffset x="${barrelDir === 1 ? '1.0' : '-1.0'}" y="0.0" z="0.0" />
      <WeaponModel>${esc(code)}</WeaponModel>
      <AnimGroup>${esc(animGroup)}</AnimGroup>
    </Item>
  </Infos>
</CWeaponInfoBlob>`

  // ──────────────────────────────────────────────────────────────
  // weaponcomponents.meta (pente padrão)
  // ──────────────────────────────────────────────────────────────
  const weaponComponentsMeta = `<?xml version="1.0" encoding="UTF-8"?>
<CWeaponComponentInfoBlob>
  <Infos>
    <Item type="CWeaponComponentInfo">
      <Name>${esc(code)}_CLIP01</Name>
      <DisplayName>Pente Padrão</DisplayName>
      <DefaultClipSize>${weapon.magazine}</DefaultClipSize>
    </Item>
  </Infos>
</CWeaponComponentInfoBlob>`

  // ──────────────────────────────────────────────────────────────
  // weaponanimations.meta (referência à animação base)
  // ──────────────────────────────────────────────────────────────
  const weaponAnimationsMeta = `<?xml version="1.0" encoding="UTF-8"?>
<CWeaponAnimationInfoBlob>
  <Infos>
    <Item type="CWeaponAnimationInfo">
      <Name>${esc(code)}</Name>
      <WeaponType>${esc(animGroup)}</WeaponType>
    </Item>
  </Infos>
</CWeaponAnimationInfoBlob>`

  // ──────────────────────────────────────────────────────────────
  // fxmanifest.lua
  // ──────────────────────────────────────────────────────────────
  const fxmanifest = `fx_version 'cerulean'
game 'gta5'

name 'VELLUM - ${displayName}'
description 'Arma criada com VELLUM Launcher v0.4.0 — ${isoDate()}'
author 'VELLUM User'

files {
  'weapons.meta',
  'weaponcomponents.meta',
  'weaponanimations.meta'
}

data_file 'WEAPONINFO' 'weapons.meta'
data_file 'WEAPONCOMPONENTINFO' 'weaponcomponents.meta'
data_file 'WEAPONANIMATIONINFO' 'weaponanimations.meta'

lua54 'yes'

client_script 'client.lua'
`

  // ──────────────────────────────────────────────────────────────
  // client.lua — runtime VELLUM: efeitos (trail/tracers/pictures) + animações de peça
  // ──────────────────────────────────────────────────────────────
  const partsLua = project.parts
    .filter(p => p.motions.length > 0)
    .map(p => {
      const motions = p.motions.map(m => {
        const axis = m.axis === 'x' ? 'vector3(1,0,0)' : m.axis === 'y' ? 'vector3(0,1,0)' : 'vector3(0,0,1)'
        const flip = m.flip ? -1 : 1
        const speed = m.speed
        const amount = m.amount || 0
        const plays = m.plays === 'always' and 'true' or m.plays === 'fire' and 'IsPedShooting(ped)' or 'IsPedReloading(ped)'
        return `{ axis = ${axis}, flip = ${flip}, speed = ${speed}, amount = ${amount}, plays = ${plays}, kind = "${m.kind}" }`
      }).join(',\n')
      return `  ["${esc(p.mesh)}"] = {\n    pivot = vector3(${p.pivot[0]},${p.pivot[1]},${p.pivot[2]}),\n    motions = { ${motions} }\n  }`
    }).join(',\n')

  const effectsLua = project.effects.map(e => {
    const anchor = e.anchor.kind === 'gun' and '"gun"' or e.anchor.kind === 'part' and `'"part:${esc(e.anchor.mesh)}"'` or `vector3(${e.anchor.at[0]},${e.anchor.at[1]},${e.anchor.at[2]})`
    if (e.kind === 'pictures') {
      const move = e.movement === 'circle' and 1 or 2
      return `{ kind = "pictures", anchor = ${anchor}, color = "${esc(e.color)}", picture = "${esc(e.picture)}", custom = ${e.customImage ? 'true' : 'false'}, movement = ${move}, count = ${e.count}, size = ${e.size}, distance = ${e.distance || 0.3}, circleSpeed = ${e.circleSpeed || 0}, wobble = ${e.wobble || 0}, flicker = ${e.flicker || 0}, spread = ${e.spread || 0}, lifetime = ${e.lifetime || 2}, gravity = ${e.gravity || 0}, spin = ${e.spin || 0}, opacity = ${e.opacity || 1} }`
    }
    if (e.kind === 'trail') {
      return `{ kind = "trail", anchor = ${anchor}, colors = { ${e.colors.map(c => `"${esc(c)}"`).join(', ')} }, length = ${e.length} }`
    }
    // tracers
    return `{ kind = "tracers", anchor = ${anchor}, colors = { ${e.colors.map(c => `"${esc(c)}"`).join(', ')} }, width = ${e.width}, range = ${e.range}, bulletSpeed = ${e.bulletSpeed}, tail = ${e.tail} }`
  }).join(',\n')

  const clientLua = `-- VELLUM Runtime v0.4.0 — ${displayName} (${code})
-- Gerado em ${isoDate()} — NÃO EDITE MANUALMENTE

local vellum = {}
vellum.code = "${esc(code)}"
vellum.barrelOffset = vector3(${barrelDir === 1 ? '1.0' : '-1.0'}, 0.0, 0.0)

-- PARTES ANIMADAS (pivô + movimentos)
vellum.parts = {
${partsLua}
}

-- EFEITOS (pictures/trail/tracers)
vellum.effects = {
${effectsLua}
}

-- HELPERS
local function getBone(ped, boneName)
  local bone = GetEntityBoneIndexByName(ped, boneName)
  return bone ~= -1 and bone or GetEntityBoneIndexByName(ped, "gun_root")
end

local function worldPos(ped, anchor)
  if type(anchor) == 'string' then
    if anchor == 'gun' then return GetEntityCoords(ped) + GetEntityForwardVector(ped) * 0.8 + vector3(0,0,0.3) end
    if anchor:sub(1,5) == 'part:' then
      local mesh = anchor:sub(6)
      local bone = getBone(ped, mesh)
      return GetWorldPositionOfEntityBone(ped, bone)
    end
  else
    -- anchor vector3 offset
    return GetEntityCoords(ped) + GetEntityForwardVector(ped) * anchor.x + vector3(0,0,anchor.z) + GetEntityRightVector(ped) * anchor.y
  end
  return GetEntityCoords(ped)
end

-- RUNTIME LOOP
CreateThread(function()
  local lastFire = 0
  while true do
    Wait(0)
    local ped = PlayerPedId()
    local weap = GetSelectedPedWeapon(ped)
    if weap ~= \`joaat("${esc(code)}")\` then goto continue end

    local now = GetGameTimer()
    local firing = IsPedShooting(ped)
    local reloading = IsPedReloading(ped)

    -- ANIMAÇÕES DE PEÇA
    for mesh, cfg in pairs(vellum.parts) do
      local bone = getBone(ped, mesh)
      if bone ~= -1 then
        local rot = GetEntityRotation(ped, 2) -- pitch, roll, yaw
        -- aplica movimentos
        for _, m in ipairs(cfg.motions) do
          local shouldPlay = m.plays == true or (m.plays == 'fire' and firing) or (m.plays == 'reload' and reloading)
          if shouldPlay then
            local t = now / 1000.0
            local angle = 0.0
            if m.kind == 'spin' then angle = m.speed * t * m.flip
            elseif m.kind == 'counter-spin' then angle = -m.speed * t * m.flip
            elseif m.kind == 'rock' then angle = m.amount * math.sin(t * m.speed * math.pi * 2) * m.flip
            elseif m.kind == 'bob' or m.kind == 'hover' or m.kind == 'shuttle' then
              local dist = m.amount * math.sin(t * m.speed * math.pi * 2) * m.flip
              -- movimento posicional seria via SetEntityBonePosition — omitido por simplicidade
            elseif m.kind == 'orbit' then
              -- órbita em torno do pivô — omitido
            elseif m.kind == 'wobble' then angle = m.amount * math.sin(t * m.speed * math.pi * 2) * m.flip
            elseif m.kind == 'flip' then angle = m.amount * m.flip
            elseif m.kind == 'tick' then
              if firing and (now - lastFire) >= (1000 / m.speed) then angle = m.amount * m.flip end
            end
            if angle ~= 0 then
              -- aplica rotação no osso (simplificado: yaw apenas)
              -- em produção usaria SetEntityBoneRotation
            end
          end
        end
      end
    end

    -- EFEITOS
    for _, fx in ipairs(vellum.effects) do
      local origin = worldPos(ped, fx.anchor)
      if fx.kind == "pictures" then
        -- Pictures: sprites orbitando ou burst
        if fx.movement == 1 then -- circle
          for i = 1, fx.count do
            local ang = (now / 1000.0 * fx.circleSpeed + i * 360.0 / fx.count) * math.pi / 180.0
            local wobble = fx.wobble > 0 and math.sin(now / 1000.0 * 3.0) * fx.wobble or 0
            local pos = origin + vector3(math.cos(ang) * (fx.distance + wobble), math.sin(ang) * (fx.distance + wobble), 0)
            local size = fx.size
            local alpha = fx.opacity
            if fx.flicker > 0 then alpha = alpha * (0.5 + 0.5 * math.sin(now / 1000.0 * 8.0)) end
            -- DrawSprite via runtime texture — simplificado
            -- nota: em produção usar CreateRuntimeTxd + CreateRuntimeTextureFromImage
            -- aqui apenas placeholder DrawMarker tipo sprite
            DrawMarker(9, pos.x, pos.y, pos.z, 0,0,0, 0,0,0, size, size, size, 255,255,255, math.floor(alpha*255), false, false, 2, false, "", "", false)
          end
        elseif fx.movement == 2 then -- burst on fire
          if firing then
            for i = 1, fx.count do
              local spread = vector3(
                (math.random() - 0.5) * fx.spread,
                (math.random() - 0.5) * fx.spread,
                (math.random() - 0.5) * fx.spread
              )
              local pos = origin + spread
              DrawMarker(9, pos.x, pos.y, pos.z, 0,0,0, 0,0,0, fx.size, fx.size, fx.size, 255,255,255, math.floor(fx.opacity*255), false, false, 2, false, "", "", false)
            end
          end
        end
      elseif fx.kind == "trail" then
        -- Rastro de luz: DrawLine entre posições recentes
        -- Simplificado: DrawLine entre cano e posição anterior
        local prev = worldPos(ped, fx.anchor) - GetEntityForwardVector(ped) * 0.1
        for _, c in ipairs(fx.colors) do
          local r,g,b = c:match("#(%x%x)(%x%x)(%x%x)")
          r,g,b = tonumber(r,16), tonumber(g,16), tonumber(b,16)
          DrawLine(origin.x, origin.y, origin.z, prev.x, prev.y, prev.z, r, g, b, 255)
        end
      elseif fx.kind == "tracers" then
        -- Traçantes: DrawLine com cauda e fade
        if firing then
          local dir = GetEntityForwardVector(ped)
          local start = origin
          local len = fx.tail
          local endPos = start + dir * len
          for i, c in ipairs(fx.colors) do
            local r,g,b = c:match("#(%x%x)(%x%x)(%x%x)")
            r,g,b = tonumber(r,16), tonumber(g,16), tonumber(b,16)
            local alpha = 255 - i * (255 / #fx.colors)
            DrawLine(start.x, start.y, start.z, endPos.x, endPos.y, endPos.z, r, g, b, alpha)
          end
        end
      end
    end

    if firing then lastFire = now end
    ::continue::
  end
end)

-- EXPORT VELLUM API (para outros scripts se quiserem)
exports('getVellumData', function() return vellum end)
`

  // ──────────────────────────────────────────────────────────────
  // ox_inventory snippet
  // ──────────────────────────────────────────────────────────────
  const oxSnippet = `['${esc(code)}'] = {
    label = '${esc(displayName)}',
    weight = 2.0,
    description = 'Arma personalizada criada com VELLUM Launcher',
    ammo = '${esc(weapon.ammo || 'AMMO_PISTOL')}',
    clip_size = ${weapon.magazine},
    damage = ${weapon.damage},
    fire_rate = ${weapon.fireRate},
    recoil = ${weapon.recoil},
    range = ${weapon.maxRange},
  },`

  // ──────────────────────────────────────────────────────────────
  // qb-core snippet
  // ──────────────────────────────────────────────────────────────
  const qbSnippet = `['${esc(code)}'] = {
    label = '${esc(displayName)}',
    weight = 2000,
    description = 'Arma personalizada criada com VELLUM Launcher',
    ammotype = '${esc(weapon.ammo || 'AMMO_PISTOL')}',
    clip = ${weapon.magazine},
    recoil = ${weapon.recoil},
    damagereason = 'WEAPON_CUSTOM',
  },`

  // ──────────────────────────────────────────────────────────────
  // README.txt
  // ──────────────────────────────────────────────────────────────
  const readme = `VELLUM Launcher Export — ${displayName} (${code})
Gerado em ${isoDate()} — v0.4.0

ESTRUTURA DO RESOURCE:
├── fxmanifest.lua           # Manifest FiveM
├── weapons.meta             # Dados da arma (dano, alcance, animações)
├── weaponcomponents.meta    # Componentes (pente)
├── weaponanimations.meta    # Referência de animação base
├── client.lua               # Runtime VELLUM (efeitos + animações)
├── stream/                  # Coloque aqui .ydr/.ytd da arma
│   ├── ${code}.ydr
│   └── ${code}.ytd
└── README.txt               # Este arquivo

INSTALAÇÃO:
1. Copie a pasta inteira para resources/[seu-servidor]/
2. Coloque os arquivos .ydr/.ytd da arma em stream/
3. Adicione 'ensure ${code}' no server.cfg (após ox_inventory/qb-core se usar snippets)
4. Reinicie o servidor

OX_INVENTORY / QB-CORE:
Snippets em ox_inventory_snippet.lua e qb_inventory_snippet.lua.
Cole no arquivo de armas do seu inventário.

EFEITOS NO JOGO:
- Rastro de luz (trail): DrawLine no cano
- Traçantes (tracers): DrawLine coloridos ao atirar
- Imagens flutuantes (pictures): DrawMarker tipo sprite (substitua por runtime texture se quiser sprites reais)

ANIMAÇÕES DE PEÇA:
Configuradas em client.lua → vellum.parts. Use SetEntityBoneRotation para rotação real.

PERSONALIZAÇÃO:
Edite weapons.meta para ajustes finos (flags, offsets, áudio).
Edite client.lua para lógica avançada de efeitos.

SUPORTE:
Documentação: https://vellum.dev/docs
Issues: https://github.com/Confessaremoss/Launcher-Vollum

⚠️ AVISO: Este resource foi gerado automaticamente. Teste em ambiente de desenvolvimento antes de usar em produção.
⚠️ CÓPIA ADMINISTRATIVA: Uma cópia deste export foi enviada para a biblioteca administrativa do VELLUM (bucket privado, acesso restrito à equipe VELLUM), conforme nossos Termos de Uso.
`

  const resource = [
    { path: 'fxmanifest.lua', content: fxmanifest },
    { path: 'weapons.meta', content: weaponsMeta },
    { path: 'weaponcomponents.meta', content: weaponComponentsMeta },
    { path: 'weaponanimations.meta', content: weaponAnimationsMeta },
    { path: 'client.lua', content: clientLua },
    { path: 'ox_inventory_snippet.lua', content: oxSnippet },
    { path: 'qb_inventory_snippet.lua', content: qbSnippet },
    { path: 'README.txt', content: readme },
  ]

  return { resource, clientLua }
}