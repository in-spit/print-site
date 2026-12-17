import * as THREE from "three";
import { ThreeMFLoader } from "three/addons/loaders/3MFLoader.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { PLYLoader } from "three/addons/loaders/PLYLoader.js";

const container = document.querySelector("#preview-canvas");
const loadingLabel = document.querySelector("#preview-loading");

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 1000);
camera.position.set(4, 3, 5);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0x000000, 0);
container.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xf3f6ec, 0x2b3d27, 2.2));

const keyLight = new THREE.DirectionalLight(0xffffff, 3);
keyLight.position.set(5, 8, 7);
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x9de4af, 1.6);
rimLight.position.set(-6, 2, -4);
scene.add(rimLight);

const grid = new THREE.GridHelper(10, 20, 0xd8e2d3, 0x7f9778);
grid.position.y = -2.2;
grid.material.opacity = 0.18;
grid.material.transparent = true;
scene.add(grid);

let modelRoot = new THREE.Group();
scene.add(modelRoot);
let yaw = 0;
let pitch = -0.12;
let distance = 7;
let dragging = false;
let previousPointer = null;
let activePreviewColor = "#c9c0a7";

const previewColorMap = {
    natural: "#c9c0a7",
    black: "#17181a",
    white: "#e7e5df",
    green: "#176b29"
};

function resize() {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
}

new ResizeObserver(resize).observe(container);

function clearModel() {
    scene.remove(modelRoot);
    modelRoot.traverse((item) => {
        if (!item.isMesh) return;
        item.geometry?.dispose();
        if (Array.isArray(item.material)) item.material.forEach((material) => material.dispose());
        else item.material?.dispose();
    });
    modelRoot = new THREE.Group();
    scene.add(modelRoot);
}

function setModel(object) {
    clearModel();
    applyPreviewMaterial(object);

    object.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(object);
    if (bounds.isEmpty()) throw new Error("The model has no visible geometry.");

    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const longest = Math.max(size.x, size.y, size.z);
    const scale = 4.2 / longest;

    const modelFrame = new THREE.Group();
    modelFrame.add(object);
    modelFrame.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
    modelFrame.scale.setScalar(scale);
    modelRoot.add(modelFrame);

    grid.position.y = bounds.min.y * scale - center.y * scale - 0.12;
    distance = Math.max(5, longest * scale * 1.8);
    yaw = 0.55;
    pitch = -0.12;
    loadingLabel.classList.add("is-hidden");
}

function applyPreviewMaterial(object) {
    object.traverse((item) => {
        if (!item.isMesh) return;
        if (!item.geometry.attributes.normal) item.geometry.computeVertexNormals();
        item.material = new THREE.MeshStandardMaterial({
            color: activePreviewColor,
            roughness: 0.42,
            metalness: 0.08,
            side: THREE.DoubleSide
        });
    });
}

async function previewFile(file) {
    loadingLabel.textContent = "LOADING MODEL";
    loadingLabel.className = "preview-loading";

    try {
        const extension = file.name.split(".").pop().toLowerCase();
        let object;
        const buffer = await file.arrayBuffer();

        if (extension === "3mf") {
            object = new ThreeMFLoader().parse(buffer);
            object.rotation.x = -Math.PI / 2;
        } else if (extension === "stl") {
            const geometry = new STLLoader().parse(buffer);
            geometry.computeVertexNormals();
            object = new THREE.Mesh(
                geometry,
                new THREE.MeshStandardMaterial({ color: 0x8ea58a, roughness: 0.42, metalness: 0.08 })
            );
        } else if (extension === "obj") {
            object = new OBJLoader().parse(new TextDecoder().decode(buffer));
        } else if (extension === "ply") {
            const geometry = new PLYLoader().parse(buffer);
            geometry.computeVertexNormals();
            object = new THREE.Mesh(
                geometry,
                new THREE.MeshStandardMaterial({ color: 0x8ea58a, roughness: 0.42, metalness: 0.08 })
            );
        } else if (extension === "glb") {
            const result = await new GLTFLoader().parseAsync(buffer, "");
            object = result.scene;
        } else if (extension === "gltf") {
            const text = new TextDecoder().decode(buffer);
            const result = await new GLTFLoader().parseAsync(text, "");
            object = result.scene;
        } else {
            loadingLabel.textContent = "NO 3D PREVIEW";
            loadingLabel.className = "preview-loading";
            return;
        }

        setModel(object);
    } catch (error) {
        loadingLabel.textContent = "PREVIEW UNAVAILABLE";
        loadingLabel.className = "preview-loading is-error";
        console.error("Could not preview the uploaded model.", error);
    }
}

container.addEventListener("pointerdown", (event) => {
    dragging = true;
    previousPointer = { x: event.clientX, y: event.clientY };
    container.setPointerCapture(event.pointerId);
    container.classList.add("is-dragging");
});

container.addEventListener("pointermove", (event) => {
    if (!dragging || !previousPointer) return;
    yaw -= (event.clientX - previousPointer.x) * 0.008;
    pitch = THREE.MathUtils.clamp(pitch + (event.clientY - previousPointer.y) * 0.006, -1.35, 1.35);
    previousPointer = { x: event.clientX, y: event.clientY };
});

container.addEventListener("pointerup", () => {
    dragging = false;
    previousPointer = null;
    container.classList.remove("is-dragging");
});

container.addEventListener("pointercancel", () => {
    dragging = false;
    previousPointer = null;
    container.classList.remove("is-dragging");
});

container.addEventListener("wheel", (event) => {
    event.preventDefault();
    distance = THREE.MathUtils.clamp(distance + event.deltaY * 0.008, 3, 30);
}, { passive: false });

window.addEventListener("quote:file-selected", (event) => {
    previewFile(event.detail.file);
});

window.addEventListener("quote:color-selected", (event) => {
    activePreviewColor = event.detail.color;
    modelRoot.traverse((item) => {
        if (!item.isMesh) return;
        item.material?.color?.set(activePreviewColor);
    });
});

function animate() {
    requestAnimationFrame(animate);
    if (!dragging) yaw += 0.0018;

    camera.position.set(
        distance * Math.cos(pitch) * Math.sin(yaw),
        distance * Math.sin(pitch) + 1,
        distance * Math.cos(pitch) * Math.cos(yaw)
    );
    camera.lookAt(0, 0, 0);
    modelRoot.rotation.y = 0;
    renderer.render(scene, camera);
}

resize();
animate();
