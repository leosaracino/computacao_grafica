// Validação da mesa gerada por marching cubes (roda no Node, sem navegador).
// Uso, na raiz do repositório:
//   node Trabalho_02/testes/validar-mesa.mjs            (resolução padrão)
//   node Trabalho_02/testes/validar-mesa.mjs 104 65 104 (outra resolução)
import { CORNER_OFFSETS, EDGE_CORNERS, TRI_TABLE } from '../cena/marching-cubes-table.js';
import { TABLE_RESOLUTION, createTableGeometry, tableField } from '../cena/table.js';

const CASE_COUNT = 256;
const CORNERS_PER_CELL = 8;
const TRIANGLE_VERTICES = 3;
const VEC4_FLOATS = 4;

const TABLE_HEIGHT = 1.6;
const TABLE_MID_Y = 0.8;
const MID_RADIUS = 0.6;
const TOP_RADIUS = 1.4;
const MID_BAND = 0.03;              // vértices com |y - 0,8| < 0,03 medem o raio da cintura
const RADIUS_TOLERANCE = 0.01;
const HEIGHT_TOLERANCE = 1e-6;
const MAX_VOLUME_ERROR = 0.01;      // 1%
const MAX_RIM_RADIUS_LOSS = 0.06;   // a quina do topo é chanfrada pelo marching cubes

// Volume exato: integral de pi·r(y)² dy, com r² = 0,36 + 2,5 (y - 0,8)², y em [0; 1,6].
const EXACT_VOLUME = Math.PI * (MID_RADIUS ** 2 * TABLE_HEIGHT + 2.5 * (2 * TABLE_MID_Y ** 3) / 3);

let failures = 0;
const check = (ok, message, detail = '') => {
    console.log(`${ok ? 'OK   ' : 'FALHA'} ${message}${detail ? ` (${detail})` : ''}`);
    if (!ok) failures++;
};

// 1. Tabela: cada caso usa exatamente as arestas cortadas, em trios.
let tableProblems = 0;
for (let c = 0; c < CASE_COUNT; c++) {
    const inside = Array.from({ length: CORNERS_PER_CELL }, (_, k) => (c >> k) & 1);
    const cut = new Set();
    EDGE_CORNERS.forEach(([a, b], e) => {
        if (inside[a] !== inside[b]) cut.add(e);
    });
    const used = new Set(TRI_TABLE[c]);
    const sameEdges = used.size === cut.size && [...cut].every((e) => used.has(e));
    if (!sameEdges || TRI_TABLE[c].length % TRIANGLE_VERTICES !== 0) tableProblems++;
}
check(tableProblems === 0, 'tabela: os 256 casos usam exatamente as arestas cortadas', `${tableProblems} casos com problema`);
check(CORNER_OFFSETS.length === CORNERS_PER_CELL, 'tabela: 8 cantos por célula');

// 2. Malha da mesa.
const resolution = process.argv.length > 2 ? process.argv.slice(2).map(Number) : TABLE_RESOLUTION;
const geometry = createTableGeometry(resolution);
const [positions, normals] = geometry.buffers;
const { indices, stats } = geometry;
const vertexCount = positions.length / VEC4_FLOATS;
const point = (v) => [positions[4 * v], positions[4 * v + 1], positions[4 * v + 2]];

console.log(`\nResolução ${stats.resolution.join(' x ')} (célula ≈ ${stats.cellSize[0].toFixed(4)}): ` +
    `${stats.vertices} vértices, ${stats.triangles} triângulos, ${stats.casesUsed} casos diferentes, ` +
    `${stats.milliseconds.toFixed(0)} ms\n`);

// Fechada e bem orientada: cada aresta em exatamente 2 triângulos, uma vez em cada sentido.
const undirected = new Map();
const directed = new Set();
let repeatedDirected = 0;
for (let t = 0; t < indices.length; t += TRIANGLE_VERTICES) {
    for (let e = 0; e < TRIANGLE_VERTICES; e++) {
        const a = indices[t + e];
        const b = indices[t + (e + 1) % TRIANGLE_VERTICES];
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        undirected.set(key, (undirected.get(key) ?? 0) + 1);
        if (directed.has(`${a},${b}`)) repeatedDirected++;
        directed.add(`${a},${b}`);
    }
}
const openEdges = [...undirected.values()].filter((n) => n !== 2).length;
check(openEdges === 0, 'malha fechada: cada aresta está em exatamente 2 triângulos', `${openEdges} arestas com problema`);
check(repeatedDirected === 0, 'orientação consistente entre triângulos vizinhos', `${repeatedDirected} conflitos`);

const euler = vertexCount - undirected.size + stats.triangles;
check(euler === 2, 'característica de Euler V - A + F = 2 (superfície fechada, sem furos)', `deu ${euler}`);

// Volume com sinal (teorema da divergência): positivo se os triângulos apontam para fora.
let volume = 0;
for (let t = 0; t < indices.length; t += TRIANGLE_VERTICES) {
    const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]].map(point);
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1])
        - a[1] * (b[0] * c[2] - b[2] * c[0])
        + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
}
const volumeError = Math.abs(volume - EXACT_VOLUME) / EXACT_VOLUME;
check(volume > 0, 'triângulos anti-horários vistos de fora (volume positivo)', `volume ${volume.toFixed(4)}`);
check(volumeError < MAX_VOLUME_ERROR, 'volume da malha próximo do volume exato',
    `${volume.toFixed(4)} x ${EXACT_VOLUME.toFixed(4)}, erro ${(100 * volumeError).toFixed(2)}%`);

// Medidas da mesa.
let ymin = Infinity;
let ymax = -Infinity;
let midRadius = Infinity;
let rimRadius = 0;
let badNormals = 0;
for (let v = 0; v < vertexCount; v++) {
    const [x, y, z] = point(v);
    const r = Math.hypot(x, z);
    ymin = Math.min(ymin, y);
    ymax = Math.max(ymax, y);
    rimRadius = Math.max(rimRadius, r);
    if (Math.abs(y - TABLE_MID_Y) < MID_BAND) midRadius = Math.min(midRadius, r);

    const n = normals.slice(VEC4_FLOATS * v, VEC4_FLOATS * v + 3);
    if (!n.every(Number.isFinite) || Math.abs(Math.hypot(...n) - 1) > 1e-6) badNormals++;
}
check(Math.abs(ymin) < HEIGHT_TOLERANCE && Math.abs(ymax - TABLE_HEIGHT) < HEIGHT_TOLERANCE,
    'base em y = 0 e topo em y = 1,6', `y de ${ymin.toFixed(4)} a ${ymax.toFixed(4)}`);
check(Math.abs(midRadius - MID_RADIUS) < RADIUS_TOLERANCE, 'raio 0,6 na altura 0,8', `${midRadius.toFixed(4)}`);
check(TOP_RADIUS - rimRadius < MAX_RIM_RADIUS_LOSS && rimRadius <= TOP_RADIUS,
    'raio ~1,4 no topo e na base (quina levemente chanfrada)', `${rimRadius.toFixed(4)}`);
check(badNormals === 0, 'normais finitas e unitárias', `${badNormals} com problema`);

let maxField = 0;
for (let v = 0; v < vertexCount; v++) maxField = Math.max(maxField, Math.abs(tableField(...point(v))));
console.log(`\nInfo: maior |F| nos vértices = ${maxField.toExponential(2)} (vem da interpolação linear perto das quinas)`);

console.log(failures === 0 ? '\nTudo certo.' : `\n${failures} verificação(ões) falharam.`);
process.exitCode = failures === 0 ? 0 : 1;
