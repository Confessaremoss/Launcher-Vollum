import { useState } from 'react'
import { api } from '../api'
import { Button, Card, ErrorText, Pick, Section, SmallButton, Text, Title } from '../ui'

const BASE_WEAPONS = ['Pistol', 'Combat Pistol', 'Pistol .50', 'SMG', 'Micro SMG', 'Assault Rifle', 'Carbine Rifle', 'WEAPON_MINHAARMA']

/** Meta & Inventory Builder — gera weapons.meta, weaponcomponents.meta, weaponanimations.meta, fxmanifest.lua, snippets ox_inventory/qb-core. */
export function MetaInventory() {
  const [mode, setMode] = useState<'full' | 'addon'>('full')
  const [weapon, setWeapon] = useState({
    displayName: 'Arma Personalizada',
    code: 'WEAPON_CUSTOM',
    basedOn: 'Pistol',
    damage: 32,
    headshot: 1.8,
    impactForce: 75,
    fireRate: 12,
    fullAuto: true,
    magazine: 30,
    reloadSpeed: 1.0,
    maxRange: 120,
    falloffStart: 47.5,
    falloffEnd: 120,
    spread: 1.5,
    recoil: 0.5,
    ammoType: 'AMMO_PISTOL',
    soundRef: 'PISTOL',
  })
  const [preview, setPreview] = useState<'meta' | 'components' | 'animations' | 'fxmanifest' | 'ox' | 'qb'>('meta')

  const handleChange = <K extends keyof typeof weapon>(k: K, v: (typeof weapon)[K]) =>
    setWeapon((w) => ({ ...w, [k]: v }))

  const generateMeta = () => {
    const w = weapon
    return `<?xml version="1.0" encoding="UTF-8"?>
<CWeaponInfoBlob>
  <Infos>
    <Item type="CWeaponInfo">
      <Name>${w.code}</Name>
      <DisplayName>${w.displayName}</DisplayName>
      <WeaponHash>${w.code}</WeaponHash>
      <WeaponType>${w.basedOn}</WeaponType>
      <Damage>${w.damage}</Damage>
      <HeadshotDamageMultiplier>${w.headshot}</HeadshotDamageMultiplier>
      <Force>${w.impactForce}</Force>
      <Penetration>${w.penetration || 0.01}</Penetration>
      <TimeBetweenShots>${1 / Math.max(0.1, w.fireRate)}</TimeBetweenShots>
      <TimeBetweenShotsAlt>${1 / Math.max(0.1, w.fireRate)}</TimeBetweenShotsAlt>
      <DefaultClipSize>${w.magazine}</DefaultClipSize>
      <MaxAmmo>${w.magazine * 10}</MaxAmmo>
      <ReloadTime>${w.reloadSpeed}</ReloadTime>
      <Range>${w.maxRange}</Range>
      <FalloffRangeStart>${w.falloffStart}</FalloffRangeStart>
      <FalloffRangeEnd>${w.falloffEnd}</FalloffRangeEnd>
      <AccuracySpread>${w.spread}</AccuracySpread>
      <RecoilShake>${w.recoil}</RecoilShake>
      <AmmoInfo>
        <Name>${w.ammoType}</Name>
      </AmmoInfo>
      <Audio>
        <SoundRef>${w.soundRef}</SoundRef>
      </Audio>
    </Item>
  </Infos>
</CWeaponInfoBlob>`
  }

  const generateComponents = () => `<?xml version="1.0" encoding="UTF-8"?>
<CWeaponComponentInfoBlob>
  <Infos>
    <Item type="CWeaponComponentInfo">
      <Name>${weapon.code}_CLIP01</Name>
      <DisplayName>Pente Padrão</DisplayName>
      <DefaultClipSize>${weapon.magazine}</DefaultClipSize>
    </Item>
  </Infos>
</CWeaponComponentInfoBlob>`

  const generateAnimations = () => `<?xml version="1.0" encoding="UTF-8"?>
<CWeaponAnimationInfoBlob>
  <Infos>
    <Item type="CWeaponAnimationInfo">
      <Name>${weapon.code}</Name>
      <WeaponType>${weapon.basedOn}</WeaponType>
    </Item>
  </Infos>
</CWeaponAnimationInfoBlob>`

  const generateFxmanifest = () => `fx_version 'cerulean'
game 'gta5'

name 'VELLUM - ${weapon.displayName}'
description 'Arma criada com VELLUM Launcher'
author 'VELLUM User'

files {
  'weapons.meta',
  'weaponcomponents.meta',
  'weaponanimations.meta'
}

data_file 'WEAPONINFO' 'weapons.meta'
data_file 'WEAPONCOMPONENTINFO' 'weaponcomponents.meta'
data_file 'WEAPONANIMATIONINFO' 'weaponanimations.meta'

lua54 'yes'`

  const generateOxSnippet = () => `['${weapon.code}'] = {
    label = '${weapon.displayName}',
    weight = 2.0,
    description = 'Arma personalizada criada com VELLUM',
    ammo = '${weapon.ammoType}',
    clip_size = ${weapon.magazine},
    damage = ${weapon.damage},
    fire_rate = ${weapon.fireRate},
    recoil = ${weapon.recoil},
    range = ${weapon.maxRange},
  },`

  const generateQbSnippet = () => `['${weapon.code}'] = {
    label = '${weapon.displayName}',
    weight = 2000,
    description = 'Arma personalizada criada com VELLUM',
    ammotype = '${weapon.ammoType}',
    clip = ${weapon.magazine},
    recoil = ${weapon.recoil},
    damagereason = 'WEAPON_CUSTOM',
  },`

  const exports = {
    meta: generateMeta(),
    components: generateComponents(),
    animations: generateAnimations(),
    fxmanifest: generateFxmanifest(),
    ox: generateOxSnippet(),
    qb: generateQbSnippet(),
  }

  const download = (filename: string, content: string) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([content], { type: 'text/plain' }))
    a.download = filename
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }

  const exportZip = () => {
    const files: Record<string, string> = {}
    if (mode === 'full') {
      files['weapons.meta'] = exports.meta
      files['weaponcomponents.meta'] = exports.components
      files['weaponanimations.meta'] = exports.animations
      files['fxmanifest.lua'] = exports.fxmanifest
    }
    files['ox_inventory_snippet.lua'] = exports.ox
    files['qb_inventory_snippet.lua'] = exports.qb

    // Simulação de ZIP - na prática usaria JSZip
    Object.entries(files).forEach(([name, content]) => {
      download(name, content)
    })
    setTimeout(() => alert(`Arquivos baixados. Modo: ${mode === 'full' ? 'Arma Completa' : 'Add-on'}`), 100)
  }

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto px-8 py-6">
      <div className="mx-auto w-full max-w-4xl flex flex-col gap-6 vl-animate-fade-in">
        <div className="flex items-baseline justify-between">
          <h1 className="text-2xl font-black tracking-[0.2em] text-sand">META & INVENTORY BUILDER</h1>
          <p className="font-mono text-[11px] text-ink/40">Gera metas, fxmanifest e snippets prontos para ox_inventory/qb-core</p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Card className="vl-animate-slide-up">
            <Section title="Configuração da arma" hint="Preencha os dados principais.">
              <Text label="Nome (roda de armas e inventário)" value={weapon.displayName} onChange={(v) => handleChange('displayName', v)} />
              <Text label="Código (usado para dar a arma)" mono value={weapon.code} onChange={(v) => handleChange('code', v.toUpperCase().replace(/[^A-Z0-9_]/g, ''))} />
              <Pick label="Baseada em (manuseio, animações, recarga)" value={weapon.basedOn} options={BASE_WEAPONS.map((b) => [b, b])} onChange={(v) => handleChange('basedOn', v)} />
            </Section>

            <Section title="Dano & Balística">
              <Text label="Dano por bala" value={weapon.damage} onChange={(v) => handleChange('damage', Math.max(1, parseInt(v) || 1))} type="number" />
              <Text label="Mult. headshot" step={0.1} value={weapon.headshot} onChange={(v) => handleChange('headshot', Math.max(0.1, parseFloat(v) || 1.0))} type="number" />
              <Text label="Força de impacto" value={weapon.impactForce} onChange={(v) => handleChange('impactForce', Math.max(1, parseInt(v) || 1))} type="number" />
              <Text label="Penetração" step={0.05} value={weapon.penetration || 0.01} onChange={(v) => handleChange('penetration', Math.max(0, parseFloat(v) || 0))} type="number" />
            </Section>

            <Section title="Disparo">
              <Text label="Tiros por segundo" value={weapon.fireRate} onChange={(v) => handleChange('fireRate', Math.max(0.1, parseFloat(v) || 1))} type="number" />
              <Text label="Pente" value={weapon.magazine} onChange={(v) => handleChange('magazine', Math.max(1, parseInt(v) || 1))} type="number" />
              <Text label="Velocidade de recarga (s)" step={0.1} value={weapon.reloadSpeed} onChange={(v) => handleChange('reloadSpeed', Math.max(0.1, parseFloat(v) || 1))} type="number" />
            </Section>

            <Section title="Alcance & Precisão">
              <Text label="Alcance máx." value={weapon.maxRange} onChange={(v) => handleChange('maxRange', Math.max(1, parseInt(v) || 1))} type="number" />
              <Text label="Dano começa a cair em" value={weapon.falloffStart} onChange={(v) => handleChange('falloffStart', Math.max(0, parseFloat(v) || 0))} type="number" />
              <Text label="Dano mínimo no fim" value={weapon.falloffEnd} onChange={(v) => handleChange('falloffEnd', Math.max(0, parseFloat(v) || 0))} type="number" />
              <Text label="Spread" step={0.1} value={weapon.spread} onChange={(v) => handleChange('spread', Math.max(0, parseFloat(v) || 0))} type="number" />
              <Text label="Recuo (shake)" step={0.1} value={weapon.recoil} onChange={(v) => handleChange('recoil', Math.max(0, parseFloat(v) || 0))} type="number" />
            </Section>

            <Section title="Munição & Som">
              <Pick label="Tipo de munição GTA" value={weapon.ammoType} options={['AMMO_PISTOL', 'AMMO_SMG', 'AMMO_RIFLE', 'AMMO_MG', 'AMMO_SHOTGUN', 'AMMO_SNIPER'].map((a) => [a, a])} onChange={(v) => handleChange('ammoType', v)} />
              <Pick label="Som de referência" value={weapon.soundRef} options={['PISTOL', 'SMG', 'RIFLE', 'MG', 'SHOTGUN', 'SNIPER'].map((s) => [s, s])} onChange={(v) => handleChange('soundRef', v)} />
            </Section>
          </Card>

          <Card className="vl-animate-slide-up vl-stagger-1">
            <Section title="Modo de exportação">
              <Pick
                label="Tipo"
                value={mode}
                options={[['full', 'Arma Completa (metas + fxmanifest + snippets)'], ['addon', 'Apenas Add-on (snippets de inventário)']]}
                onChange={(v) => setMode(v as 'full' | 'addon')}
              />
            </Section>

            <Section title="Prévia dos arquivos">
              <Pick
                label="Arquivo"
                value={preview}
                options={[
                  ['meta', 'weapons.meta'],
                  ['components', 'weaponcomponents.meta'],
                  ['animations', 'weaponanimations.meta'],
                  ['fxmanifest', 'fxmanifest.lua'],
                  ['ox', 'ox_inventory snippet'],
                  ['qb', 'qb-core snippet'],
                ]}
                onChange={(v) => setPreview(v as typeof preview)}
              />
              <pre className="mt-3 rounded-md bg-black/40 p-3 font-mono text-[11px] text-champagne/80 overflow-x-auto max-h-80 overflow-y-auto">
                {exports[preview]}
              </pre>
            </Section>

            <Section title="Exportar">
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" onClick={exportZip}>Exportar ZIP</Button>
                <Button variant="ghost" onClick={() => download(`${weapon.code.toLowerCase()}.meta`, exports.meta)}>Baixar weapons.meta</Button>
                <Button variant="ghost" onClick={() => download('fxmanifest.lua', exports.fxmanifest)}>Baixar fxmanifest.lua</Button>
                <Button variant="ghost" onClick={() => download('ox_inventory.lua', exports.ox)}>Baixar ox_inventory</Button>
                <Button variant="ghost" onClick={() => download('qb_inventory.lua', exports.qb)}>Baixar qb-core</Button>
              </div>
            </Section>

            <Card className="mt-4">
              <p className="text-sm text-ink/55">Notas</p>
              <ul className="mt-2 space-y-1 text-sm text-ink/60 list-disc pl-5">
                <li>Mode "Arma Completa" gera todos os metas + fxmanifest para o resource stream/</li>
                <li>Mode "Add-on" gera apenas snippets para armas que já existem no servidor</li>
                <li>Coloque os arquivos .ydr/.ytd na pasta <code className="bg-black/40 px-1 rounded">stream/</code> do resource</li>
                <li>O <code className="bg-black/40 px-1 rounded">client.lua</code> com o runtime VELLUM é injetado automaticamente no export final</li>
              </ul>
            </Card>
          </Card>
        </div>
      </div>
    </div>
  )
}