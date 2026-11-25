// Exportador ZIP "store" (sem compressão) — zero dependências, CRC32 puro, válido para <a download>.
export interface ZipEntry { name: string; data: Uint8Array; mtime?: Date }

const CRC32_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let j = 0; j < 8; j++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[i] = c >>> 0
  }
  return t
})()

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff
  for (const b of buf) c = CRC32_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function u16(n: number): Uint8Array { const a = new Uint8Array(2); new DataView(a.buffer).setUint16(0, n, true); return a }
function u32(n: number): Uint8Array { const a = new Uint8Array(4); new DataView(a.buffer).setUint32(0, n, true); return a }

function dosDateTime(d = new Date()): [number, number] {
  const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate()
  const h = d.getHours(), min = d.getMinutes(), s = Math.floor(d.getSeconds() / 2)
  const date = ((y - 1980) << 9) | (m << 5) | day
  const time = (h << 11) | (min << 5) | s
  return [date, time]
}

export async function createZip(entries: ZipEntry[]): Promise<Uint8Array> {
  const parts: Uint8Array[] = []
  let offset = 0
  const central: Uint8Array[] = []

  for (const e of entries) {
    const name = new TextEncoder().encode(e.name)
    const [date, time] = dosDateTime(e.mtime)
    const crc = crc32(e.data)
    const compressedSize = e.data.length
    const uncompressedSize = e.data.length

    // Local file header
    const lfh = new Uint8Array(
      30 + name.length + 0 // extra field length = 0
    )
    const lfhView = new DataView(lfh.buffer)
    lfhView.setUint32(0, 0x04034b50, true) // signature
    lfhView.setUint16(4, 20, true) // version needed (2.0)
    lfhView.setUint16(6, 0, true) // general purpose bit flag
    lfhView.setUint16(8, 0, true) // compression method (store)
    lfhView.setUint16(10, time, true)
    lfhView.setUint16(12, date, true)
    lfhView.setUint32(14, crc, true)
    lfhView.setUint32(18, compressedSize, true)
    lfhView.setUint32(22, uncompressedSize, true)
    lfhView.setUint16(26, name.length, true)
    lfhView.setUint16(28, 0, true)
    lfh.set(name, 30)
    parts.push(lfh)
    parts.push(e.data)
    offset += lfh.length + e.data.length

    // Central directory record
    const cdr = new Uint8Array(46 + name.length)
    const cdrView = new DataView(cdr.buffer)
    cdrView.setUint32(0, 0x02014b50, true)
    cdrView.setUint16(4, 45, true) // version made by (4.5)
    cdrView.setUint16(6, 20, true)
    cdrView.setUint16(8, 0, true)
    cdrView.setUint16(10, 0, true)
    cdrView.setUint16(12, time, true)
    cdrView.setUint16(14, date, true)
    cdrView.setUint32(16, crc, true)
    cdrView.setUint32(20, compressedSize, true)
    cdrView.setUint32(24, uncompressedSize, true)
    cdrView.setUint16(28, name.length, true)
    cdrView.setUint16(30, 0, true) // extra field length
    cdrView.setUint16(32, 0, true) // file comment length
    cdrView.setUint16(34, 0, true) // disk number start
    cdrView.setUint16(36, 0, true) // internal file attributes
    cdrView.setUint32(38, 0x81a40000, true) // external file attributes (normal file)
    cdrView.setUint32(42, offset - lfh.length - e.data.length, true) // relative offset of local header
    cdr.set(name, 46)
    central.push(cdr)
  }

  // End of central directory record
  const totalEntries = entries.length
  const centralStart = offset
  const centralSize = central.reduce((s, c) => s + c.length, 0)
  const eocd = new Uint8Array(22)
  const eocdView = new DataView(eocd.buffer)
  eocdView.setUint32(0, 0x06054b50, true)
  eocdView.setUint16(4, 0, true)
  eocdView.setUint16(6, 0, true)
  eocdView.setUint16(8, totalEntries, true)
  eocdView.setUint16(10, totalEntries, true)
  eocdView.setUint32(12, centralSize, true)
  eocdView.setUint32(16, centralStart, true)
  eocdView.setUint16(20, 0, true)

  parts.push(...central, eocd)
  const total = parts.reduce((s, p) => s + p.length, 0)
  const out = new Uint8Array(total)
  let pos = 0
  for (const p of parts) { out.set(p, pos); pos += p.length }
  return out
}

/** Helper p/ download via <a download> no Tauri (blob: URL). */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}