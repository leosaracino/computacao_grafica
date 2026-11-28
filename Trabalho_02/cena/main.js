// Esqueleto inicial do Trabalho 02 (etapa 0 do plano).
// Só confere o ambiente: inicializa o WebGPU, limpa a tela com a cor de fundo
// e verifica se os dois arquivos de entrada carregam. Os módulos da cena
// (ply-loader, half-edge, marching cubes, chão, câmera, shaders) entram aqui
// conforme as etapas do plano forem concluídas.
// add Etapa 1: cena base (câmera, projeção, profundidade, fundo).
// add Etapa 2: chão texturizado com Phong por fragmento.
import WebGPU from '../lib/webgpu.js';
import {
    createIdentityMat4,
    createNormalMat4,
    createTranslationMat4,
} from '../lib/utils.js';
import Camera from './camera.js';
import basicVert from './basic.vert.js';
import basicFrag from './basic.frag.js';
import phongVert from './phong.vert.js';
import phongTextureFrag from './phong-texture.frag.js';
import { createFloorGeometry } from './floor.js';

const BACKGROUND = { r: 0.20, g: 0.20, b: 0.21, a: 1 };

const LIGHTS = {
    light1Pos: [4.0, 6.0, 4.0, 1.0],
    light1Color: [0.95, 0.93, 0.88, 1.0],
    light2Pos: [-5.0, 4.0, -3.0, 1.0],
    light2Color: [0.35, 0.40, 0.50, 1.0],
};

async function createMipmappedTextureFromImage(gpu, url) {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Textura não carregou: HTTP ${response.status}.`);
    }

    const bitmap = await createImageBitmap(await response.blob());
    const mipLevelCount = Math.floor(Math.log2(Math.max(bitmap.width, bitmap.height))) + 1;

    const texture = gpu.device.createTexture({
        size: [bitmap.width, bitmap.height, 1],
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
            width = Math.max(1, width >> 1);
            height = Math.max(1, height >> 1);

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
    const plyResponse = await fetch(new URL('../assets/bun_zipper.ply', import.meta.url));
    if (!plyResponse.ok) {
        throw new Error(`bun_zipper.ply não carregou: HTTP ${plyResponse.status}.`);
    }
    const header = (await plyResponse.text()).split('end_header')[0];
    const vertices = header.match(/element vertex (\d+)/)?.[1];
    const faces = header.match(/element face (\d+)/)?.[1];

    const floorTexture = await createMipmappedTextureFromImage(
        gpu,
        new URL('../assets/Tiles074_1K-JPG_Color.jpg', import.meta.url),
    );

    return {
        floorTexture,
        report: `PLY: ${vertices} vértices, ${faces} faces · textura: ${floorTexture.width}x${floorTexture.height}`,
    };
}

function createTestCubeGeometry() {
    const positions = [
        // Frente (+Z)
        -0.5, -0.5,  0.5, 1,   0.5, -0.5,  0.5, 1,   0.5,  0.5,  0.5, 1,  -0.5,  0.5,  0.5, 1,
        // Trás (-Z)
         0.5, -0.5, -0.5, 1,  -0.5, -0.5, -0.5, 1,  -0.5,  0.5, -0.5, 1,   0.5,  0.5, -0.5, 1,
        // Topo (+Y)
        -0.5,  0.5,  0.5, 1,   0.5,  0.5,  0.5, 1,   0.5,  0.5, -0.5, 1,  -0.5,  0.5, -0.5, 1,
        // Base (-Y)
        -0.5, -0.5, -0.5, 1,   0.5, -0.5, -0.5, 1,   0.5, -0.5,  0.5, 1,  -0.5, -0.5,  0.5, 1,
        // Direita (+X)
         0.5, -0.5,  0.5, 1,   0.5, -0.5, -0.5, 1,   0.5,  0.5, -0.5, 1,   0.5,  0.5,  0.5, 1,
        // Esquerda (-X)
        -0.5, -0.5, -0.5, 1,  -0.5, -0.5,  0.5, 1,  -0.5,  0.5,  0.5, 1,  -0.5,  0.5, -0.5, 1,
    ];

    const faceColors = [
        [0.90, 0.35, 0.35, 1],
        [0.35, 0.75, 0.45, 1],
        [0.30, 0.52, 0.90, 1],
        [0.90, 0.75, 0.30, 1],
        [0.75, 0.40, 0.85, 1],
        [0.35, 0.80, 0.85, 1],
    ];

    const colors = [];
    const indices = [];

    for (let f = 0; f < 6; f++) {
        for (let v = 0; v < 4; v++) {
            colors.push(...faceColors[f]);
        }
        const base = f * 4;
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }

    return {
        buffers: [positions, colors],
        indices,
    };
}

class Mesh {
    constructor(gpu, program, geometry, model = createIdentityMat4()) {
        this.gpu = gpu;
        this.program = program;
        this.model = model;
        this.shape = gpu.createShape(geometry);
        this.uniform = gpu.createUniform(program, new Float32Array(48));
    }

    draw(view, projection) {
        this.uniform.data.set(this.model, 0);
        this.uniform.data.set(view, 16);
        this.uniform.data.set(projection, 32);
        this.gpu.writeBuffer(this.uniform.buffer, this.uniform.data);
        this.gpu.draw(this.program, this.shape, [this.uniform.bindGroup]);
    }
}

class FloorMesh {
    constructor(gpu, program, texture) {
        this.gpu = gpu;
        this.program = program;
        this.model = createIdentityMat4();
        this.normalMatrix = createNormalMat4(this.model);
        this.shape = gpu.createShape(createFloorGeometry(8, 2));

        // 4 mat4x4 (64 floats) + 6 vec4 (24 floats) = 88 floats
        this.uniform = gpu.createUniform(program, new Float32Array(88));

        const sampler = gpu.createSampler({
            addressModeU: 'repeat',
            addressModeV: 'repeat',
            magFilter: 'linear',
            minFilter: 'linear',
            mipmapFilter: 'linear',
        });

        this.textureBindGroup = gpu.createBindGroup(
            program,
            [
                { binding: 0, resource: sampler },
                { binding: 1, resource: texture.createView() },
            ],
            1,
        );
    }

    draw(view, projection, eye) {
        const d = this.uniform.data;
        d.set(this.model, 0);
        d.set(view, 16);
        d.set(projection, 32);
        d.set(this.normalMatrix, 48);
        d.set([eye[0], eye[1], eye[2], 1.0], 64);
        d.set(LIGHTS.light1Pos, 68);
        d.set(LIGHTS.light1Color, 72);
        d.set(LIGHTS.light2Pos, 76);
        d.set(LIGHTS.light2Color, 80);
        d.set([0.25, 0.85, 0.05, 8.0], 84); // ka, kd, ks, shininess

        this.gpu.writeBuffer(this.uniform.buffer, d);
        this.gpu.draw(this.program, this.shape, [
            this.uniform.bindGroup,
            this.textureBindGroup,
        ]);
    }
}

class Scene {
    constructor(gpu, floorTexture) {
        this.gpu = gpu;
        this.camera = new Camera(gpu.canvas, {
            target: [0, 1.5, 0],
            radius: 6.0,
            azimuth: 0.6,
            elevation: (20 * Math.PI) / 180,
        });

        this.basicProgram = gpu.createProgram(basicVert, basicFrag, {
            cullMode: 'back',
            frontFace: 'ccw',
            depth: true,
        });

        this.floorProgram = gpu.createProgram(phongVert, phongTextureFrag, {
            cullMode: 'back',
            frontFace: 'ccw',
            depth: true,
            buffers: [
                { arrayStride: 4 * 4, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x4' }] },
                { arrayStride: 4 * 4, attributes: [{ shaderLocation: 1, offset: 0, format: 'float32x4' }] },
                { arrayStride: 4 * 4, attributes: [{ shaderLocation: 2, offset: 0, format: 'float32x4' }] },
            ],
        });

        this.floor = new FloorMesh(gpu, this.floorProgram, floorTexture);
        this.meshes = [
            new Mesh(
                gpu,
                this.basicProgram,
                createTestCubeGeometry(),
                createTranslationMat4(0, 1.5, 0),
            ),
        ];
    }

    draw() {
        const eye = this.camera.getEye();
        const view = this.camera.getViewMatrix();
        const projection = this.camera.getProjectionMatrix();

        this.gpu.start();
        this.floor.draw(view, projection, eye);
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
            this.gpu = await WebGPU.createCanvas('#glcanvas', 1024, 768, {
                clearColor: BACKGROUND,
                depth: true,
            });
            const { floorTexture, report } = await loadAssets(this.gpu);
            this.scene = new Scene(this.gpu, floorTexture);

            status.textContent = `Etapa 2 | ${report}\nRoda do mouse: zoom | Clicar e arrastar: girar`;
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