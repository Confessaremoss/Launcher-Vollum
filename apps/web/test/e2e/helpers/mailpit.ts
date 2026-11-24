const MAILPIT = 'http://127.0.0.1:54324'

type Search = { messages: Array<{ ID: string }> }
type Message = { HTML: string; Text: string }

/** Espera o e-mail chegar no Mailpit do Supabase local e devolve o link de confirmação. */
export async function confirmationLink(email: string, timeoutMs = 20_000): Promise<string> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)
    const found = (await res.json()) as Search
    const id = found.messages[0]?.ID
    if (id) {
      const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as Message
      const href = /href="([^"]*\/auth\/confirm[^"]*)"/.exec(msg.HTML)?.[1]
      if (href) return href.replaceAll('&amp;', '&')
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error(`e-mail para ${email} não chegou`)
}
