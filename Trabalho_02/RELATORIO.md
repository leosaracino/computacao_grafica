# Relatório — Stanford Bunny sobre mesa implícita

**Disciplina:** TCC-00291 — Computação Gráfica (IC/UFF)  
**Professor:** Marcos Lage  
**Integrantes:** Leonardo Saracino de Almeida (026031006), Yan Souto Novaes Souza (123031035), Kevin Marinho Moreira (623031056)

---

## 1. Visão geral da cena

A cena renderiza o modelo *Stanford Bunny* em tom claro (`[0.95, 0.92, 0.82]`) apoiado sobre o tampo plano de uma mesa azul (`[0.30, 0.52, 0.90]`) de laterais curvas, posicionada sobre um chão plano texturizado com ladrilhos contra um fundo sólido escuro (`[0.20, 0.20, 0.21]`). Todos os objetos da cena são estáticos.

Adotou-se um sistema de coordenadas destro com o eixo $y$ vertical: o plano do chão localiza-se em $y = 0$, a mesa se estende de $y = 0$ até $y = 1{,}6$ e o Bunny é posicionado sobre o tampo em $y = 1{,}6$.

A aplicação foi implementada em WebGPU puro, utilizando apenas os utilitários da disciplina (`webgpu.js` e `utils.js`), organizada nos seguintes módulos:

- `ply-loader.js`: leitura e *parsing* do arquivo `bun_zipper.ply`.
- `half-edge.js`: construção da estrutura *half-edge* e cálculo das normais por vértice.
- `table.js`: definição da função implícita $F(x, y, z)$ da mesa e cálculo do gradiente.
- `marching-cubes.js` e `marching-cubes-table.js`: extração da malha da mesa via *Marching Cubes* na inicialização.
- `floor.js`: geração da geometria do chão e coordenadas UV, com carregamento da textura e geração de *mipmaps* em `main.js`.
- `camera.js`: câmera orbital interativa e matrizes de visualização e projeção.
- `phong.{vert,frag}.js` e `phong-texture.{vert,frag}.js`: *shaders* de iluminação de Phong para materiais sólidos e texturizados, respectivamente.

---

## 2. Carregamento e posicionamento do Stanford Bunny

O arquivo `bun_zipper.ply` é carregado por `ply-loader.js`, que interpreta o cabeçalho até `end_header` para obter a contagem de vértices (`35.947`) e faces (`69.451`). Em seguida, o *parser* lê as coordenadas tridimensionais de cada vértice e os índices triangulares de cada face.

Com os vértices carregados, calcula-se dinamicamente a *bounding box* alinhada aos eixos para determinar o centro horizontal e a base do modelo. O posicionamento final sobre a mesa aplica uma matriz de modelagem combinando escala uniforme e translação ($M = T \cdot S$):

1. **Escala ($S$):** fator uniforme de `6.5`, ajustando as dimensões do modelo para largura `1.01` e altura `1.00`, proporcionais ao tampo da mesa.
2. **Translação ($T$):** deslocamento obtido automaticamente a partir da *bounding box* (`T = (0.109, 1.386, 0.010)`) que centraliza o modelo na origem horizontal e alinha seu ponto mais baixo ao plano superior da mesa em $y = 1{,}6$ (`sinkY = 0.0`), garantindo apoio visual contínuo sem flutuação nem penetração no tampo.

---

## 3. Estrutura half-edge e normais por vértice

Para suavizar o sombreamento do Bunny sem depender de normais pré-computadas, a malha triangular é convertida em uma estrutura *half-edge* em `half-edge.js`, composta por:

- **Vértices:** armazenam a posição 3D e uma referência `he` para uma semi-aresta incidente.
- **Faces:** armazenam uma referência para uma das três semi-arestas do triângulo.
- **Semi-arestas:** armazenam o vértice de origem, a face incidente, a próxima semi-aresta da face (`next`) e a semi-aresta oposta (`opposite`).

O emparelhamento das semi-arestas opostas é feito com auxílio de um mapa indexado pelos pares de vértices orientados, conectando arestas de sentidos opostos em tempo linear.

A normal de cada vértice é obtida percorrendo sua estrela (`estrela(v)`), somando as normais das faces incidentes — calculadas pelo produto vetorial das arestas, o que pondera naturalmente cada face pela sua área — e normalizando o vetor resultante. Dois casos particulares do `bun_zipper.ply` são tratados explicitamente:

- **223 arestas de bordo na base:** nessas arestas, `opposite === null`. Na construção dos vértices (`computeVertexHe`), prioriza-se vincular uma semi-aresta de bordo como ponto de partida do vértice; assim, ao girar pela estrela, o percurso varre todo o leque de faces incidentes até atingir a outra borda sem acessar referências nulas ou entrar em laço infinito.
- **Vértices isolados (`v.he === null`):** vértices que não pertencem a nenhuma face são detectados antes da travessia e recebem a normal padrão $(0, 1, 0)$, evitando divisões por zero (`NaN`).

---

## 4. Mesa por marching cubes

A superfície da mesa é modelada em `table.js` por uma função implícita $F(x, y, z) = 0$ com eixo $y$ vertical e convenção de sinal $F < 0$ no interior e $F > 0$ no exterior:

$$F(x, y, z) = \max\Big(x^2 + z^2 - 0{,}36 - 2{,}5(y - 0{,}8)^2,\; -y,\; y - 1{,}6\Big)$$

Essa formulação descreve um sólido de revolução de altura $1{,}6$, raio $0{,}6$ na cintura ($y = 0{,}8$), raio $1{,}4$ no topo e na base, e planos horizontais em $y = 1{,}6$ e $y = 0$, avaliados no domínio $[-1{,}6,\; 1{,}6] \times [-0{,}2,\; 1{,}8] \times [-1{,}6,\; 1{,}6]$.

A extração da malha ocorre uma única vez na inicialização da cena em `marching-cubes.js`:

- **Resolução da grade:** `72 × 45 × 72` células cúbicas. A escolha de $45$ subdivisões verticais faz com que os planos $y = 0$ e $y = 1{,}6$ passem exatamente pela metade de uma camada de células, nunca sobre os nós da grade, evitando triângulos degenerados onde $F = 0$.
- **Classificação das células:** $F$ é avaliada uma única vez por nó em um `Float64Array`. Em cada célula cúbica, os 8 cantos formam um índice de 8 bits que consulta os 256 casos possíveis da tabela clássica de Lorensen & Cline / Paul Bourke (`marching-cubes-table.js`), com orientação invertida para manter o sentido anti-horário (`ccw`) esperado pelo *back-face culling*.
- **Interpolação linear:** nas arestas cujas extremidades têm sinais opostos, a posição do corte sobre a isossuperfície é estimada por interpolação linear normalizada pelo maior módulo entre os dois valores, garantindo estabilidade numérica.
- **Compartilhamento de vértices:** cada aresta global da grade é identificada por uma chave única (nó de origem e eixo) em um `Map`, permitindo que células vizinhas reutilizem o mesmo vértice na malha indexada.
- **Cálculo das normais:** nas regiões lisas utiliza-se o gradiente analítico normalizado do termo ativo no máximo. Nas duas quinas entre os planos horizontais e a lateral curva, onde o gradiente é descontínuo, `smoothSharpEdges` recalcula a normal pela média ponderada das faces vizinhas, eliminando o serrilhado escuro nas bordas.
- **Métricas da malha gerada:** `16.610` vértices e `33.216` triângulos, gerados em `127 ms`.

---

## 5. Textura do chão

O chão é definido em `floor.js` como um plano horizontal em $y = 0$ formado por dois triângulos (quad de dimensão `16 × 16`, cobrindo $[-8, 8]$ em $x$ e $z$), com normal constante $(0, 1, 0)$ e coordenadas de textura divididas por `tileSize = 2`, gerando $8 \times 8$ repetições do padrão de ladrilhos.

Apenas o mapa de cor `Tiles074_1K-JPG_Color.jpg` (`1024 × 1024`) é carregado. Para evitar artefatos de *aliasing* (efeito *moiré*) nas regiões distantes próximas ao horizonte, toda a cadeia de *mipmaps* é gerada na inicialização utilizando `OffscreenCanvas`.

Na GPU, o *sampler* é configurado com modo de endereçamento `repeat` em ambas as direções (`addressModeU` e `addressModeV`) e filtragem trilinear (`linear` para magnificação, minificação e *mipmaps*). No *fragment shader* (`phong-texture.frag.js`), a textura é amostrada com `textureSample` e utilizada diretamente como cor difusa (e ambiente) do chão no cálculo de iluminação.

---

## 6. Iluminação de Phong com duas luzes pontuais

O sombreamento utiliza o modelo de iluminação de Phong avaliado por fragmento em `phong.frag.js` (Bunny e mesa) e `phong-texture.frag.js` (chão), somando as componentes ambiente, difusa e especular (calculada via vetor refletido `reflect` e zerada quando a superfície não recebe luz direta), sem sombras nem reflexões.

Todos os cálculos de iluminação são executados no **espaço da câmera**, onde o observador encontra-se na origem. As posições das duas luzes pontuais são fixas no espaço do mundo e transformadas para o espaço da câmera a cada quadro; as normais interpoladas são renormalizadas no *fragment shader* antes do cálculo das intensidades.

**Luzes pontuais (coordenadas no mundo) e luz ambiente:**

| Luz | Posição $(x, y, z)$ | Cor / Intensidade |
| :--- | :--- | :--- |
| Luz 1 | `(3.0, 5.0, 3.0)` | `(0.70, 0.70, 0.70)` |
| Luz 2 | `(-4.0, 3.5, -2.0)` | `(0.34, 0.38, 0.44)` |
| Ambiente global | — | `(1.00, 1.00, 1.00)` |

**Materiais:**

| Objeto | Cor base (RGB) | $k_a$ | $k_d$ | $k_s$ | Expoente ($n$) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Stanford Bunny | `(0.95, 0.92, 0.82)` | `0.20` | `0.75` | `0.15` | `32.0` |
| Mesa implícita | `(0.30, 0.52, 0.90)` | `0.20` | `0.75` | `0.15` | `24.0` |
| Chão | Amostra de `Tiles074_1K-JPG_Color.jpg` | `0.20` | `0.80` | `0.20` | `24.0` |

Os coeficientes especulares reduzidos mantêm o brilho discreto, preservando a leitura das formas e da textura do chão.

---

## 7. Câmera, projeção e interação

A matriz de visualização é construída via `LookAt` com uma câmera orbital mantendo o ponto focal fixo no centro de interesse da cena em `[0, 1.5, 0]`, iniciando com distância `6.0`, azimute de `35°` e elevação de `20°`. A interação permite ajustar a distância da câmera (`radius`, entre `2.5` e `15.0`) através da roda do mouse (*scroll*), rotacionar a órbita ao redor do alvo clicando e arrastando, e alternar a visualização da mesa em modo *wireframe* (`line-list`) pressionando a tecla `M`.

A matriz de projeção utiliza projeção perspectiva (`fovy` de $45^\circ$, `near = 0.1`, `far = 50.0`) configurada com a razão de aspecto real do *canvas* (`width / height`). O *render pass* utiliza teste de profundidade habilitado (`depth: true`, textura de profundidade no formato `depth24plus`), assegurando a correta oclusão entre o Bunny, a mesa e o chão em qualquer ângulo de visão.

---

## 8. Imagens

![Vista geral da cena com o Stanford Bunny sobre a mesa implícita](imagens/coelho1.png)  
*Figura 1 — Vista geral da composição: Stanford Bunny apoiado no topo da mesa azul sobre o chão texturizado, iluminados por duas luzes pontuais.*

![Vista aproximada destacando o apoio no tampo e as normais do Bunny](imagens/coelho2.png)  
*Figura 2 — Vista aproximada evidenciando a continuidade das normais calculadas pela estrutura half-edge, o apoio da base do Bunny em $y = 1{,}6$ e a borda da malha gerada por Marching Cubes.*

![Vista afastada destacando o chão texturizado com mipmaps](imagens/coelho3.png)  
*Figura 3 — Vista afastada exibindo a repetição da textura do chão sem artefatos de aliasing ao fundo.*

![Vista de frente com a mesa em wireframe](imagens/coelho4.png)  
*Figura 4 — Vista de frente exibindo a malha da mesa em modo wireframe (tecla M).*

---

## 9. Execução

Ver [README.md](README.md).