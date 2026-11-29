# Sirene / Lightbar (Carros, plano PRO)

## O que faz

1. Lê o `.yft` (ou `.zip` / pasta do addon) e lista os ossos `siren1`…`siren20` com a posição real no carro.
   Peças de luz pelo nome (`siren_glass*`, `extra_*`, lightbar, giroflex, strobe) aparecem em "Peças de luz" e podem ser isoladas.
2. Cada sirene: cor (presets ou qualquer cor), padrão (strobe, alternado, duplo, triplo, pulso, rotativo, fixo),
   grupo A/B (sincronia: B pisca quando A apaga), intensidade, halo (corona), facho (spot), sombras,
   deslocamento X/Y/Z (m) e rotação (°).
3. Configuração geral: ID `sirenSettings`, nome, BPM, alcance, cone e banco de som (`audioNameHash`).
4. Preview no 3D: o ponto pisca no ritmo do BPM com o mesmo padrão de 32 passos que vai para o `carcols.meta`.
5. Validação antes de exportar (itens em vermelho bloqueiam): ossos de sirene presentes, pelo menos uma ligada,
   toda sirene ligada com osso, ID 1–254, nome, BPM, limites de posição. Avisos: ID já usado no carcols do addon,
   ID abaixo de 100.
6. Exporta `<modelo>_sirene.zip` pronto para `resources/`.

## Pacote gerado

```
<modelo>/
  stream/<modelo>.yft        regravado só se algum osso de sirene foi movido/girado (senão, original)
  stream/<modelo>_hi.yft     mesmas mudanças, se existir
  stream/<modelo>.ytd        original (ou com as texturas trocadas no Texture Studio)
  data/carcols.meta          <Sirens> com o item do ID escolhido (o resto do arquivo do addon é mantido)
  data/carvariations.meta    <sirenSettings value="ID"/> no item do modelo (criado se não existir)
  data/vehicles.meta         <audioNameHash> trocado, se você escolheu um som
  data/*.meta                os outros .meta do addon, iguais
  fxmanifest.lua             data_file CARCOLS_FILE / VEHICLE_VARIATION_FILE / VEHICLE_METADATA_FILE ...
  README_SIRENE.txt
```

## Como o sirenSettings é gerado e vinculado

- O `carcols.meta` recebe, dentro de `<Sirens>`, um `<Item>` com `<id value="ID"/>` e os **20 slots em ordem**: o N-ésimo
  item acende o osso `sirenN` (slots desligados vão com luz, flash e halo zerados).
- O `carvariations.meta` liga o carro ao item: `<sirenSettings value="ID"/>` dentro do `<Item>` cujo `<modelName>` é o do carro.
- **ID:** o jogo base só diferencia 1–254 (0 e 255 são reservados; acima de 255 o número "dá a volta" e conflita).
  O VELLUM sugere um ID estável por modelo na faixa **100–254**, longe dos IDs baixos das viaturas originais.
  Se o `carcols.meta` do addon já tem um item com o mesmo ID, ele é substituído (aviso na validação). IDs de **outros**
  addons do servidor o VELLUM não enxerga: se dois carros usarem o mesmo ID, as luzes se misturam — troque e exporte de novo.

## Mover / girar ossos

- O deslocamento é no espaço do carro (X direita, Y frente, Z cima, em metros; limite ±5 m e ±180°).
- O sidecar (CodeWalker.Core) muda o osso no esqueleto (e nas cópias dos extras), refaz as matrizes do esqueleto e
  atualiza as matrizes do fragmento. Antes de gravar, ele **confere o formato** das matrizes do fragmento comparando
  com os ossos que não mudaram; se não bater, recusa e não grava nada.
- Malhas presas ao osso (ex.: o vidro da sirene) andam junto.

## Segurança (mesmo padrão do resto)

- FREE: a ferramenta aparece com selo PRO e abre o aviso de upgrade.
- Servidor: a ação `siren` custa `'pro'` → `403 recurso_pro` no FREE.
- Núcleo Rust: mover osso no `.yft` exige plano pago (confere na API); qualquer `.zip` com `carcols.meta` contendo
  `<Sirens>` é tratado como ação `siren` (PRO), seja qual for a ação que o cliente mandar.
- Limite real: `carcols.meta` é XML aberto; quem sabe escrever à mão não precisa do VELLUM. O que é protegido é a ferramenta
  (preview, validação, edição do `.yft`) e a exportação pelo Launcher.

## Limites

- **Não cria ossos novos.** "Adicionar" liga o próximo osso `sirenN` que já existe no `.yft`; "Duplicar" copia a configuração
  para ele. Para mais pontos que os ossos do modelo, adicione `sirenN` no Blender (Sollumz) ou ZModeler.
- Não gera geometria de lightbar (barra/faixas de LED). O jogo acende a luz e o halo no osso; o "vidro" que brilha é a malha do modelo.
- Mais de 20 sirenes exige o SirenSetting Limit Adjuster no cliente (fora do jogo base).
- O som vem do banco do jogo (`audioNameHash`); o VELLUM não empacota áudio próprio.

## Roteiro de teste

1. Launcher PRO → Carros → Sirene / Lightbar → abra uma viatura addon que tenha `siren1…sirenN` (ex.: um pack de polícia).
2. Confira a lista: os ossos existentes aparecem com "desligada"/padrão; os que não existem, "sem osso".
3. Ligue 4 sirenes: 2 vermelhas grupo A, 2 azuis grupo B, padrão Alternado, BPM 600 → o preview alterna vermelho/azul.
4. Mude uma para Rotativo e outra para Strobe; mova uma `dz = 0.10` → o ponto sobe no preview.
5. Escolha som POLICE3, deixe o ID sugerido. Validação sem vermelho → Exportar.
6. Abra o `.zip`: `carcols.meta` com `<id value="ID"/>` e 20 `<Item>` em `<sirens>`; `carvariations.meta` com
   `<sirenSettings value="ID"/>` no modelo; `vehicles.meta` com `POLICE3`.
7. FiveM: pasta em `resources/`, `ensure <modelo>`, spawne o carro, aperte E: luzes no padrão e som da POLICE3.
8. Com conta FREE: a ferramenta mostra PRO e o clique abre o upgrade.

## Controlador de sirene (simulador no Launcher)

Painel embaixo do 3D (botão **Controlador** na barra mostra/esconde). Som 100% sintetizado (Web Audio, sem arquivos):

| Controle | Tipo | O que faz |
|---|---|---|
| Power | liga/desliga | Cria o áudio no 1º clique (exigência do navegador); desligar zera tudo |
| Mute / Stand-by | liga/desliga | Corta o som na hora sem desligar (LED âmbar piscando) |
| Wail · Yelp · Piercer · Hi-Lo | latch (um por vez) | Wail ~4,5 s/ciclo; Yelp ~3/s; Piercer ~11/s; Hi-Lo dois tons (590/870 Hz). Clicar no ativo desliga |
| Off | — | Desliga o tom contínuo |
| Air Horn | segure | Acorde grave de corneta + ar. Modo "Horn corta" (padrão) interrompe o tom e ele volta ao soltar; "Horn soma" toca por cima |
| Manual | segure | Rotor: sobe enquanto pressionado (substitui o tom), desce devagar ao soltar |
| Peak / Hold | segure | Vai ao máximo rápido e segura; ao soltar desce e o tom volta |
| Brake | toque | Siren Brake: freia o rotor e desliga o tom |
| PA + PTT | latch + segure | PA libera o Push-to-Talk; enquanto segura, o microfone sai com filtro de megafone e a sirene corta |
| Luzes | liga/desliga | Giroflex |
| Aux 1 · 2 · 3 | latch | Strobe branco · Takedown (centro branco fixo) · Traffic advisor (varredura âmbar) |
| Volume · Pitch · Velocidade | sliders | 0–100%; 60–140%; 0,4–2,5× |

A barra giroflex (painel) e os pontos de sirene no 3D piscam no ritmo do tom: grupo A na 1ª metade do ciclo, grupo B na 2ª
(Piercer pisca na metade do ritmo para ficar visível; sem tom, 2 Hz). Atalhos (painel ligado): Q W E R tons, X Off, H Air Horn,
M Manual, K Peak, B Brake, N Mute, 1/2/3 Aux, Espaço PTT.

Limite: é preview. O som no FiveM continua sendo o banco do jogo (`audioNameHash`); o microfone depende da permissão do Windows.

## Fluxo do vídeo de referência (0.40.0)

O vídeo `tampa_strips_tutorial.mp4` mostra um editor que cria barras e faixas de luz novas. No VELLUM só entra o que
dá para gravar de verdade no `carcols.meta` e no `.yft` (ossos `sirenN` que já existem):

| No vídeo | No launcher |
|---|---|
| Fixo · Wig-wag · Pisca duplo · Alternado rápido | Fixo · Alternado · Duplo flash · Strobe (já existiam) |
| Pisca quádruplo · Todas juntas · Varredura | Novos padrões, gravados no `<sequencer>` de cada sirene (Varredura defasa 2 passos por slot) |
| Cores em par (Vermelho e azul, Âmbar e branco…) | "Cores (grupo A / grupo B)": 1ª cor no grupo A, 2ª no B, nas sirenes ligadas |
| Cor personalizada | Seletor de cor (qualquer `#RRGGBB`) |
| Copiar para o outro lado | Liga o próximo osso `sirenN` livre na posição espelhada no eixo X (rotação Y/Z invertida); o osso é movido no `.yft` e no `_hi.yft` |
| Velocidade do pisca (uma para o carro) | BPM do `sirenSettings` |
| Brilho (um para o carro) | "Brilho de todas as luzes (%)": multiplica o `<intensity>` de cada sirene (10–200%) |
| Brilho forte em cada luz | Halo (corona) |
| Mover / Girar · Apagar luz · Prévia | Campos X/Y/Z e rotação · Remover · Piscar/Parado |

Fora, por limite real (não é simulado):

- Catálogo de barras de teto, luzes extras e "dentro do carro", e a faixa desenhada: precisam de malha 3D nova e de ossos
  novos no `.yft`. O launcher não cria malha nem osso, só move os `sirenN` que o modelo já tem.
- Cor da barra (preta/branca/prata): é material de uma carcaça que o carro não tem.
- Arrastar pelo gizmo: posição e rotação continuam pelos campos numéricos.
- Pagamento de 26 tokens do vídeo: no VELLUM a sirene é recurso PRO e a exportação segue o fluxo de tokens/plano do servidor.
