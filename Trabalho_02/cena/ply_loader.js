// Parser ASCII de arquivos PLY com validação de cabeçalho/índices e cálculo dinâmico da bounding box.

const VEC4_FLOATS = 4;

export function computeBounds(coords) {
    let xmin = Infinity;
    let ymin = Infinity;
    let zmin = Infinity;
    let xmax = -Infinity;
    let ymax = -Infinity;
    let zmax = -Infinity;

    for (let i = 0; i < coords.length; i += VEC4_FLOATS) {
        const x = coords[i];
        const y = coords[i + 1];
        const z = coords[i + 2];

        if (x < xmin) xmin = x;
        if (x > xmax) xmax = x;
        if (y < ymin) ymin = y;
        if (y > ymax) ymax = y;
        if (z < zmin) zmin = z;
        if (z > zmax) zmax = z;
    }

    return {
        xmin, xmax,
        ymin, ymax,
        zmin, zmax,
        cx: (xmin + xmax) * 0.5,
        cy: (ymin + ymax) * 0.5,
        cz: (zmin + zmax) * 0.5,
        width: xmax - xmin,
        height: ymax - ymin,
        depth: zmax - zmin,
    };
}

export function parsePly(text) {
    if (typeof text !== 'string' || text.trim().length === 0) {
        throw new Error('PLY inválido: arquivo vazio.');
    }

    const lines = text.split(/\r?\n/);
    let lineIndex = 0;

    while (lineIndex < lines.length && lines[lineIndex].trim().length === 0) {
        lineIndex++;
    }

    if (lineIndex >= lines.length || lines[lineIndex].trim() !== 'ply') {
        throw new Error('PLY inválido: cabeçalho "ply" ausente.');
    }
    lineIndex++;

    let isAscii = false;
    let foundEndHeader = false;
    const elements = [];
    let currentElement = null;

    for (; lineIndex < lines.length; lineIndex++) {
        const line = lines[lineIndex].trim();
        if (!line) continue;

        if (line === 'end_header') {
            foundEndHeader = true;
            lineIndex++;
            break;
        }

        const parts = line.split(/\s+/);
        const keyword = parts[0];

        if (keyword === 'comment' || keyword === 'obj_info') {
            continue;
        } else if (keyword === 'format') {
            if (parts[1] !== 'ascii') {
                throw new Error(`Formato PLY não suportado: ${parts[1]} (esperado ascii).`);
            }
            isAscii = true;
        } else if (keyword === 'element') {
            const name = parts[1];
            const count = Number(parts[2]);
            if (!name || !Number.isInteger(count) || count < 0) {
                throw new Error(`Declaração de elemento inválida na linha ${lineIndex + 1}.`);
            }
            currentElement = { name, count, properties: [] };
            elements.push(currentElement);
        } else if (keyword === 'property') {
            if (!currentElement) {
                throw new Error(`Propriedade antes de "element" na linha ${lineIndex + 1}.`);
            }
            const isList = parts[1] === 'list';
            if ((isList && parts.length < 5) || (!isList && parts.length < 3)) {
                throw new Error(`Propriedade PLY malformada na linha ${lineIndex + 1}.`);
            }
            currentElement.properties.push({ isList, name: parts[parts.length - 1] });
        }
    }

    if (!foundEndHeader) {
        throw new Error('PLY inválido: "end_header" ausente.');
    }
    if (!isAscii) {
        throw new Error('PLY inválido: diretiva "format ascii" ausente.');
    }

    const vertexElement = elements.find((el) => el.name === 'vertex');
    const faceElement = elements.find((el) => el.name === 'face');

    if (!vertexElement || vertexElement.count <= 0) {
        throw new Error('PLY inválido: elemento "vertex" ausente ou vazio.');
    }
    if (!faceElement || faceElement.count <= 0) {
        throw new Error('PLY inválido: elemento "face" ausente ou vazio.');
    }
    if (vertexElement.properties.some((p) => p.isList)) {
        throw new Error('PLY inválido: propriedades do tipo list em "vertex" não são suportadas.');
    }

    const ix = vertexElement.properties.findIndex((p) => p.name === 'x');
    const iy = vertexElement.properties.findIndex((p) => p.name === 'y');
    const iz = vertexElement.properties.findIndex((p) => p.name === 'z');

    if (ix === -1 || iy === -1 || iz === -1) {
        throw new Error('PLY inválido: "vertex" deve definir propriedades x, y e z.');
    }

    const faceListIdx = faceElement.properties.findIndex((p) => p.isList);
    if (faceListIdx !== 0) {
        throw new Error('PLY inválido: "face" deve começar com uma lista de índices.');
    }

    const vertexCount = vertexElement.count;
    const faceCount = faceElement.count;
    const minVertexCols = Math.max(ix, iy, iz) + 1;
    const coords = new Array(vertexCount * VEC4_FLOATS);
    const indices = [];

    const nextDataLine = () => {
        while (lineIndex < lines.length) {
            const line = lines[lineIndex++].trim();
            if (line.length > 0) return { line, lineNumber: lineIndex };
        }
        return null;
    };

    for (const elem of elements) {
        if (elem.name === 'vertex') {
            for (let v = 0; v < elem.count; v++) {
                const entry = nextDataLine();
                if (!entry) {
                    throw new Error(`PLY truncado: esperados ${elem.count} vértices, lidos ${v}.`);
                }

                const parts = entry.line.split(/\s+/);
                if (parts.length < minVertexCols) {
                    throw new Error(`Vértice inválido na linha ${entry.lineNumber}: poucas colunas.`);
                }

                const x = Number(parts[ix]);
                const y = Number(parts[iy]);
                const z = Number(parts[iz]);

                if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
                    throw new Error(`Coordenada inválida na linha ${entry.lineNumber}.`);
                }

                const offset = v * VEC4_FLOATS;
                coords[offset] = x;
                coords[offset + 1] = y;
                coords[offset + 2] = z;
                coords[offset + 3] = 1.0;
            }
        } else if (elem.name === 'face') {
            for (let f = 0; f < elem.count; f++) {
                const entry = nextDataLine();
                if (!entry) {
                    throw new Error(`PLY truncado: esperadas ${elem.count} faces, lidas ${f}.`);
                }

                const parts = entry.line.split(/\s+/);
                const count = Number(parts[0]);

                if (!Number.isInteger(count) || count < 3 || parts.length < count + 1) {
                    throw new Error(`Face inválida na linha ${entry.lineNumber}.`);
                }

                const faceVerts = new Array(count);
                for (let j = 0; j < count; j++) {
                    const idx = Number(parts[j + 1]);
                    if (!Number.isInteger(idx) || idx < 0 || idx >= vertexCount) {
                        throw new Error(`Índice de vértice inválido na linha ${entry.lineNumber}.`);
                    }
                    faceVerts[j] = idx;
                }

                const v0 = faceVerts[0];
                for (let k = 1; k < count - 1; k++) {
                    indices.push(v0, faceVerts[k], faceVerts[k + 1]);
                }
            }
        } else {
            for (let i = 0; i < elem.count; i++) {
                if (!nextDataLine()) {
                    throw new Error(`PLY truncado ao pular elemento "${elem.name}".`);
                }
            }
        }
    }

    const bounds = computeBounds(coords);

    return {
        coords,
        indices,
        vertexCount,
        faceCount,
        bounds,
    };
}

export async function loadPly(url) {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`PLY não carregou: HTTP ${response.status}.`);
    }
    return parsePly(await response.text());
}