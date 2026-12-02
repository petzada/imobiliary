// Visualizador isolado: carrega o GLB como o mapa fará, com norte, escala e rotação do manifesto.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.append(renderer.domElement);

const cena = new THREE.Scene();
cena.background = new THREE.Color('#f3f3f0');
const camera = new THREE.PerspectiveCamera(35, 1, 1, 8000);
const controles = new OrbitControls(camera, renderer.domElement);
controles.maxPolarAngle = 1.45;

const sol = new THREE.DirectionalLight('#fff4e5', 2.2);
sol.castShadow = true;
sol.shadow.mapSize.set(4096, 4096);
sol.shadow.normalBias = 0.4;
cena.add(new THREE.HemisphereLight('#f4f7fb', '#b9ae9c', 1.1), sol, sol.target);

const chao = new THREE.Mesh(
  new THREE.CircleGeometry(1, 96).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: '#e6e5df', roughness: 1 }),
);
chao.position.y = -0.1;
chao.receiveShadow = true;
// Seta do norte (−Z do mundo).
const norte = new THREE.Mesh(
  new THREE.ConeGeometry(0.025, 0.09, 3).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: '#b4412f' }),
);
cena.add(chao, norte);

// Sem animação: só desenha quando algo muda.
const desenhar = () => renderer.render(cena, camera);
controles.addEventListener('change', desenhar);
function ajustar() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  desenhar();
}
addEventListener('resize', ajustar);

const carregador = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
let atual;

async function mostrar(marco) {
  const ficha = await (await fetch(`/marcos/${marco}.json`)).json();
  const pasta = marco.slice(0, marco.lastIndexOf('/'));
  const url = `/marcos/${pasta}/${ficha.arquivo}`;
  const bytes = (await (await fetch(url)).arrayBuffer()).byteLength;
  const { scene: modelo } = await carregador.loadAsync(url);
  if (atual) cena.remove(atual);
  atual = modelo;
  modelo.scale.setScalar(ficha.escala);
  modelo.rotation.y = (-ficha.rotacao * Math.PI) / 180;
  let triangulos = 0;
  let malhas = 0;
  modelo.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    triangulos += o.geometry.index.count / 3;
    malhas += 1;
  });
  cena.add(modelo);

  const esfera = new THREE.Box3().setFromObject(modelo).getBoundingSphere(new THREE.Sphere());
  const r = esfera.radius;
  chao.scale.setScalar(r * 1.3);
  norte.scale.setScalar(r);
  norte.position.set(esfera.center.x, 0.2, esfera.center.z - r * 1.15);
  controles.target.copy(esfera.center);
  camera.position.set(0, 1.9, 1.8).multiplyScalar(r).add(esfera.center);
  sol.position.set(-0.6, 1.2, -0.3).multiplyScalar(r);
  Object.assign(sol.shadow.camera, { left: -r, right: r, top: r, bottom: -r, far: r * 4 });
  sol.shadow.camera.updateProjectionMatrix();
  controles.update();
  ajustar();

  const linhas = {
    Nome: ficha.nome,
    Município: ficha.municipio.nome,
    Posição: `${ficha.lat}, ${ficha.lon}`,
    Rotação: `${ficha.rotacao.toLocaleString('pt-BR')}°`,
    Arquivo: `${(bytes / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} KB`,
    Triângulos: triangulos.toLocaleString('pt-BR'),
    'Chamadas de desenho': malhas,
  };
  document.querySelector('#ficha').replaceChildren(
    ...Object.entries(linhas).flatMap(([rotulo, valor]) => {
      const dt = Object.assign(document.createElement('dt'), { textContent: rotulo });
      const dd = Object.assign(document.createElement('dd'), { textContent: valor });
      return [dt, dd];
    }),
  );
  document.body.dataset.marco = marco;
}

const marcos = await (await fetch('/marcos.json')).json();
const seletor = document.querySelector('#marco');
seletor.replaceChildren(...marcos.map((m) => new Option(m, m)));
seletor.value = new URLSearchParams(location.search).get('marco') ?? marcos[0];
seletor.addEventListener('change', () => mostrar(seletor.value));
await mostrar(seletor.value);
