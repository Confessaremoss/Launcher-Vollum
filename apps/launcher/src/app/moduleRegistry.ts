export const WORKSPACE_MODULES = [
  { id: 'weapons', label: 'Armas' },
  { id: 'animator', label: 'Gun Animator' },
  { id: 'clothing', label: 'Roupas & EUP' },
  { id: 'asset-explorer', label: 'Asset Explorer' },
] as const

export type WorkspaceModuleId = (typeof WORKSPACE_MODULES)[number]['id']

export type AppRoute =
  | 'overview'
  | WorkspaceModuleId
  | 'texture'
  | 'meta'
  | 'vault'
  | 'account'
  | 'licenses'
  | 'devices'
