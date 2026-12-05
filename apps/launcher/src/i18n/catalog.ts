// Registra os dicionários. Importado primeiro no main.tsx, antes de qualquer tela.
import en from '../locales/en.json'
import pt from '../locales/pt.json'
import es from '../locales/es.json'
import { getLocale, registerLocale } from './index'

registerLocale('en', en)
registerLocale('pt', pt)
registerLocale('es', es)
if (typeof document !== 'undefined') document.documentElement.lang = getLocale() === 'pt' ? 'pt-BR' : getLocale()
