// Esqueleto inicial do Trabalho 02 (etapa 0 do plano).
// Só confere o ambiente: inicializa o WebGPU, limpa a tela com a cor de fundo
// e verifica se os dois arquivos de entrada carregam. Os módulos da cena
// (ply-loader, half-edge, marching cubes, chão, câmera, shaders) entram aqui
// conforme as etapas do plano forem concluídas.
// add Etapa 1: cena base (câmera, projeção, profundidade, fundo).
import WebGPU from '../lib/webgpu.js';
import { createIdentityMat4, createTranslationMat4 } from '../lib/utils.js';
import Camera from './camera.js';
import basicVert from './basic.vert.js';
import basicFrag from './basic.frag.js';

const BACKGROUND = { r: 0.20, g: 0.20, b: 0.21, a: 1 };

async function checkAssets(gpu) {
    const plyResponse = await fetch(new URL('../assets/bun_zipper.ply', import.meta.url));
    if (!plyResponse.ok) {
        throw new Error(`bun_zipper.ply não carregou: HTTP ${plyResponse.status}.`);
    }
    const header = (await plyResponse.text()).split('end_header')[0];
    const vertices = header.match(/element vertex (\d+)/)?.[1];
    const faces = header.match(/element face (\d+)/)?.[1];

    const texture = await gpu.createTextureFromImage(
        new URL('../assets/Tiles074_1K-JPG_Color.jpg', import.meta.url),
    );

    return `PLY: ${vertices} vértices, ${faces} faces · textura: ${texture.width}x${texture.height}`;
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
        [0.90, 0.35, 0.35, 1], // Frente
        [0.35, 0.75, 0.45, 1], // Trás
        [0.30, 0.52, 0.90, 1], // Topo
        [0.90, 0.75, 0.30, 1], // Base
        [0.75, 0.40, 0.85, 1], // Direita
        [0.35, 0.80, 0.85, 1], // Esquerda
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

    updateUniforms(view, projection) {
        this.uniform.data.set(this.model, 0);
        this.uniform.data.set(view, 16);
        this.uniform.data.set(projection, 32);
        this.gpu.writeBuffer(this.uniform.buffer, this.uniform.data);
    }

    draw(view, projection) {
        this.updateUniforms(view, projection);
        this.gpu.draw(this.program, this.shape, [this.uniform.bindGroup]);
    }
}

class Scene {
    constructor(gpu) {
        this.gpu = gpu;
        this.camera = new Camera({
            target: [0, 1.5, 0],
            radius: 6.0,
            azimuth: 0.6,
            elevation: (20 * Math.PI) / 180,
        });
        this.camera.attachControls(gpu.canvas);

        this.program = gpu.createProgram(basicVert, basicFrag, {
            cullMode: 'back',
            frontFace: 'ccw',
            depth: true,
        });

        this.meshes = [
            new Mesh(
                gpu,
                this.program,
                createTestCubeGeometry(),
                createTranslationMat4(0, 1.5, 0),
            ),
        ];
    }

    draw() {
        const aspect = this.gpu.canvas.width / this.gpu.canvas.height;
        const view = this.camera.getViewMatrix();
        const projection = this.camera.getProjectionMatrix(aspect);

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
            this.gpu = await WebGPU.createCanvas('#glcanvas', 1024, 768, {
                clearColor: BACKGROUND,
                depth: true,
            });
            const report = await checkAssets(this.gpu);
            this.scene = new Scene(this.gpu);

            status.textContent = `Etapa 1 | ${report}\nRoda do mouse: zoom | Clicar e arrastar: girar`;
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