# Painel admin e bot do Discord

## Painel admin (site)

Fica no próprio site, em `/admin`. Não é um app separado.

**Quem entra.** Só quem está em `private.admins` e com sessão 2FA (`aal2`).

- Não admin recebe **404**: nem fica sabendo que a área existe.
- Admin sem 2FA é mandado ativar o 2FA antes.

**Onde a regra é conferida.** No banco, e não só na tela. Toda ação chama uma função `admin_*` que roda `private.require_admin()`. Uma chamada direta à API, sem passar pelo site, é recusada do mesmo jeito.

**Senhas.** Ficam no Supabase Auth, guardadas com bcrypt. O VELLUM nunca vê nem guarda a senha.

### Primeiro admin

O primeiro admin só pode ser criado pelo SQL Editor do Supabase. Depois disso, promova os outros pela tela **Admins**.

1. Crie a conta pelo site normalmente.
2. Ative o 2FA nela.
3. No SQL Editor, rode:

```sql
insert into private.admins (user_id)
select id from auth.users where email = 'seu@email.com';
```

### O que o painel faz

| Tela | Ações |
|---|---|
| Visão geral | Números gerais |
| Licenças | Filtrar por estado (ativa, pendente, bloqueada, vencida, revogada, recusada); aprovar ou recusar pedidos; trocar plano e prazo; **resetar HWID**; **bloquear/desbloquear**; revogar; mudar os tokens da key antes da ativação; ajustar os tokens do dono |
| Gerar keys | Keys de **qualquer plano, inclusive FREE**; prazo ou vitalícia; **uso único ou vários usos** (N contas ou ilimitada); **tokens do plano, ∞ ou saldo definido**; prazo opcional para resgatar. Aparecem uma única vez. Com "Nova key / upgrade" a key já sai com dono |
| Usuários | Buscar contas; banir ou desbanir **conta**; ver PCs (HWID); **banir ou desbanir HWID**; desconectar PC; **tokens: setar, somar, zerar, ilimitado, voltar a contar** (direto no card); ver os últimos lançamentos; gerar key para o usuário; remover admin |
| Admins | Promover por e-mail; remover admin (nunca você mesmo, nem o último) |
| Auditoria | Log append-only de licenças, dispositivos, tokens, bans e admins |

### HWID

O "HWID" é a chave de dispositivo do Launcher (`devices.public_key`). Fica no TPM quando o PC tem um.

- **O que conta como o mesmo PC:** a mesma chave vale para todas as contas do mesmo usuário do Windows naquele PC.
- **O que gera outra:** formatar o Windows ou trocar de usuário do Windows.
- **Por que não é a placa-mãe:** ID de placa-mãe é trivial de falsificar.

**Banir HWID** bloqueia na hora:

- o PC não conecta mais;
- as sessões dele caem;
- as contas que usam esse PC param de funcionar nele.

## Key grátis e tokens do FREE

**Sem key grátis ativada no PC = 0 tokens.** O FREE continua podendo abrir e visualizar tudo.

**O que a key grátis libera:** 100 tokens a cada 30 dias.

**Ativação:** no Launcher, em Licenças → Ativar. O Launcher resgata a key e já ativa no PC.

**Ao ativar, a key fica presa àquele HWID para sempre.** Não existe opção de desvincular, nem para o usuário nem no painel. Só o admin pode resetar o HWID de uma licença.

**Limites da key grátis:**

- uma por HWID, em qualquer conta;
- uma por conta;
- uma por conta do Discord.

**Upgrade:** o usuário ativa a key PRO nova. A licença grátis continua presa ao mesmo PC.

### Keys avançadas e tokens

| Opção | O que faz |
|---|---|
| Uso único | 1 resgate. É o padrão (igual às keys antigas). |
| Vários usos | Cada conta resgata 1 vez; para no limite (0 = ilimitada). Vale **1 vez por PC**: outra conta no mesmo PC recebe `key_ja_usada_neste_pc`. Nunca tem dono. |
| Tokens do plano | FREE: 100 a cada 30 dias. Pago: ilimitado. |
| Tokens ∞ | FREE sem contagem enquanto a key estiver ativa no PC. Continua com marca d'água e sem recursos PRO. |
| Saldo definido | Soma N tokens ao saldo na primeira ativação (lote). Não conta como "a key grátis" do PC. |
| Resgatar até | Depois da data, `key_vencida`. |
| Bloquear | Reversível. Bloqueada não resgata, não ativa e não vale para o plano/tokens. |

Tokens da conta pelo admin: **setar** (saldo exato), **somar**, **zerar**, **ilimitado** (vale mesmo sem key grátis) e **voltar a contar**. A virada do ciclo de 30 dias nunca baixa um saldo maior que 100; só completa até 100. "Zerar" vale para o ciclo atual: no próximo, o FREE com key volta a 100.

Os planos são os da tabela `products` (FREE, PRO, STUDIO, ENTERPRISE). "Plano customizado" = escolher o plano e as regras de tokens/uso da key; criar um plano novo de verdade exige mudar o código de planos (não é pelo painel).

## Bot do Discord (`/key`)

**Onde roda.** É a Edge Function `discord-bot`, no endpoint de Interactions do Discord. Não precisa de servidor ligado 24h.

**Proteções:**

- toda requisição tem a assinatura Ed25519 conferida;
- requisição com mais de 5 minutos é recusada;
- conta do Discord com menos de 7 dias é recusada;
- uma key por conta do Discord, para sempre (o banco garante);
- teto global de 120 keys por hora.

**O que fica registrado:** o ID do Discord de quem gerou fica salvo na licença.

### Configurar

1. **Criar a aplicação.** Em https://discord.com/developers/applications, crie uma aplicação e adicione um Bot. Anote:
   - o **Application ID**;
   - a **Public Key**;
   - o **token do bot**.
2. **Configurar os secrets** da Edge Function no painel do Supabase (Edge Functions → Secrets). Não coloque nada disso no código.
   - `DISCORD_PUBLIC_KEY` = a Public Key (64 caracteres hex). É obrigatória.
   - `DISCORD_GUILD_ID` é opcional e só aceita o comando no seu servidor. Recomendado.
   - `DISCORD_MIN_ACCOUNT_AGE_DAYS` é opcional; o padrão é 7.
   - `VELLUM_SITE_URL` já existe e é usado para o link de download.
3. **Apontar o Discord para a função.** No Developer Portal, em General Information → **Interactions Endpoint URL**, coloque:
   `https://<projeto>.supabase.co/functions/v1/discord-bot`
   O Discord manda um PING para testar e a função responde.
4. **Registrar o comando** (uma vez). Rode na sua máquina; o token do bot não sai dela:
   ```
   DISCORD_APP_ID=... DISCORD_BOT_TOKEN=... DISCORD_GUILD_ID=... node tools/discord-register.mjs
   ```
5. **Convidar o bot.** Use o link OAuth2 com o escopo `applications.commands` (e `bot`).

**Sem `DISCORD_PUBLIC_KEY` configurada, a função recusa tudo com 401.** Isso é proposital: na dúvida, ela bloqueia em vez de liberar.

## Limites honestos

- **O HWID não é um ID de hardware real.** Quem formatar o Windows ganha um HWID novo. Aí ainda precisa de outra conta do Discord com mais de 7 dias para pegar outra key. Isso dificulta o farm, mas não o elimina.
- **Ban de HWID e ban de conta são independentes.** Use os dois quando for o caso.
