import { useState } from 'react'
import { api } from '../api'
import { Button, Card, ErrorText, Section, SmallButton, Text, Title, Toggle } from '../ui'

/** Configurações do launcher: tema, idioma, atualizações, diagnóstico. */
export function Settings() {
  const [autoUpdate, setAutoUpdate] = useState(true)
  const [startMinimized, setStartMinimized] = useState(false)
  const [hardwareAccel, setHardwareAccel] = useState(true)
  const [telemetry, setTelemetry] = useState(false)
  const [language, setLanguage] = useState<'pt-BR' | 'en-US'>('pt-BR')
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [updateAvailable, setUpdateAvailable] = useState(false)

  const checkForUpdates = async () => {
    setCheckingUpdate(true)
    try {
      const res = await api.checkUpdates()
      setUpdateAvailable(res.available)
    } catch (e) {
      console.error('Update check failed:', e)
    } finally {
      setCheckingUpdate(false)
    }
  }

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto px-8 py-6">
      <div className="mx-auto w-full max-w-2xl flex flex-col gap-6 vl-animate-fade-in">
        <div className="flex items-baseline justify-between">
          <h1 className="text-2xl font-black tracking-[0.2em] text-sand">CONFIGURAÇÕES</h1>
          <p className="font-mono text-[11px] text-ink/40">Preferências do VELLUM Launcher</p>
        </div>

        <Card className="vl-animate-slide-up">
          <Section title="Aparência" hint="Tema e idioma da interface.">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-mono text-sm text-champagne/80">Tema</p>
                <p className="text-sm text-ink/50">Sempre escuro (identidade VELLUM)</p>
              </div>
              <span className="rounded-full bg-wine/20 px-2 py-0.5 font-mono text-[10px] uppercase text-sand">Fixado</span>
            </div>
            <div className="mt-4 flex items-center justify-between">
              <div>
                <p className="font-mono text-sm text-champagne/80">Idioma</p>
                <p className="text-sm text-ink/50">Interface e mensagens</p>
              </div>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as 'pt-BR' | 'en-US')}
                className="rounded-md border border-sand/15 bg-black px-3 py-1.5 font-mono text-sm text-sand"
              >
                <option value="pt-BR">Português (Brasil)</option>
                <option value="en-US">English (US)</option>
              </select>
            </div>
          </Section>

          <Section title="Comportamento" hint="Como o launcher inicia e roda em segundo plano.">
            <Toggle label="Iniciar minimizado na bandeja" value={startMinimized} onChange={setStartMinimized} />
            <Toggle label="Verificar atualizações automaticamente" value={autoUpdate} onChange={setAutoUpdate} />
            <Toggle label="Aceleração de hardware (Three.js/WebGL)" value={hardwareAccel} onChange={setHardwareAccel} />
            <Toggle label="Enviar dados anônimos de uso (melhoria contínua)" value={telemetry} onChange={setTelemetry} />
          </Section>

          <Section title="Atualizações" hint="Versão atual do launcher.">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-mono text-sm text-champagne/80">Versão instalada</p>
                <p className="text-sm text-ink/50">0.3.0 (canary)</p>
              </div>
              <Button variant="ghost" onClick={checkForUpdates} disabled={checkingUpdate}>
                {checkingUpdate ? 'Verificando…' : 'Verificar agora'}
              </Button>
            </div>
            {updateAvailable && (
              <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">
                Nova versão disponível! Clique em "Verificar agora" para atualizar.
              </div>
            )}
          </Section>

          <Section title="Diagnóstico" hint="Ferramentas para depuração.">
            <div className="flex flex-wrap gap-2">
              <SmallButton onClick={() => { /* abrir log */ }}>Abrir pasta de logs</SmallButton>
              <SmallButton onClick={() => { /* limpar cache */ }}>Limpar cache</SmallButton>
              <SmallButton onClick={() => { /* exportar diagnóstico */ }}>Exportar diagnóstico</SmallButton>
              <SmallButton tone="danger" onClick={() => { /* reset launcher */ }}>Resetar launcher</SmallButton>
            </div>
          </Section>

          <Section title="Sobre" hint="Informações legais e licenças.">
            <div className="space-y-1 text-sm text-ink/60">
              <p><span className="font-mono text-champagne/80">VELLUM Launcher</span> v0.3.0</p>
              <p>Estúdio de armas para FiveM (GTA V)</p>
              <p>Tauri 2 · React 19 · Three.js · Rust</p>
              <p className="mt-2"><a href="#" className="text-sand hover:text-champagne underline">Termos de uso</a> · <a href="#" className="text-sand hover:text-champagne underline">Política de privacidade</a> · <a href="#" className="text-sand hover:text-champagne underline">Licenças de terceiros</a></p>
            </div>
          </Section>
        </Card>
      </div>
    </div>
  )
}