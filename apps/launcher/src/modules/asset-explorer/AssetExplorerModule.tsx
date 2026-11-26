import { useState } from 'react'
import { api } from '../../api'
import { Card, Title, Button } from '../../ui'
import { errorMessage } from '../../messages'

type Entry = { name: string; is_dir: boolean; size: number }

export function AssetExplorerModule() {
  const [path, setPath] = useState('')
  const [entries, setEntries] = useState<Entry[]>([])
  const [info, setInfo] = useState<string | null>(null)
  const [text, setText] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const list = async (p: string) => {
    setBusy(true)
    setError(null)
    setInfo(null)
    setText(null)
    try {
      const res = await api.explorerListDir(p)
      setPath(res.path)
      setEntries(res.entries)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const open = async (name: string, isDir: boolean) => {
    const next = path ? `${path.replace(/[\\/]$/, '')}/${name}` : name
    if (isDir) {
      await list(next)
      return
    }
    setBusy(true)
    setError(null)
    setInfo(null)
    setText(null)
    try {
      const lower = name.toLowerCase()
      if (lower.endsWith('.meta') || lower.endsWith('.xml') || lower.endsWith('.txt')) {
        const res = await api.explorerReadText(next)
        setText(res.text)
      } else {
        const res = await api.explorerInspect(next)
        setInfo(JSON.stringify(res, null, 2))
      }
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <Title>Asset Explorer</Title>
      <div className="flex gap-2">
        <input
          value={path}
          onChange={(e) => setPath(e.target.value)}
          placeholder="Caminho da pasta (ex.: C:\\FiveM\\resources)"
          className="h-8 flex-1 rounded-sm border border-sand/15 bg-black px-2 text-xs text-sand outline-none focus:border-wine"
          onKeyDown={(e) => e.key === 'Enter' && list(path)}
        />
        <Button onClick={() => list(path)} disabled={busy || !path.trim()}>Listar</Button>
      </div>
      {error ? <p role="alert" className="text-xs text-champagne">{error}</p> : null}
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-3">
        <Card className="flex flex-col gap-1 overflow-y-auto p-2">
          {entries.length === 0 ? <p className="text-xs text-sand/50">Nenhuma pasta listada.</p> : null}
          {entries.map((e) => (
            <button
              key={e.name}
              type="button"
              onClick={() => open(e.name, e.is_dir)}
              className="flex items-center justify-between rounded-sm px-2 py-1 text-left text-[11px] text-sand/80 hover:bg-wine/30 hover:text-sand"
            >
              <span className="truncate">{e.is_dir ? '📁 ' : '📄 '}{e.name}</span>
              {!e.is_dir ? <span className="font-mono text-[10px] text-sand/40">{e.size}</span> : null}
            </button>
          ))}
        </Card>
        <Card className="overflow-y-auto p-3">
          {info ? <pre className="whitespace-pre-wrap font-mono text-[11px] text-sand">{info}</pre> : null}
          {text ? <pre className="whitespace-pre-wrap font-mono text-[11px] text-sand">{text}</pre> : null}
          {!info && !text ? <p className="text-xs text-sand/50">Clique em um arquivo para inspecionar (.ydr, .ydd, .ytd, .rpf, .meta, .xml).</p> : null}
        </Card>
      </div>
    </div>
  )
}
