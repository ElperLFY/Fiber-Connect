import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { bindInvertedTouchOrbit } from './touchOrbit.js?v=20261226-touch-controls-03';

const METERS_PER_DEGREE = 111_320;

function shapeFromProfile(profile) {
  const shape = new THREE.Shape();
  profile.outer.forEach((point, index) => {
    const x = point.x;
    const y = -point.z;
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();

  for (const ring of profile.holes || []) {
    const hole = new THREE.Path();
    ring.forEach((point, index) => {
      const x = point.x;
      const y = -point.z;
      if (index === 0) hole.moveTo(x, y);
      else hole.lineTo(x, y);
    });
    hole.closePath();
    shape.holes.push(hole);
  }
  return shape;
}

function localizeAnchor(coordinates, origin) {
  const latitudeScale = Math.cos(origin[1] * Math.PI / 180);
  return {
    x: (coordinates[0] - origin[0]) * METERS_PER_DEGREE * latitudeScale,
    z: (coordinates[1] - origin[1]) * METERS_PER_DEGREE,
  };
}

function disposeGroup(group) {
  group.traverse(object => {
    object.geometry?.dispose?.();
    if (Array.isArray(object.material)) object.material.forEach(material => material.dispose?.());
    else object.material?.dispose?.();
  });
}

export class Building3DController {
  constructor({ canvas, profile, existingCables = [], planPathCoordinates = [], reachedFloor = 0 }) {
    if (!canvas) throw new Error('Canvas 3D non disponibile.');
    this.canvas = canvas;
    this.profile = profile;
    this.planPathCoordinates = planPathCoordinates;
    this.reachedFloor = Math.max(0, Math.min(profile.levels - 1, reachedFloor));
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xeaf0f1);
    this.scene.fog = new THREE.Fog(0xeaf0f1, 50, 180);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const width = Math.max(canvas.clientWidth || 640, 1);
    const height = Math.max(canvas.clientHeight || 480, 1);
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 500);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.disposeTouchOrbit = bindInvertedTouchOrbit(this.controls, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minDistance = 3;
    this.controls.maxDistance = 180;

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x879a9d, 2.0));
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
    keyLight.position.set(35, 55, 30);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    this.scene.add(keyLight);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.45));

    this.buildingGroup = new THREE.Group();
    this.dynamicGroup = new THREE.Group();
    this.scene.add(this.buildingGroup, this.dynamicGroup);
    this.buildBuilding();
    this.buildGround();
    this.renderExistingCables(existingCables);

    const center = this.profile.anchorLocal;
    const maxDimension = Math.max(this.profile.widthM, this.profile.depthM, this.profile.heightM, 8);
    this.camera.position.set(
      center.x + maxDimension * 1.65,
      this.profile.heightM * 1.05 + maxDimension * 0.75,
      center.z + maxDimension * 1.8,
    );
    this.controls.target.set(center.x, this.profile.heightM * 0.42, center.z);
    this.controls.update();

    this.resizeObserver = typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => this.resize())
      : null;
    this.resizeObserver?.observe(canvas.parentElement || canvas);
    this.onWindowResize = () => this.resize();
    window.addEventListener('resize', this.onWindowResize, { passive: true });

    this.animationFrame = 0;
    this.animate = this.animate.bind(this);
    this.resize();
    this.animate();
    this.setReachedFloor(this.reachedFloor);
  }

  buildBuilding() {
    const shape = shapeFromProfile(this.profile);
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: this.profile.heightM,
      bevelEnabled: false,
      steps: 1,
      curveSegments: 2,
    });
    geometry.rotateX(-Math.PI / 2);
    geometry.computeVertexNormals();
    const building = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
      color: 0xb9cbd0,
      roughness: 0.83,
      metalness: 0.02,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    building.castShadow = true;
    building.receiveShadow = true;
    this.buildingGroup.add(building);

    const floorShape = shapeFromProfile(this.profile);
    for (let floor = 0; floor < this.profile.levels; floor += 1) {
      const slabGeometry = new THREE.ShapeGeometry(floorShape);
      slabGeometry.rotateX(-Math.PI / 2);
      const slab = new THREE.Mesh(slabGeometry, new THREE.MeshStandardMaterial({
        color: floor % 2 ? 0x8db8b9 : 0x6da6a7,
        transparent: true,
        opacity: 0.25,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      slab.position.y = floor * this.profile.floorHeightM + 0.025;
      this.buildingGroup.add(slab);

      const perimeter = this.profile.outer.map(point =>
        new THREE.Vector3(point.x, floor * this.profile.floorHeightM + 0.04, point.z));
      perimeter.push(perimeter[0].clone());
      const outline = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(perimeter),
        new THREE.LineBasicMaterial({ color: 0x66858d, transparent: true, opacity: 0.72 }),
      );
      this.buildingGroup.add(outline);
    }

    const roof = new THREE.Mesh(
      new THREE.ShapeGeometry(shapeFromProfile(this.profile)).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x7d969c, transparent: true, opacity: 0.3, side: THREE.DoubleSide }),
    );
    roof.position.y = this.profile.heightM + 0.03;
    this.buildingGroup.add(roof);
  }

  buildGround() {
    const size = Math.max(this.profile.widthM, this.profile.depthM, 8) * 3.5;
    const center = this.profile.anchorLocal;
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshStandardMaterial({ color: 0xdce5e4, roughness: 1, side: THREE.DoubleSide }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(center.x, -0.035, center.z);
    ground.receiveShadow = true;
    this.scene.add(ground);

    const grid = new THREE.GridHelper(size, Math.max(10, Math.round(size / 2)), 0x94a9a9, 0xc3d0cf);
    grid.position.set(center.x, -0.02, center.z);
    this.scene.add(grid);
  }

  addPlanPolyline(group, coordinates, color, radius = 0.04, elevation = 0.12) {
    if (!Array.isArray(coordinates) || coordinates.length < 2) return;
    const points = coordinates.map(coordinate => {
      const local = localizeAnchor(coordinate, this.profile.origin);
      return new THREE.Vector3(local.x, elevation, local.z);
    });
    for (let index = 1; index < points.length; index += 1) {
      const start = points[index - 1];
      const end = points[index];
      const direction = new THREE.Vector3().subVectors(end, start);
      const length = direction.length();
      if (length < 0.02) continue;
      const segment = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius, length, 8, 1, false),
        new THREE.MeshStandardMaterial({ color, roughness: 0.52, metalness: 0.12 }),
      );
      segment.position.copy(start).add(end).multiplyScalar(0.5);
      segment.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
      group.add(segment);
    }
  }

  addVerticalCable(group, anchor, topFloor, color, radius = 0.055) {
    const topY = Math.max(0, topFloor) * this.profile.floorHeightM + 0.12;
    if (topY <= 0.12) return;
    const start = new THREE.Vector3(anchor.x, 0.12, anchor.z);
    const end = new THREE.Vector3(anchor.x, topY, anchor.z);
    const direction = new THREE.Vector3().subVectors(end, start);
    const length = direction.length();
    const cable = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, length, 12, 1, false),
      new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.22, emissive: color, emissiveIntensity: 0.12 }),
    );
    cable.position.copy(start).add(end).multiplyScalar(0.5);
    cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    cable.castShadow = true;
    group.add(cable);

    for (let floor = 0; floor <= topFloor; floor += 1) {
      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 1.65, 12, 8),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.22 }),
      );
      marker.position.set(anchor.x, floor * this.profile.floorHeightM + 0.12, anchor.z);
      group.add(marker);
    }
  }

  renderExistingCables(cables) {
    const group = new THREE.Group();
    for (const cable of cables) {
      const meta = cable.properties?.attributes?.verticalProfile3D;
      if (!meta || meta.buildingId !== this.profile.buildingId) continue;
      const anchorCoordinate = meta.anchorCoordinates;
      if (!Array.isArray(anchorCoordinate) || anchorCoordinate.length < 2) continue;
      const floors = Array.isArray(meta.floorStops) ? meta.floorStops : [];
      const topFloor = Math.max(0, ...floors.map(item => Number(item.floor) || 0));
      const anchor = localizeAnchor(anchorCoordinate, this.profile.origin);
      this.addPlanPolyline(group, cable.geometry?.coordinates, 0x347fb7, 0.035, 0.1);
      this.addVerticalCable(group, anchor, topFloor, 0x347fb7, 0.045);
    }
    this.buildingGroup.add(group);
  }

  setReachedFloor(floor) {
    this.reachedFloor = Math.max(0, Math.min(this.profile.levels - 1, Math.floor(floor)));
    disposeGroup(this.dynamicGroup);
    this.dynamicGroup.clear();
    this.addPlanPolyline(this.dynamicGroup, this.planPathCoordinates, 0x0b9c84, 0.045, 0.13);
    this.addVerticalCable(this.dynamicGroup, this.profile.anchorLocal, this.reachedFloor, 0x0b9c84, 0.07);
    return this.reachedFloor;
  }

  resize() {
    if (!this.renderer || !this.camera) return;
    const host = this.canvas.parentElement || this.canvas;
    const width = Math.max(host.clientWidth || 0, 1);
    const height = Math.max(host.clientHeight || 0, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  animate() {
    this.animationFrame = window.requestAnimationFrame(this.animate);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    if (this.animationFrame) window.cancelAnimationFrame(this.animationFrame);
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.onWindowResize);
    this.controls?.dispose();
    this.disposeTouchOrbit?.();
    this.disposeTouchOrbit = null;
    disposeGroup(this.buildingGroup);
    disposeGroup(this.dynamicGroup);
    this.scene?.traverse(object => {
      if (object.parent === this.scene && object !== this.buildingGroup && object !== this.dynamicGroup) {
        object.geometry?.dispose?.();
        object.material?.dispose?.();
      }
    });
    this.renderer?.dispose();
    this.renderer = null;
  }
}
