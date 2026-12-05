// Tokens do plano FREE: cada exportação tem um custo; recursos 'pro' são exclusivos dos planos pagos.
// Planos pagos (pro, studio, enterprise) não gastam tokens e exportam sem marca d'água.
export const FREE_ALLOWANCE = 100
export const FREE_PERIOD_DAYS = 30

export const TOKEN_COSTS = {
  cloth: 15, // roupa (.ydd/.ytd/addon)
  texture: 10, // textura, livery, UV map
  handling: 10, // handling.meta
  // FREE só usa VELLUM Explorer, Cloth Studio e Handling: o resto é exclusivo dos planos pagos.
  tattoo: 'pro',
  weapon: 'pro', // arma (.ydr/.ytd/.ycd)
  weapon_pack: 'pro', // pack com 1+ armas (mescla de resources)
  plush_pack: 'pro', // pack de pelúcias (.ydr/.ytd/.ycd + .ytyp gerado)
  vehicle: 'pro', // veículo (.yft/.ytd)
  vehicle_pro: 'pro', // blindagem 32–128 tiros / Full e edição do _hi.yft
  siren: 'pro', // Sirene/Lightbar (carcols.meta + ossos de sirene)
  psd_sync: 'pro',
  project: 0, // salvar projeto: sem custo, mas com marca no FREE
  raw: 0, // arquivo original sem edição (Explorer, Vault, print do preview)
} as const satisfies Record<string, number | 'pro'>

export type TokenAction = keyof typeof TOKEN_COSTS
export const isTokenAction = (a: unknown): a is TokenAction => typeof a === 'string' && Object.hasOwn(TOKEN_COSTS, a)
