// Versão mostrada na interface: a do build (package.json, a mesma do instalador), injetada pelo Vite.
// Fora do Vite (testes no Node) cai em 'dev'.
declare const __APP_VERSION__: string | undefined
export const DISPLAY_VERSION = typeof __APP_VERSION__ === 'string' ? `v${__APP_VERSION__}` : 'dev'
