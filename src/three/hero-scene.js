import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const ACCENT_BRIGHT = 0x9fd1f2;
const LINE = 0x2a2a2c;
export const DEFAULT_HERO_MODEL_URL = '/models/my-assembly.glb';

export class HeroScene {
  constructor(container, modelUrl = DEFAULT_HERO_MODEL_URL) {
    this.container = container;
    this.modelUrl = modelUrl;
    this.targetRotation = { x: 0, y: 0 };
    this.clock = new THREE.Clock();
    this.destroyed = false;
    this._initScene();
    this._loadAssemblyModel();
    this._bindEvents();
    this._resize();
    this._tick();
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    this.camera.position.set(0, 0, 8);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    this.renderer.domElement.id = 'hero-canvas';
    this.renderer.domElement.style.cssText = 'display:block;width:100%;height:100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene.add(new THREE.AmbientLight(0xffffff, 1.2));

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.5);
    keyLight.position.set(5, 10, 7);
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(ACCENT_BRIGHT, 1.5);
    fillLight.position.set(-5, -5, -5);
    this.scene.add(fillLight);

    const starCount = 180;
    const positions = new Float32Array(starCount * 3);
    for (let index = 0; index < positions.length; index += 1) {
      positions[index] = (Math.random() - 0.5) * 30;
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.stars = new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: LINE, size: 0.035 }));
    this.scene.add(this.stars);

    this.rig = new THREE.Group();
    this.scene.add(this.rig);
  }

  async _loadAssemblyModel() {
    try {
      const { scene: model } = await new GLTFLoader().loadAsync(this.modelUrl);
      if (this.destroyed) {
        model.traverse((child) => {
          if (!child.isMesh) return;
          child.geometry?.dispose();
          const materials = Array.isArray(child.material) ? child.material : [child.material];
          materials.filter(Boolean).forEach((material) => material.dispose());
        });
        return;
      }

      model.traverse((child) => {
        if (!child.isMesh || !child.material) return;
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        materials.forEach((material) => {
          material.side = THREE.DoubleSide;
          material.needsUpdate = true;
        });
      });

      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      const scale = 4.2 / (Math.max(size.x, size.y, size.z) || 1);
      model.scale.setScalar(scale);
      model.position.sub(center.multiplyScalar(scale));
      this.rig.add(model);
      this.part = model;
    } catch (error) {
      console.warn('[Apex Meca] Could not load the hero model.', error);
    }
  }

  _bindEvents() {
    this._onResize = () => this._resize();
    window.addEventListener('resize', this._onResize);
    this._resizeObserver = new ResizeObserver(this._onResize);
    this._resizeObserver.observe(this.container);

    this._onPointerMove = (event) => {
      const normalizedX = (event.clientX / window.innerWidth) * 2 - 1;
      const normalizedY = (event.clientY / window.innerHeight) * 2 - 1;
      this.targetRotation.y = normalizedX * 0.5;
      this.targetRotation.x = normalizedY * 0.3;
    };
    window.addEventListener('pointermove', this._onPointerMove);
  }

  _resize() {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (!width || !height) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  _tick() {
    if (this.destroyed) return;
    const delta = this.clock.getDelta();
    this.rig.rotation.y += delta * 0.35;
    this.rig.rotation.x += (this.targetRotation.x - this.rig.rotation.x) * 0.05;
    this.rig.rotation.z += (this.targetRotation.y * 0.2 - this.rig.rotation.z) * 0.05;
    this.stars.rotation.y += delta * 0.01;
    this.renderer.render(this.scene, this.camera);
    this._raf = requestAnimationFrame(() => this._tick());
  }

  destroy() {
    this.destroyed = true;
    if (this._raf) cancelAnimationFrame(this._raf);
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('pointermove', this._onPointerMove);
    this._resizeObserver?.disconnect();
    this.part?.traverse((child) => {
      if (!child.isMesh) return;
      child.geometry?.dispose();
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      materials.filter(Boolean).forEach((material) => material.dispose());
    });
    this.stars.geometry.dispose();
    this.stars.material.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
