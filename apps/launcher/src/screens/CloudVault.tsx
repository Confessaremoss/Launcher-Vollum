import { useState } from 'react'
import { api } from '../api'
import { Button, Card, ErrorText, Section, SmallButton, Text, Title } from '../ui'

type CloudProject = { name: string; weapon: string; modified: string; size: number; synced: boolean }
type CloudPreset = { name: string; type: 'effects' | 'animations' | 'materials'; modified: string }

/** Cloud Vault — sincronização de presets/projetos + vitrine de add-ons. */
export function CloudVault() {
  const [projects, setProjects] = useState<CloudProject[]>([])
  const [presets, setPresets] = useState<CloudPreset[]>([])
  const [addons, setAddons] = useState<Array<{ id: string; name: string; desc: string; price: string; owned: boolean }>>([])
  const [activeTab, setActiveTab] = useState<'projects' | 'presets' | 'store'>('projects')
  const [loading, setLoading] = useState(false)

  const syncAll = async () => {
    setLoading(true)
    try {
      const data = await api.syncCloud()
      setProjects(data.projects)
      setPresets(data.presets)
      setAddons(data.addons)
    } catch (e) {
      console.error('Sync error:', e)
    } finally {
      setLoading(false)
    }
  }

  const uploadProject = async (name: string) => {
    try {
      await api.uploadProject(name)
      await syncAll()
    } catch (e) {
      console.error('Upload error:', e)
    }
  }

  const purchaseAddon = async (id: string) => {
    await api.openSite('/precos')
  }

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto px-8 py-6">
      <div className="mx-auto w-full max-w-5xl flex flex-col gap-6 vl-animate-fade-in">
        <div className="flex items-baseline justify-between">
          <h1 className="text-2xl font-black tracking-[0.2em] text-sand">CLOUD VAULT</h1>
          <p className="font-mono text-[11px] text-ink/40">Sincronização de projetos e presets · Vitrine de add-ons</p>
        </div>

        <div className="flex gap-4">
          {['projects', 'presets', 'store'].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setActiveTab(t as typeof activeTab)}
              className={`flex-1 rounded-lg px-4 py-2.5 font-mono text-sm uppercase tracking-[0.1em] transition ${
                activeTab === t
                  ? 'bg-wine/15 text-sand border-b-2 border-wine'
                  : 'text-ink/50 hover:bg-sand/5 hover:text-sand'
              }`}
            >
              {t === 'projects' && 'Projetos'}
              {t === 'presets' && 'Presets'}
              {t === 'store' && 'Vitrine'}
            </button>
          ))}
          <Button variant="ghost" onClick={syncAll} disabled={loading} className="shrink-0">
            {loading ? 'Sincronizando…' : 'Sincronizar agora'}
          </Button>
        </div>

        {activeTab === 'projects' && (
          <Card className="vl-animate-slide-up">
            <div className="flex items-center justify-between">
              <p className="text-sm text-ink/55">Projetos na nuvem</p>
              <Button variant="ghost" size="sm" onClick={() => { /* novo projeto */ }}>Novo projeto</Button>
            </div>
            <div className="mt-3">
              {projects.length === 0 ? (
                <div className="text-center py-8 text-ink/40">
                  <p>Nenhum projeto sincronizado.</p>
                  <p className="text-sm mt-1">Crie um no Gun Animator e clique em "Salvar na nuvem".</p>
                </div>
              ) : (
                <div className="grid gap-2 md:grid-cols-2">
                  {projects.map((p) => (
                    <div
                      key={p.name}
                      className="flex items-center justify-between rounded-lg border border-sand/10 bg-black/40 px-3 py-2 hover:border-sand/30 hover:bg-sand/5"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-mono text-sm text-champagne/90">{p.name}</p>
                        <p className="truncate font-mono text-[11px] text-ink/40">{p.weapon} · {p.modified} · {(p.size / 1024).toFixed(1)} KB</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`flex h-2 w-2 rounded-full ${p.synced ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                        <Button size="sm" variant="ghost" onClick={() => { /* download */ }}>Baixar</Button>
                        <Button size="sm" variant="ghost" onClick={() => { /* delete */ }}>Excluir</Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>
        )}

        {activeTab === 'presets' && (
          <Card className="vl-animate-slide-up">
            <div className="flex items-center justify-between">
              <p className="text-sm text-ink/55">Presets salvos</p>
            </div>
            <div className="mt-3">
              {presets.length === 0 ? (
                <div className="text-center py-8 text-ink/40">
                  <p>Nenhum preset salvo.</p>
                  <p className="text-sm mt-1">Salve animações, efeitos ou materiais no Gun Animator.</p>
                </div>
              ) : (
                <ul className="divide-y divide-sand/10">
                  {presets.map((p) => (
                    <li key={p.name} className="flex items-center justify-between py-2">
                      <div>
                        <p className="font-mono text-sm text-champagne/80">{p.name}</p>
                        <p className="font-mono text-[10px] text-ink/40">{p.type} · {p.modified}</p>
                      </div>
                      <div className="flex gap-2">
                        <Button size="sm" variant="ghost">Usar</Button>
                        <Button size="sm" variant="ghost">Renomear</Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>
        )}

        {activeTab === 'store' && (
          <Card className="vl-animate-slide-up">
            <p className="text-sm text-ink/55">Add-ons disponíveis</p>
            <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {[
                { id: 'premium-effects', name: 'Pacote Efeitos Premium', desc: '30+ sprites animados, trilhas avançadas, traçantes HDR', price: 'R$ 29,90', owned: false },
                { id: 'charm-physics', name: 'Charm Physics Pro', desc: 'Física avançada de chaveiros com colisão, gravidade e presets', price: 'R$ 19,90', owned: false },
                { id: 'shader-pack', name: 'Shader Pack: Metals', desc: '15 shaders PBR prontos (cromo, ouro, carbono, pérola, iridescente)', price: 'R$ 24,90', owned: false },
              ].map((a) => (
                <div key={a.id} className="rounded-xl border border-sand/10 bg-black/40 p-4 hover:border-sand/30 hover:bg-sand/5 transition">
                  <p className="font-bold text-champagne/90">{a.name}</p>
                  <p className="mt-1 text-sm text-ink/60">{a.desc}</p>
                  <div className="mt-3 flex items-center justify-between">
                    <span className="font-mono text-lg text-sand">{a.price}</span>
                    <Button variant={a.owned ? 'ghost' : 'primary'} disabled={a.owned} onClick={() => purchaseAddon(a.id)}>
                      {a.owned ? 'Adquirido' : 'Comprar'}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  )
}