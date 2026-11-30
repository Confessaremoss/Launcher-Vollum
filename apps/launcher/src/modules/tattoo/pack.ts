// Pacote de tatuagens para FiveM: um .ytd (DXT5 com alfa) por overlay, PedDecorationCollection (com o
// nameHash da coleção), shop_tattoo.meta (TATTOO_SHOP_DLC_FILE), nomes (AddTextEntry), fxmanifest e configs.

export type Zone = 'ZONE_TORSO' | 'ZONE_HEAD' | 'ZONE_LEFT_ARM' | 'ZONE_RIGHT_ARM' | 'ZONE_LEFT_LEG' | 'ZONE_RIGHT_LEG'
export const ZONES: Array<[Zone, string]> = [
  ['ZONE_TORSO', 'Torso'], ['ZONE_HEAD', 'Cabeça'], ['ZONE_LEFT_ARM', 'Braço esquerdo'],
  ['ZONE_RIGHT_ARM', 'Braço direito'], ['ZONE_LEFT_LEG', 'Perna esquerda'], ['ZONE_RIGHT_LEG', 'Perna direita'],
]
export type Gender = 'male' | 'female'

export type TattooEntry = {
  name: string // nome do overlay (também nome do .ytd e da textura)
  label: string
  zone: Zone
  gender: Gender
  uv: { x: number; y: number }
  scale: { x: number; y: number }
  rotation: number
  price: number
}

/** Hash joaat do GTA (Jenkins one-at-a-time, minúsculas). */
export function joaat(s: string): number {
  let h = 0
  for (const ch of s.toLowerCase()) {
    h = (h + ch.charCodeAt(0)) >>> 0
    h = (h + (h << 10)) >>> 0
    h = (h ^ (h >>> 6)) >>> 0
  }
  h = (h + (h << 3)) >>> 0
  h = (h ^ (h >>> 11)) >>> 0
  h = (h + (h << 15)) >>> 0
  return h
}

export const collectionOf = (resource: string) => `${resource}_overlays`
export const validResource = (r: string) => /^[a-z][a-z0-9_]{1,40}$/.test(r)
export const overlayName = (resource: string, i: number, g: Gender) => `${resource}_tat_${String(i).padStart(3, '0')}_${g === 'male' ? 'm' : 'f'}`

const f = (n: number) => n.toFixed(6)

export function overlaysXml(list: TattooEntry[], collection: string): string {
  const items = list.map((t) => `    <Item>
      <uvPos x="${f(t.uv.x)}" y="${f(t.uv.y)}" />
      <scale x="${f(t.scale.x)}" y="${f(t.scale.y)}" />
      <rotation value="${f(t.rotation)}" />
      <nameHash>${t.name}</nameHash>
      <txdHash>${t.name}</txdHash>
      <txtHash>${t.name}</txtHash>
      <zone>${t.zone}</zone>
      <type>TYPE_TATTOO</type>
      <faction>FM</faction>
      <garment>All</garment>
      <gender>${t.gender === 'male' ? 'GENDER_MALE' : 'GENDER_FEMALE'}</gender>
      <award />
      <awardLevel />
      <usesTintColor value="false" />
    </Item>`).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<PedDecorationCollection>
  <bRequiredForSync value="true" />
  <medalLocations />
  <medalScale x="0.500000" y="0.500000" />
  <presets>
${items}
  </presets>
  <nameHash>${collection}</nameHash>
</PedDecorationCollection>
`
}

/** Zona do shop (PDZ_*), lado (eFacing) e grupo de troca (updateGroup, lista do jogo) por zona. */
const SHOP_ZONE: Record<Zone, { pdz: string; facing: string; group: string }> = {
  ZONE_TORSO: { pdz: 'PDZ_TORSO', facing: 'TATTOO_CHEST', group: 'CHEST_FULL' },
  ZONE_HEAD: { pdz: 'PDZ_HEAD', facing: 'TATTOO_FRONT', group: 'FACE' },
  ZONE_LEFT_ARM: { pdz: 'PDZ_LEFT_ARM', facing: 'TATTOO_LEFT', group: 'ARM_LEFT_FULL_SLEEVE' },
  ZONE_RIGHT_ARM: { pdz: 'PDZ_RIGHT_ARM', facing: 'TATTOO_RIGHT', group: 'ARM_RIGHT_FULL_SLEEVE' },
  ZONE_LEFT_LEG: { pdz: 'PDZ_LEFT_LEG', facing: 'TATTOO_LEFT', group: 'LEG_LEFT_FULL_SLEEVE' },
  ZONE_RIGHT_LEG: { pdz: 'PDZ_RIGHT_LEG', facing: 'TATTOO_RIGHT', group: 'LEG_RIGHT_FULL_SLEEVE' },
}
/** Torso nas costas: lado e grupo das costas. */
export type TattooShopEntry = TattooEntry & { back?: boolean }

/** shop_tattoo.meta: é o que lojas e menus que leem os dados de tatuagem do jogo listam (um item por gênero). */
export function shopTattooMeta(list: TattooShopEntry[], collection: string): string {
  const items = list.map((t, i) => {
    const z = SHOP_ZONE[t.zone]
    const back = t.zone === 'ZONE_TORSO' && t.back
    return `    <Item>
      <id value="${i}" />
      <cost value="${Math.max(0, Math.round(t.price))}" />
      <textLabel>${t.name}</textLabel>
      <collection>${collection}</collection>
      <preset>${t.name}</preset>
      <zone>${z.pdz}</zone>
      <eFacing>${back ? 'TATTOO_BACK' : z.facing}</eFacing>
      <updateGroup>${back ? 'BACK_FULL' : z.group}</updateGroup>
      <eFaction>${t.gender === 'male' ? 'TATTOO_MP_FM' : 'TATTOO_MP_FM_F'}</eFaction>
      <lockHash />
    </Item>`
  }).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<TattooShopItemArray>
  <TattooShopItems>
${items}
  </TattooShopItems>
</TattooShopItemArray>
`
}

/** Nome de cada tatuagem no jogo (o textLabel do shop_tattoo.meta). */
export function labelsLua(list: TattooEntry[]): string {
  return `-- Gerado pelo VELLUM: nome das tatuagens nos menus que usam o textLabel do jogo.
${list.map((t) => `AddTextEntry(${lua(t.name)}, ${lua(t.label)})`).join('\n')}
`
}

export function fxmanifest(resource: string): string {
  return `-- Gerado pelo VELLUM (tatuagens)
fx_version 'cerulean'
game 'gta5'

files {
  '${collectionOf(resource)}.xml',
  'shop_tattoo.meta',
}

data_file 'PED_OVERLAY_FILE' '${collectionOf(resource)}.xml'
data_file 'TATTOO_SHOP_DLC_FILE' 'shop_tattoo.meta'

client_script 'labels.lua'
`
}

/** Textura do corpo onde a zona é desenhada: cabeça → head, torso e braços → uppr, pernas → lowr. */
export const ZONE_PART: Record<Zone, 'head' | 'uppr' | 'lowr'> = {
  ZONE_HEAD: 'head', ZONE_TORSO: 'uppr', ZONE_LEFT_ARM: 'uppr', ZONE_RIGHT_ARM: 'uppr', ZONE_LEFT_LEG: 'lowr', ZONE_RIGHT_LEG: 'lowr',
}

/** Confere zona × parte do corpo clicada. A tatuagem com UV de outra parte não aparece no jogo. */
export function zoneProblem(zone: Zone, part: string | null): string | null {
  if (!part) return 'não deu para saber em que parte do corpo ela está; clique de novo no corpo'
  if (part === 'feet') return 'está no pé, e o GTA não tem zona de tatuagem para os pés'
  if (part !== ZONE_PART[zone]) return `está na parte "${part}" do corpo, mas a zona ${zone} desenha na parte "${ZONE_PART[zone]}"; mude a zona ou o lugar`
  return null
}

const lua = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`

/** Uma tabela por zona com masculino/feminino; formato comum de lojas de tatuagem. */
function byZone(list: TattooEntry[], row: (t: TattooEntry) => string): string {
  return ZONES.map(([z]) => {
    const items = list.filter((t) => t.zone === z)
    return items.length ? `  ${z} = {\n${items.map((t) => `    ${row(t)},`).join('\n')}\n  },` : ''
  }).filter(Boolean).join('\n')
}

export function configs(resource: string, list: TattooEntry[]): Array<{ path: string; text: string }> {
  const col = collectionOf(resource)
  const head = (what: string) => `-- Gerado pelo VELLUM para ${what}.\n-- Collection: ${col} (registrada pelo resource ${resource}). Confira o formato na versão do seu script.\n`
  const hashMF = (t: TattooEntry) => `hashMale = ${lua(t.gender === 'male' ? t.name : '')}, hashFemale = ${lua(t.gender === 'female' ? t.name : '')}`
  return [
    { path: 'config_qb.lua', text: `${head('qb-tattoos')}Config = Config or {}\nConfig.TattooList = Config.TattooList or {}\nConfig.TattooList[${lua(col)}] = {\n${byZone(list, (t) => `{ name = ${lua(t.name)}, label = ${lua(t.label)}, zone = ${lua(t.zone)}, collection = ${lua(col)}, ${hashMF(t)}, price = ${t.price} }`)}\n}\n` },
    { path: 'config_esx.lua', text: `${head('esx_tattooshop')}Config = Config or {}\nConfig.TattooList = Config.TattooList or {}\nConfig.TattooList[${lua(col)}] = {\n${list.map((t) => `  { nameHash = ${lua(t.name)}, collection = ${lua(col)}, zone = ${lua(t.zone)}, label = ${lua(t.label)}, price = ${t.price} },`).join('\n')}\n}\n` },
    { path: 'config_rcore.lua', text: `${head('rcore_tattoos')}Config = Config or {}\nConfig.CustomTattoos = Config.CustomTattoos or {}\n${list.map((t) => `table.insert(Config.CustomTattoos, { collection = ${lua(col)}, overlay = ${lua(t.name)}, zone = ${lua(t.zone)}, gender = ${lua(t.gender)}, label = ${lua(t.label)}, price = ${t.price} })`).join('\n')}\n` },
    { path: 'config_illenium.lua', text: `${head('illenium-appearance / fivem-appearance')}Config = Config or {}\nConfig.Tattoos = Config.Tattoos or {}\nlocal tattoos = {\n${byZone(list, (t) => `{ name = ${lua(t.name)}, label = ${lua(t.label)}, ${hashMF(t)}, zone = ${lua(t.zone)}, collection = ${lua(col)} }`)}\n}\nfor zone, items in pairs(tattoos) do\n  Config.Tattoos[zone] = Config.Tattoos[zone] or {}\n  for _, item in ipairs(items) do table.insert(Config.Tattoos[zone], item) end\nend\n` },
    { path: 'config_addon.lua', text: `${head('qualquer framework (standalone)')}-- Exemplo: AddPedDecorationFromHashes(PlayerPedId(), GetHashKey(collection), GetHashKey(overlay))\nVellumTattoos = {\n  collection = ${lua(col)},\n  list = {\n${list.map((t) => `    { overlay = ${lua(t.name)}, label = ${lua(t.label)}, zone = ${lua(t.zone)}, gender = ${lua(t.gender)} },`).join('\n')}\n  },\n}\n\nfunction VellumTattoos.apply(ped, overlay)\n  AddPedDecorationFromHashes(ped, GetHashKey(VellumTattoos.collection), GetHashKey(overlay))\nend\n` },
    { path: 'config_tattoos.lua', text: `${head('referência completa (hashes joaat)')}return {\n  collection = ${lua(col)},\n  collectionHash = ${joaat(col)},\n  tattoos = {\n${list.map((t) => `    { overlay = ${lua(t.name)}, hash = ${joaat(t.name)}, label = ${lua(t.label)}, zone = ${lua(t.zone)}, gender = ${lua(t.gender)}, price = ${t.price} },`).join('\n')}\n  },\n}\n` },
  ]
}
