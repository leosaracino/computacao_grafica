export class Vertex {
  constructor(vid, x, y, z, color = [0.5, 0.2, 0.4, 1.0]) {
    this.vid = vid;

    this.position = [x, y, z, 1];
    this.normal = [0.0, 0.0, 0.0, 0.0];
    this.color = color;

    this.he = null;
  }
}

export class HalfEdge {
  constructor(vertex) {
    this.vertex = vertex;

    this.next = null;
    this.face = null;

    this.opposite = null;
  }
}

export class Face {
  constructor(baseHe) {
    this.baseHe = baseHe;
  }
}

export class HalfEdgeDS {
  constructor() {
    this.vertices = [];
    this.halfEdges = [];
    this.faces = [];
  }

  build(coords, trigs) {
    // Build vertices.
    for (let vid = 0; vid < coords.length; vid += 4) {
      const x = coords[vid];
      const y = coords[vid + 1];
      const z = coords[vid + 2];

      const v = new Vertex(vid / 4, x, y, z);
      this.vertices.push(v);
    }

    // Build faces and half-edges.
    for (let tid = 0; tid < trigs.length; tid += 3) {
      const v0 = this.vertices[trigs[tid + 0]];
      const v1 = this.vertices[trigs[tid + 1]];
      const v2 = this.vertices[trigs[tid + 2]];

      const he0 = new HalfEdge(v0);
      const he1 = new HalfEdge(v1);
      const he2 = new HalfEdge(v2);

      const face = new Face(he0);
      this.faces.push(face);

      // Assign faces.
      he0.face = face;
      he1.face = face;
      he2.face = face;

      // Link the face cycle.
      he0.next = he1;
      he1.next = he2;
      he2.next = he0;

      this.halfEdges.push(he0, he1, he2);
    }

    this.computeOpposites();
    this.computeVertexHe();

    this.computeNormals();
  }

  computeOpposites() {
    const visited = new Map();

    for (let hid = 0; hid < this.halfEdges.length; hid++) {
      const he = this.halfEdges[hid];
      const a = he.vertex.vid;
      const b = he.next.vertex.vid;

      // Só pareia semi-arestas de sentido oposto: a -> b com b -> a.
      const revKey = `${b},${a}`;
      const op = visited.get(revKey);

      if (op !== undefined) {
        op.opposite = he;
        he.opposite = op;
        visited.delete(revKey);
      } else {
        const key = `${a},${b}`;
        if (!visited.has(key)) {
          visited.set(key, he);
        }
      }
    }
  }

  computeVertexHe() {
    for (let hid = 0; hid < this.halfEdges.length; hid++) {
      const v = this.halfEdges[hid].vertex;

      if (v.he === null) {
        v.he = this.halfEdges[hid];
      } else if (this.halfEdges[hid].opposite === null) {
        v.he = this.halfEdges[hid];
      }
    }
  }

  estrela(v) {
    if (v.he === null) {
      return [];
    }

    const faces = [];
    let h = v.he;

    do {
      faces.push(h.face);
      const prev = h.next.next; // semi-aresta que chega em v
      h = prev.opposite;        // sai de v na face vizinha
    } while (h !== null && h !== v.he);

    return faces;
  }

  computeNormals() {
    for (let vId = 0; vId < this.vertices.length; vId++) {
      const v = this.vertices[vId];
      const faces = this.estrela(v);

      if (faces.length === 0) {
        v.normal = [0.0, 1.0, 0.0, 0.0];
        continue;
      }

      let nx = 0.0;
      let ny = 0.0;
      let nz = 0.0;

      for (let fId = 0; fId < faces.length; fId++) {
        const he0 = faces[fId].baseHe;
        const he1 = he0.next;
        const he2 = he1.next;

        const v0 = he0.vertex.position;
        const v1 = he1.vertex.position;
        const v2 = he2.vertex.position;

        const vec1x = v1[0] - v0[0];
        const vec1y = v1[1] - v0[1];
        const vec1z = v1[2] - v0[2];

        const vec2x = v2[0] - v0[0];
        const vec2y = v2[1] - v0[1];
        const vec2z = v2[2] - v0[2];

        // Produto vetorial (v1 - v0) x (v2 - v0): magnitude = 2 * área da face.
        nx += vec1y * vec2z - vec1z * vec2y;
        ny += vec1z * vec2x - vec1x * vec2z;
        nz += vec1x * vec2y - vec1y * vec2x;
      }

      const len = Math.hypot(nx, ny, nz);
      if (len > 0.0) {
        v.normal = [nx / len, ny / len, nz / len, 0.0];
      } else {
        v.normal = [0.0, 1.0, 0.0, 0.0];
      }
    }
  }
  
  getTopologyStats() {
    let boundaryVertices = 0;
    let isolatedVertices = 0;

    for (let vId = 0; vId < this.vertices.length; vId++) {
      const v = this.vertices[vId];
      if (v.he === null) {
        isolatedVertices++;
      } else if (v.he.opposite === null) {
        boundaryVertices++;
      }
    }

    return {
      vertices: this.vertices.length,
      faces: this.faces.length,
      halfEdges: this.halfEdges.length,
      boundaryVertices,
      isolatedVertices,
    };
  }
  
  getVBOs() {
    const coords = [];
    const colors = [];
    const normals = [];
    const indices = [];

    for (let vId = 0; vId < this.vertices.length; vId++) {
      const v = this.vertices[vId];

      coords.push(...v.position);
      colors.push(...v.color);
      normals.push(...v.normal);
    }

    for (let hid = 0; hid < this.halfEdges.length; hid++) {
      indices.push(this.halfEdges[hid].vertex.vid);
    }

    return [coords, colors, normals, indices];
  }
}