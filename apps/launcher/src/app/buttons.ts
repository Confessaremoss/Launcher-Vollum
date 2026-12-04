// Receita única dos botões e segmentados do design system (v0.app): 28px, 2px de raio, borda 1px seca.
export type BtnVariant = 'secondary' | 'primary' | 'accent' | 'ghost' | 'active'
export type BtnSize = 'md' | 'lg' | 'icon'

const BASE = 'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[2px] border text-xs font-medium transition-[color,background-color,border-color,transform] duration-150 disabled:pointer-events-none disabled:opacity-40'
const SIZE: Record<BtnSize, string> = { md: 'h-7 px-2.5', lg: 'h-9 px-3', icon: 'h-7 w-7 px-0' }
const LOOK: Record<BtnVariant, string> = {
  // Principal: um por tela.
  primary: 'border-sand bg-sand text-ink hover:border-sand/85 hover:bg-sand/85 active:scale-[0.98]',
  // Destaque: ação-chave secundária.
  accent: 'border-sand/40 bg-ink-900 text-sand hover:border-sand/70 hover:bg-sand/[0.06]',
  secondary: 'border-sand/20 bg-ink-900 text-sand/75 hover:border-sand/[0.38] hover:text-sand',
  ghost: 'border-transparent text-sand/75 hover:border-sand/20 hover:text-sand',
  // Ligado / selecionado / vestido.
  active: 'border-sand/60 bg-sand/[0.08] text-sand',
}

export function btn(variant: BtnVariant = 'secondary', size: BtnSize = 'md'): string {
  return `${BASE} ${SIZE[size]} ${LOOK[variant]}`
}

/** Grupo segmentado: nunca encolhe nem quebra. */
export const segGroup = 'inline-flex h-7 shrink-0 overflow-hidden rounded-[2px] border border-sand/20'
export function segItem(on: boolean): string {
  return `h-full whitespace-nowrap px-2.5 text-xs transition-colors duration-150 ${on ? 'bg-sand/[0.08] text-sand shadow-[inset_0_-1px_0_#FAFAFA]' : 'text-sand/55 hover:text-sand'}`
}
