# Computação Gráfica — trabalhos

Trabalhos da disciplina TCC-00291 — Computação Gráfica (IC/UFF), Prof. Marcos Lage. Todos usam WebGPU e shaders WGSL e partem dos códigos de aula ([mlage/curso-cg](https://github.com/mlage/curso-cg)).

| Trabalho | Tema | Pasta |
|---|---|---|
| 01 | Pipa animada 2D: transformações, câmera e projeção ortográfica | [Trabalho_01](Trabalho_01/README.md) |
| 02 | Stanford Bunny sobre mesa implícita: half-edge, marching cubes, textura e Phong com duas luzes | [Trabalho_02](Trabalho_02/README.md) |

## Como executar

Os trabalhos usam módulos ES e precisam ser servidos por HTTP, a partir da raiz deste repositório:

- **VS Code + Live Server:** abrir o `main.html` do trabalho e clicar em *Go Live* (porta 5501, configurada em `.vscode/settings.json`); ou
- **terminal:** `python3 -m http.server` na raiz e acessar, por exemplo, `http://localhost:8000/Trabalho_02/cena/main.html`.

É necessário um navegador com suporte a WebGPU (Chrome ou Edge recentes, por exemplo).

## Grupo

| Integrante | Matrícula |
|---|---|
| _Leonardo Saracino de Almeida_ | _026031006_ |
| _Yan Souto Novaes Souza_ | _123031035_ |
| _Kevin Marinho Moreira_ | _623031056_ |
