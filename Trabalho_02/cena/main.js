// Esqueleto inicial do Trabalho 02 (etapa 0 do plano).
// Só confere o ambiente: inicializa o WebGPU, limpa a tela com a cor de fundo
// e verifica se os dois arquivos de entrada carregam. Os módulos da cena
// (ply-loader, half-edge, marching cubes, chão, câmera, shaders) entram aqui
// conforme as etapas do plano forem concluídas.
// add Etapa 1: cena base (câmera, projeção, profundidade, fundo).
// add Etapa 2: chão texturizado com Phong por fragmento.
// Etapa 3: cena base e iluminação de Phong com duas luzes.
import WebGPU from '../lib/webgpu.js';
import {
    createIdentityMat4,
    createNormalMat4,
    createTranslationMat4,
    multiplyMat4,
} from '../lib/utils.js';
import Camera from './camera.js';
import phongVert from './phong.vert.js';
import phongFrag from './phong.frag.js';
import phongTextureVert from './phong-texture.vert.js';
import phongTextureFrag from './phong-texture.frag.js';
import { createFloorGeometry } from './floor.js';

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

const TEST_CUBE_CONFIG = {
    halfExtent: 0.5,
    centerY: 1.5,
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
    const plyResponse = await fetch(new URL(ASSETS.bunnyPly, import.meta.url));
    if (!plyResponse.ok) {
        throw new Error(`bun_zipper.ply não carregou: HTTP ${plyResponse.status}.`);
    }
    const header = (await plyResponse.text()).split('end_header')[0];
    const vertices = header.match(/element vertex (\d+)/)?.[1];
    const faces = header.match(/element face (\d+)/)?.[1];

    const floorTexture = await createMipmappedTextureFromImage(
        gpu,
        new URL(ASSETS.floorTexture, import.meta.url),
    );

    return {
        floorTexture,
        report: `PLY: ${vertices} vértices, ${faces} faces · textura: ${floorTexture.width}x${floorTexture.height}`,
    };
}

function createTestCubeGeometry(half = TEST_CUBE_CONFIG.halfExtent) {
    const faces = [
        // Frente (+Z)
        {
            normal: [0, 0, 1],
            corners: [[-half, -half, half], [half, -half, half], [half, half, half], [-half, half, half]],
        },
        // Trás (-Z)
        {
            normal: [0, 0, -1],
            corners: [[half, -half, -half], [-half, -half, -half], [-half, half, -half], [half, half, -half]],
        },
        // Topo (+Y)
        {
            normal: [0, 1, 0],
            corners: [[-half, half, half], [half, half, half], [half, half, -half], [-half, half, -half]],
        },
        // Base (-Y)
        {
            normal: [0, -1, 0],
            corners: [[-half, -half, -half], [half, -half, -half], [half, -half, half], [-half, -half, half]],
        },
        // Direita (+X)
        {
            normal: [1, 0, 0],
            corners: [[half, -half, half], [half, -half, -half], [half, half, -half], [half, half, half]],
        },
        // Esquerda (-X)
        {
            normal: [-1, 0, 0],
            corners: [[-half, -half, -half], [-half, -half, half], [-half, half, half], [-half, half, -half]],
        },
    ];

    const positions = [];
    const normals = [];
    const indices = [];

    for (const face of faces) {
        const base = positions.length / VEC4_FLOATS;

        for (const corner of face.corners) {
            positions.push(...corner, 1);
            normals.push(...face.normal, 0);
        }

        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }

    return {
        buffers: [positions, normals],
        indices,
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
    constructor(gpu, floorTexture) {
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
                createTestCubeGeometry(),
                MATERIALS.table,
                { model: createTranslationMat4(0, TEST_CUBE_CONFIG.centerY, 0) },
            ),
        ];
    }

    draw() {
        const view = this.camera.getViewMatrix();
        const projection = this.camera.getProjectionMatrix();

        this.gpu.start();
        for (const mesh of this.meshes) {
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
            const { floorTexture, report } = await loadAssets(this.gpu);
            this.scene = new Scene(this.gpu, floorTexture);

            status.textContent = `Etapa 3 | ${report}\nRoda do mouse: zoom | Clicar e arrastar: girar`;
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