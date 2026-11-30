// PLY ASCII loader compatible with load-mesh.js ({ coords, indices }) and HalfEdgeDS.build(coords, trigs).
export function parsePLY(text) {
    if (typeof text !== 'string' || text.trim().length === 0) {
      throw new Error('Invalid PLY: empty file.');
    }
  
    const lines = text.split(/\r?\n/);
    let lineIdx = 0;
  
    while (lineIdx < lines.length && lines[lineIdx].trim().length === 0) {
      lineIdx++;
    }
  
    if (lineIdx >= lines.length || lines[lineIdx].trim() !== 'ply') {
      throw new Error('Invalid PLY: missing "ply" header.');
    }
    lineIdx++;
  
    let isAscii = false;
    let foundEndHeader = false;
    const elements = [];
    let currentElement = null;
  
    // 1. Parse header until end_header.
    for (; lineIdx < lines.length; lineIdx++) {
      const line = lines[lineIdx].trim();
      if (line.length === 0) continue;
  
      if (line === 'end_header') {
        foundEndHeader = true;
        lineIdx++;
        break;
      }
  
      const tokens = line.split(/\s+/);
      const keyword = tokens[0];
  
      if (keyword === 'comment' || keyword === 'obj_info') {
        continue;
      }
  
      if (keyword === 'format') {
        if (tokens[1] !== 'ascii') {
          throw new Error(`Unsupported PLY format "${tokens[1]}": only ASCII is supported.`);
        }
        isAscii = true;
        continue;
      }
  
      if (keyword === 'element') {
        const name = tokens[1];
        const count = Number(tokens[2]);
        if (!name || !Number.isInteger(count) || count < 0) {
          throw new Error(`Invalid PLY element declaration at line ${lineIdx + 1}.`);
        }
        currentElement = { name, count, properties: [] };
        elements.push(currentElement);
        continue;
      }
  
      if (keyword === 'property') {
        if (!currentElement) {
          throw new Error(`PLY property before element declaration at line ${lineIdx + 1}.`);
        }
        if (tokens[1] === 'list') {
          if (tokens.length < 5) {
            throw new Error(`Malformed PLY list property at line ${lineIdx + 1}.`);
          }
          currentElement.properties.push({ isList: true, name: tokens[4] });
        } else {
          if (tokens.length < 3) {
            throw new Error(`Malformed PLY property at line ${lineIdx + 1}.`);
          }
          currentElement.properties.push({ isList: false, name: tokens[2] });
        }
      }
    }
  
    if (!foundEndHeader) {
      throw new Error('Invalid PLY: missing "end_header".');
    }
    if (!isAscii) {
      throw new Error('Invalid PLY: missing "format ascii" directive.');
    }
  
    const vertexElement = elements.find((el) => el.name === 'vertex');
    const faceElement = elements.find((el) => el.name === 'face');
  
    if (!vertexElement || vertexElement.count <= 0) {
      throw new Error('Invalid PLY: missing or empty "vertex" element.');
    }
    if (!faceElement || faceElement.count <= 0) {
      throw new Error('Invalid PLY: missing or empty "face" element.');
    }
  
    if (vertexElement.properties.some((prop) => prop.isList)) {
      throw new Error('Invalid PLY: list properties on "vertex" are not supported.');
    }
  
    // Locate x, y, z columns dynamically (ignoring extra properties like confidence/intensity).
    const ix = vertexElement.properties.findIndex((prop) => prop.name === 'x');
    const iy = vertexElement.properties.findIndex((prop) => prop.name === 'y');
    const iz = vertexElement.properties.findIndex((prop) => prop.name === 'z');
  
    if (ix === -1 || iy === -1 || iz === -1) {
      throw new Error('Invalid PLY: vertex element must define x, y, and z properties.');
    }
  
    const faceListIdx = faceElement.properties.findIndex((prop) => prop.isList);
    if (faceListIdx !== 0) {
      throw new Error('Invalid PLY: face element must start with a vertex index list property.');
    }
  
    const nv = vertexElement.count;
    const minVertexCols = Math.max(ix, iy, iz) + 1;
    const coords = new Array(4 * nv);
    const indices = [];
  
    const nextDataLine = () => {
      while (lineIdx < lines.length) {
        const line = lines[lineIdx++].trim();
        if (line.length > 0) return { line, lineNumber: lineIdx };
      }
      return null;
    };
  
    // 2. Parse elements in header order.
    for (const elem of elements) {
      if (elem.name === 'vertex') {
        for (let v = 0; v < elem.count; v++) {
          const entry = nextDataLine();
          if (!entry) {
            throw new Error(`Truncated PLY: expected ${elem.count} vertices, read ${v}.`);
          }
  
          const tokens = entry.line.split(/\s+/);
          if (tokens.length < minVertexCols) {
            throw new Error(`Invalid vertex at line ${entry.lineNumber}: too few columns.`);
          }
  
          const x = Number(tokens[ix]);
          const y = Number(tokens[iy]);
          const z = Number(tokens[iz]);
  
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
            throw new Error(`Invalid vertex coordinate at line ${entry.lineNumber}.`);
          }
  
          const offset = 4 * v;
          coords[offset] = x;
          coords[offset + 1] = y;
          coords[offset + 2] = z;
          coords[offset + 3] = 1;
        }
      } else if (elem.name === 'face') {
        for (let f = 0; f < elem.count; f++) {
          const entry = nextDataLine();
          if (!entry) {
            throw new Error(`Truncated PLY: expected ${elem.count} faces, read ${f}.`);
          }
  
          const tokens = entry.line.split(/\s+/);
          const n = Number(tokens[0]);
  
          if (!Number.isInteger(n) || n < 3 || tokens.length < n + 1) {
            throw new Error(`Invalid face definition at line ${entry.lineNumber}.`);
          }
  
          const faceVerts = new Array(n);
          for (let j = 0; j < n; j++) {
            const idx = Number(tokens[j + 1]);
            if (!Number.isInteger(idx) || idx < 0 || idx >= nv) {
              throw new Error(`Invalid mesh triangle index at line ${entry.lineNumber}.`);
            }
            faceVerts[j] = idx;
          }
  
          // Fan triangulation: (i0, ik, ik+1) for k = 1 .. n - 2.
          const i0 = faceVerts[0];
          for (let k = 1; k < n - 1; k++) {
            indices.push(i0, faceVerts[k], faceVerts[k + 1]);
          }
        }
      } else {
        // Skip any additional elements present in the file cleanly.
        for (let i = 0; i < elem.count; i++) {
          if (!nextDataLine()) {
            throw new Error(`Truncated PLY while skipping element "${elem.name}".`);
          }
        }
      }
    }
  
    return { coords, indices };
  }
  
  export async function loadPLY(url) {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Could not load PLY mesh: HTTP ${response.status}.`);
    }
    return parsePLY(await response.text());
  }