import * as THREE from 'three';

// 小屋搭建失败时的替补：一间空屋子，接口和真正的小屋一样。
// 小屋是独立的一部分，万一它在某台设备上搭建出错，树下的一切照常可用，只是进屋以后看到的是这间空屋子。
export function createHouseFallback() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0b0d14');
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 60);
  const target = new THREE.Vector3(0, 1, 0);
  const limits = { minDistance: 3, maxDistance: 14, minAzimuthAngle: -Infinity, maxAzimuthAngle: Infinity, minPolarAngle: 0.6, maxPolarAngle: 1.5 };
  const door = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 0.2), new THREE.MeshStandardMaterial({ color: '#5a3d26' }));
  door.position.set(0, 1, -2);
  door.userData.spot = 'door';
  const pick = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 6), new THREE.MeshBasicMaterial());
  pick.visible = false;
  pick.userData.spot = 'door';
  door.add(pick);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 32).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#3a2c22', roughness: 0.9 }));
  scene.add(door, floor, new THREE.HemisphereLight('#ffd9b0', '#1a1410', 1.4));
  const nothing = () => {};
  return {
    scene,
    camera,
    target,
    limits,
    pickables: [pick],
    spots: [],
    occluders: [],
    walls: [],
    frame(aspect) {
      const distance = aspect < 1 ? 7 / aspect : 6;
      camera.aspect = aspect > 0 ? aspect : 1;
      camera.updateProjectionMatrix();
      camera.position.set(0.6, 2.2, distance);
      camera.lookAt(target);
    },
    setAppearance: nothing,
    setNight: nothing,
    setText: nothing,
    setPhotos: nothing,
    setPixelRatio: nothing,
    load: nothing,
    reset: nothing,
    serialize: () => [],
    hover: nothing,
    trigger: () => ({ message: '小屋暂时没能搭起来，点门可以回到树下', sound: 'chime', found: false }),
    update: nothing,
    stats: () => ({ objects: 3, drawCalls: 3, spots: 0, found: 0 }),
  };
}
