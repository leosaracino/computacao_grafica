import vertShaderSrc from './pipa.vert.js';
import fragShaderSrc from './pipa.frag.js';
import WebGPU from '../lib/webgpu.js';
import {
    createIdentityMat4,
    createLookAtMat4,
    createOrthographicMat4,
    createRotationZMat4,
    createTranslationMat4,
    multiplyMat4,
} from '../lib/utils.js';

class Mesh {
    constructor(gpu, program, positions, colors) {
        this.program = program;
        this.shape = gpu.createShape([positions, colors], positions.length / 4);

        // Cada objeto tem o seu uniform buffer com as matrizes model, view e projection.
        this.uniform = gpu.createUniform(program, new Float32Array(48));
    }

    updateUniform(model, view, projection) {
        this.uniform.data.set(model, 0);
        this.uniform.data.set(view, 16);
        this.uniform.data.set(projection, 32);
    }

    draw(gpu, model, view, projection) {
        this.updateUniform(model, view, projection);
        gpu.writeBuffer(this.uniform.buffer, this.uniform.data);
        gpu.draw(this.program, this.shape, [this.uniform.bindGroup]);
    }
}

class Scene {
    constructor(gpu) {
        this.time = 0;

        // Fração do movimento vertical da pipa acompanhada pela câmera.
        // 0: câmera parada; 1: a pipa fica parada na tela.
        this.cameraFollow = 0.5;

        // Pontos de fixação da cauda, nas coordenadas locais de quem segura cada fita.
        this.kiteTail = [0.0, -0.36, 0.0];
        this.ribbonTail = [0.07, -0.12, 0.0];

        this.program = gpu.createProgram(vertShaderSrc, fragShaderSrc);

        this.kite = new Mesh(gpu, this.program, ...this.createKite());
        this.ribbon1 = new Mesh(gpu, this.program, ...this.createRibbon());
        this.ribbon2 = new Mesh(gpu, this.program, ...this.createRibbon());
    }

    createKite() {
        // A origem fica no cruzamento das varetas, que é o centro da rotação da pipa.
        const top = [0.0, 0.24, 0.0, 1.0];
        const left = [-0.24, 0.0, 0.0, 1.0];
        const right = [0.24, 0.0, 0.0, 1.0];
        const bottom = [0.0, -0.36, 0.0, 1.0];

        const red = [0.93, 0.11, 0.14, 1.0];
        const yellow = [1.0, 0.85, 0.18, 1.0];

        const positions = [
            ...top, ...left, ...bottom,
            ...top, ...bottom, ...right,
        ];

        const colors = [
            ...red, ...red, ...red,
            ...yellow, ...yellow, ...yellow,
        ];

        return [positions, colors];
    }

    createRibbon() {
        // O vértice de fixação fica na origem, então a fita gira em torno dele.
        const positions = [
            0.0, 0.0, 0.0, 1.0,
            0.025, -0.15, 0.0, 1.0,
            0.12, -0.09, 0.0, 1.0,
        ];

        const orange = [1.0, 0.5, 0.15, 1.0];
        const colors = [...orange, ...orange, ...orange];

        return [positions, colors];
    }

    createKiteModelMatrix(y, angle) {
        const rotate = createRotationZMat4(angle);
        const translate = createTranslationMat4(0, y, 0);

        let model = createIdentityMat4();
        model = multiplyMat4(rotate, model);
        return multiplyMat4(translate, model);
    }

    createRibbonModelMatrix(parentModel, attachment, angle) {
        const rotate = createRotationZMat4(angle);
        const translate = createTranslationMat4(...attachment);

        let model = createIdentityMat4();
        model = multiplyMat4(rotate, model);
        model = multiplyMat4(translate, model);

        // A fita herda as transformações de quem a segura (pipa ou fita anterior).
        return multiplyMat4(parentModel, model);
    }

    createViewMatrix(kiteY) {
        // A câmera sobe e desce com a pipa, mas só uma fração do deslocamento.
        const cameraY = this.cameraFollow * kiteY;

        const eye = [0, cameraY, 1];
        const at = [0, cameraY, 0];
        const up = [0, 1, 0];

        return createLookAtMat4(eye, at, up, true);
    }

    createProjectionMatrix() {
        const aspect = 1024 / 768;
        return createOrthographicMat4(-aspect, aspect, -1, 1, 0.1, 10);
    }

    draw(gpu) {
        this.time += 0.02;

        // A pipa sobe e desce e inclina no sentido em que está se movendo.
        const kiteY = 0.4 + 0.45 * Math.sin(this.time);
        const kiteAngle = 0.2 * Math.cos(this.time);

        // As fitas oscilam na mesma frequência da pipa, com amplitude maior e atraso de fase.
        const ribbon1Angle = 0.3 * Math.cos(this.time - 0.8);
        const ribbon2Angle = 0.45 * Math.cos(this.time - 1.6);

        const kiteModel = this.createKiteModelMatrix(kiteY, kiteAngle);
        const ribbon1Model = this.createRibbonModelMatrix(kiteModel, this.kiteTail, ribbon1Angle);
        const ribbon2Model = this.createRibbonModelMatrix(ribbon1Model, this.ribbonTail, ribbon2Angle);

        const view = this.createViewMatrix(kiteY);
        const projection = this.createProjectionMatrix();

        this.kite.draw(gpu, kiteModel, view, projection);
        this.ribbon1.draw(gpu, ribbon1Model, view, projection);
        this.ribbon2.draw(gpu, ribbon2Model, view, projection);
    }
}

class Main {
    async init() {
        this.gpu = await WebGPU.createCanvas('#glcanvas', 1024, 768, {
            clearColor: { r: 0.6, g: 0.83, b: 0.98, a: 1.0 },
        });
        this.scene = new Scene(this.gpu);
    }

    draw() {
        this.gpu.start();
        this.scene.draw(this.gpu);
        this.gpu.finish();
        requestAnimationFrame(this.draw.bind(this));
    }
}

try {
    const app = new Main();
    await app.init();
    app.draw();
} catch (error) {
    console.error(error);
    document.body.insertAdjacentHTML('beforeend', `<p>${error.message}</p>`);
}
