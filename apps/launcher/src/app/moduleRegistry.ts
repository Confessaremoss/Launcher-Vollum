// Categorias da barra lateral. Cada categoria expande e mostra as ferramentas dela.
// Para adicionar um módulo novo (ex.: tatuagens), basta uma entrada aqui e a tela no AppShell.

export type AppRoute =
  | 'overview'
  | 'animator'
  | 'weapons'
  | 'texture'
  | 'meta'
  | 'asset-explorer'
  | 'clothing'
  | 'vehicle'
  | 'sirens'
  | 'livery'
  | 'handling'
  | 'tattoo'
  | 'vault'
  | 'account'
  | 'licenses'
  | 'devices'

export type NavTool = { route: AppRoute; label: string; shortcut?: string; soon?: boolean }
export type NavCategory = { id: string; label: string; tools: NavTool[] }

export const CATEGORIES: NavCategory[] = [
  {
    id: 'armas',
    label: 'Armas',
    tools: [
      { route: 'animator', label: 'Gun Animator', shortcut: '1' },
      { route: 'weapons', label: 'Arma e Export', shortcut: '2' },
      { route: 'texture', label: 'Texturas', shortcut: '3' },
      { route: 'meta', label: 'Meta & Inventory', shortcut: '4' },
    ],
  },
  {
    id: 'roupas',
    label: 'Roupas',
    tools: [
      { route: 'asset-explorer', label: 'VELLUM Explorer', shortcut: '5' },
      { route: 'clothing', label: 'Cloth Studio', shortcut: '6' },
    ],
  },
  {
    id: 'carros',
    label: 'Carros',
    tools: [
      { route: 'vehicle', label: 'Vehicle Editor', shortcut: '8' },
      { route: 'sirens', label: 'Sirene / Lightbar' },
      { route: 'livery', label: 'Texture Studio', shortcut: '9' },
      { route: 'handling', label: 'Handling', shortcut: '0' },
    ],
  },
  {
    id: 'tatuagens',
    label: 'Tatuagens',
    tools: [{ route: 'tattoo', label: 'Criador de Tatuagens' }],
  },
  {
    id: 'vault',
    label: 'Cloud Vault',
    tools: [{ route: 'vault', label: 'Meus arquivos', shortcut: '7' }],
  },
]

export const ACCOUNT_TOOLS: NavTool[] = [
  { route: 'account', label: 'Conta' },
  { route: 'licenses', label: 'Licenças' },
  { route: 'devices', label: 'Dispositivos' },
]

/**
 * Plano FREE: só VELLUM Explorer, Cloth Studio e Handling (+ início e conta). O resto é PRO.
 * A trava na interface é só para guiar: o servidor recusa exportar arma, veículo e tatuagem no FREE
 * (custo 'pro') e o núcleo Rust confere o plano no servidor antes dos recursos pagos.
 */
export const FREE_ROUTES: ReadonlySet<AppRoute> = new Set<AppRoute>(['overview', 'asset-explorer', 'clothing', 'handling', 'account', 'licenses', 'devices'])
export const routeAllowed = (route: AppRoute, paid: boolean) => paid || FREE_ROUTES.has(route)
