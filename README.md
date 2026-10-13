# Pipa animada em WebGPU

Trabalho da disciplina TCC-00291 — Computação Gráfica (IC/UFF), Prof. Marcos Lage.

Cena 2D de uma pipa voando sobre um céu de cor sólida, feita com WebGPU e shaders WGSL e construída a partir dos códigos de aula ([mlage/curso-cg](https://github.com/mlage/curso-cg)). A cena usa somente quatro triângulos, matrizes de modelagem, câmera e projeção ortográfica, e é animada com `requestAnimationFrame`.

![Pipa](imagens/quadro-3.png)

## Como executar

Os arquivos usam módulos ES e precisam ser servidos por HTTP:

- **VS Code + Live Server:** abrir `pipa/main.html` com o Live Server; ou
- **terminal:** na raiz do projeto, rodar `python3 -m http.server` e acessar `http://localhost:8000/pipa/main.html`.

É necessário um navegador com suporte a WebGPU (Chrome ou Edge recentes, por exemplo).

## Estrutura

```
lib/        biblioteca de apoio usada em aula (webgpu.js, utils.js)
pipa/       aplicação: main.html, main.css, main.js e shaders WGSL
imagens/    capturas da animação usadas no relatório
RELATORIO.md
```

O relatório com a explicação da modelagem, das transformações, da câmera, da projeção e da animação está em [RELATORIO.md](RELATORIO.md).

## Grupo

| Integrante | Matrícula |
|---|---|
| _Leonardo Saracino de Almeida_ | _026031006_ |
| _Yan Souto Novaes Souza_ | _123031035_ |
| _Kevin Marinho Moreira_ | _623031056_ |
