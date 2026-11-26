# Relatório — Stanford Bunny sobre mesa implícita

TCC-00291 — Computação Gráfica (IC/UFF), Prof. Marcos Lage.

> Rascunho: as seções seguem os critérios de avaliação. Preencher conforme o código for ficando pronto.

## 1. Visão geral da cena

_Composição (Bunny, mesa, chão, fundo), sistema de coordenadas (y vertical) e organização do código._

## 2. Carregamento e posicionamento do Stanford Bunny

_Leitura do `bun_zipper.ply` (cabeçalho, vértices, faces). Bounding box do modelo e matriz de modelagem T·S usada para centralizá-lo e apoiá-lo no topo da mesa (y = 1,6)._

## 3. Estrutura half-edge e normais por vértice

_Construção (vértices, semi-arestas, faces, opostas), percurso da estrela de cada vértice, tratamento das 223 arestas de bordo da base e dos vértices sem faces, normalização._

## 4. Mesa por marching cubes

_Função implícita, domínio, resolução escolhida (`__ × __ × __`), casos de cada célula, interpolação linear nas arestas, compartilhamento de vértices e cálculo das normais._

## 5. Textura do chão

_Geometria do chão, coordenadas de textura, sampler com `repeat`, amostragem no fragment shader e uso como cor difusa._

## 6. Iluminação de Phong com duas luzes pontuais

_Posições das luzes (fixas no mundo), coeficientes ambiente/difuso/especular e expoente de cada material, espaço de coordenadas usado no cálculo._

## 7. Câmera, projeção e interação

_Câmera orbital voltada ao centro da mesa, controle de distância pela roda do mouse, projeção perspectiva e teste de profundidade._

## 8. Imagens

_Capturas de pelo menos três posições de câmera (em `imagens/`)._

## 9. Execução

_Ver [README.md](README.md)._
