import * as THREE from "three";
import { ThreeMFLoader } from "three/addons/loaders/3MFLoader.js";

const container = document.querySelector("#product-model");
const loadingMessage = document.querySelector(".model-loading");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
camera.position.set(0, 0, 4.5);

scene.add(new THREE.AmbientLight(0xffffff, 1.7));

const keyLight = new THREE.DirectionalLight(0xffffff, 2.6);
keyLight.position.set(-3, 5, 6);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xffc1c5, 1.1);
fillLight.position.set(4, -2, 3);
scene.add(fillLight);

let renderer;

try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
} catch (error) {
    loadingMessage.textContent = "3D PREVIEW UNAVAILABLE";
    loadingMessage.classList.add("model-error");
    container.setAttribute("aria-busy", "false");
    console.error("Could not initialize the 3D preview.", error);
    throw error;
}

renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.domElement.className = "product-model-canvas";
renderer.domElement.setAttribute("aria-hidden", "true");
container.appendChild(renderer.domElement);

const turntable = new THREE.Group();
scene.add(turntable);

function resizeRenderer() {
    const { width, height } = container.getBoundingClientRect();
    if (!width || !height) return;

    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
}

const resizeObserver = new ResizeObserver(resizeRenderer);
resizeObserver.observe(container);

const loader = new ThreeMFLoader();
loader.load(
    "models/CR.3mf",
    (model) => {
        model.rotation.x = -Math.PI / 2;
        model.traverse((part) => {
            if (part.isMesh && !part.geometry.attributes.normal) {
                part.geometry.computeVertexNormals();
            }
        });

        const bounds = new THREE.Box3().setFromObject(model);
        const center = bounds.getCenter(new THREE.Vector3());
        const size = bounds.getSize(new THREE.Vector3());
        const longestDimension = Math.max(size.x, size.y, size.z);
        const modelFrame = new THREE.Group();
        const modelScale = 2.8 / longestDimension;

        modelFrame.add(model);
        modelFrame.position.set(-center.x * modelScale, -center.y * modelScale, -center.z * modelScale);
        modelFrame.scale.setScalar(modelScale);
        turntable.add(modelFrame);

        loadingMessage.remove();
        container.setAttribute("aria-busy", "false");
        resizeRenderer();
        startRotation();
    },
    undefined,
    (error) => {
        loadingMessage.textContent = "3D MODEL UNAVAILABLE";
        loadingMessage.classList.add("model-error");
        container.setAttribute("aria-busy", "false");
        console.error("Could not load models/CR.3mf.", error);
    }
);

let isVisible = false;
let frame = 0;
let lastFrameTime = 0;

function renderFrame(now) {
    frame = 0;
    if (!isVisible || document.hidden) {
        lastFrameTime = 0;
        return;
    }

    if (lastFrameTime) {
        turntable.rotation.y += Math.min(now - lastFrameTime, 50) * 0.00042;
    }
    lastFrameTime = now;
    renderer.render(scene, camera);
    frame = window.requestAnimationFrame(renderFrame);
}

function startRotation() {
    if (reducedMotion.matches || !isVisible || document.hidden || frame) return;
    lastFrameTime = 0;
    frame = window.requestAnimationFrame(renderFrame);
}

function stopRotation() {
    if (frame) window.cancelAnimationFrame(frame);
    frame = 0;
    lastFrameTime = 0;
}

const visibilityObserver = new IntersectionObserver(([entry]) => {
    isVisible = entry.isIntersecting;
    if (isVisible) {
        startRotation();
    } else {
        stopRotation();
    }
});
visibilityObserver.observe(container);

document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
        stopRotation();
    } else {
        startRotation();
    }
});
