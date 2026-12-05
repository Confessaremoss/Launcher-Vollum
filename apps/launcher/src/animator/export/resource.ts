// Monta o resource FiveM (addon) a partir do projeto do Gun Animator.
// Saída: fxmanifest.lua, meta/*.meta, client/vellum_fx.lua, fx/*.png, stream/*.ydr|ytd, LEIA-ME.txt.
import type { Keyframe } from '../timeline'
import type { Anchor, Attachment, Effect, Project, Vec3 } from '../types'
import { ANIM_SETS, VANILLA_ANIMS, type AnimField, type AnimSet } from './vanillaAnims.ts'

export type StreamFile = { name: string; data: Uint8Array }
export type ResourceFile = { path: string; data: Uint8Array | string }

type Base = { hash: string; group: string; ammo: string; wheel: string; audio: string; kind: 'pistol' | 'smg' | 'rifle' | 'shotgun' | 'sniper' }

export const BASES: Record<string, Base> = {
  Pistol: { hash: 'WEAPON_PISTOL', group: 'GROUP_PISTOL', ammo: 'AMMO_PISTOL', wheel: 'WHEEL_PISTOL', audio: 'AUDIO_ITEM_PISTOL', kind: 'pistol' },
  'Combat Pistol': { hash: 'WEAPON_COMBATPISTOL', group: 'GROUP_PISTOL', ammo: 'AMMO_PISTOL', wheel: 'WHEEL_PISTOL', audio: 'AUDIO_ITEM_COMBATPISTOL', kind: 'pistol' },
  'Pistol .50': { hash: 'WEAPON_PISTOL50', group: 'GROUP_PISTOL', ammo: 'AMMO_PISTOL', wheel: 'WHEEL_PISTOL', audio: 'AUDIO_ITEM_PISTOL50', kind: 'pistol' },
  SMG: { hash: 'WEAPON_SMG', group: 'GROUP_SMG', ammo: 'AMMO_SMG', wheel: 'WHEEL_SMG', audio: 'AUDIO_ITEM_SMG', kind: 'smg' },
  'Micro SMG': { hash: 'WEAPON_MICROSMG', group: 'GROUP_SMG', ammo: 'AMMO_SMG', wheel: 'WHEEL_SMG', audio: 'AUDIO_ITEM_MICROSMG', kind: 'smg' },
  'Assault Rifle': { hash: 'WEAPON_ASSAULTRIFLE', group: 'GROUP_RIFLE', ammo: 'AMMO_RIFLE', wheel: 'WHEEL_RIFLE', audio: 'AUDIO_ITEM_ASSAULTRIFLE', kind: 'rifle' },
  'Carbine Rifle': { hash: 'WEAPON_CARBINERIFLE', group: 'GROUP_RIFLE', ammo: 'AMMO_RIFLE', wheel: 'WHEEL_RIFLE', audio: 'AUDIO_ITEM_CARBINERIFLE', kind: 'rifle' },
  'Special Carbine': { hash: 'WEAPON_SPECIALCARBINE', group: 'GROUP_RIFLE', ammo: 'AMMO_RIFLE', wheel: 'WHEEL_RIFLE', audio: 'AUDIO_ITEM_SPECIALCARBINE', kind: 'rifle' },
  'Pump Shotgun': { hash: 'WEAPON_PUMPSHOTGUN', group: 'GROUP_SHOTGUN', ammo: 'AMMO_SHOTGUN', wheel: 'WHEEL_SHOTGUN', audio: 'AUDIO_ITEM_PUMPSHOTGUN', kind: 'shotgun' },
  'Sniper Rifle': { hash: 'WEAPON_SNIPERRIFLE', group: 'GROUP_SNIPER', ammo: 'AMMO_SNIPER', wheel: 'WHEEL_SNIPER', audio: 'AUDIO_ITEM_SNIPERRIFLE', kind: 'sniper' },
}

const AMMO_BY_CHOICE: Record<string, string> = { Pistol: 'AMMO_PISTOL', SMG: 'AMMO_SMG', Rifle: 'AMMO_RIFLE', Shotgun: 'AMMO_SHOTGUN', Sniper: 'AMMO_SNIPER' }

/** Código da arma sempre no formato WEAPON_XXX (A-Z, 0-9, _). */
export function weaponCode(raw: string): string {
  const c = raw.toUpperCase().replace(/[^A-Z0-9_]/g, '')
  return c.startsWith('WEAPON_') && c.length > 7 ? c : `WEAPON_${c.replace(/^WEAPON_?/, '') || 'VELLUM'}`
}

/** Nome do modelo/stream: w_vl_<nome> em minúsculas (no máx. 40 caracteres). */
export function modelName(code: string): string {
  return `w_vl_${weaponCode(code).slice(7).toLowerCase()}`.slice(0, 40)
}

export function resourceName(code: string): string {
  return `vellum_${weaponCode(code).slice(7).toLowerCase()}`
}

export function componentName(code: string, i: number): string {
  return `COMPONENT_${weaponCode(code).slice(7)}_${i + 1}`
}
export function componentModel(code: string, i: number): string {
  return `${modelName(code)}_c${i + 1}`.slice(0, 40)
}
const attachmentsOf = (p: Project): Attachment[] => p.attachments ?? []

/** Efeitos de imagens que usam objeto 3D .ydr (vira modelo próprio no stream/). */
export function effectModelsOf(p: Project, ydrs: ReadonlyMap<string, Uint8Array>): Array<{ e: Extract<Effect, { kind: 'pictures' }>; model: string }> {
  const out: Array<{ e: Extract<Effect, { kind: 'pictures' }>; model: string }> = []
  for (const e of p.effects) {
    if (e.kind === 'pictures' && e.model && ydrs.has(e.id)) out.push({ e, model: `${modelName(p.weapon.code)}_fx${out.length + 1}`.slice(0, 40) })
  }
  return out
}

/** Anexos com chaves na timeline: viram objeto preso à arma e animado pelo client.lua. */
export function animatedAttachments(p: Project): Array<{ a: Attachment; i: number; keys: Keyframe[] }> {
  const out: Array<{ a: Attachment; i: number; keys: Keyframe[] }> = []
  attachmentsOf(p).forEach((a, i) => {
    const keys = p.timeline?.tracks.find((t) => t.target === `attach:${a.id}`)?.keys ?? []
    if (keys.length > 0) out.push({ a, i, keys: [...keys].sort((x, y) => x.frame - y.frame) })
  })
  return out
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const num = (n: number, d = 3) => (Number.isFinite(n) ? Number(n.toFixed(d)) : 0)
const lua = (s: string) => JSON.stringify(s)

/** glTF (Y para cima) → GTA (Z para cima). */
export function toGta([x, y, z]: Vec3): Vec3 {
  return [num(x, 4), num(-z, 4), num(y, 4)]
}

function flags(kind: Base['kind'], fullAuto: boolean): string {
  const common = ['CarriedInHand', 'Gun', 'CanLockonOnFoot', 'CanLockonInVehicle', 'CanFreeAim', 'AnimReload', 'AnimCrouchFire', 'UsableOnFoot', 'UsableInCover', 'AllowEarlyExitFromFireAnimAfterBulletFired', 'UseFPSAimIK', 'UseFPSSecondaryMotion']
  const twoHanded = ['TwoHanded', 'NoLeftHandIKWhenBlocked', 'HasLowCoverReloads', 'HasLowCoverSwaps', 'LongWeapon']
  const list = [...common, ...(kind === 'pistol' ? ['UsableInVehicle', 'DriveByMPOnly'] : twoHanded)]
  if (fullAuto) list.push('Automatic')
  return list.join(' ')
}

export function weaponsMeta(p: Project): string {
  const w = p.weapon
  const code = weaponCode(w.code)
  const base = BASES[w.basedOn] ?? BASES['Carbine Rifle']!
  const audio = (BASES[w.sound] ?? base).audio
  const ammo = AMMO_BY_CHOICE[w.ammo] ?? base.ammo
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Gerado pelo VELLUM Launcher. Arma: ${xml(w.displayName)} (baseada em ${xml(w.basedOn)}) -->
<CWeaponInfoBlob>
  <SlotNavigateOrder>
    <Item>
      <WeaponSlots>
        <Item>
          <OrderNumber value="${base.kind === 'pistol' ? 190 : 400}" />
          <Entry>SLOT_${code}</Entry>
        </Item>
      </WeaponSlots>
    </Item>
    <Item>
      <WeaponSlots>
        <Item>
          <OrderNumber value="${base.kind === 'pistol' ? 190 : 400}" />
          <Entry>SLOT_${code}</Entry>
        </Item>
      </WeaponSlots>
    </Item>
  </SlotNavigateOrder>
  <SlotBestOrder>
    <WeaponSlots>
      <Item>
        <OrderNumber value="${base.kind === 'pistol' ? 60 : 85}" />
        <Entry>SLOT_${code}</Entry>
      </Item>
    </WeaponSlots>
  </SlotBestOrder>
  <TintSpecValues />
  <FiringPatternAliases />
  <UpperBodyFixupExpressionData />
  <AimingInfos />
  <Infos>
    <Item>
      <Infos>
        <Item type="CWeaponInfo">
          <Name>${code}</Name>
          <Model>${modelName(code)}</Model>
          <Audio>${audio}</Audio>
          <Slot>SLOT_${code}</Slot>
          <DamageType>BULLET</DamageType>
          <Explosion>
            <Default>DONTCARE</Default>
            <HitCar>DONTCARE</HitCar>
            <HitTruck>DONTCARE</HitTruck>
            <HitBike>DONTCARE</HitBike>
            <HitBoat>DONTCARE</HitBoat>
            <HitPlane>DONTCARE</HitPlane>
          </Explosion>
          <FireType>INSTANT_HIT</FireType>
          <WheelSlot>${base.wheel}</WheelSlot>
          <Group>${base.group}</Group>
          <AmmoInfo ref="${ammo}" />
          <AimingInfo ref="${base.kind === 'pistol' ? 'PISTOL_2H_BASE_STRAFE' : 'RIFLE_LO_BASE_STRAFE'}" />
          <ClipSize value="${Math.max(1, Math.round(w.magazine))}" />
          <AccuracySpread value="${num(w.spread)}" />
          <AccurateModeAccuracyModifier value="0.5" />
          <RunAndGunAccuracyModifier value="2.0" />
          <RecoilShakeAmplitude value="${num(w.recoil)}" />
          <Damage value="${num(w.damage)}" />
          <HitLimbsDamageModifier value="0.5" />
          <NetworkHitLimbsDamageModifier value="0.8" />
          <LightlyArmouredDamageModifier value="0.75" />
          <Force value="${num(w.impactForce)}" />
          <ForceHitPed value="${num(w.impactForce * 1.6)}" />
          <Penetration value="${num(w.penetration)}" />
          <WeaponRange value="${num(w.maxRange)}" />
          <DamageFallOffRangeMin value="${num(w.falloffStart)}" />
          <DamageFallOffRangeMax value="${num(w.falloffEnd)}" />
          <DamageFallOffModifier value="${num(w.falloffLeft)}" />
          <TimeBetweenShots value="${num(1 / Math.max(0.5, w.fireRate), 4)}" />
          <BulletsInBatch value="${base.kind === 'shotgun' ? 8 : 1}" />
          <BatchSpread value="${base.kind === 'shotgun' ? 0.1 : 0}" />
          <ReloadTimeMP value="-1.0" />
          <ReloadTimeSP value="-1.0" />
          <AnimReloadRate value="${num(Math.max(0.1, w.reloadSpeed))}" />
          <HeadShotDamageModifierAI value="${num(w.headshot)}" />
          <HeadShotDamageModifierPlayer value="${num(w.headshot)}" />
          <HumanNameHash>${code}</HumanNameHash>
          <MovementModeConditionalIdle>MMI_2Handed</MovementModeConditionalIdle>
          <StatName>${code.slice(7)}</StatName>
          <WeaponFlags>${flags(base.kind, w.fullAuto)}</WeaponFlags>${attachPointsXml(p)}
        </Item>
      </Infos>
    </Item>
  </Infos>
  <Name>VELLUM_${code}</Name>
</CWeaponInfoBlob>
`
}

/**
 * Default sempre false: o jogo não cria o componente sozinho ao puxar a arma (sem checar se o modelo carregou).
 * Os "instalados" são dados pelo client.lua (giveComponent) só depois de o modelo carregar e a arma aceitar.
 */
function attachPointsXml(p: Project): string {
  const list = attachmentsOf(p)
  if (!list.length) return ''
  const bones = [...new Set(list.map((a) => a.bone))]
  const items = bones.map((bone) => `
            <Item>
              <AttachBone>${xml(bone)}</AttachBone>
              <Components>${list.map((a, i) => ({ a, i })).filter((x) => x.a.bone === bone).map(({ a, i }) => `
                <Item>
                  <Name>${componentName(p.weapon.code, i)}</Name>
                  <Default value="false" />
                </Item>`).join('')}
              </Components>
            </Item>`).join('')
  return `
          <AttachPoints>${items}
          </AttachPoints>`
}

export function componentsMeta(p: Project): string {
  const list = attachmentsOf(p)
  return `<?xml version="1.0" encoding="UTF-8"?>
<CWeaponComponentInfoBlob>
  <Infos>${list.map((a, i) => `
    <Item type="CWeaponComponentInfo">
      <Name>${componentName(p.weapon.code, i)}</Name>
      <Model>${componentModel(p.weapon.code, i)}</Model>
      <LocName>WCT_INVALID</LocName>
      <LocDesc>WCD_INVALID</LocDesc>
      <AttachBone>${xml(a.bone)}</AttachBone>
      <AccuracyModifier type="NULL" />
      <DamageModifier type="NULL" />
      <bShownOnWheel value="false" />
      <CreateObject value="true" />
      <HudDamage value="0" />
      <HudSpeed value="0" />
      <HudCapacity value="0" />
      <HudAccuracy value="0" />
      <HudRange value="0" />
    </Item>`).join('')}
  </Infos>
  <InfoBlobName>VELLUM_${weaponCode(p.weapon.code)}_COMPONENTS</InfoBlobName>
</CWeaponComponentInfoBlob>
`
}

/**
 * Arma e componentes (CWeaponModelInfo). O txdName tem que existir no stream: se o anexo não trouxe .ytd
 * próprio, usa o .ytd da arma (como os packs de referência fazem com um .ytd compartilhado). Objetos 3D de
 * efeito NÃO entram aqui: são props e vão num .ytyp (CBaseArchetypeDef). Prop registrado como arma, criado
 * com CreateObject e preso na arma a cada quadro, é candidato direto ao crash ao puxar a arma.
 */
export function archetypesMeta(p: Project, ytds: ReadonlySet<string> = new Set()): string {
  const m = modelName(p.weapon.code)
  const txd = (model: string) => (ytds.has(model) ? model : ytds.has(m) ? m : model)
  return `<?xml version="1.0" encoding="UTF-8"?>
<CWeaponModelInfo__InitDataList>
  <InitDatas>
    <Item>
      <modelName>${m}</modelName>
      <txdName>${txd(m)}</txdName>
      <ptfxAssetName>NULL</ptfxAssetName>
      <lodDist value="500" />
    </Item>${attachmentsOf(p).map((_, i) => `
    <Item>
      <modelName>${componentModel(p.weapon.code, i)}</modelName>
      <txdName>${txd(componentModel(p.weapon.code, i))}</txdName>
      <ptfxAssetName>NULL</ptfxAssetName>
      <lodDist value="500" />
    </Item>`).join('')}
  </InitDatas>
</CWeaponModelInfo__InitDataList>
`
}

// Animações: a arma nova recebe, em cada conjunto do jogo, as mesmas entradas da arma em que é baseada
// (dados do weaponanimations.meta do GTA V, em vanillaAnims.ts), no modelo dos packs de arma que funcionam
// no FiveM: Default + FirstPerson/Aiming/RNG/Scope + MP_F_Freemode. Só com o Default a 1ª pessoa cai no
// fallback e o jogo pode fechar ao mirar/usar mira em 1ª pessoa. Todas as entradas têm WeaponSwapData
// (sem ele o jogo b3xxx fecha ao puxar a arma).
const SET_FALLBACK: Record<AnimSet, string> = {
  Default: '', FirstPerson: 'Default', FirstPersonAiming: 'Default', FirstPersonRNG: 'Default', FirstPersonScope: 'Default', MP_F_Freemode: 'Gang',
}
/** Entradas da arma de referência num conjunto; Special Carbine usa a Carbine (o jogo base não tem as dela aqui). */
export function vanillaAnim(set: AnimSet, baseHash: string): readonly AnimField[] | null {
  const table = VANILLA_ANIMS[set]
  return table[baseHash] ?? (baseHash === 'WEAPON_SPECIALCARBINE' ? table.WEAPON_CARBINERIFLE ?? null : null)
}

export function animationsMeta(p: Project): string {
  const code = weaponCode(p.weapon.code)
  const base = BASES[p.weapon.basedOn] ?? BASES['Carbine Rifle']!
  const field = ([tag, attr, val]: AnimField) => (attr ? `<${tag} ${attr}="${xml(val)}" />` : `<${tag}>${xml(val)}</${tag}>`)
  const sets = ANIM_SETS.map((set) => {
    const f = vanillaAnim(set, base.hash) ?? (set === 'Default' ? vanillaAnim('Default', 'WEAPON_CARBINERIFLE') : null)
    if (!f) return ''
    const fb = SET_FALLBACK[set]
    return `    <Item key="${set}">
      ${fb ? `<Fallback>${fb}</Fallback>` : '<Fallback />'}
      <WeaponAnimations>
        <Item key="${code}">
${f.map((x) => `          ${field(x)}`).join('\n')}
        </Item>
      </WeaponAnimations>
    </Item>`
  }).filter(Boolean)
  return `<?xml version="1.0" encoding="UTF-8"?>
<CWeaponAnimationsSets>
  <WeaponAnimationsSets>
${sets.join('\n')}
  </WeaponAnimationsSets>
</CWeaponAnimationsSets>
`
}

export function fxmanifest(p: Project, hasPictures: boolean, itypes: readonly string[] = []): string {
  const comps = attachmentsOf(p).length > 0
  return `-- Gerado pelo VELLUM Launcher · ${p.weapon.displayName}
fx_version 'cerulean'
game 'gta5'
lua54 'yes'

author 'VELLUM'
description ${lua(`${p.weapon.displayName} (${weaponCode(p.weapon.code)})`)}
version '1.0.0'

files {
  'meta/weaponarchetypes.meta',${comps ? "\n  'meta/weaponcomponents.meta'," : ''}
  'meta/weaponanimations.meta',
  'meta/weapons.meta',${hasPictures ? "\n  'fx/*.png'," : ''}
}

${comps ? "data_file 'WEAPONCOMPONENTSINFO_FILE' 'meta/weaponcomponents.meta'\n" : ''}data_file 'WEAPON_METADATA_FILE' 'meta/weaponarchetypes.meta'
data_file 'WEAPON_ANIMATIONS_FILE' 'meta/weaponanimations.meta'
data_file 'WEAPONINFO_FILE' 'meta/weapons.meta'
${itypes.map((n) => `data_file 'DLC_ITYP_REQUEST' 'stream/${n}.ytyp'`).join('\n')}
client_script 'client/vellum_fx.lua'
`
}

function anchorLua(a: Anchor, project: Project): string {
  if (a.kind === 'point') return `{ kind = 'offset', at = vec3(${toGta(a.at).join(', ')}) }`
  if (a.kind === 'part') return `{ kind = 'bone', bone = 'gun_root' }`
  void project
  return `{ kind = 'offset', at = vec3(0.0, 0.0, 0.0) }`
}

function rgb(hex: string): string {
  const h = /^#?([0-9a-f]{6})$/i.exec(hex)?.[1] ?? 'ffffff'
  return `{ ${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)} }`
}

export function pictureFile(e: Extract<Effect, { kind: 'pictures' }>): string {
  return `fx_${e.id.replace(/[^a-z0-9]/gi, '')}`
}

/** Script client: desenha os efeitos em toda arma deste tipo perto do jogador (de todos os jogadores). */
export function clientLua(p: Project, fxModels: ReadonlyMap<string, string> = new Map()): string {
  const code = weaponCode(p.weapon.code)
  const animated = new Set(animatedAttachments(p).map((x) => x.a.id))
  const fx = p.effects.map((e) => {
    const base = `id = ${lua(e.id)}, kind = ${lua(e.kind)}, anchor = ${anchorLua(e.anchor, p)}`
    if (e.kind === 'pictures')
      return `  { ${base}, texture = ${lua(pictureFile(e))}, model = ${fxModels.has(e.id) ? `\`${fxModels.get(e.id)}\`` : 'nil'}, modelSpin = ${num(e.modelSpin ?? 90)}, modelAxis = ${lua(e.modelAxis ?? 'y')}, color = ${rgb(e.color)}, movement = ${lua(e.movement)}, count = ${Math.round(e.count)}, size = ${num(e.size)}, distance = ${num(e.distance)}, circleSpeed = ${num(e.circleSpeed)}, spin = ${num(e.spin)}, wobble = ${num(e.wobble)}, flicker = ${num(e.flicker)}, opacity = ${num(e.opacity)}, spread = ${num(e.spread)}, lifetime = ${num(e.lifetime)}, gravity = ${num(e.gravity)} },`
    if (e.kind === 'trail') return `  { ${base}, colors = { ${e.colors.map(rgb).join(', ')} }, length = ${num(e.length)}, width = ${num(e.width, 4)} },`
    return `  { ${base}, colors = { ${e.colors.map(rgb).join(', ')} }, range = ${num(e.range)}, speed = ${num(e.bulletSpeed)}, tail = ${num(e.tail)} },`
  })
  return `-- Gerado pelo VELLUM Launcher. Não precisa editar.
local WEAPON = \`${code}\`
local LABEL = ${lua(p.weapon.displayName)}
local EFFECTS = {
${fx.join('\n')}
}

local COMPONENTS = { ${attachmentsOf(p).map((a, i) => (a.installed && !animated.has(a.id) ? `\`${componentName(p.weapon.code, i)}\`` : '')).filter(Boolean).join(', ')} }

-- Diagnóstico: "setr vellum_fx 0" (ou /vellumfx no F8) desliga anexos automáticos, efeitos e partes animadas
-- desta arma sem tirar o resource. Se o crash some com 0, a causa está no que este script faz; senão, no modelo.
local RES = GetCurrentResourceName()
local ON = GetConvarInt('vellum_fx', 1) ~= 0
RegisterCommand('vellumfx', function() ON = not ON; print(('[%s] efeitos/anexos %s'):format(RES, ON and 'LIGADOS' or 'DESLIGADOS')) end, false)

-- Componente só é dado com o modelo carregado e se a arma aceita o componente (DoesWeaponTakeWeaponComponent).
-- Dar componente com modelo que não carrega, ou que a arma não lista, é o que derruba o cliente logo depois de
-- a arma aparecer na mão. Cada passo vai para o F8/CitizenFX.log: a última linha antes do crash diz o culpado.
local bad = {}
local function giveComponent(ped, c)
  if bad[c] then return end
  if not DoesWeaponTakeWeaponComponent(WEAPON, c) then
    bad[c] = true
    print(('[%s] componente %s não está nos AttachPoints da arma: ignorado'):format(RES, c))
    return
  end
  local model = GetWeaponComponentTypeModel(c)
  if model ~= 0 then
    if not IsModelInCdimage(model) then
      bad[c] = true
      print(('[%s] modelo do componente %s não está no stream: ignorado'):format(RES, c))
      return
    end
    RequestModel(model)
    local limit = GetGameTimer() + 5000
    while not HasModelLoaded(model) do
      if GetGameTimer() > limit then
        bad[c] = true
        print(('[%s] modelo do componente %s não carregou em 5 s: ignorado'):format(RES, c))
        return
      end
      Wait(0)
    end
  end
  print(('[%s] dando componente %s'):format(RES, c))
  GiveWeaponComponentToPed(ped, WEAPON, c)
  if model ~= 0 then SetModelAsNoLongerNeeded(model) end
end

CreateThread(function()
  AddTextEntry('${code}', LABEL)
  -- Anexos que já vêm instalados.
  while #COMPONENTS > 0 do
    local ped = PlayerPedId()
    if ON and HasPedGotWeapon(ped, WEAPON, false) then
      for _, c in ipairs(COMPONENTS) do
        if not HasPedGotWeaponComponent(ped, WEAPON, c) then giveComponent(ped, c) end
      end
    end
    Wait(2000)
  end
end)

-- Texturas das imagens flutuantes (fx/*.png).
local TXD = 'vellum_${code.slice(7).toLowerCase()}'
CreateThread(function()
  local txd = CreateRuntimeTxd(TXD)
  for _, e in ipairs(EFFECTS) do
    if e.kind == 'pictures' then CreateRuntimeTextureFromImage(txd, e.texture, 'fx/' .. e.texture .. '.png') end
  end
end)

local function anchorPos(weapon, a)
  if a.kind == 'bone' then
    local b = GetEntityBoneIndexByName(weapon, a.bone)
    if b ~= -1 then return GetWorldPositionOfEntityBone(weapon, b) end
  end
  local o = a.at or vec3(0.0, 0.0, 0.0)
  return GetOffsetFromEntityInWorldCoords(weapon, o.x, o.y, o.z)
end

local function muzzle(weapon)
  local b = GetEntityBoneIndexByName(weapon, 'gun_muzzle')
  if b ~= -1 then return GetWorldPositionOfEntityBone(weapon, b) end
  return GetOffsetFromEntityInWorldCoords(weapon, 0.5, 0.0, 0.0)
end

local function sprite(e, pos, size, alpha, rot)
  local c = e.color
  DrawMarker(9, pos.x, pos.y, pos.z, 0.0, 0.0, 0.0, 90.0, rot, 0.0, size, size, size, c[1], c[2], c[3], math.floor(255 * alpha), false, true, 2, false, TXD, e.texture, false)
end

local state = {} -- por ped: partículas, traçantes e rastro
local TRAIL_MAX = 40
local PARTICLE_MAX = 200

-- Objetos 3D dos efeitos: apagados quando o ped some, larga a arma ou o resource para.
-- Objeto vivo com o modelo de um resource parado/reiniciado derruba o jogo.
local function clearState(ped)
  local st = state[ped]
  if st and st.objects then
    for _, list in pairs(st.objects) do
      for _, obj in ipairs(list) do if DoesEntityExist(obj) then DeleteEntity(obj) end end
    end
  end
  state[ped] = nil
end

local function tick(ped, weapon, dt, t)
  local s = state[ped] or { particles = {}, tracers = {}, trail = {} }
  state[ped] = s
  local shooting = IsPedShooting(ped)
  local fwd = GetEntityForwardVector(weapon)
  local right = GetOffsetFromEntityInWorldCoords(weapon, 1.0, 0.0, 0.0) - GetEntityCoords(weapon)
  for _, e in ipairs(EFFECTS) do
    local origin = anchorPos(weapon, e.anchor)
    if e.kind == 'pictures' and e.movement == 'circle' and e.model then
      s.objects = s.objects or {}
      local list = s.objects[e.id]
      if not list and IsModelValid(e.model) then
        list = {}
        RequestModel(e.model)
        local timeout = GetGameTimer() + 3000
        while not HasModelLoaded(e.model) and GetGameTimer() < timeout do Wait(0) end
        if HasModelLoaded(e.model) then
          for i = 1, e.count do
            local obj = CreateObject(e.model, origin, false, false, false)
            SetEntityCollision(obj, false, false)
            list[i] = obj
          end
          SetModelAsNoLongerNeeded(e.model)
        end
        s.objects[e.id] = list
      end
      for i, obj in ipairs(list or {}) do
        local ang = math.rad(e.circleSpeed * t) + (i - 1) / e.count * math.pi * 2
        local pos = origin + vec3(0.0, 0.0, math.cos(ang) * e.distance) + fwd * (math.sin(ang) * e.distance)
        SetEntityCoordsNoOffset(obj, pos.x, pos.y, pos.z, false, false, false)
        local a = (e.modelSpin * t + i * 40) % 360.0
        if e.modelAxis == 'x' then SetEntityRotation(obj, a, 0.0, 0.0, 2, false)
        elseif e.modelAxis == 'z' then SetEntityRotation(obj, 0.0, a, 0.0, 2, false)
        else SetEntityRotation(obj, 0.0, 0.0, a, 2, false) end
      end
    elseif e.kind == 'pictures' and e.movement == 'circle' then
      for i = 0, e.count - 1 do
        local ang = math.rad(e.circleSpeed * t) + i / e.count * math.pi * 2
        local r = e.distance + math.sin(t * 2.3 + i) * e.wobble * e.distance * 0.3
        local pos = origin + vec3(0.0, 0.0, math.cos(ang) * r) + fwd * (math.sin(ang) * r)
        local a = e.opacity * (1.0 - e.flicker * math.random())
        sprite(e, pos, e.size, a, e.spin * t + i * 40)
      end
    elseif e.kind == 'pictures' and shooting then
      for _ = 1, math.min(e.count, PARTICLE_MAX - #s.particles) do
        local v = right * (e.spread * 2) + vec3(math.random() - 0.5, math.random() - 0.5, math.random() - 0.5) * e.spread
        s.particles[#s.particles + 1] = { e = e, pos = origin, vel = v, age = 0.0 }
      end
    elseif e.kind == 'tracers' and shooting then
      local c = e.colors[math.random(1, #e.colors)]
      s.tracers[#s.tracers + 1] = { e = e, from = muzzle(weapon), dir = right, dist = 0.0, color = c }
    elseif e.kind == 'trail' then
      local list = s.trail[e.id] or {}
      -- Ponto novo no máximo a cada 1/30 s e no máximo TRAIL_MAX pontos: sem isso, em FPS alto o rastro vira
      -- centenas de DrawPoly por quadro (4 por trecho, por jogador) e estoura o desenho do jogo.
      local lastPoint = list[#list]
      if not lastPoint or t - lastPoint.t >= 1.0 / 30.0 then list[#list + 1] = { p = origin, t = t } end
      while #list > 0 and (t - list[1].t > e.length or #list > TRAIL_MAX) do table.remove(list, 1) end
      -- Fita com a grossura escolhida (dois triângulos por trecho, visível dos dois lados).
      local cam = GetFinalRenderedCamCoord()
      for i = 2, #list do
        local a, b = list[i - 1].p, list[i].p
        local dir = b - a
        local view = a - cam
        local side = vec3(dir.y * view.z - dir.z * view.y, dir.z * view.x - dir.x * view.z, dir.x * view.y - dir.y * view.x)
        local len = #side
        if len > 0.0001 then
          side = side / len * (e.width * 0.5 * (0.25 + 0.75 * i / #list))
          local c = (i / #list > 0.5) and e.colors[1] or (e.colors[2] or e.colors[1])
          local al = math.floor(255 * i / #list)
          local p1, p2, p3, p4 = a + side, a - side, b + side, b - side
          DrawPoly(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z, c[1], c[2], c[3], al)
          DrawPoly(p2.x, p2.y, p2.z, p4.x, p4.y, p4.z, p3.x, p3.y, p3.z, c[1], c[2], c[3], al)
          DrawPoly(p3.x, p3.y, p3.z, p2.x, p2.y, p2.z, p1.x, p1.y, p1.z, c[1], c[2], c[3], al)
          DrawPoly(p3.x, p3.y, p3.z, p4.x, p4.y, p4.z, p2.x, p2.y, p2.z, c[1], c[2], c[3], al)
        end
      end
      s.trail[e.id] = list
    end
  end
  for i = #s.particles, 1, -1 do
    local p = s.particles[i]
    p.age = p.age + dt
    if p.age >= p.e.lifetime then
      table.remove(s.particles, i)
    else
      p.vel = p.vel - vec3(0.0, 0.0, p.e.gravity * dt)
      p.pos = p.pos + p.vel * dt
      local fade = p.age > p.e.lifetime * 0.7 and 1.0 - (p.age - p.e.lifetime * 0.7) / (p.e.lifetime * 0.3) or 1.0
      sprite(p.e, p.pos, p.e.size, p.e.opacity * fade, p.e.spin * p.age)
    end
  end
  for i = #s.tracers, 1, -1 do
    local tr = s.tracers[i]
    tr.dist = tr.dist + tr.e.speed * dt
    if tr.dist >= tr.e.range then
      table.remove(s.tracers, i)
    else
      local head = tr.from + tr.dir * tr.dist
      local tail = tr.from + tr.dir * math.max(0.0, tr.dist - tr.e.tail)
      DrawLine(tail.x, tail.y, tail.z, head.x, head.y, head.z, tr.color[1], tr.color[2], tr.color[3], 230)
    end
  end
end

CreateThread(function()
  if #EFFECTS == 0 then return end
  local last = GetGameTimer()
  while true do
    local now = GetGameTimer()
    local dt = (now - last) / 1000.0
    last = now
    local t = now / 1000.0
    local me = PlayerPedId()
    local myPos = GetEntityCoords(me)
    local any = false
    local active = {}
    for _, player in ipairs(GetActivePlayers()) do
      local ped = GetPlayerPed(player)
      local weapon = (ON and DoesEntityExist(ped) and GetSelectedPedWeapon(ped) == WEAPON and #(GetEntityCoords(ped) - myPos) < 60.0) and GetCurrentPedWeaponEntityIndex(ped) or 0
      if weapon ~= 0 and DoesEntityExist(weapon) then
        any = true
        active[ped] = true
        tick(ped, weapon, dt, t)
      end
    end
    -- Ped que largou a arma, saiu de perto ou saiu do servidor (não aparece mais na lista).
    for ped in pairs(state) do if not active[ped] then clearState(ped) end end
    Wait(any and 0 or 500)
  end
end)

AddEventHandler('onResourceStop', function(name)
  if name ~= GetCurrentResourceName() then return end
  for ped in pairs(state) do clearState(ped) end
end)
${timelineLua(p)}`
}

/** Timeline: cada anexo animado vira um objeto preso ao osso da arma, reposicionado a cada quadro. */
export function timelineLua(p: Project): string {
  const list = animatedAttachments(p)
  const tl = p.timeline
  if (!tl || list.length === 0) return ''
  const tracks = list.map(({ a, i, keys }) => {
    const ks = keys.map((k) => {
      const [px, py, pz] = toGta([a.at[0] + k.pos[0], a.at[1] + k.pos[1], a.at[2] + k.pos[2]])
      const [rx, ry, rz] = toGta(k.rot)
      return `{ f = ${Math.round(k.frame)}, p = vec3(${px}, ${py}, ${pz}), r = vec3(${rx}, ${ry}, ${rz}), ease = ${k.ease === 'ease' ? 'true' : 'false'} }`
    })
    return `  { model = \`${componentModel(p.weapon.code, i)}\`, bone = ${lua(a.bone)}, keys = {\n    ${ks.join(',\n    ')},\n  } },`
  })
  return `
-- Timeline (keyframes do Gun Animator). Escala não existe para objeto preso no GTA: só posição e rotação.
local TIMELINE = { fps = ${Math.max(1, Math.round(tl.fps))}, frames = ${Math.max(1, Math.round(tl.frames))}, loop = ${tl.loop ? 'true' : 'false'} }
local TRACKS = {
${tracks.join('\n')}
}

local function sample(keys, f)
  local first, last = keys[1], keys[#keys]
  if f <= first.f then return first.p, first.r end
  if f >= last.f then return last.p, last.r end
  for i = 1, #keys - 1 do
    local a, b = keys[i], keys[i + 1]
    if f <= b.f then
      local t = (f - a.f) / (b.f - a.f)
      if a.ease then t = t * t * (3.0 - 2.0 * t) end
      return a.p + (b.p - a.p) * t, a.r + (b.r - a.r) * t
    end
  end
  return last.p, last.r
end

local props = {} -- por ped: objetos dos anexos

local function clearProps(ped)
  for _, obj in pairs(props[ped] or {}) do
    if DoesEntityExist(obj) then DeleteEntity(obj) end
  end
  props[ped] = nil
end

local function spawnProps(ped, weapon)
  local list = {}
  for i, tr in ipairs(TRACKS) do
    if IsModelValid(tr.model) then
      RequestModel(tr.model)
      local timeout = GetGameTimer() + 3000
      while not HasModelLoaded(tr.model) and GetGameTimer() < timeout do Wait(0) end
      if HasModelLoaded(tr.model) then
        local obj = CreateObject(tr.model, GetEntityCoords(weapon), false, false, false)
        SetEntityCollision(obj, false, false)
        list[i] = obj
        SetModelAsNoLongerNeeded(tr.model)
      end
    end
  end
  props[ped] = list
end

CreateThread(function()
  local start = GetGameTimer()
  while true do
    local me = PlayerPedId()
    local myPos = GetEntityCoords(me)
    local any = false
    local elapsed = (GetGameTimer() - start) / 1000.0
    local f = elapsed * TIMELINE.fps
    if TIMELINE.loop then f = f % TIMELINE.frames elseif f > TIMELINE.frames then f = TIMELINE.frames end
    local active = {}
    for _, player in ipairs(GetActivePlayers()) do
      local ped = GetPlayerPed(player)
      local weapon = (ON and DoesEntityExist(ped) and GetSelectedPedWeapon(ped) == WEAPON) and GetCurrentPedWeaponEntityIndex(ped) or 0
      if weapon ~= 0 and DoesEntityExist(weapon) and #(GetEntityCoords(ped) - myPos) < 60.0 then
        any = true
        active[ped] = true
        if not props[ped] then spawnProps(ped, weapon) end
        for i, tr in ipairs(TRACKS) do
          local obj = props[ped][i]
          if obj and DoesEntityExist(obj) then
            local pos, rot = sample(tr.keys, f)
            -- Sem AttachEntityToEntity na arma: o jogo apaga e recria o objeto da arma (troca, 1ª pessoa, recarga)
            -- e um filho preso a ele fica pendurado. Posição no mundo a cada quadro, a partir do osso da arma.
            local bone = GetEntityBoneIndexByName(weapon, tr.bone)
            local base = bone ~= -1 and GetWorldPositionOfEntityBone(weapon, bone) or GetEntityCoords(weapon)
            local fwd, right, up = GetEntityMatrix(weapon)
            local w = base + right * pos.x + fwd * pos.y + up * pos.z
            local wr = GetEntityRotation(weapon, 2)
            SetEntityCoordsNoOffset(obj, w.x, w.y, w.z, false, false, false)
            SetEntityRotation(obj, wr.x + rot.x, wr.y + rot.y, wr.z + rot.z, 2, false)
          end
        end
      end
    end
    -- Ped que largou a arma, saiu de perto ou saiu do servidor.
    for ped in pairs(props) do if not active[ped] then clearProps(ped) end end
    Wait(any and 0 or 500)
  end
end)

AddEventHandler('onResourceStop', function(name)
  if name ~= GetCurrentResourceName() then return end
  for ped in pairs(props) do clearProps(ped) end
end)
`
}

export function readme(p: Project, streams: StreamFile[]): string {
  const code = weaponCode(p.weapon.code)
  const res = resourceName(p.weapon.code)
  const m = modelName(p.weapon.code)
  const missing = !streams.some((s) => s.name.endsWith('.ydr')) || !streams.some((s) => s.name.endsWith('.ytd'))
  return `VELLUM · ${p.weapon.displayName} (${code})
=====================================================

INSTALAR
1. Coloque a pasta "${res}" em resources/ do servidor.
2. No server.cfg: ensure ${res}
3. Entregue a arma pelo inventário (abaixo) ou por script: GiveWeaponToPed(PlayerPedId(), \`${code}\`, 250, false, true)

ARQUIVOS DO MODELO (stream/)
- ${m}.ydr  (modelo)      ${streams.some((s) => s.name === `${m}.ydr`) ? 'OK' : 'FALTANDO'}
- ${m}.ytd  (texturas)    ${streams.some((s) => s.name === `${m}.ytd`) ? 'OK' : 'FALTANDO'}
- ${m}_hi.ydr (opcional)  ${streams.some((s) => s.name === `${m}_hi.ydr`) ? 'OK' : '-'}
${missing ? '\nATENÇÃO: sem o .ydr e o .ytd a arma funciona, mas fica invisível. Exporte do Blender com o Sollumz e exporte de novo pelo VELLUM.\n' : ''}
OX_INVENTORY (ox_inventory/data/weapons.lua, dentro de Weapons = { ... })
['${code}'] = {
    label = '${p.weapon.displayName.replace(/'/g, "\\'")}',
    weight = 3000,
    durability = 0.05,
    ammoname = '${p.weapon.ammo === 'Pistol' ? 'ammo-9' : p.weapon.ammo === 'Shotgun' ? 'ammo-shotgun' : p.weapon.ammo === 'Sniper' ? 'ammo-sniper' : 'ammo-rifle'}',
},

QB-CORE (qb-core/shared/weapons.lua)
[\`${code.toLowerCase()}\`] = { name = '${code.toLowerCase()}', label = '${p.weapon.displayName.replace(/'/g, "\\'")}', weapontype = '${p.weapon.basedOn}', ammotype = '${AMMO_BY_CHOICE[p.weapon.ammo] ?? 'AMMO_RIFLE'}', damagereason = 'Shot' },
(e em qb-core/shared/items.lua adicione o item '${code.toLowerCase()}' como type = 'weapon')

ANEXOS
${attachmentsOf(p).map((a, i) => `- ${a.name}: ${componentName(p.weapon.code, i)} (osso ${a.bone})${a.installed ? ' · já vem instalado' : ''}`).join('\n') || '- nenhum'}

TEXTURAS
Se você editou texturas no Texture & Shader Lab, elas estão em texturas/. Importe no .ytd (Sollumz ou OpenIV) com o mesmo nome do material.

EFEITOS
O script client/vellum_fx.lua desenha os efeitos (imagens, rastro, traçantes) para todos os jogadores perto.
Animação de peças e brilho vêm do próprio modelo (.ydr) nesta versão.
`
}

/** Todos os arquivos do resource. pictures = PNGs já gerados (nome sem extensão → bytes). */
/** .ytd que vão para o stream (nome sem extensão): define o txdName válido de cada modelo. */
function streamedYtds(p: Project, streams: StreamFile[], attachmentStreams: Map<string, StreamFile[]>): Set<string> {
  const out = new Set(streams.filter((s) => /\.ytd$/i.test(s.name)).map((s) => s.name.replace(/\.ytd$/i, '').toLowerCase()))
  attachmentsOf(p).forEach((a, i) => { if ((attachmentStreams.get(a.id) ?? []).some((f) => /\.ytd$/i.test(f.name))) out.add(componentModel(p.weapon.code, i)) })
  return out
}

/**
 * fxYtyp: .ytyp de cada objeto 3D de efeito (modelo → bytes), gerado pelo sidecar. Sem ele o objeto não é
 * registrado (o script ignora o efeito) em vez de virar um modelo de arma solto.
 */
export function buildResource(p: Project, streams: StreamFile[], pictures: Map<string, Uint8Array>, attachmentStreams: Map<string, StreamFile[]> = new Map(), textures: Map<string, Uint8Array> = new Map(), effectYdr: ReadonlyMap<string, Uint8Array> = new Map(), fxYtyp: ReadonlyMap<string, Uint8Array> = new Map()): ResourceFile[] {
  const root = resourceName(p.weapon.code)
  const fx = effectModelsOf(p, effectYdr).filter((x) => fxYtyp.has(x.model))
  const fxNames = new Map(fx.map((x) => [x.e.id, x.model]))
  const ytds = streamedYtds(p, streams, attachmentStreams)
  const files: ResourceFile[] = [
    { path: `${root}/fxmanifest.lua`, data: fxmanifest(p, pictures.size > 0, fx.map((x) => x.model)) },
    { path: `${root}/meta/weapons.meta`, data: weaponsMeta(p) },
    { path: `${root}/meta/weaponarchetypes.meta`, data: archetypesMeta(p, ytds) },
    { path: `${root}/meta/weaponanimations.meta`, data: animationsMeta(p) },
    { path: `${root}/client/vellum_fx.lua`, data: clientLua(p, fxNames) },
    { path: `${root}/LEIA-ME.txt`, data: readme(p, streams) },
    { path: `${root}/projeto.vellum`, data: JSON.stringify(p, null, 2) },
  ]
  for (const [name, data] of pictures) files.push({ path: `${root}/fx/${name}.png`, data })
  for (const s of streams) files.push({ path: `${root}/stream/${s.name}`, data: s.data })
  if (attachmentsOf(p).length) files.push({ path: `${root}/meta/weaponcomponents.meta`, data: componentsMeta(p) })
  attachmentsOf(p).forEach((a, i) => {
    const m = componentModel(p.weapon.code, i)
    for (const f of attachmentStreams.get(a.id) ?? []) {
      const ext = f.name.toLowerCase().endsWith('.ytd') ? 'ytd' : 'ydr'
      files.push({ path: `${root}/stream/${m}.${ext}`, data: f.data })
    }
  })
  for (const x of fx) {
    files.push({ path: `${root}/stream/${x.model}.ydr`, data: effectYdr.get(x.e.id)! })
    files.push({ path: `${root}/stream/${x.model}.ytyp`, data: fxYtyp.get(x.model)! })
  }
  for (const [name, data] of textures) files.push({ path: `${root}/texturas/${name}.png`, data })
  return files
}

/** Renomeia os arquivos do Sollumz para o nome do modelo da arma. */
export function streamName(fileName: string, code: string): string | null {
  const m = modelName(code)
  const lower = fileName.toLowerCase()
  if (lower.endsWith('_hi.ydr')) return `${m}_hi.ydr`
  if (lower.endsWith('.ydr')) return `${m}.ydr`
  if (lower.endsWith('.ytd')) return `${m}.ytd`
  return null
}
