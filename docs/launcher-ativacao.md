# Launcher: ativação por E-mail + Key, planos e teste ponta a ponta

## Fluxo ao abrir

1. Splash.
2. Sessão salva (refresh token no cofre do Windows)? O Launcher confere no servidor se há **licença ativa presa a este PC**.
   - Sem sessão, sessão inválida ou sem key ativa neste PC → tela **Ativação** (E-mail + Key).
   - Erro de rede ao conferir → tela de Ativação (fail-closed).
3. `POST /v1/key/login` (assinado pela chave do dispositivo, TPM quando existe) → o banco, numa transação só:
   - confere o e-mail da conta dona da key;
   - key sem dono + e-mail novo → a API cria a conta (só e-mail, sem senha) e repete;
   - key sem dono + conta que já tem key → recusa (`conta_ja_tem_key`); keys novas são resgatadas em Licenças;
   - resgata (uso único ou vários usos), prende a key a este PC (HWID) e cria a sessão (`aal = 'key'`);
   - se qualquer passo falha, nada fica gravado;
   - 10 falhas em 15 min por IP ou por PC → `muitas_tentativas`.
4. Launcher liberado conforme o plano.

## Planos

| Plano | Abas | Tokens |
|---|---|---|
| FREE (key grátis do Discord ou key FREE do admin) | Início, VELLUM Explorer, Cloth Studio, Handling, Conta/Licenças/Dispositivos | 100 a cada 30 dias (ou ∞ / saldo definido pela key). Roupa 15, textura 10, handling 10 |
| PRO / STUDIO / ENTERPRISE | Todas | Ilimitado, sem marca d'água |

Trava em camadas:
- **Interface:** ferramenta PRO aparece com selo PRO; clique abre o aviso de upgrade; plano que cai fecha a ferramenta aberta.
- **Servidor:** exportar arma, veículo e tatuagem custa `'pro'` → `403 recurso_pro` no FREE, mesmo com launcher modificado.
- **Núcleo Rust:** recursos pagos (PSD live-sync, edição de vidro 123/_hi) conferem o plano na API antes.

## Esquema (o que importa para E-mail + Key + Plano)

```
auth.users            id, email                       conta (sem senha quando criada pela key)
public.licenses       id, key_hash (sha256), key_hint, product_id ('free'|'pro'|'studio'|'enterprise'),
                      status ('available'|'blocked'|'revoked'|'pending'|'rejected'), user_id, device_id,
                      activated_at, expires_at, duration_days, max_uses, uses, parent_id,
                      tokens_mode ('plan'|'unlimited'|'amount'), tokens_amount, redeem_by, discord_user_id
public.devices        id, user_id, public_key (HWID do Launcher), name, tpm_backed, revoked_at
public.device_bans    public_key, reason                 HWID banido
public.launcher_sessions  user_id, device_id, access_hash, refresh_hash, session_public_key,
                      aal ('aal1'|'aal2'|'key'), expirações, revoked_at
public.token_wallets  user_id, balance, period_start, unlimited
public.token_ledger   extrato append-only
public.launcher_key_attempts  ip, public_key, ok, at   (limite de tentativas)
```

A key nunca é guardada em texto: só o sha256 (`key_hash`) e os 4 últimos caracteres (`key_hint`).

## Versão

A interface mostra **0.0.0.0** (`apps/launcher/src/app/version.ts`). O número do instalador continua subindo
(0.37.0 …) porque o Windows não instala versão menor por cima; os links da release usam esse número.

## Testar ponta a ponta antes de vender

1. **Banco e API (local):** `supabase start`, depois `pnpm -r test` (inclui pgTAP `16_key_login.test.sql` e
   `15_keys_advanced.test.sql`) e os testes da API (`packages/launcher-api`).
2. **Gerar keys:** site → `/admin/keys` (admin com 2FA). Gere 1 key FREE e 1 key PRO de uso único.
3. **Conta nova:** instale o `.exe`, abra, digite um e-mail novo + a key FREE → entra; só Explorer, Cloth Studio
   e Handling abertos; o resto com selo PRO.
4. **Key presa ao PC:** em outro PC (ou VM), mesmo e-mail + mesma key → `Esta licença já está presa a outro PC`.
5. **E-mail errado:** e-mail de outra pessoa + a key → `E-mail ou key inválidos`.
6. **Upgrade:** dentro do Launcher, Licenças → resgatar a key PRO → ativar → todas as abas liberadas.
7. **Exportar:** Cloth Studio com FREE debita tokens (moedinha cai); Vehicle Editor com PRO exporta sem marca.
8. **Blindagem:** Vehicle Editor → Blindagem → Detectar + selecionar → escolha "32 tiros" → **Aplicar** → Exportar.
   No pacote: `.yft` com vidro 123 + `client/vellum_armor.lua` com `hits = 32` para cada vidro.
9. **Bloqueio:** admin → Licenças → Bloquear a key → reabrir o Launcher cai na tela de Ativação.
10. **Ban de HWID:** admin → Usuários → Ver PCs → Banir HWID → o Launcher recusa na hora (`dispositivo_banido`).

## Limites reais

- Sem senha, quem tem **e-mail + key** entra — mas só no PC onde a key foi ativada (HWID). Key vazada não abre em
  outro PC; o admin pode bloquear ou revogar.
- O "HWID" é a chave de dispositivo do Launcher (TPM quando existe), não a placa-mãe. Formatar o Windows gera outra;
  aí a key precisa de reset de HWID pelo admin.
- A conta criada pela key não tem senha no site. Para usar o site (painel), ela precisa de senha (fluxo de
  "esqueci a senha" ainda não existe).
- Proteção dos arquivos exportados: ver `docs/admin-e-bot.md` (PRO Shield é pacote limpo; criptografia real é o Cfx Escrow,
  que também não é inquebrável).
