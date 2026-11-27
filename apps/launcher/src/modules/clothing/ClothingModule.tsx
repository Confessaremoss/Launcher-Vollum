import { useState } from 'react'
import { Card, Title, Button } from '../../ui'
import { zip } from '../../animator/export/zip'

type Gender = 'mp_m_freemode_01' | 'mp_f_freemode_01'
type Component = 'jbib' | 'lowr' | 'feet' | 'hand' | 'teef' | 'accs' | 'task' | 'decl' | 'berd' | 'hair'

const COMPONENTS: Array<[Component, string]> = [
  ['jbib', 'Jaqueta / Top'],
  ['lowr', 'Calça'],
  ['feet', 'Sapato'],
  ['hand', 'Mãos / Luvas'],
  ['teef', 'Acessório de pescoço'],
  ['accs', 'Acessório'],
  ['task', 'Colete'],
  ['decl', 'Decal'],
  ['berd', 'Barba / Máscara'],
  ['hair', 'Cabelo'],
]

type Item = {
  id: string
  gender: Gender
  component: Component
  drawable: number
  yddName: string
  ydd: Uint8Array
  ytds: Array<{ name: string; data: Uint8Array }>
}

function streamName(gender: Gender, component: Component, drawable: number, texture?: number) {
  const base = `${gender}^${component}_${String(drawable).padStart(3, '0')}`
  if (texture === undefined) return `${base}_u.ydd`
  return `${base}_diff_${String(texture).padStart(3, '0')}_a_uni.ytd`
}

function fxmanifest(items: Item[]): string {
  const genders = [...new Set(items.map((i) => i.gender))]
  return `-- Gerado pelo VELLUM Launcher · Roupas & EUP
fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'vellum-clothing'
description 'Roupas geradas pelo VELLUM'

files {
${genders.map((g) => `  '${g}.meta',`).join('\n')}
}

data_file 'SHOP_PED_APPAREL_META_FILE' '${genders[0] ?? 'mp_m_freemode_01'}.meta'
`
}

function shopMeta(items: Item[], gender: Gender): string {
  const list = items.filter((i) => i.gender === gender)
  const entries = list
    .map((i) => `    <Item>
      <lockHash />
      <cost value="0"/>
      <textLabel />
      <uniqueNameHash />
      <eShopEnum>CLO_SHOP_NONE</eShopEnum>
      <locate>0</locate>
      <scriptSaveData>0</scriptSaveData>
      <restrictionTags />
      <forcedComponents />
      <variantComponents />
      <drawable>${i.drawable}</drawable>
      <texture>0</texture>
    </Item>`)
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<ShopPedApparel>
  <pedName>${gender}</pedName>
  <dlcName>vellum_clothing</dlcName>
  <fullDlcName>mp_m_freemode_01_vellum_clothing</fullDlcName>
  <eCharacter>SCR_CHAR_MULTIPLAYER</eCharacter>
  <creatureMetaData>MP_CreatureMetadata_${gender === 'mp_m_freemode_01' ? 'Male' : 'Female'}</creatureMetaData>
  <pedOutfits>
${entries || '    <!-- nenhum item -->'}
  </pedOutfits>
  <pedComponents />
  <pedProps />
</ShopPedApparel>
`
}

async function downloadZip(items: Item[]) {
  const files: Array<{ path: string; data: Uint8Array | string }> = [
    { path: 'fxmanifest.lua', data: fxmanifest(items) },
    { path: 'LEIA-ME.txt', data: 'Coloque a pasta em resources/ e adicione "ensure vellum-clothing" no server.cfg.\nOs arquivos em stream/ usam o padrão de nome do FiveM para freemode.\nPrévia 3D de .ydd ainda não está disponível no VELLUM.\n' },
  ]
  const genders = [...new Set(items.map((i) => i.gender))]
  for (const g of genders) files.push({ path: `${g}.meta`, data: shopMeta(items, g) })
  for (const item of items) {
    files.push({ path: `stream/${streamName(item.gender, item.component, item.drawable)}`, data: item.ydd })
    item.ytds.forEach((t, idx) => {
      files.push({ path: `stream/${streamName(item.gender, item.component, item.drawable, idx)}`, data: t.data })
    })
  }
  const bytes = zip(files)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([bytes.buffer as ArrayBuffer], { type: 'application/zip' }))
  a.download = 'vellum-clothing.zip'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

export function ClothingModule() {
  const [gender, setGender] = useState<Gender>('mp_m_freemode_01')
  const [component, setComponent] = useState<Component>('jbib')
  const [drawable, setDrawable] = useState(0)
  const [items, setItems] = useState<Item[]>([])
  const [msg, setMsg] = useState<string | null>(null)

  const addFiles = async (files: FileList | null) => {
    if (!files) return
    const list = Array.from(files)
    const ydd = list.find((f) => f.name.toLowerCase().endsWith('.ydd'))
    const ytds = list.filter((f) => f.name.toLowerCase().endsWith('.ytd'))
    if (!ydd) {
      setMsg('Selecione pelo menos um .ydd')
      return
    }
    const id = `${gender}-${component}-${drawable}-${Date.now()}`
    const item: Item = {
      id,
      gender,
      component,
      drawable,
      yddName: ydd.name,
      ydd: new Uint8Array(await ydd.arrayBuffer()),
      ytds: await Promise.all(ytds.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) }))),
    }
    setItems((cur) => [...cur, item])
    setMsg(null)
  }

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <Title>Cloth Studio</Title>
      <p className="text-xs text-sand/60">Organize pares .ydd + .ytd por componente e gere o Add-on. Prévia 3D de .ydd ainda não está disponível.</p>
      <div className="flex flex-wrap gap-2">
        <select value={gender} onChange={(e) => setGender(e.target.value as Gender)} className="h-8 rounded-sm border border-sand/15 bg-black px-2 text-xs text-sand">
          <option value="mp_m_freemode_01">Masculino (mp_m_freemode_01)</option>
          <option value="mp_f_freemode_01">Feminino (mp_f_freemode_01)</option>
        </select>
        <select value={component} onChange={(e) => setComponent(e.target.value as Component)} className="h-8 rounded-sm border border-sand/15 bg-black px-2 text-xs text-sand">
          {COMPONENTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <label className="flex items-center gap-1 text-xs text-sand/70">
          Drawable
          <input type="number" min={0} max={999} value={drawable} onChange={(e) => setDrawable(Number(e.target.value) || 0)} className="h-8 w-16 rounded-sm border border-sand/15 bg-black px-2 text-xs text-sand" />
        </label>
        <label className="flex items-center">
          <input type="file" accept=".ydd,.ytd" multiple className="hidden" id="clothing-files" onChange={(e) => void addFiles(e.target.files)} />
          <Button onClick={() => document.getElementById('clothing-files')?.click()}>Adicionar .ydd + .ytd</Button>
        </label>
      </div>
      {msg ? <p className="text-xs text-champagne">{msg}</p> : null}
      <Card className="flex-1 overflow-y-auto p-2">
        {items.length === 0 ? <p className="text-xs text-sand/50">Nenhuma peça adicionada.</p> : null}
        {items.map((i) => (
          <div key={i.id} className="flex items-center justify-between border-b border-sand/10 py-1.5 text-[11px] text-sand/80">
            <span>{i.gender} · {i.component} · drawable {i.drawable} · {i.ytds.length} textura(s)</span>
            <button type="button" className="text-sand/40 hover:text-sand" onClick={() => setItems((cur) => cur.filter((x) => x.id !== i.id))}>remover</button>
          </div>
        ))}
      </Card>
      <p role="note" className="border-l-2 border-wine bg-wine/10 px-3 py-2 text-xs text-sand/80">
        Atenção: o pacote ainda sai sem o arquivo .ymt da coleção. Sem ele o FiveM não carrega as peças novas.
        A geração do .ymt é a próxima etapa do Cloth Studio.
      </p>
      <div className="flex justify-end">
        <Button onClick={() => items.length && void downloadZip(items)} disabled={items.length === 0}>Exportar Add-on</Button>
      </div>
    </div>
  )
}
