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

const CANVAS_WIDTH = 1024;
const CANVAS_HEIGHT = 768;
const BG_COLOR = { r: 0.6, g: 0.83, b: 0.98, a: 1.0 }; // Azul céu

const ANIMATION_SPEED = 0.02;
const CAMERA_FOLLOW_RATIO = 0.5; // 0 = câmera estática, 1 = câmera segue a pipa
const CAMERA_NEAR = 0.1;
const CAMERA_FAR = 10;

const KITE_BASE_Y = 0.4;
const KITE_OSC_AMP = 0.45;
const KITE_ROT_AMP = 0.2;

const RIBBON1_AMP = 0.3;
const RIBBON1_DELAY = 0.8;
const RIBBON2_AMP = 0.45;
const RIBBON2_DELAY = 1.6;

const KITE_HALF_W = 0.24;
const KITE_TOP_Y = 0.24;
const KITE_BOTTOM_Y = -0.36;

const RIBBON_BOTTOM_X = 0.025;
const RIBBON_BOTTOM_Y = -0.15;
const RIBBON_RIGHT_X = 0.12;
const RIBBON_RIGHT_Y = -0.09;

const RIBBON_ATTACH_OFFSET = [0.07, -0.12, 0.0]; 

// Cores
const COLOR_RED = [0.93, 0.11, 0.14, 1.0];
const COLOR_YELLOW = [1.0, 0.85, 0.18, 1.0];
const COLOR_ORANGE = [1.0, 0.5, 0.15, 1.0];

class Mesh {
    constructor(gpu, program, positions, colors) {
        this.program = program;
        this.shape = gpu.createShape([positions, colors], positions.length / 4);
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

        // Ancoragem
        this.kiteTail = [0.0, KITE_BOTTOM_Y, 0.0];
        this.ribbonTail = RIBBON_ATTACH_OFFSET;

        this.program = gpu.createProgram(vertShaderSrc, fragShaderSrc);

        this.kite = new Mesh(gpu, this.program, ...this.createKite());
        this.ribbon1 = new Mesh(gpu, this.program, ...this.createRibbon());
        this.ribbon2 = new Mesh(gpu, this.program, ...this.createRibbon());
    }

    createKite() {
        const top = [0.0, KITE_TOP_Y, 0.0, 1.0];
        const left = [-KITE_HALF_W, 0.0, 0.0, 1.0];
        const right = [KITE_HALF_W, 0.0, 0.0, 1.0];
        const bottom = [0.0, KITE_BOTTOM_Y, 0.0, 1.0];

        const positions = [
            ...top, ...left, ...bottom,
            ...top, ...bottom, ...right,
        ];

        const colors = [
            ...COLOR_RED, ...COLOR_RED, ...COLOR_RED,
            ...COLOR_YELLOW, ...COLOR_YELLOW, ...COLOR_YELLOW,
        ];

        return [positions, colors];
    }

    createRibbon() {
        // O ponto de fixação fica na origem (0,0) para facilitar a rotação e herança da matriz
        const fix = [0.0, 0.0, 0.0, 1.0];
        const bottom = [RIBBON_BOTTOM_X, RIBBON_BOTTOM_Y, 0.0, 1.0];
        const right = [RIBBON_RIGHT_X, RIBBON_RIGHT_Y, 0.0, 1.0];

        const positions = [
            ...fix, ...bottom, ...right
        ];

        const colors = [...COLOR_ORANGE, ...COLOR_ORANGE, ...COLOR_ORANGE];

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

        // Multiplica pelo pai pra herdar a transformação e colar no objeto de cima
        return multiplyMat4(parentModel, model);
    }

    createViewMatrix(kiteY) {
        const cameraY = CAMERA_FOLLOW_RATIO * kiteY;
        const eye = [0, cameraY, 1];
        const at = [0, cameraY, 0];
        const up = [0, 1, 0];

        return createLookAtMat4(eye, at, up, true);
    }

    createProjectionMatrix() {
        const aspect = CANVAS_WIDTH / CANVAS_HEIGHT;
        return createOrthographicMat4(-aspect, aspect, -1, 1, CAMERA_NEAR, CAMERA_FAR);
    }

    draw(gpu) {
        this.time += ANIMATION_SPEED;

        // Posição e inclinação atual da pipa
        const kiteY = KITE_BASE_Y + KITE_OSC_AMP * Math.sin(this.time);
        const kiteAngle = KITE_ROT_AMP * Math.cos(this.time);

        const ribbon1Angle = RIBBON1_AMP * Math.cos(this.time - RIBBON1_DELAY);
        const ribbon2Angle = RIBBON2_AMP * Math.cos(this.time - RIBBON2_DELAY);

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
        this.gpu = await WebGPU.createCanvas('#glcanvas', CANVAS_WIDTH, CANVAS_HEIGHT, {
            clearColor: BG_COLOR,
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