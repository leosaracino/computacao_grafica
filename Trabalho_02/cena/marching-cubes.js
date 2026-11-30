// Marching Cubes: extensão para 3D do marching squares da aula 12 (12 - modelagem).
//
// Passos:
//   1. Avaliar F uma única vez em cada nó de uma grade regular.
//   2. Para cada célula (cubo), montar o índice do caso a partir dos 8 cantos.
//   3. Consultar a tabela de casos: quais arestas são cortadas e como ligá-las.
//   4. Calcular o ponto de corte em cada aresta por interpolação linear.
//   5. Montar uma malha indexada, reaproveitando o vértice de cada aresta da grade
//      (células vizinhas compartilham arestas, então o ponto é calculado uma vez).
//   6. Normais pelo gradiente de F (que aponta para fora da superfície).
import { CORNER_OFFSETS, EDGE_CORNERS, TRI_TABLE } from './marching-cubes-table.js';

const ISO_VALUE = 0;            // superfície: F = 0; interior: F < 0
const CORNERS_PER_CELL = 8;
const TRIANGLE_VERTICES = 3;
const AXES = 3;                 // x, y, z
const VEC4_FLOATS = 4;
const POINT_W = 1;              // w = 1: posição
const VECTOR_W = 0;             // w = 0: direção (normal)

// Com a numeração de cantos de marching-cubes-table.js, os triângulos da tabela
// saem em ordem horária vista de fora. Invertendo a ordem eles ficam anti-horários,
// o que o pipeline espera (frontFace: 'ccw', cullMode: 'back').
const REVERSE_TABLE_WINDING = true;

// Cada aresta da célula vira (canto de origem, eixo): a aresta parte do canto de
// menor coordenada e anda +1 no eixo indicado. Isso dá a cada aresta da grade uma
// chave única, compartilhada por todas as células que a contêm.
const EDGE_ORIGINS = EDGE_CORNERS.map(([a, b]) => {
    const pa = CORNER_OFFSETS[a];
    const pb = CORNER_OFFSETS[b];
    const axis = pa.findIndex((value, d) => value !== pb[d]);
    const origin = pa[axis] < pb[axis] ? a : b;
    return { origin, axis };
});

const isPositiveInteger = (n) => Number.isSafeInteger(n) && n > 0;

/**
 * Gera a malha triangular da superfície field(x, y, z) = 0.
 * bounds: { minX, maxX, minY, maxY, minZ, maxZ }; resolution: [nx, ny, nz] células.
 * gradient(x, y, z) devolve o gradiente de field (usado como normal).
 * Saída no formato que gpu.createShape espera: posições e normais em xyzw + índices.
 */
export function marchingCubes(field, gradient, bounds, resolution) {
    const { minX, maxX, minY, maxY, minZ, maxZ } = bounds;
    const [nx, ny, nz] = resolution;

    if (!resolution.every(isPositiveInteger) || resolution.length !== AXES) {
        throw new RangeError('A resolução deve ter três inteiros positivos.');
    }
    if (!(minX < maxX && minY < maxY && minZ < maxZ)) {
        throw new RangeError('O domínio deve ser crescente em x, y e z.');
    }

    const cellSize = [(maxX - minX) / nx, (maxY - minY) / ny, (maxZ - minZ) / nz];
    const [dx, dy, dz] = cellSize;

    // Nós da grade: (i, j, k) com i em x, j em y, k em z, guardados em um único array.
    const strideJ = nx + 1;
    const strideK = strideJ * (ny + 1);
    const axisStride = [1, strideJ, strideK];
    const nodeIndex = (i, j, k) => i + strideJ * j + strideK * k;
    const nodePosition = (i, j, k) => [minX + i * dx, minY + j * dy, minZ + k * dz];

    // 1. Amostragem: F avaliada uma vez por nó (mesmo padrão do marching squares).
    const samples = new Float64Array(strideK * (nz + 1));
    for (let k = 0; k <= nz; k++) {
        for (let j = 0; j <= ny; j++) {
            for (let i = 0; i <= nx; i++) {
                const value = field(...nodePosition(i, j, k));
                if (!Number.isFinite(value)) {
                    throw new RangeError('F deve ser finita em todos os nós da grade.');
                }
                samples[nodeIndex(i, j, k)] = value;
            }
        }
    }

    const positions = [];
    const normals = [];
    const indices = [];
    const edgeVertex = new Map();   // chave da aresta da grade -> índice do vértice
    const casesUsed = new Set();

    // 4. Vértice no ponto de corte da aresta `edge` da célula (ci, cj, ck).
    const vertexOnEdge = (ci, cj, ck, edge) => {
        const { origin, axis } = EDGE_ORIGINS[edge];
        const [oi, oj, ok] = CORNER_OFFSETS[origin];
        const node = nodeIndex(ci + oi, cj + oj, ck + ok);
        const key = node * AXES + axis;

        const cached = edgeVertex.get(key);
        if (cached !== undefined) {
            return cached;
        }

        // Interpolação linear: t = Fa / (Fa - Fb). Os valores são divididos pelo
        // maior módulo antes da subtração, como na aula, para evitar estouro.
        const fa = samples[node] - ISO_VALUE;
        const fb = samples[node + axisStride[axis]] - ISO_VALUE;
        const scale = Math.max(Math.abs(fa), Math.abs(fb));
        const t = (fa / scale) / (fa / scale - fb / scale);

        const point = nodePosition(ci + oi, cj + oj, ck + ok);
        point[axis] += t * cellSize[axis];

        const [gx, gy, gz] = gradient(...point);
        const length = Math.hypot(gx, gy, gz) || 1;

        const id = positions.length / VEC4_FLOATS;
        positions.push(point[0], point[1], point[2], POINT_W);
        normals.push(gx / length, gy / length, gz / length, VECTOR_W);
        edgeVertex.set(key, id);
        return id;
    };

    for (let ck = 0; ck < nz; ck++) {
        for (let cj = 0; cj < ny; cj++) {
            for (let ci = 0; ci < nx; ci++) {
                // 2. Índice do caso: o canto c soma 2^c se estiver dentro (F < 0).
                let caseIndex = 0;
                for (let c = 0; c < CORNERS_PER_CELL; c++) {
                    const [oi, oj, ok] = CORNER_OFFSETS[c];
                    if (samples[nodeIndex(ci + oi, cj + oj, ck + ok)] < ISO_VALUE) {
                        caseIndex |= 1 << c;
                    }
                }

                // 3. Triângulos do caso (casos 0 e 255 não têm nenhum).
                const edges = TRI_TABLE[caseIndex];
                if (edges.length > 0) {
                    casesUsed.add(caseIndex);
                }
                for (let e = 0; e < edges.length; e += TRIANGLE_VERTICES) {
                    const v0 = vertexOnEdge(ci, cj, ck, edges[e]);
                    const v1 = vertexOnEdge(ci, cj, ck, edges[e + 1]);
                    const v2 = vertexOnEdge(ci, cj, ck, edges[e + 2]);
                    indices.push(...(REVERSE_TABLE_WINDING ? [v0, v2, v1] : [v0, v1, v2]));
                }
            }
        }
    }

    return {
        positions,
        normals,
        indices,
        stats: {
            resolution: [nx, ny, nz],
            cellSize,
            vertices: positions.length / VEC4_FLOATS,
            triangles: indices.length / TRIANGLE_VERTICES,
            casesUsed: casesUsed.size,
        },
    };
}
