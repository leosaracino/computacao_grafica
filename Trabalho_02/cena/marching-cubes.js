import { CORNER_OFFSETS, EDGE_CORNERS, TRI_TABLE } from './marching-cubes-table.js';

const ISO_VALUE = 0;            
const CORNERS_PER_CELL = 8;
const TRIANGLE_VERTICES = 3;
const AXES = 3;                 
const VEC4_FLOATS = 4;
const POINT_W = 1;              
const VECTOR_W = 0;             

const REVERSE_TABLE_WINDING = true;

const EDGE_ORIGINS = EDGE_CORNERS.map(([a, b]) => {
    const pa = CORNER_OFFSETS[a];
    const pb = CORNER_OFFSETS[b];
    const axis = pa.findIndex((value, d) => value !== pb[d]);
    const origin = pa[axis] < pb[axis] ? a : b;
    return { origin, axis };
});

const isPositiveInteger = (n) => Number.isSafeInteger(n) && n > 0;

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

    const strideJ = nx + 1;
    const strideK = strideJ * (ny + 1);
    const axisStride = [1, strideJ, strideK];
    const nodeIndex = (i, j, k) => i + strideJ * j + strideK * k;
    const nodePosition = (i, j, k) => [minX + i * dx, minY + j * dy, minZ + k * dz];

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
    const edgeVertex = new Map();   
    const casesUsed = new Set();

    const vertexOnEdge = (ci, cj, ck, edge) => {
        const { origin, axis } = EDGE_ORIGINS[edge];
        const [oi, oj, ok] = CORNER_OFFSETS[origin];
        const node = nodeIndex(ci + oi, cj + oj, ck + ok);
        const key = node * AXES + axis;

        const cached = edgeVertex.get(key);
        if (cached !== undefined) {
            return cached;
        }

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

                let caseIndex = 0;
                for (let c = 0; c < CORNERS_PER_CELL; c++) {
                    const [oi, oj, ok] = CORNER_OFFSETS[c];
                    if (samples[nodeIndex(ci + oi, cj + oj, ck + ok)] < ISO_VALUE) {
                        caseIndex |= 1 << c;
                    }
                }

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
