import { createLookAtMat4, createPerspectiveMat4 } from '../lib/utils.js';

const DEG2RAD = Math.PI / 180;
const degToRad = (deg) => deg * DEG2RAD;

const DEFAULT_TARGET = [0, 1.5, 0];
const DEFAULT_RADIUS = 6.0;
const DEFAULT_AZIMUTH_DEG = 35;
const DEFAULT_ELEVATION_DEG = 20;

const DEFAULT_MIN_RADIUS = 2.5;
const DEFAULT_MAX_RADIUS = 15.0;
const MIN_ELEVATION_DEG = 5;
const MAX_ELEVATION_DEG = 85;

const DEFAULT_FOVY = Math.PI / 4;
const DEFAULT_NEAR = 0.1;
const DEFAULT_FAR = 50.0;

const WORLD_UP = [0, 1, 0];
const MIN_CANVAS_HEIGHT = 1;
const ZOOM_SENSITIVITY = 0.001;
const DRAG_SENSITIVITY = 0.005;

const PRIMARY_MOUSE_BUTTON = 0;

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

export class Camera {
    constructor(canvas, options = {}) {
        this.canvas = canvas;

        this.target = options.target ?? [...DEFAULT_TARGET];
        this.radius = options.radius ?? DEFAULT_RADIUS;
        this.azimuth = options.azimuth ?? degToRad(DEFAULT_AZIMUTH_DEG);
        this.elevation = options.elevation ?? degToRad(DEFAULT_ELEVATION_DEG);

        this.minRadius = DEFAULT_MIN_RADIUS;
        this.maxRadius = DEFAULT_MAX_RADIUS;
        this.minElevation = degToRad(MIN_ELEVATION_DEG);
        this.maxElevation = degToRad(MAX_ELEVATION_DEG);

        this.fovy = DEFAULT_FOVY;
        this.near = DEFAULT_NEAR;
        this.far = DEFAULT_FAR;

        this._dragging = false;
        this._lastX = 0;
        this._lastY = 0;

        this._bindEvents();
    }

    _bindEvents() {
        this.canvas.addEventListener(
            'wheel',
            (e) => {
                e.preventDefault();
                this.radius *= Math.exp(e.deltaY * ZOOM_SENSITIVITY);
                this.radius = clamp(this.radius, this.minRadius, this.maxRadius);
            },
            { passive: false },
        );

        this.canvas.addEventListener('pointerdown', (e) => {
            if (e.button !== PRIMARY_MOUSE_BUTTON) return;
            this._dragging = true;
            this._lastX = e.clientX;
            this._lastY = e.clientY;
            this.canvas.setPointerCapture(e.pointerId);
        });

        this.canvas.addEventListener('pointermove', (e) => {
            if (!this._dragging) return;
            const dx = e.clientX - this._lastX;
            const dy = e.clientY - this._lastY;
            this._lastX = e.clientX;
            this._lastY = e.clientY;

            this.azimuth -= dx * DRAG_SENSITIVITY;
            this.elevation = clamp(
                this.elevation + dy * DRAG_SENSITIVITY,
                this.minElevation,
                this.maxElevation,
            );
        });

        const stopDrag = () => {
            this._dragging = false;
        };
        this.canvas.addEventListener('pointerup', stopDrag);
        this.canvas.addEventListener('pointercancel', stopDrag);
    }

    getEye() {
        const cosEl = Math.cos(this.elevation);
        const sinEl = Math.sin(this.elevation);
        const sinAz = Math.sin(this.azimuth);
        const cosAz = Math.cos(this.azimuth);

        return [
            this.target[0] + this.radius * cosEl * sinAz,
            this.target[1] + this.radius * sinEl,
            this.target[2] + this.radius * cosEl * cosAz,
        ];
    }

    getViewMatrix() {
        return createLookAtMat4(this.getEye(), this.target, WORLD_UP, true);
    }

    getProjectionMatrix() {
        const aspect = this.canvas.width / Math.max(MIN_CANVAS_HEIGHT, this.canvas.height);
        return createPerspectiveMat4(this.fovy, aspect, this.near, this.far);
    }
}

export default Camera;