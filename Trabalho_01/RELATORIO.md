# Relatório — Pipa animada em WebGPU

**Disciplina:** TCC-00291 — Computação Gráfica (IC/UFF)
**Professor:** Marcos Lage

| Integrante | Matrícula |
|---|---|
| _Nome 1_ | _000000000_ |
| _Nome 2_ | _000000000_ |
| _Nome 3_ | _000000000_ |

---

## 1. Visão geral

A aplicação desenha uma pipa voando sobre um céu de cor sólida. A pipa sobe e desce continuamente com uma leve rotação, as duas fitas da cauda balançam acompanhando o movimento e a câmera segue parte do deslocamento vertical. A projeção é ortográfica.

A cena usa **somente quatro triângulos**: dois para a pipa e dois para as fitas. Não há texturas, imagens externas nem bibliotecas de renderização. Toda a geometria usa a topologia `triangle-list`.

| | | | |
|---|---|---|---|
| ![Quadro 1](imagens/quadro-1.png) | ![Quadro 2](imagens/quadro-2.png) | ![Quadro 3](imagens/quadro-3.png) | ![Quadro 4](imagens/quadro-4.png) |
| descendo, inclinada | ponto mais baixo | subindo, inclinada para o outro lado | ponto mais alto |

### Como executar

Os arquivos usam módulos ES, então precisam ser servidos por HTTP (abrir o `.html` direto pelo sistema de arquivos não funciona):

- **VS Code + Live Server** (como recomendado no repositório da disciplina): abrir `pipa/main.html` com o Live Server; ou
- **terminal:** na raiz do projeto, `python3 -m http.server` e acessar `http://localhost:8000/pipa/main.html`.

É necessário um navegador com WebGPU (Chrome ou Edge recentes, por exemplo).

## 2. Estrutura do código

```
lib/webgpu.js      wrapper do WebGPU usado em aula (sem alterações)
lib/utils.js       funções de matrizes usadas em aula (sem alterações)
pipa/main.html     página com o canvas
pipa/main.css      estilo do canvas
pipa/main.js       classes Mesh, Scene e Main
pipa/pipa.vert.js  vertex shader (WGSL)
pipa/pipa.frag.js  fragment shader (WGSL)
```

O código parte diretamente dos exemplos de aula:

- `lib/` é a mesma biblioteca do repositório da disciplina: `createCanvas`, `createProgram`, `createShape`, `createUniform`, `writeBuffer`, `createTranslationMat4`, `createRotationZMat4`, `multiplyMat4`, `createLookAtMat4` e `createOrthographicMat4`.
- A classe `Mesh` é uma versão reduzida da classe de mesmo nome da aula 09 (iluminação no fragmento): cada objeto tem seus buffers e seu próprio uniform buffer com as matrizes `model`, `view` e `projection`.
- A câmera vem do `createViewMatrix` da aula 06, que desloca `eye` e `at` juntos no eixo Y.
- A projeção vem do `createProjectionMatrix` da aula 07.
- O fundo usa a opção `clearColor` do `createCanvas`, como na aula 04.
- A classe `Main` e o laço com `requestAnimationFrame` são os mesmos de todas as aulas.

## 3. Modelagem da cena

A cena fica no plano `z = 0`, com `x` para a direita e `y` para cima. Cada objeto é descrito em **coordenadas locais** e levado ao mundo pela sua matriz de modelagem.

### Pipa (2 triângulos)

O losango tem a origem local no cruzamento das varetas, que é o ponto em torno do qual a pipa gira:

| Vértice | Coordenadas locais |
|---|---|
| topo | (0, 0.24) |
| esquerda | (−0.24, 0) |
| direita | (0.24, 0) |
| base | (0, −0.36) |

A vareta vertical (topo–base) divide o losango em dois triângulos:

- triângulo **vermelho** (0.93, 0.11, 0.14): topo, esquerda, base;
- triângulo **amarelo** (1.0, 0.85, 0.18): topo, base, direita.

Os dois triângulos formam um único `Mesh` (6 vértices), porque a pipa inteira se move com a mesma matriz.

### Fitas da cauda (2 triângulos)

Cada fita é um triângulo **laranja** (1.0, 0.5, 0.15) com o vértice de fixação na origem local:

| Vértice | Coordenadas locais |
|---|---|
| fixação | (0, 0) |
| ponta inferior | (0.025, −0.15) |
| ponta lateral | (0.12, −0.09) |

As duas fitas usam a mesma geometria, mas são dois `Mesh` diferentes, porque cada uma precisa da sua própria matriz de modelagem.

### Céu

O céu é a cor de limpeza do *render pass* (`clearColor` = (0.6, 0.83, 0.98)). Ele não é geometria, então a cena tem exatamente **4 triângulos (12 vértices)**.

### Buffers de vértices

Como nas aulas, cada `Mesh` tem dois *vertex buffers*: posições (`vec4f`, `@location(0)`) e cores (`vec4f`, `@location(1)`). A cor é a mesma nos três vértices de cada triângulo, então cada triângulo aparece com cor sólida.

## 4. Transformações de modelagem

Usamos coordenadas homogêneas e as matrizes de translação e de rotação em torno do eixo z vistas em aula:

$$
T(t_x, t_y, t_z) =
\begin{bmatrix}
1 & 0 & 0 & t_x \\
0 & 1 & 0 & t_y \\
0 & 0 & 1 & t_z \\
0 & 0 & 0 & 1
\end{bmatrix}
\qquad
R_z(\theta) =
\begin{bmatrix}
\cos\theta & -\sin\theta & 0 & 0 \\
\sin\theta & \cos\theta & 0 & 0 \\
0 & 0 & 1 & 0 \\
0 & 0 & 0 & 1
\end{bmatrix}
$$

### Pipa

$$
M_{pipa} = T(0,\ y(t),\ 0)\cdot R_z(\alpha(t))
$$

A rotação é aplicada primeiro, com a pipa ainda na origem, e só depois a translação. Nos slides, girar um objeto em torno de um ponto $p$ é $T(p)\,R_z(\theta)\,T(-p)$. Como os vértices já foram modelados com o centro de rotação na origem, $T(-p)$ é a identidade e a pipa gira em torno do cruzamento das varetas.

No código, as matrizes são compostas como nas aulas, sempre pré-multiplicando a matriz corrente (`model = multiplyMat4(X, model)`), de modo que a ordem das linhas é a ordem em que as transformações são aplicadas ao objeto:

```js
let model = createIdentityMat4();
model = multiplyMat4(rotate, model);     // 1º gira em torno da origem local
return multiplyMat4(translate, model);   // 2º leva para a altura y(t)
```

### Cauda: hierarquia de transformações

As fitas precisam continuar presas na pipa enquanto ela sobe, desce e gira. Para isso, a matriz de cada fita é construída **a partir da matriz de quem a segura**, como na pilha de matrizes vista em aula:

$$
M_{fita1} = M_{pipa}\cdot T(p_{base})\cdot R_z(\beta_1(t))
$$

$$
M_{fita2} = M_{fita1}\cdot T(p_{fita})\cdot R_z(\beta_2(t))
$$

- $p_{base} = (0, -0.36)$ é a base da pipa, em coordenadas locais da pipa.
- $p_{fita} = (0.07, -0.12)$ é um ponto na borda da primeira fita, em coordenadas locais da fita 1.
- $R_z(\beta_i)$ gira a fita em torno do seu vértice de fixação, que está na origem local.

Lendo da direita para a esquerda: a fita gira em torno do seu ponto de fixação, é levada até o ponto onde se prende e então sofre todas as transformações do objeto pai. Assim, a fita 1 herda a translação e a rotação da pipa, e a fita 2 herda as da fita 1 (e, portanto, também as da pipa). Como $\beta_1$ e $\beta_2$ são **relativos** ao pai, o ângulo total da segunda fita é $\alpha + \beta_1 + \beta_2$.

## 5. Animação

`Main.draw()` desenha um quadro e se agenda de novo com `requestAnimationFrame`, como em todos os exemplos de aula. A cada quadro, `Scene.draw()` avança um parâmetro de tempo (`this.time += 0.02`, no mesmo estilo dos incrementos de ângulo das aulas) e recalcula as matrizes:

| Grandeza | Fórmula | Amplitude |
|---|---|---|
| altura da pipa | $y(t) = 0.4 + 0.45\sin t$ | 0.45 |
| rotação da pipa | $\alpha(t) = 0.2\cos t$ | 0.2 rad ≈ 11,5° |
| rotação da fita 1 (relativa à pipa) | $\beta_1(t) = 0.3\cos(t - 0.8)$ | 0.3 rad ≈ 17° |
| rotação da fita 2 (relativa à fita 1) | $\beta_2(t) = 0.45\cos(t - 1.6)$ | 0.45 rad ≈ 26° |

- **Movimento vertical:** o seno faz a pipa subir e descer sem parar, com período de $2\pi / 0.02 \approx 314$ quadros (cerca de 5 s a 60 Hz).
- **Rotação leve:** $\alpha$ usa o cosseno, que é proporcional à derivada de $y$, ou seja, à velocidade vertical. A pipa fica reta nos pontos mais alto e mais baixo (velocidade zero) e mais inclinada no meio do percurso, inclinando para um lado quando sobe e para o outro quando desce (quadros 1 a 4).
- **Cauda:** as fitas oscilam na **mesma frequência** da pipa, o que mantém o movimento coerente com ela, mas com **amplitude maior** e **atraso de fase** crescente (0.8 e 1.6 rad), o que torna o movimento diferente. O atraso faz a oscilação "descer" pela cauda, como uma onda: nos quadros 2 e 4 a pipa está reta, mas a cauda ainda está balançando para um dos lados.

Como o tempo avança um valor fixo por quadro, a velocidade da animação depende da taxa de atualização do monitor (em uma tela de 120 Hz o ciclo dura metade do tempo).

## 6. Câmera

A matriz de visão é gerada por `createLookAtMat4(eye, at, up, true)`, que constrói a base ortonormal $(u, v, n)$ da câmera e a matriz $V = R\,T$ vista em aula:

$$
V = R\,T =
\begin{bmatrix}
u_x & u_y & u_z & -\,u\cdot eye \\
v_x & v_y & v_z & -\,v\cdot eye \\
n_x & n_y & n_z & -\,n\cdot eye \\
0 & 0 & 0 & 1
\end{bmatrix}
$$

Os parâmetros usados são:

```js
const cameraY = this.cameraFollow * kiteY;   // cameraFollow = 0.5
const eye = [0, cameraY, 1];
const at  = [0, cameraY, 0];
const up  = [0, 1, 0];
```

A câmera fica em $z = 1$ olhando para o plano da cena e se desloca só em y, levando `eye` e `at` juntos (como no exemplo da aula 06). Nesse caso $u = (1,0,0)$, $v = (0,1,0)$ e $n = (0,0,1)$, então $R$ é a identidade e a matriz de visão se reduz a uma translação:

$$
V = T(0,\ -c(t),\ -1), \qquad c(t) = k\,y(t),\ \ k = 0.5
$$

**Acompanhamento parcial.** A posição da pipa na tela é a sua posição no mundo menos a posição da câmera:

$$
y_{tela} = y - c = (1 - k)\,y
$$

Com $k = 0.5$, a pipa oscila 0.45 no mundo, mas só 0.225 na tela: a câmera acompanha metade do movimento, e a outra metade continua visível. O fator `cameraFollow` controla esse comportamento:

- `0` → câmera parada (a pipa percorre toda a amplitude na tela);
- `1` → câmera presa à pipa, que ficaria parada na tela. Como o céu é uniforme, não haveria nenhuma referência visual e a percepção de movimento seria perdida, que é justamente o que o enunciado pede para evitar.

## 7. Projeção ortográfica

A projeção é criada por `createOrthographicMat4(left, right, bottom, top, near, far)`, que leva o volume de visão escolhido para o volume canônico do WebGPU ($x, y \in [-1, 1]$ e $z \in [0, 1]$). Corresponde à matriz $N = S\,T$ dos slides:

$$
N = S\,T =
\begin{bmatrix}
\frac{2}{right-left} & 0 & 0 & -\frac{right+left}{right-left} \\
0 & \frac{2}{top-bottom} & 0 & -\frac{top+bottom}{top-bottom} \\
0 & 0 & -\frac{1}{far-near} & -\frac{near}{far-near} \\
0 & 0 & 0 & 1
\end{bmatrix}
$$

Parâmetros usados:

```js
const aspect = 1024 / 768;
createOrthographicMat4(-aspect, aspect, -1, 1, 0.1, 10);
```

- **left/right = ±aspect e bottom/top = ±1:** a largura do volume acompanha a proporção do canvas (4:3), então uma unidade em x tem o mesmo tamanho na tela que uma unidade em y e a pipa não fica distorcida. Ao redor da câmera, aparecem 2,67 unidades de largura e 2 de altura.
- **near = 0.1 e far = 10:** a câmera está em $z = 1$ e a cena em $z = 0$, ou seja, a 1 unidade à frente da câmera ($z_{câmera} = -1$). A profundidade resultante é $(1 - 0.1)/9.9 \approx 0.09$, dentro do intervalo $[0, 1]$.

Por ser ortográfica, não há divisão perspectiva: o tamanho dos objetos não depende da distância, o que é o adequado para uma cena 2D.

## 8. Pipeline na GPU

**Shaders WGSL.** O vertex shader recebe posição e cor e aplica as três matrizes na ordem modelo → câmera → projeção:

```wgsl
output.position = uniforms.projection * uniforms.view * uniforms.model * position;
```

O fragment shader apenas devolve a cor interpolada, que é constante em cada triângulo.

**Uniform buffers.** O uniform tem três `mat4x4f` (48 floats, 192 bytes), gravados nos *offsets* 0, 16 e 32 por `Mesh.updateUniform`. Cada `Mesh` tem o **seu próprio** uniform buffer e *bind group*, como na aula 09. Isso é necessário porque as chamadas a `writeBuffer` de um quadro são executadas antes do *command buffer* enviado em `gpu.finish()`. Se a pipa e as fitas dividissem um único buffer, os três desenhos usariam a última matriz escrita.

**Fluxo de um quadro:**

1. `gpu.start()` inicia o *render pass* limpando a tela com a cor do céu;
2. `Scene.draw()` avança o tempo e calcula $M_{pipa}$, $M_{fita1}$, $M_{fita2}$, $V$ e $N$;
3. cada `Mesh.draw()` atualiza o seu uniform buffer e emite um `draw` (3 chamadas: 6 + 3 + 3 vértices);
4. `gpu.finish()` encerra o pass e envia os comandos para a GPU;
5. `requestAnimationFrame` agenda o próximo quadro.

## 9. Atendimento aos requisitos

| Requisito | Onde |
|---|---|
| Somente 4 triângulos (2 da pipa em cores distintas, 2 das fitas) | `Scene.createKite`, `Scene.createRibbon` |
| Céu com cor sólida | `clearColor` em `Main.init` |
| Pipa sobe e desce continuamente | $y(t)$ em `Scene.draw`, `createKiteModelMatrix` |
| Leve rotação da pipa | $\alpha(t)$ e $R_z$ em `createKiteModelMatrix` |
| Fitas com movimento diferente, mas coerente | hierarquia em `createRibbonModelMatrix`, $\beta_1$, $\beta_2$ |
| Câmera acompanha parcialmente o movimento vertical | `cameraFollow` e `createViewMatrix` |
| Projeção ortográfica | `createProjectionMatrix` |
| Matrizes de modelagem, câmera e projeção | `model`, `view` e `projection` no uniform e no vertex shader |
| WebGPU, WGSL, buffers de vértices, uniform buffers, `requestAnimationFrame` | `lib/webgpu.js`, `pipa/*.js`, `Mesh`, `Main.draw` |
