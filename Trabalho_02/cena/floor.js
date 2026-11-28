export function createFloorGeometry(halfSize = 8, tileSize = 2) {
    const s = halfSize;
    const u = halfSize / tileSize;

    // Ordem anti-horária vista de cima (+Y)
    const positions = [
        -s, 0,  s, 1,
         s, 0,  s, 1,
         s, 0, -s, 1,
        -s, 0, -s, 1,
    ];

    const normals = [
        0, 1, 0, 0,
        0, 1, 0, 0,
        0, 1, 0, 0,
        0, 1, 0, 0,
    ];

    // uv = (x, z) / tileSize (armazenado em vec4f para manter o stride de 4 floats)
    const uvs = [
        -u,  u, 0, 0,
         u,  u, 0, 0,
         u, -u, 0, 0,
        -u, -u, 0, 0,
    ];

    const indices = [
        0, 1, 2,
        0, 2, 3,
    ];

    return {
        buffers: [positions, normals, uvs],
        indices,
    };
}