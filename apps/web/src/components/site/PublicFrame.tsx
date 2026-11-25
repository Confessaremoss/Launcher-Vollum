import { Footer } from './footer'
import { Navbar } from './navbar'

/** Moldura das páginas públicas: navbar fixa, conteúdo e rodapé. */
export function PublicFrame({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-wine focus:px-4 focus:py-2 focus:text-sand">
        Pular para o conteúdo
      </a>
      <Navbar />
      <main id="conteudo">{children}</main>
      <Footer />
    </>
  )
}
