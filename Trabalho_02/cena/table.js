// Mesa modelada implicitamente (y é o eixo vertical):
//   F(x, y, z) = max(x² + z² - 0.36 - 2.5 (y - 0.8)², -y, y - 1.6)
// Interior: F < 0. Altura 1,6; raio 0,6 em y = 0,8; raio 1,4 no topo e na base.
import { marchingCubes } from './marching-cubes.js';

const TABLE_HEIGHT = 1.6;       // topo em y = 1,6; base em y = 0
const TABLE_MID_Y = 0.8;        // altura da cintura (raio mínimo)
const MID_RADIUS_SQ = 0.36;     // 0,6²
const FLARE = 2.5;              // abertura das laterais: r² = 0,36 + 2,5 (y - 0,8)²

const TRIANGLE_VERTICES = 3;
const VEC4_FLOATS = 4;
const UP = [0, 1, 0];
const DOWN = [0, -1, 0];

// Qual termo do max vence em cada ponto da superfície.
const TERM = {
    side: 0,
    bottom: 1,
    top: 2,
};

// Domínio pedido no enunciado.
export const TABLE_BOUNDS = {
    minX: -1.6, maxX: 1.6,
    minY: -0.2, maxY: 1.8,
    minZ: -1.6, maxZ: 1.6,
};

// 72 x 45 x 72 células: células cúbicas de lado 3,2/72 = 2,0/45 ≈ 0,0444.
// Com ny = 45 os planos y = 0 e y = 1,6 caem no meio de uma camada de células
// (j = 4,5 e j = 40,5), nunca em cima de um nó: lá F seria exatamente 0 e
// apareceriam triângulos degenerados. Qualquer ny = 10k + 5 com nx = nz = 1,6·ny
// tem essa propriedade; a próxima opção é 104 x 65 x 104 (lado ≈ 0,0308).
export const TABLE_RESOLUTION = [72, 45, 72];

const sideTerm = (x, y, z) => x * x + z * z - MID_RADIUS_SQ - FLARE * (y - TABLE_MID_Y) ** 2;
const bottomTerm = (y) => -y;
const topTerm = (y) => y - TABLE_HEIGHT;

export function tableField(x, y, z) {
    return Math.max(sideTerm(x, y, z), bottomTerm(y), topTerm(y));
}

function activeTerm(x, y, z) {
    const side = sideTerm(x, y, z);
    const bottom = bottomTerm(y);
    const top = topTerm(y);

    if (side >= bottom && side >= top) {
        return TERM.side;
    }
    return top >= bottom ? TERM.top : TERM.bottom;
}

// Gradiente de F: é o gradiente do termo que vence o max naquele ponto.
// Lateral: (2x, -2·2,5·(y - 0,8), 2z). Base: (0, -1, 0). Topo: (0, 1, 0).
export function tableGradient(x, y, z) {
    switch (activeTerm(x, y, z)) {
        case TERM.side:
            return [2 * x, -2 * FLARE * (y - TABLE_MID_Y), 2 * z];
        case TERM.top:
            return UP;
        default:
            return DOWN;
    }
}

/**
 * Normais da mesa.
 * Nas laterais, no topo e na base o gradiente de F é a normal exata.
 * Nas duas quinas (topo/lateral e base/lateral) o gradiente é descontínuo: um
 * vértice recebe a normal do topo e o vizinho a da lateral, e a malha fica com
 * um serrilhado escuro. Nos triângulos que cruzam a quina (vértices com termos
 * diferentes no max), usamos a média das normais das faces vizinhas, o que
 * arredonda a borda como na imagem de referência.
 */
function smoothSharpEdges(positions, normals, indices) {
    const vertexCount = positions.length / VEC4_FLOATS;
    const point = (v) => positions.slice(VEC4_FLOATS * v, VEC4_FLOATS * v + 3);
    const terms = Array.from({ length: vertexCount }, (_, v) => activeTerm(...point(v)));

    const onEdge = new Uint8Array(vertexCount);
    for (let t = 0; t < indices.length; t += TRIANGLE_VERTICES) {
        const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]];
        if (terms[a] !== terms[b] || terms[b] !== terms[c]) {
            onEdge[a] = onEdge[b] = onEdge[c] = 1;
        }
    }

    // Soma das normais das faces (produto vetorial: maior peso para faces maiores).
    const faceSum = new Float64Array(positions.length);
    for (let t = 0; t < indices.length; t += TRIANGLE_VERTICES) {
        const tri = [indices[t], indices[t + 1], indices[t + 2]];
        if (!tri.some((v) => onEdge[v])) continue;

        const [p0, p1, p2] = tri.map(point);
        const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
        const e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
        const n = [
            e1[1] * e2[2] - e1[2] * e2[1],
            e1[2] * e2[0] - e1[0] * e2[2],
            e1[0] * e2[1] - e1[1] * e2[0],
        ];
        for (const v of tri) {
            for (let c = 0; c < 3; c++) {
                faceSum[VEC4_FLOATS * v + c] += n[c];
            }
        }
    }

    let smoothed = 0;
    for (let v = 0; v < vertexCount; v++) {
        if (!onEdge[v]) continue;
        const o = VEC4_FLOATS * v;
        const length = Math.hypot(faceSum[o], faceSum[o + 1], faceSum[o + 2]);
        if (length > 0) {
            normals[o] = faceSum[o] / length;
            normals[o + 1] = faceSum[o + 1] / length;
            normals[o + 2] = faceSum[o + 2] / length;
            smoothed++;
        }
    }
    return smoothed;
}

export function createTableGeometry(resolution = TABLE_RESOLUTION) {
    const start = performance.now();
    const mesh = marchingCubes(tableField, tableGradient, TABLE_BOUNDS, resolution);
    mesh.stats.edgeVertices = smoothSharpEdges(mesh.positions, mesh.normals, mesh.indices);
    mesh.stats.milliseconds = performance.now() - start;

    return {
        buffers: [mesh.positions, mesh.normals],
        indices: mesh.indices,
        stats: mesh.stats,
    };
}

// Lista de arestas (pares de índices, sem repetição) para desenhar a malha em wireframe.
export function createWireframeIndices(indices) {
    const seen = new Set();
    const lines = [];
    for (let t = 0; t < indices.length; t += TRIANGLE_VERTICES) {
        for (let e = 0; e < TRIANGLE_VERTICES; e++) {
            const a = indices[t + e];
            const b = indices[t + (e + 1) % TRIANGLE_VERTICES];
            const key = a < b ? `${a},${b}` : `${b},${a}`;
            if (!seen.has(key)) {
                seen.add(key);
                lines.push(a, b);
            }
        }
    }
    return lines;
}
