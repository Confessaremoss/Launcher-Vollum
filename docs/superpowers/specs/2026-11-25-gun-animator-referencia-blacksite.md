# Gun Animator do VELLUM: referência (Blacksite Gun Animator)

Levantado de quadros do vídeo "How to Create Custom Weapon Animations & Effects for FiveM | Blacksite Gun Animator"
(Blacksite Tutorials, 22/11/2026), que o Gabriel enviou. Objetivo dele: **as mesmas funcionalidades**, com a
identidade do VELLUM (preto/bordô/bege). Copiar funções, não nome, layout idêntico nem assets deles.

## Fluxo
1. **Open Gun**: abre a pasta da arma exportada (o vídeo mostra pasta com `.ydr` + `.ytd`, ex. `w_sb_sugarbread`).
   Topo mostra: nome, nº de triângulos, materiais e peças (ex. "189.999 triangles · 21 materials · 247 pieces").
2. Viewport 3D da arma com grid, órbita/zoom, gizmo de mover. Toggles: material / cores por peça (PART COLOURS) / GRID / PARTS ONLY.
3. Barra inferior: **EDIT | PREVIEW** e simulação de estado: WALK · SPRINT · TURN · AIM · FIRE · RELOAD · JOLT.
   "Live preview (drag the gun to swing it)".
4. Coluna esquerda: **Animated parts** + lista de **Materials** (ex. `pk_rec_d`, `pk_bar_d`, `pk_stock_d`, `pk_grip_d`).
   Selecionar peça: clicar no modelo ("MAKE PART") e agrupar triângulos numa peça animável.
5. Topo: OPEN GUN · OPEN PROJECT · SAVE (Ctrl+S) · undo/redo · **EXPORT WEAPON**.
6. Abas do painel direito: **ANIMATE · WEAPON · ATTACH · EFFECTS · GLOW**.

## ANIMATE (peças animadas)
- Peça: nome, cor, contagem de triângulos/peças.
- **Pivot** XYZ + atalhos CENTRE / TOP / BOTTOM / FRONT / BACK + "click on the model to place"; setas no viewport.
- **Rides on**: em qual peça/osso ela anda (ex. "The gun").
- **Motion** (várias por peça, "+ ADD MOTION"):
  - Loops: **Spin**, **Counter-spin**, **Rock**, **Bob/float**, **Hover**, **Shuttle**, **Orbit**, **Wobble**, **Flip**, **Tick**.
  - Linked parts: **Gear train**, **Crank and piston**, **Chain follow**.
  - Parâmetros: eixo X/Y/Z + FLIP, velocidade (°/s), ângulo por clique, cliques por segundo, tempo do clique,
    overshoot, **Plays**: Always / (no tiro, recarga…).

## WEAPON (gera o weapons.meta)
- Display name (roda de armas e inventário), Weapon code (`WEAPON_SUGARBREAD`), **Based on** (ex. "Carbine Rifle (AR-15 style)")
  com "reset stats to carbine rifle" e barras de Damage / Fire rate / Accuracy / Range / Capacity.
- Damage: dano por bala, multiplicador de headshot, impact force, penetration.
- Fire: fire rate, full auto (hold to fire), magazine size, reload speed.
- Range: max range, dano cai a partir de / até, dano que sobra no fim.
- Handling: spread, recoil shake. Ammo & sound: GTA ammo type, gun sound.

## EFFECTS ("light trails, rings, fire and tracers; todo jogador perto vê no jogo")
Cada efeito: nome, cor (paleta), **Starts at** = osso da arma (Custom point, Gun_Root, Gun_GripR, Gun_Main_Bone, Gun_Safety,
Gun_VFX_Eject, Gun_Muzzle, WAPClip, WAPSupp, WAPFlshLasr, WAPGrip, WAPScop, WAPScop_2, NM_Butt_Marker, Gun_Stock, Gun_Cock1/2,
Gun_Trigger_Pr, WAPSupp_2, WAPClip_2…) + offset XYZ ("click on the model to place").
- **Floating pictures**: imagens prontas (cartas, máscara, abóbora, fantasma, caveira, floco, coração, dinheiro, estrela,
  explosão, brilho, "HA", biscoito) + PNG próprio. Movement: **Circle around the gun** (quantidade, tamanho, distância,
  velocidade do círculo °/s, spin °/s, wobble, flicker, opacidade) ou **Burst out on each shot** (amount, size, spread área,
  spread m/s, lifetime, gravity).
- **Light trail**: rastro de luz (cores, largura).
- **Tracers**: cor do traçante, width at muzzle, range, bullet speed, tail length, fade.
- (Anéis e fogo citados na descrição.)

## ATTACH / GLOW
Não aparecem abertos nos quadros. Supor: ATTACH = componentes/props presos a ossos; GLOW = emissivo por material/peça.
Confirmar com outro vídeo antes de construir.

## EXPORT WEAPON
Gera recurso FiveM pronto. Como efeitos e peças animadas aparecem para "todo jogador perto", o export precisa de
**script client (Lua)** que desenha sprites/partículas nos ossos e anima as peças (props) em tempo real, além de
`weapons.meta`, `weaponanimations`, `fxmanifest.lua` e o stream (`.ydr`/`.ytd`, peças separadas).

## Riscos técnicos (para o plano)
1. **Ler `.ydr`/`.ytd` no launcher** (formato RSC7 compactado): o mais arriscado. Pesquisar biblioteca (CodeWalker é C#).
   Alternativas: importar `.ydr.xml` do Sollumz, ou `.glb` exportado do Blender, para o viewport.
2. **Separar peças** (MAKE PART) e reexportar `.ydr` por peça: exige escrever `.ydr`.
3. **Runtime Lua** dos efeitos/animações: viável e independente; cópia na biblioteca admin aqui (com aviso nos termos).

## Ordem sugerida
A. Viewport 3D (Three.js no launcher) + UI das 5 abas + projeto salvo (`.vellum`) usando `.glb` para destravar a UI.
B. Aba WEAPON → gera weapons.meta + fxmanifest (sem risco).
C. Runtime Lua + EFFECTS (floating pictures, trail, tracers) + preview no viewport.
D. ANIMATE (motions) no preview + no runtime.
E. Leitura/escrita de `.ydr`/`.ytd` (pesquisa primeiro).
