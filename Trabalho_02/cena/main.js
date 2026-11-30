// Trabalho 02: Stanford Bunny sobre mesa implícita.
// Etapa 1: cena base (câmera, projeção, profundidade, fundo).
// Etapa 2: chão texturizado com Phong por fragmento.
// Etapa 3: iluminação de Phong com duas luzes.
// Etapa 4: Bunny (PLY + half-edge + normais pela estrela).
// Etapa 5: mesa gerada por marching cubes (tecla M alterna superfície/wireframe).
import WebGPU from '../lib/webgpu.js';
import {
    createIdentityMat4,
    createNormalMat4,
    createScaleMat4,
    createTranslationMat4,
    multiplyMat4,
} from '../lib/utils.js';
import { HalfEdgeDS } from '../lib/half-edge.js';
import Camera from './camera.js';
import phongVert from './phong.vert.js';
import phongFrag from './phong.frag.js';
import phongTextureVert from './phong-texture.vert.js';
import phongTextureFrag from './phong-texture.frag.js';
import { createFloorGeometry } from './floor.js';
import { loadPly } from './ply-loader.js';
import { createTableGeometry, createWireframeIndices } from './table.js';

const DEG_TO_RAD = Math.PI / 180;
const degToRad = (deg) => deg * DEG_TO_RAD;

const CANVAS_CONFIG = {
    selector: '#glcanvas',
    width: 1024,
    height: 768,
    clearColor: { r: 0.20, g: 0.20, b: 0.21, a: 1.0 },
};

const ASSETS = {
    bunnyPly: '../assets/bun_zipper.ply',
    floorTexture: '../assets/Tiles074_1K-JPG_Color.jpg',
};

const CAMERA_CONFIG = {
    target: [0, 1.5, 0],
    radius: 6.0,
    azimuth: degToRad(35),
    elevation: degToRad(20),
};

const FLOOR_CONFIG = {
    halfSize: 8,
    tileSize: 2,
};

const BUNNY_CONFIG = {
    scale: 6.5,
    tableTopY: 1.6,
    sinkY: 0.0, // se a base irregular parecer flutuando sobre a mesa, ajustar para ~0.005
};

const TABLE_CONFIG = {
    wireframeKey: 'm', // alterna a mesa entre superfície e wireframe (para validar a malha)
};

const VEC4_FLOATS = 4;
const VEC4_STRIDE = VEC4_FLOATS * Float32Array.BYTES_PER_ELEMENT;

const SHADER_LOCATIONS = {
    position: 0,
    normal: 1,
    uv: 2,
};

const TEXTURE_BINDING = {
    group: 1,
    sampler: 0,
    texture: 1,
};

// 4 mat4x4 (64 floats) + 7 vec4 (28 floats) = 92 floats
const PHONG_UNIFORM_OFFSETS = {
    model: 0,
    view: 16,
    projection: 32,
    normalMatrix: 48,
    light0Pos: 64,
    light1Pos: 68,
    light0Color: 72,
    light1Color: 76,
    ambientColor: 80,
    baseColor: 84,
    material: 88, // ka, kd, ks, shininess
};
const PHONG_UNIFORM_FLOATS = PHONG_UNIFORM_OFFSETS.material + VEC4_FLOATS;

// Com o Bunny apoiado sobre a mesa os buracos da base ficam ocultos.
// Se ficarem visíveis, usar cullMode: 'none' no pipeline do Bunny e inverter a normal no frag shader.
const PIPELINE_DEFAULTS = {
    cullMode: 'back',
    frontFace: 'ccw',
    depth: true,
};

const FLOOR_SAMPLER_OPTIONS = {
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
};

const LIGHTS = {
    positions: [
        [3.0, 5.0, 3.0, 1.0],
        [-4.0, 3.5, -2.0, 1.0],
    ],
    colors: [
        [0.70, 0.70, 0.70, 1.0],
        [0.34, 0.38, 0.44, 1.0],
    ],
    ambient: [1.0, 1.0, 1.0, 1.0],
};

// params: [ka, kd, ks, shininess]
const MATERIALS = {
    bunny: { baseColor: [0.95, 0.92, 0.82, 1.0], params: [0.20, 0.75, 0.15, 32.0] },
    table: { baseColor: [0.30, 0.52, 0.90, 1.0], params: [0.20, 0.75, 0.15, 24.0] },
    floor: { baseColor: [1.0, 1.0, 1.0, 1.0],    params: [0.20, 0.80, 0.20, 24.0]  },
};

const createVec4BufferLayout = (shaderLocation) => ({
    arrayStride: VEC4_STRIDE,
    attributes: [{ shaderLocation, offset: 0, format: 'float32x4' }],
});

function createBunnyModelMatrix(bounds, config = BUNNY_CONFIG) {
    const { scale, tableTopY, sinkY } = config;
    const { cx, ymin, cz, width, height, depth } = bounds;

    const tx = -cx * scale;
    const ty = tableTopY - ymin * scale - sinkY;
    const tz = -cz * scale;

    const S = createScaleMat4(scale, scale, scale);
    const T = createTranslationMat4(tx, ty, tz);

    return {
        model: multiplyMat4(T, S),
        scale,
        translation: [tx, ty, tz],
        scaledSize: [width * scale, height * scale, depth * scale],
    };
}

function createBunnyGeometry(bunnyPly) {
    const heds = new HalfEdgeDS();
    heds.build(bunnyPly.coords, bunnyPly.indices);
    const [coords, , normals, indices] = heds.getVBOs();

    // Opcional para o relatório (Etapa 4b)
    if (typeof heds.getTopologyStats === 'function') {
        console.info('[4b] HalfEdge stats:', heds.getTopologyStats());
    }

    return {
        buffers: [coords, normals],
        indices,
    };
}

function writePhongUniforms(data, model, view, projection, material) {
    const normalMatrix = createNormalMat4(multiplyMat4(view, model));
    const offset = PHONG_UNIFORM_OFFSETS;

    data.set(model, offset.model);
    data.set(view, offset.view);
    data.set(projection, offset.projection);
    data.set(normalMatrix, offset.normalMatrix);
    data.set(LIGHTS.positions[0], offset.light0Pos);
    data.set(LIGHTS.positions[1], offset.light1Pos);
    data.set(LIGHTS.colors[0], offset.light0Color);
    data.set(LIGHTS.colors[1], offset.light1Color);
    data.set(LIGHTS.ambient, offset.ambientColor);
    data.set(material.baseColor, offset.baseColor);
    data.set(material.params, offset.material);
}

async function createMipmappedTextureFromImage(gpu, url) {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Textura não carregou: HTTP ${response.status}.`);
    }

    const MIN_MIP_SIZE = 1;
    const TEXTURE_DEPTH = 1;

    const bitmap = await createImageBitmap(await response.blob());
    const mipLevelCount = Math.floor(Math.log2(Math.max(bitmap.width, bitmap.height))) + 1;

    const texture = gpu.device.createTexture({
        size: [bitmap.width, bitmap.height, TEXTURE_DEPTH],
        mipLevelCount,
        format: 'rgba8unorm',
        usage:
            GPUTextureUsage.TEXTURE_BINDING |
            GPUTextureUsage.COPY_DST |
            GPUTextureUsage.RENDER_ATTACHMENT,
    });

    let source = bitmap;
    let width = bitmap.width;
    let height = bitmap.height;

    for (let level = 0; level < mipLevelCount; level++) {
        if (level > 0) {
            width = Math.max(MIN_MIP_SIZE, Math.floor(width / 2));
            height = Math.max(MIN_MIP_SIZE, Math.floor(height / 2));

            const canvas = new OffscreenCanvas(width, height);
            const ctx = canvas.getContext('2d');
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(source, 0, 0, width, height);
            source = canvas;
        }

        gpu.device.queue.copyExternalImageToTexture(
            { source },
            { texture, mipLevel: level },
            [width, height],
        );
    }

    bitmap.close();
    return texture;
}

async function loadAssets(gpu) {
    const [bunnyPly, floorTexture] = await Promise.all([
        loadPly(new URL(ASSETS.bunnyPly, import.meta.url)),
        createMipmappedTextureFromImage(gpu, new URL(ASSETS.floorTexture, import.meta.url)),
    ]);

    return {
        bunnyPly,
        floorTexture,
        report: `PLY: ${bunnyPly.vertexCount} vértices, ${bunnyPly.faceCount} faces · textura: ${floorTexture.width}x${floorTexture.height}`,
    };
}

class PhongMesh {
    constructor(gpu, program, geometry, material, options = {}) {
        this.gpu = gpu;
        this.program = program;
        this.material = material;
        this.model = options.model ?? createIdentityMat4();
        this.shape = gpu.createShape(geometry);
        this.uniform = gpu.createUniform(program, new Float32Array(PHONG_UNIFORM_FLOATS));

        this.bindGroups = [this.uniform.bindGroup];

        if (options.texture) {
            const sampler = gpu.createSampler(options.samplerOptions ?? FLOOR_SAMPLER_OPTIONS);
            const textureBindGroup = gpu.createBindGroup(
                program,
                [
                    { binding: TEXTURE_BINDING.sampler, resource: sampler },
                    { binding: TEXTURE_BINDING.texture, resource: options.texture.createView() },
                ],
                TEXTURE_BINDING.group,
            );
            this.bindGroups.push(textureBindGroup);
        }
    }

    draw(view, projection) {
        writePhongUniforms(this.uniform.data, this.model, view, projection, this.material);
        this.gpu.writeBuffer(this.uniform.buffer, this.uniform.data);
        this.gpu.draw(this.program, this.shape, this.bindGroups);
    }
}

class Scene {
    constructor(gpu, floorTexture, bunnyPly) {
        this.gpu = gpu;
        this.camera = new Camera(gpu.canvas, CAMERA_CONFIG);

        this.phongProgram = gpu.createProgram(phongVert, phongFrag, {
            ...PIPELINE_DEFAULTS,
            buffers: [
                createVec4BufferLayout(SHADER_LOCATIONS.position),
                createVec4BufferLayout(SHADER_LOCATIONS.normal),
            ],
        });

        this.floorProgram = gpu.createProgram(phongTextureVert, phongTextureFrag, {
            ...PIPELINE_DEFAULTS,
            buffers: [
                createVec4BufferLayout(SHADER_LOCATIONS.position),
                createVec4BufferLayout(SHADER_LOCATIONS.normal),
                createVec4BufferLayout(SHADER_LOCATIONS.uv),
            ],
        });

        // Mesmo shader de Phong, mas desenhando arestas (line-list) em vez de triângulos.
        this.phongLineProgram = gpu.createProgram(phongVert, phongFrag, {
            ...PIPELINE_DEFAULTS,
            topology: 'line-list',
            cullMode: 'none',
            buffers: [
                createVec4BufferLayout(SHADER_LOCATIONS.position),
                createVec4BufferLayout(SHADER_LOCATIONS.normal),
            ],
        });

        this.bunnyPlacement = createBunnyModelMatrix(bunnyPly.bounds);
        const bunnyGeometry = createBunnyGeometry(bunnyPly);

        // Etapa 5: malha da mesa gerada uma única vez, na inicialização.
        const tableGeometry = createTableGeometry();
        this.tableStats = tableGeometry.stats;
        console.info('[5] Marching cubes:', this.tableStats);

        this.tableSurface = new PhongMesh(gpu, this.phongProgram, tableGeometry, MATERIALS.table);
        this.tableWireframe = new PhongMesh(
            gpu,
            this.phongLineProgram,
            { buffers: tableGeometry.buffers, indices: createWireframeIndices(tableGeometry.indices) },
            MATERIALS.table,
        );
        this.showTableWireframe = false;

        window.addEventListener('keydown', (e) => {
            if (e.key.toLowerCase() === TABLE_CONFIG.wireframeKey) {
                this.showTableWireframe = !this.showTableWireframe;
            }
        });

        console.info('[4c] Bunny bounds:', bunnyPly.bounds);
        console.info('[4c] Bunny placement:', {
            scale: this.bunnyPlacement.scale,
            translation: this.bunnyPlacement.translation,
            scaledSize: this.bunnyPlacement.scaledSize,
        });

        this.meshes = [
            new PhongMesh(
                gpu,
                this.floorProgram,
                createFloorGeometry(FLOOR_CONFIG.halfSize, FLOOR_CONFIG.tileSize),
                MATERIALS.floor,
                { texture: floorTexture },
            ),
            new PhongMesh(
                gpu,
                this.phongProgram,
                bunnyGeometry,
                MATERIALS.bunny,
                { model: this.bunnyPlacement.model },
            ),
        ];
    }

    draw() {
        const view = this.camera.getViewMatrix();
        const projection = this.camera.getProjectionMatrix();
        const table = this.showTableWireframe ? this.tableWireframe : this.tableSurface;

        this.gpu.start();
        for (const mesh of [...this.meshes, table]) {
            mesh.draw(view, projection);
        }
        this.gpu.finish();
    }
}

class Main {
    async init() {
        const status = document.querySelector('#status');
        try {
            this.gpu = await WebGPU.createCanvas(
                CANVAS_CONFIG.selector,
                CANVAS_CONFIG.width,
                CANVAS_CONFIG.height,
                {
                    clearColor: CANVAS_CONFIG.clearColor,
                    depth: true,
                },
            );
            const { bunnyPly, floorTexture, report } = await loadAssets(this.gpu);
            this.scene = new Scene(this.gpu, floorTexture, bunnyPly);

            const [tx, ty, tz] = this.scene.bunnyPlacement.translation;
            const [w, h] = this.scene.bunnyPlacement.scaledSize;
            const { resolution, vertices, triangles, milliseconds } = this.scene.tableStats;
            status.textContent =
                `${report} · Bunny T=(${tx.toFixed(3)}, ${ty.toFixed(3)}, ${tz.toFixed(3)}) · L=${w.toFixed(2)}, H=${h.toFixed(2)}\n` +
                `Mesa ${resolution.join('x')}: ${vertices} vértices, ${triangles} triângulos em ${milliseconds.toFixed(0)} ms\n` +
                `Roda do mouse: zoom | Clicar e arrastar: girar | M: malha da mesa`;
            this.render();
        } catch (error) {
            console.error(error);
            status.textContent = `Erro: ${error.message}`;
        }
    }

    render = () => {
        this.scene.draw();
        requestAnimationFrame(this.render);
    };
}

new Main().init();