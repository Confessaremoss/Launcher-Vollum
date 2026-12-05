// Abrir a arma a partir de um arquivo, igual em qualquer tela (Gun Animator, Texturas).
import { api } from '../api'
import { UserError } from '../messages'

export async function readWeaponModel(file: File): Promise<{ name: string; buffer: ArrayBuffer; glbName: string }> {
  const lower = file.name.toLowerCase()
  if (lower.endsWith('.ytd')) throw new UserError('Abra o .ydr (e o .ytd correspondente, se houver) para ver a arma. O .ytd sozinho não tem geometria.')
  if (lower.endsWith('.ydr')) {
    const ydr = new Uint8Array(await file.arrayBuffer())
    const glb = await api.ydrToGlb(ydr).catch(() => { throw new UserError('Não foi possível abrir esse arquivo. Confirme que o .ydr é um drawable válido.') })
    return { name: file.name, buffer: glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength) as ArrayBuffer, glbName: file.name.replace(/\.ydr$/i, '.glb') }
  }
  if (!/\.(glb|gltf|fbx|obj)$/i.test(lower)) throw new UserError('Formato não suportado. Use .glb, .gltf, .fbx, .obj ou .ydr.')
  return { name: file.name, buffer: await file.arrayBuffer(), glbName: file.name }
}
