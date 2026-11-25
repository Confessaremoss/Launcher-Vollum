import { useState } from 'react'
import { api } from '../api'
import { Button, Card, Section, SmallButton, Text, Title } from '../ui'

/** Texture & Shader Lab — gerenciador visual de .ytd, preview de normais/specular, presets de acabamento. */
export function TextureLab() {
  const [activeTab, setActiveTab] = useState<'textures' | 'shaders' | 'presets'>('textures')
  const [ytdFile, setYtdFile] = useState<File | null>(null)
  const [textures, setTextures] = useState<Array<{ name: string; size: number; type: string }>>([])
  const [selectedTexture, setSelectedTexture] = useState<string | null>(null)
  const [normalMap, setNormalMap] = useState<File | null>(null)
  const [specularMap, setSpecularMap] = useState<File | null>(null)

  const handleYtdLoad = async (file: File) => {
    setYtdFile(file)
    try {
      const list = await api.parseYtd(file)
      setTextures(list)
      if (list.length > 0) setSelectedTexture(list[0].name)
    } catch (e) {
      console.error('Erro ao ler .ytd:', e)
    }
  }

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto px-8 py-6">
      <div className="mx-auto w-full max-w-5xl flex flex-col gap-6 vl-animate-fade-in">
        <div className="flex items-baseline justify-between">
          <h1 className="text-2xl font-black tracking-[0.2em] text-sand">TEXTURE & SHADER LAB</h1>
          <p className="font-mono text-[11px] text-ink/40">Gerenciador de dicionários .ytd · presets de acabamento</p>
        </div>

        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <p className="text-sm text-ink/55">Importar .ytd / .glb</p>
            <input
              type="file"
              accept=".ytd,.glb,.gltf"
              className="hidden"
              id="ytd-input"
              onChange={(e) => e.target.files?.[0] && handleYtdLoad(e.target.files[0])}
            />
            <label htmlFor="ytd-input" className="mt-2 block">
              <Button variant="primary" className="w-full">Selecionar arquivo</Button>
            </label>
            {ytdFile && (
              <p className="mt-2 font-mono text-[11px] text-champagne/70">{ytdFile.name} ({textures.length} texturas)</p>
            )}
          </Card>

          <Card>
            <p className="text-sm text-ink/55">Mapa Normal</p>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              id="normal-input"
              onChange={(e) => e.target.files?.[0] && setNormalMap(e.target.files[0])}
            />
            <label htmlFor="normal-input" className="mt-2 block">
              <Button variant="ghost" className="w-full">{normalMap ? `✓ ${normalMap.name}` : 'Carregar normal map'}</Button>
            </label>
          </Card>

          <Card>
            <p className="text-sm text-ink/55">Mapa Specular</p>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              id="spec-input"
              onChange={(e) => e.target.files?.[0] && setSpecularMap(e.target.files[0])}
            />
            <label htmlFor="spec-input" className="mt-2 block">
              <Button variant="ghost" className="w-full">{specularMap ? `✓ ${specularMap.name}` : 'Carregar specular map'}</Button>
            </label>
          </Card>

          <Card>
            <p className="text-sm text-ink/55">Ações</p>
            <div className="mt-2 flex flex-col gap-2">
              <Button variant="primary" disabled={!ytdFile} onClick={() => { /* save ytd */ }}>Salvar .ytd</Button>
              <Button variant="ghost" disabled={!ytdFile} onClick={() => { /* export ytd */ }}>Exportar .ytd</Button>
            </div>
          </Card>
        </div>

        <div className="flex gap-4">
          <div className="flex-1 min-w-0">
            <Card className="h-full">
              <div className="flex items-center justify-between">
                <p className="text-sm text-ink/55">Texturas do dicionário</p>
                <span className="font-mono text-[11px] text-ink/40">{textures.length} itens</span>
              </div>
              <div className="mt-3 max-h-80 overflow-y-auto">
                {textures.length === 0 ? (
                  <p className="text-center text-ink/40 py-8">Nenhum .ytd carregado</p>
                ) : (
                  <ul className="divide-y divide-sand/10">
                    {textures.map((t) => (
                      <li
                        key={t.name}
                        onClick={() => setSelectedTexture(t.name)}
                        className={`flex items-center gap-3 px-2 py-2 cursor-pointer transition ${
                          selectedTexture === t.name ? 'bg-wine/15 text-sand' : 'text-ink/60 hover:bg-sand/5'
                        }`}
                      >
                        <span className="font-mono text-sm text-champagne/80">{t.name}</span>
                        <span className="font-mono text-[10px] text-ink/40">{t.type} · {t.size} KB</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Card>
          </div>

          <div className="w-80 shrink-0">
            <Card>
              <p className="text-sm text-ink/55">Preview / Substituição</p>
              {selectedTexture ? (
                <div className="mt-3 space-y-4">
                  <p className="font-mono text-sm text-champagne/80">{selectedTexture}</p>
                  <div className="aspect-square rounded-lg border border-sand/10 bg-black/40 flex items-center justify-center">
                    <span className="text-ink/30">Preview da textura</span>
                  </div>
                  <Text label="Substituir por" placeholder="arquivo.png" />
                  <Button variant="primary" className="w-full">Aplicar substituição</Button>
                </div>
              ) : (
                <p className="mt-4 text-center text-ink/40">Selecione uma textura na lista</p>
              )}
            </Card>

            <Card className="mt-4">
              <p className="text-sm text-ink/55">Presets de acabamento</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {['Cromado', 'Fosco', 'Fibra de carbono', 'Emissivo', 'Metálico', 'Pérola'].map((p) => (
                  <button
                    key={p}
                    type="button"
                    className="rounded-lg border border-sand/10 px-3 py-2 text-sm text-ink/60 hover:border-sand/40 hover:bg-sand/5 transition"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  )
}