import { tr } from '../i18n/index.ts'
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
  | 'livery'
  | 'handling'
  | 'tattoo'
  | 'vault'
  | 'weapon-pack'
  | 'plush'
  | 'account'
  | 'licenses'
  | 'devices'

export type NavTool = { route: AppRoute; label: string; shortcut?: string; soon?: boolean }
export type NavCategory = { id: string; label: string; tools: NavTool[] }

export const CATEGORIES: NavCategory[] = [
  {
    id: 'armas',
    label: tr('Armas'),
    tools: [
      { route: 'animator', label: tr('Gun Animator'), shortcut: '1' },
      { route: 'weapons', label: tr('Arma e Export'), shortcut: '2' },
      { route: 'texture', label: tr('Texturas'), shortcut: '3' },
      { route: 'meta', label: tr('Meta & Inventory'), shortcut: '4' },
      { route: 'weapon-pack', label: tr('Pack de armas') },
    ],
  },
  {
    id: 'roupas',
    label: tr('Roupas'),
    tools: [
      { route: 'asset-explorer', label: tr('VELLUM Explorer'), shortcut: '5' },
      { route: 'clothing', label: tr('Cloth Studio'), shortcut: '6' },
    ],
  },
  {
    id: 'carros',
    label: tr('Carros'),
    tools: [
      { route: 'vehicle', label: tr('Vehicle Editor'), shortcut: '8' },
      { route: 'livery', label: tr('Texture Studio'), shortcut: '9' },
      { route: 'handling', label: tr('Handling'), shortcut: '0' },
    ],
  },
  {
    id: 'tatuagens',
    label: tr('Tatuagens'),
    tools: [{ route: 'tattoo', label: tr('Criador de Tatuagens') }],
  },
  {
    id: 'pelucias',
    label: tr('Pelúcias'),
    tools: [{ route: 'plush', label: tr('Pack de pelúcias') }],
  },
  {
    id: 'vault',
    label: tr('Cloud Vault'),
    tools: [{ route: 'vault', label: tr('Meus arquivos'), shortcut: '7' }],
  },
]

export const ACCOUNT_TOOLS: NavTool[] = [
  { route: 'account', label: tr('Conta') },
  { route: 'licenses', label: tr('Licenças') },
  { route: 'devices', label: tr('Dispositivos') },
]

/**
 * Plano FREE: só VELLUM Explorer, Cloth Studio e Handling (+ início e conta). O resto é PRO.
 * A trava na interface é só para guiar: o servidor recusa exportar arma, veículo e tatuagem no FREE
 * (custo 'pro') e o núcleo Rust confere o plano no servidor antes dos recursos pagos.
 */
export const FREE_ROUTES: ReadonlySet<AppRoute> = new Set<AppRoute>(['overview', 'asset-explorer', 'clothing', 'handling', 'account', 'licenses', 'devices'])
export const routeAllowed = (route: AppRoute, paid: boolean) => paid || FREE_ROUTES.has(route)
