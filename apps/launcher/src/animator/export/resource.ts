// Orquestrador do export: pega projeto + weapon → gera ZIP → oferece download.
import { createZip, downloadBlob } from './zip'
import { generateResource } from './files'
import type { Project, WeaponConfig } from '../types'

export interface ExportResult {
  blob: Blob
  filename: string
  weaponCode: string
}

/** Gera o ZIP do resource FiveM a partir do projeto .vellum. */
export async function buildResourceZip(project: Project, weapon: WeaponConfig): Promise<ExportResult> {
  const { resource } = generateResource(project, weapon)
  const entries = resource.map(r => ({
    name: r.path,
    data: new TextEncoder().encode(r.content),
  }))
  const zipBytes = await createZip(entries)
  const blob = new Blob([zipBytes], { type: 'application/zip' })
  const code = (weapon.code || 'WEAPON_CUSTOM').toUpperCase()
  return { blob, filename: `${code}_resource.zip`, weaponCode: code }
}

/** Exporta e dispara download via <a download> (funciona no Tauri WebView2). */
export async function exportAndDownload(project: Project, weapon: WeaponConfig): Promise<ExportResult> {
  const result = await buildResourceZip(project, weapon)
  downloadBlob(result.blob, result.filename)
  return result
}