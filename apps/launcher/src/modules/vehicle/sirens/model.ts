// Sirene / Lightbar: modelo de dados, padrões de flash, geração do carcols.meta (<Sirens>),
// vínculo no carvariations.meta (<sirenSettings>) e som no vehicles.meta (<audioNameHash>).
// Puro (sem Tauri): testado em test/sirens.test.ts.

/** O jogo base usa siren1…siren20 (sem mod de limite). */
export const MAX_SIRENS = 20
/** IDs de sirenSettings: o jogo base só distingue 1–254 (0 e 255 reservados); o carro usa o ID do carvariations. */
export const ID_MIN = 1
export const ID_MAX = 254
/** IDs baixos são os das viaturas originais do GTA V e dos packs mais comuns: evitamos por padrão. */
export const SAFE_ID_MIN = 100

export type Pattern = 'fixo' | 'strobe' | 'alternado' | 'duplo' | 'triplo' | 'pulso' | 'rotativo' | 'quadruplo' | 'juntas' | 'varredura'
export type Group = 'A' | 'B'

export const PATTERNS: Array<[Pattern, string]> = [
  ['strobe', 'Strobe (pisca rápido)'], ['alternado', 'Alternado (wig-wag)'], ['duplo', 'Duplo flash'],
  ['triplo', 'Triplo flash'], ['pulso', 'Pulso lento'], ['rotativo', 'Rotativo (giroflex)'], ['fixo', 'Fixo (sempre aceso)'],
  ['quadruplo', 'Quádruplo flash'], ['juntas', 'Todas juntas (A e B na mesma fase)'], ['varredura', 'Varredura (passa de luz em luz)'],
]

/** Sequência de 32 passos (1 = aceso), lida do bit mais alto para o mais baixo. Grupo B = defasado. */
const SEQ: Record<Pattern, [number, number]> = {
  fixo: [0xffffffff, 0xffffffff],
  strobe: [0xaaaaaaaa, 0x55555555],
  alternado: [0xffff0000, 0x0000ffff],
  duplo: [0xa000a000, 0x00a000a0],
  triplo: [0xa8000000, 0x0000a800],
  pulso: [0xf0f0f0f0, 0x0f0f0f0f],
  rotativo: [0xffffffff, 0xffffffff],
  quadruplo: [0xaa00aa00, 0x00aa00aa],
  juntas: [0xcccccccc, 0xcccccccc],
  varredura: [0xf0000000, 0xf0000000],
}
/** Varredura: a mesma janela acesa, defasada 2 passos por slot (siren1, siren2…). Ignora o grupo. */
const rotr = (v: number, n: number) => ((v >>> n) | (v << (32 - n))) >>> 0
export const sequencer = (p: Pattern, g: Group, slot = 1) =>
  p === 'varredura' ? rotr(SEQ.varredura[0], ((slot - 1) * 2) % 32 || 32) : (SEQ[p][g === 'A' ? 0 : 1] >>> 0)

export const COLORS: Array<[string, string]> = [
  ['#ff0000', 'Vermelho'], ['#0033ff', 'Azul'], ['#ffffff', 'Branco'], ['#ffa000', 'Âmbar'], ['#00ff40', 'Verde'], ['#a020ff', 'Roxo'],
]

/** Combinações do vídeo de referência: 1ª cor no grupo A, 2ª no grupo B (todas as sirenes ligadas). */
export const COLOR_PAIRS: Array<[string, string, string]> = [
  ['#ff0000', '#0033ff', 'Vermelho e azul'], ['#ff0000', '#ff0000', 'Vermelho'], ['#0033ff', '#0033ff', 'Azul'],
  ['#ffa000', '#ffa000', 'Âmbar'], ['#ff0000', '#ffffff', 'Vermelho e branco'], ['#0033ff', '#ffffff', 'Azul e branco'],
  ['#ffa000', '#ffffff', 'Âmbar e branco'], ['#00ff40', '#00ff40', 'Verde'], ['#ffffff', '#ffffff', 'Branco'],
]
export const isHexColor = (c: string) => /^#[0-9a-f]{6}$/i.test(c)

/** Bancos de sirene do jogo base (vehicles.meta › audioNameHash). '' = não mexer no som. */
export const AUDIO: Array<[string, string]> = [
  ['', 'Manter o do vehicles.meta'], ['POLICE', 'Polícia (POLICE)'], ['POLICE2', 'Polícia 2 (POLICE2)'], ['POLICE3', 'Polícia 3 (POLICE3)'],
  ['SHERIFF', 'Xerife (SHERIFF)'], ['SHERIFF2', 'Xerife 2 (SHERIFF2)'], ['FBI', 'FBI'], ['FBI2', 'FBI 2'], ['POLICET', 'Polícia van (POLICET)'],
  ['AMBULANCE', 'Ambulância (AMBULANCE)'], ['FIRETRUK', 'Bombeiros (FIRETRUK)'], ['PRANGER', 'Guarda florestal (PRANGER)'],
]

export type Siren = {
  /** 1…20 = osso sirenN do .yft. */
  slot: number
  enabled: boolean
  color: string
  /** Intensidade da luz (0.1–10). */
  intensity: number
  pattern: Pattern
  group: Group
  /** Velocidade de giro do rotativo (0.5–10). */
  rotationSpeed: number
  /** Facho direcional (spot) ou luz em volta. */
  spot: boolean
  /** Brilho do reflexo/halo visto de longe (0–100). */
  corona: number
  castShadows: boolean
  /** Deslocamento do osso no espaço do carro, em metros (X direita, Y frente, Z cima do GTA). */
  dx: number
  dy: number
  dz: number
  /** Rotação extra do osso, em graus. */
  rx: number
  ry: number
  rz: number
}

export type SirenSetup = {
  id: number
  name: string
  bpm: number
  /** Alcance da luz em metros (lightFalloffMax). */
  range: number
  falloffExponent: number
  innerCone: number
  outerCone: number
  audio: string
  /** Brilho de todas as luzes em % (multiplica a intensidade de cada sirene no carcols). */
  brightness: number
  sirens: Siren[]
}

export const defaultSiren = (slot: number): Siren => ({
  slot, enabled: false, color: slot % 2 ? '#ff0000' : '#0033ff', intensity: 1, pattern: 'alternado', group: slot % 2 ? 'A' : 'B',
  rotationSpeed: 3, spot: true, corona: 50, castShadows: false, dx: 0, dy: 0, dz: 0, rx: 0, ry: 0, rz: 0,
})

/** ID sugerido e estável por modelo, na faixa 100–254 (fora dos IDs das viaturas originais). */
export function suggestId(model: string): number {
  let h = 2166136261
  for (const c of model.toLowerCase()) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0
  return SAFE_ID_MIN + (h % (ID_MAX - SAFE_ID_MIN + 1))
}

export const sirenSlot = (bone: string): number | null => {
  const m = /^siren(\d{1,2})$/i.exec(bone)
  const n = m ? Number(m[1]) : 0
  return n >= 1 && n <= MAX_SIRENS ? n : null
}

/** Peças de luz (barra, giroflex, strobe, vidros de sirene, extras) pelo osso ou nome da malha. */
export const isLightPart = (bone: string, name = '') => /^(siren|siren_glass|extra_|lightbar|giroflex|strobe|beacon|light_bar)/i.test(bone) || /lightbar|giroflex|strobe|siren/i.test(name)

export function initialSetup(model: string, bonesPresent: number[]): SirenSetup {
  const sirens = Array.from({ length: MAX_SIRENS }, (_, i) => ({ ...defaultSiren(i + 1), enabled: bonesPresent.includes(i + 1) }))
  return { id: suggestId(model), name: `vellum_${model.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 40) || 'sirene'}`, bpm: 600, range: 80, falloffExponent: 55, innerCone: 2.3, outerCone: 70, audio: '', brightness: 100, sirens }
}

/** Aceso neste instante? (preview: 1 passo da sequência por batida do BPM). */
export function isOn(s: Siren, bpm: number, tSec: number): boolean {
  if (!s.enabled) return false
  const step = Math.floor((tSec * bpm) / 60) % 32
  return ((sequencer(s.pattern, s.group, s.slot) >>> (31 - step)) & 1) === 1
}

const num = (v: number, d = 8) => v.toFixed(d)
const hexColor = (c: string) => `0xFF${c.replace('#', '').toUpperCase().padStart(6, '0').slice(0, 6)}`
const esc = (s: string) => s.replace(/[<>&"']/g, '')

function sirenItem(s: Siren, brightness = 100): string {
  const on = s.enabled
  const rot = s.pattern === 'rotativo'
  return `        <Item>
          <rotation>
            <delta value="${num(rot ? Math.PI / 2 : 0)}"/>
            <start value="0.00000000"/>
            <speed value="${num(rot ? s.rotationSpeed : 0)}"/>
            <sequencer value="${rot && on ? 4294967295 : 0}"/>
            <multiples value="1"/>
            <direction value="${s.group === 'B' ? 'true' : 'false'}"/>
            <syncToBpm value="true"/>
          </rotation>
          <flashiness>
            <delta value="0.00000000"/>
            <start value="0.00000000"/>
            <speed value="0.00000000"/>
            <sequencer value="${on ? sequencer(s.pattern, s.group, s.slot) : 0}"/>
            <multiples value="1"/>
            <direction value="false"/>
            <syncToBpm value="true"/>
          </flashiness>
          <corona>
            <intensity value="${num(on ? s.corona : 0)}"/>
            <size value="0.00000000"/>
            <pull value="0.15000000"/>
            <faceCamera value="false"/>
          </corona>
          <color value="${hexColor(s.color)}"/>
          <intensity value="${num(on ? s.intensity * (brightness / 100) : 0)}"/>
          <lightGroup value="0"/>
          <rotate value="${rot && on ? 'true' : 'false'}"/>
          <scale value="true"/>
          <scaleFactor value="2"/>
          <flash value="${on && !rot ? 'true' : 'false'}"/>
          <light value="${on ? 'true' : 'false'}"/>
          <spotLight value="${s.spot ? 'true' : 'false'}"/>
          <castShadows value="${s.castShadows ? 'true' : 'false'}"/>
        </Item>`
}

/** O bloco <Item> de <Sirens>: os 20 slots em ordem (o N-ésimo item acende o osso sirenN). */
export function sirenSettingsXml(c: SirenSetup): string {
  const slots = Array.from({ length: MAX_SIRENS }, (_, i) => c.sirens.find((s) => s.slot === i + 1) ?? defaultSiren(i + 1))
  return `    <Item>
      <id value="${c.id}"/>
      <name>${esc(c.name)}</name>
      <timeMultiplier value="1.00000000"/>
      <lightFalloffMax value="${num(c.range)}"/>
      <lightFalloffExponent value="${num(c.falloffExponent)}"/>
      <lightInnerConeAngle value="${num(c.innerCone)}"/>
      <lightOuterConeAngle value="${num(c.outerCone)}"/>
      <lightOffset value="0.00000000"/>
      <textureName>VehicleLight_sirenlight</textureName>
      <sequencerBpm value="${Math.round(c.bpm)}"/>
      <leftHeadLight><sequencer value="0"/></leftHeadLight>
      <rightHeadLight><sequencer value="0"/></rightHeadLight>
      <leftTailLight><sequencer value="0"/></leftTailLight>
      <rightTailLight><sequencer value="0"/></rightTailLight>
      <leftHeadLightMultiples value="1"/>
      <rightHeadLightMultiples value="1"/>
      <leftTailLightMultiples value="1"/>
      <rightTailLightMultiples value="1"/>
      <useRealLights value="true"/>
      <sirens>
${slots.map((s) => sirenItem(s, c.brightness ?? 100)).join('\n')}
      </sirens>
    </Item>`
}

/**
 * carcols.meta do pacote. Se o addon já tem um, preserva tudo (Kits, Lights...) e só troca/insere
 * o <Sirens>; o item com o mesmo ID é substituído, os outros ficam.
 */
export function buildCarcols(c: SirenSetup, existing: string | null): string {
  const item = sirenSettingsXml(c)
  if (!existing || !/<CVehicleModelInfoVarGlobal[\s>]/i.test(existing)) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Gerado pelo VELLUM (Sirene / Lightbar) · sirenSettings ${c.id} -->
<CVehicleModelInfoVarGlobal>
  <Kits/>
  <Lights/>
  <Sirens>
${item}
  </Sirens>
</CVehicleModelInfoVarGlobal>
`
  }
  // Case-sensitive: o bloco externo é <Sirens> e cada item tem <sirens> (minúsculo) dentro.
  const sirens = /<Sirens>([\s\S]*?)<\/Sirens>/.exec(existing)
  if (sirens) {
    // Tira o item com o mesmo ID (se houver) e acrescenta o nosso.
    const items = splitItems(sirens[1]!).filter((it) => !new RegExp(`<id\\s+value="${c.id}"\\s*/>`).test(it))
    const body = [...items.map((it) => it.trimEnd()), item].join('\n')
    return existing.replace(sirens[0], `<Sirens>\n${body}\n  </Sirens>`)
  }
  if (/<Sirens\s*\/>/.test(existing)) return existing.replace(/<Sirens\s*\/>/, `<Sirens>\n${item}\n  </Sirens>`)
  return existing.replace(/<\/CVehicleModelInfoVarGlobal>/i, `  <Sirens>\n${item}\n  </Sirens>\n</CVehicleModelInfoVarGlobal>`)
}

/** Itens de primeiro nível dentro de <Sirens> (cada <Item> tem <Item>s dentro, então conta a profundidade). */
function splitItems(xml: string): string[] {
  const out: string[] = []
  const re = /<Item>|<\/Item>|<Item\s*\/>/g
  let depth = 0
  let start = -1
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    if (m[0] === '<Item>') { if (depth === 0) start = m.index; depth++ }
    else if (m[0] === '</Item>') { depth--; if (depth === 0 && start >= 0) { out.push(xml.slice(start, m.index + 7)); start = -1 } }
  }
  return out.map((x) => `    ${x.trim()}`)
}

/** IDs de sirenSettings já presentes num carcols.meta. */
export const carcolsIds = (xml: string) => [...xml.matchAll(/<Sirens>[\s\S]*?<\/Sirens>/g)].flatMap((b) => [...b[0].matchAll(/<id\s+value="(\d+)"\s*\/>/g)].map((m) => Number(m[1])))

/**
 * carvariations.meta: põe <sirenSettings value="ID"/> no item do modelo (troca o que existia).
 * Sem arquivo (ou sem o modelo), gera um item mínimo válido.
 */
export function buildCarvariations(model: string, id: number, existing: string | null): { xml: string; created: boolean } {
  const tag = `<sirenSettings value="${id}"/>`
  if (existing) {
    const re = new RegExp(`(<Item>\\s*<modelName>\\s*${model.replace(/[^A-Za-z0-9_]/g, '')}\\s*</modelName>[\\s\\S]*?)(</Item>\\s*(?=<Item>\\s*<modelName>|</variationData>))`, 'i')
    const m = re.exec(existing)
    if (m) {
      const body = /<sirenSettings\s+value="[^"]*"\s*\/>/i.test(m[1]!) ? m[1]!.replace(/<sirenSettings\s+value="[^"]*"\s*\/>/i, tag) : `${m[1]!.trimEnd()}\n      ${tag}\n    `
      return { xml: existing.replace(m[0], body + m[2]!), created: false }
    }
  }
  const item = `    <Item>
      <modelName>${model}</modelName>
      <colors>
        <Item>
          <indices content="char_array">
            0
            0
            0
            0
            0
            0
          </indices>
          <liveries/>
        </Item>
      </colors>
      <kits>
        <Item>0_default_modkit</Item>
      </kits>
      <windowsWithExposedEdges/>
      <plateProbabilities>
        <Probabilities/>
      </plateProbabilities>
      <lightSettings value="1"/>
      ${tag}
    </Item>`
  if (existing && /<\/variationData>/i.test(existing)) return { xml: existing.replace(/<\/variationData>/i, `${item}\n  </variationData>`), created: false }
  return {
    created: true,
    xml: `<?xml version="1.0" encoding="UTF-8"?>
<!-- Gerado pelo VELLUM (Sirene / Lightbar) -->
<CVehicleModelInfoVariation>
  <variationData>
${item}
  </variationData>
</CVehicleModelInfoVariation>
`,
  }
}

/** vehicles.meta: troca o <audioNameHash> do modelo (o banco da sirene). Sem o modelo, devolve null. */
export function patchVehiclesAudio(model: string, audio: string, xml: string): string | null {
  if (!audio) return xml
  const re = new RegExp(`(<modelName>\\s*${model.replace(/[^A-Za-z0-9_]/g, '')}\\s*</modelName>[\\s\\S]*?)<audioNameHash>[^<]*</audioNameHash>`, 'i')
  if (!re.test(xml)) return null
  return xml.replace(re, `$1<audioNameHash>${audio.replace(/[^A-Z0-9_]/gi, '')}</audioNameHash>`)
}

export type Check = { ok: boolean; label: string; detail: string; blocking: boolean }

/** O que precisa estar certo antes de exportar (bloqueante) e avisos. */
export function validate(c: SirenSetup, bonesPresent: number[], otherIds: number[]): Check[] {
  const on = c.sirens.filter((s) => s.enabled)
  const missing = on.filter((s) => !bonesPresent.includes(s.slot)).map((s) => `siren${s.slot}`)
  const far = on.filter((s) => [s.dx, s.dy, s.dz].some((v) => Math.abs(v) > 5) || [s.rx, s.ry, s.rz].some((v) => Math.abs(v) > 180))
  return [
    { ok: bonesPresent.length > 0, label: 'Ossos de sirene', detail: bonesPresent.length ? `${bonesPresent.length} no .yft (${bonesPresent.map((n) => `siren${n}`).join(', ')})` : 'o .yft não tem siren1…siren20', blocking: true },
    { ok: on.length > 0, label: 'Sirenes ligadas', detail: on.length ? `${on.length} de ${MAX_SIRENS}` : 'ligue pelo menos uma', blocking: true },
    { ok: missing.length === 0, label: 'Sirenes com osso', detail: missing.length ? `sem osso no .yft: ${missing.join(', ')}` : 'todas têm osso', blocking: true },
    { ok: Number.isInteger(c.id) && c.id >= ID_MIN && c.id <= ID_MAX, label: 'ID sirenSettings', detail: `${c.id} (use ${ID_MIN}–${ID_MAX})`, blocking: true },
    { ok: /^[A-Za-z0-9_]{1,48}$/.test(c.name), label: 'Nome', detail: c.name || 'vazio', blocking: true },
    { ok: c.bpm >= 60 && c.bpm <= 1500, label: 'BPM', detail: `${c.bpm} (60–1500)`, blocking: true },
    { ok: (c.brightness ?? 100) >= 10 && (c.brightness ?? 100) <= 200, label: 'Brilho', detail: `${c.brightness ?? 100}% (10–200)`, blocking: true },
    { ok: on.every((s) => isHexColor(s.color)), label: 'Cores', detail: on.every((s) => isHexColor(s.color)) ? 'todas em #RRGGBB' : 'cor inválida (use #RRGGBB)', blocking: true },
    { ok: far.length === 0, label: 'Posições', detail: far.length ? `fora do limite (±5 m, ±180°): ${far.map((s) => `siren${s.slot}`).join(', ')}` : 'dentro do limite', blocking: true },
    { ok: !otherIds.includes(c.id), label: 'Conflito de ID', detail: otherIds.includes(c.id) ? `o carcols.meta do addon já usa ${c.id} em outro item (será substituído)` : 'sem conflito no addon', blocking: false },
    { ok: c.id >= SAFE_ID_MIN, label: 'ID fora dos originais', detail: c.id >= SAFE_ID_MIN ? 'faixa 100–254' : 'IDs baixos costumam ser das viaturas do GTA V', blocking: false },
  ]
}

export const moves = (c: SirenSetup) =>
  c.sirens.filter((s) => s.enabled && [s.dx, s.dy, s.dz, s.rx, s.ry, s.rz].some((v) => v !== 0))
    .map((s) => ({ name: `siren${s.slot}`, dx: s.dx, dy: s.dy, dz: s.dz, rx: s.rx, ry: s.ry, rz: s.rz }))

/** Pinta as sirenes ligadas: grupo A com a 1ª cor, grupo B com a 2ª. */
export function applyColorPair(c: SirenSetup, a: string, b: string): SirenSetup {
  return { ...c, sirens: c.sirens.map((s) => (s.enabled ? { ...s, color: s.group === 'A' ? a : b } : s)) }
}

/**
 * "Copiar para o outro lado": o osso de destino vai para a posição da origem espelhada no eixo X do carro
 * (esquerda ↔ direita) e recebe o mesmo estilo. Posições dos ossos no espaço do preview (Y-up): [x, cima, -frente].
 * Só move um osso sirenN que já existe no .yft; não cria osso nem malha.
 */
export function mirrorPatch(src: Siren, srcPos: readonly [number, number, number], dstPos: readonly [number, number, number]): Partial<Siren> {
  const x = srcPos[0] + src.dx, y = -srcPos[2] + src.dy, z = srcPos[1] + src.dz // origem em coordenadas do GTA
  const r = (v: number) => Math.round(v * 1000) / 1000
  return {
    enabled: true, color: src.color, intensity: src.intensity, pattern: src.pattern, group: src.group, rotationSpeed: src.rotationSpeed,
    spot: src.spot, corona: src.corona, castShadows: src.castShadows,
    dx: r(-x - dstPos[0]), dy: r(y + dstPos[2]), dz: r(z - dstPos[1]),
    rx: src.rx, ry: src.ry ? -src.ry : 0, rz: src.rz ? -src.rz : 0,
  }
}
