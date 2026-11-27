import { createLookAtMat4, createPerspectiveMat4 } from '../lib/utils.js';

const DEG2RAD = Math.PI / 180;
const HALF_PI = Math.PI / 2;

const DEFAULT_TARGET = [0, 1.5, 0];
const DEFAULT_RADIUS = 6.0;
const DEFAULT_AZIMUTH = 0.5;
const DEFAULT_ELEVATION_DEG = 20;

const DEFAULT_MIN_RADIUS = 2.5;
const DEFAULT_MAX_RADIUS = 15.0;
const ELEVATION_EPSILON = 0.05;
const DEFAULT_MIN_ELEVATION = -HALF_PI + ELEVATION_EPSILON;
const DEFAULT_MAX_ELEVATION = HALF_PI - ELEVATION_EPSILON;

const DEFAULT_FOVY = Math.PI / 4;
const DEFAULT_NEAR = 0.1;
const DEFAULT_FAR = 50.0;

const WORLD_UP = [0, 1, 0];

const ZOOM_SENSITIVITY = 0.001;
const DRAG_SENSITIVITY = 0.007;

function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
}

export default class Camera {
    constructor(options = {}) {
        this.target = options.target ?? [...DEFAULT_TARGET];
        this.radius = options.radius ?? DEFAULT_RADIUS;
        this.azimuth = options.azimuth ?? DEFAULT_AZIMUTH;
        this.elevation = options.elevation ?? DEFAULT_ELEVATION_DEG * DEG2RAD;

        this.minRadius = options.minRadius ?? DEFAULT_MIN_RADIUS;
        this.maxRadius = options.maxRadius ?? DEFAULT_MAX_RADIUS;
        this.minElevation = options.minElevation ?? DEFAULT_MIN_ELEVATION;
        this.maxElevation = options.maxElevation ?? DEFAULT_MAX_ELEVATION;

        this.fovy = options.fovy ?? DEFAULT_FOVY;
        this.near = options.near ?? DEFAULT_NEAR;
        this.far = options.far ?? DEFAULT_FAR;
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

    getProjectionMatrix(aspect) {
        return createPerspectiveMat4(this.fovy, aspect, this.near, this.far);
    }

    attachControls(canvas) {
        // Zoom com roda do mouse
        canvas.addEventListener('wheel', (event) => {
            event.preventDefault();
            this.radius = clamp(
                this.radius * Math.exp(event.deltaY * ZOOM_SENSITIVITY),
                this.minRadius,
                this.maxRadius,
            );
        }, { passive: false });

        // Arrastar com o mouse muda azimute e elevação mas mantem centralizado no target
        let dragging = false;
        let lastX = 0;
        let lastY = 0;

        canvas.addEventListener('pointerdown', (event) => {
            dragging = true;
            lastX = event.clientX;
            lastY = event.clientY;
            canvas.setPointerCapture(event.pointerId);
        });

        canvas.addEventListener('pointermove', (event) => {
            if (!dragging) return;
            const dx = event.clientX - lastX;
            const dy = event.clientY - lastY;
            lastX = event.clientX;
            lastY = event.clientY;

            this.azimuth -= dx * DRAG_SENSITIVITY;
            this.elevation = clamp(
                this.elevation + dy * DRAG_SENSITIVITY,
                this.minElevation,
                this.maxElevation,
            );
        });

        const stopDrag = (event) => {
            if (!dragging) return;
            dragging = false;
            if (canvas.hasPointerCapture(event.pointerId)) {
                canvas.releasePointerCapture(event.pointerId);
            }
        };

        canvas.addEventListener('pointerup', stopDrag);
        canvas.addEventListener('pointercancel', stopDrag);
    }
}