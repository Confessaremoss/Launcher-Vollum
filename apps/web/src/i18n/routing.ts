import { defineRouting } from 'next-intl/routing'

export const routing = defineRouting({
  locales: ['pt-BR', 'en'],
  defaultLocale: 'pt-BR',
  localePrefix: 'as-needed',
  // Abre em português mesmo com o navegador em inglês; quem quiser troca no seletor.
  localeDetection: false,
})
