export type WorkspaceTab =
  | 'overview'
  | 'weapons'
  | 'animator'
  | 'texture'
  | 'meta'
  | 'vault'
  | 'clothing'
  | 'asset-explorer'

export type NavigationGroup = {
  title: string | null
  items: Array<{ id: WorkspaceTab; label: string }>
}

export const WORKSPACE_NAVIGATION: NavigationGroup[] = [
  { title: null, items: [{ id: 'overview', label: 'Início' }] },
  {
    title: 'Armas',
    items: [
      { id: 'weapons', label: 'Weapon Studio' },
      { id: 'animator', label: 'Gun Animator' },
      { id: 'meta', label: 'Meta & Inventory' },
    ],
  },
  { title: 'Texturas', items: [{ id: 'texture', label: 'Texture & Shader Lab' }] },
  { title: 'Projetos', items: [{ id: 'vault', label: 'Cloud Vault' }] },
  {
    title: 'Biblioteca',
    items: [
      { id: 'clothing', label: 'Roupas & EUP' },
      { id: 'asset-explorer', label: 'Asset Explorer' },
    ],
  },
]

export const ACCOUNT_NAVIGATION = [
  { id: 'account', label: 'Conta' },
  { id: 'licenses', label: 'Licenças' },
  { id: 'devices', label: 'Dispositivos' },
] as const

export type AccountTab = (typeof ACCOUNT_NAVIGATION)[number]['id']
export type AppTab = WorkspaceTab | AccountTab
