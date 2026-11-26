# Stanford Bunny sobre mesa implícita em WebGPU

Trabalho 02 da disciplina TCC-00291 — Computação Gráfica (IC/UFF), Prof. Marcos Lage.

Cena 3D interativa com o Stanford Bunny apoiado sobre uma mesa gerada por marching cubes a partir de uma superfície implícita, sobre um chão com textura repetida. As normais do Bunny são calculadas com uma estrutura half-edge, a iluminação é Phong por fragmento com duas luzes pontuais e a roda do mouse controla a distância da câmera.

> Status: em desenvolvimento. Por enquanto `cena/main.js` só verifica o ambiente (WebGPU, PLY e textura).

## Como executar

Os arquivos usam módulos ES e precisam ser servidos por HTTP:

- **VS Code + Live Server:** abrir `Trabalho_02/cena/main.html` e clicar em *Go Live*; ou
- **terminal:** na raiz do repositório, rodar `python3 -m http.server` e acessar `http://localhost:8000/Trabalho_02/cena/main.html`.

É necessário um navegador com suporte a WebGPU (Chrome ou Edge recentes, por exemplo).

## Controles

| Entrada | Ação |
|---|---|
| Roda do mouse | aproxima/afasta a câmera do centro da cena |

## Estrutura

```
lib/        biblioteca de aula: webgpu.js, utils.js, half-edge.js
cena/       aplicação: main.html, main.css, main.js e shaders WGSL
assets/     bun_zipper.ply (Stanford) e Tiles074_1K-JPG_Color.jpg (ambientCG)
imagens/    capturas da aplicação usadas no relatório
RELATORIO.md
```

## Créditos dos dados

- **Stanford Bunny** (`bun_zipper.ply`): Stanford Computer Graphics Laboratory, [Stanford 3D Scanning Repository](https://graphics.stanford.edu/data/3Dscanrep/).
- **Tiles074** (`Tiles074_1K-JPG_Color.jpg`): [ambientCG](https://ambientcg.com/view?id=Tiles074), licença CC0.
