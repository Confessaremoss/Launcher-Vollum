export type Plan = {
  id: 'FREE' | 'PRO' | 'STUDIO' | 'ENTERPRISE'
  tagline: string
  price: string
  items: string[]
  featured?: boolean
}

export const plans: Plan[] = [
  {
    id: 'FREE',
    tagline: 'Para conhecer o fluxo e montar a primeira arma.',
    price: 'Grátis',
    items: ['Gun Animator com 1 projeto aberto', 'Exportação com marca d’água', 'Efeitos básicos de disparo', '1 PC'],
  },
  {
    id: 'PRO',
    tagline: 'Para quem entrega armas para servidores toda semana.',
    price: 'Sob solicitação',
    items: ['Projetos ilimitados', 'Efeitos completos: imagens, rastro, traçantes', 'Editor de dano e weapons.meta', 'Exportação limpa para FiveM', '1 PC'],
    featured: true,
  },
  {
    id: 'STUDIO',
    tagline: 'Para equipes pequenas dividindo o mesmo acervo.',
    price: 'Sob solicitação',
    items: ['Tudo do PRO', 'Cloud Vault compartilhado', 'Histórico de versões por arma', 'Até 3 licenças, uma por PC'],
  },
  {
    id: 'ENTERPRISE',
    tagline: 'Para servidores grandes com produção própria.',
    price: 'Sob medida',
    items: ['Tudo do STUDIO', 'Licenças sob medida', 'Pacotes de exportação customizados', 'Canal direto com a equipe'],
  },
]
