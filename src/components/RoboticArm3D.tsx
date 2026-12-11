"use client";

import React, { memo, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import {
  Environment,
  Grid,
  Lightformer,
  OrbitControls,
} from "@react-three/drei";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { VignetteShader } from "three/examples/jsm/shaders/VignetteShader.js";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { LiveTelemetryState } from "@/hooks/useTelemetryEngine";
import {
  AUTO_DEMO_DURATION_SEC,
  AutoDemoUiState,
  DemoCameraTarget,
} from "@/hooks/useAutoDemoDirector";
import {
  ARM_DIMENSIONS,
  FaultFlags,
  LidarZoneStatus,
  ROBOT_THEMES,
  RobotThemeId,
  TrajectoryPreset,
  WristCamMode,
} from "@/types/telemetry";

interface RoboticArm3DProps {
  liveRef: React.RefObject<LiveTelemetryState>;
  demoCameraRef: React.RefObject<DemoCameraTarget>;
  demoUi: AutoDemoUiState;
  cleanRecordingMode: boolean;
  faults: FaultFlags;
  preset: TrajectoryPreset;
  laserActive: boolean;
  xrayMode: boolean;
  clickIkEnabled: boolean;
  obstacleActive: boolean;
  dualArmSync: boolean;
  reachEnvelopeEnabled: boolean;
  wristCamOpen: boolean;
  wristCamMode: WristCamMode;
  themeId: RobotThemeId;
  lidarStatus: LidarZoneStatus;
  onToggleXray: () => void;
  onToggleClickIk: () => void;
  onCommandIkTarget: (x: number, y: number, z: number) => void;
  onToggleObstacle: () => void;
  onToggleDualArm: () => void;
  onToggleReachEnvelope: () => void;
  onToggleWristCam: () => void;
  onToggleWristCamMode: () => void;
  onSetObstaclePos: (x: number, y: number, z: number) => void;
  onSetObstacleDragging: (dragging: boolean) => void;
  onCancelAutoDemo: () => void;
}

type CameraPreset = "ISO" | "SIDE" | "TOP" | "FRONT";

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  ISO: { pos: [2.42, 1.72, 2.38], target: [0.55, 0.58, 0] },
  SIDE: { pos: [0.55, 0.95, 2.85], target: [0.58, 0.62, 0] },
  TOP: { pos: [0.68, 3.35, 0.02], target: [0.68, 0.22, 0] },
  FRONT: { pos: [2.95, 1.15, 0], target: [0.48, 0.62, 0] },
};

const DEFAULT_ORBIT_TARGET = new THREE.Vector3(0.55, 0.58, 0);
const CANVAS_CAMERA_CONFIG = {
  position: CAMERA_PRESETS.ISO.pos,
  fov: 40,
  near: 0.05,
  far: 50,
};
const CANVAS_GL_CONFIG = {
  antialias: true,
  toneMapping: THREE.ACESFilmicToneMapping,
  toneMappingExposure: 1.06,
};

const DEG2RAD = Math.PI / 180;
const TRAIL_MAX_POINTS = 200;
const WELD_MAX_POINTS = 260;
const SPARK_COUNT = 44;
const DUST_COUNT = 80;
const BEZIER_SEGMENTS = 36;
const REROUTE_SEGMENTS = 36;

interface ArmorMatBackup {
  mat: THREE.MeshPhysicalMaterial;
  role: "primary" | "accent" | "neutral";
  color: THREE.Color;
  emissive: THREE.Color;
  emissiveIntensity: number;
  roughness: number;
  metalness: number;
}

function getThermalColor(tempC: number, target: THREE.Color): THREE.Color {
  const cCool = new THREE.Color("#00E5FF");
  const cMid = new THREE.Color("#10B981");
  const cWarm = new THREE.Color("#FACC15");
  const cHot = new THREE.Color("#F43F5E");

  if (tempC <= 55) {
    const t = Math.max(0, Math.min(1, (tempC - 40) / 15));
    return target.copy(cCool).lerp(cMid, t);
  }
  if (tempC <= 72) {
    const t = Math.max(0, Math.min(1, (tempC - 55) / 17));
    return target.copy(cMid).lerp(cWarm, t);
  }
  const t = Math.max(0, Math.min(1, (tempC - 72) / 16));
  return target.copy(cWarm).lerp(cHot, t);
}

/**
 * Reusable machined titanium bolt-circle flange with 8 visible hex socket bolts.
 */
const BoltCircleFlange = memo(function BoltCircleFlange({
  radius = 0.11,
  thickness = 0.022,
  boltRadius = 0.088,
  boltSize = 0.008,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
}: {
  radius?: number;
  thickness?: number;
  boltRadius?: number;
  boltSize?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
}) {
  const angles = useMemo(
    () => Array.from({ length: 8 }, (_, i) => (i * Math.PI * 2) / 8),
    []
  );
  return (
    <group position={position} rotation={rotation}>
      <mesh castShadow receiveShadow>
        <cylinderGeometry args={[radius, radius, thickness, 28]} />
        <meshStandardMaterial
          color="#D1D9E6"
          metalness={0.92}
          roughness={0.18}
        />
      </mesh>
      <mesh position={[0, thickness * 0.45, 0]}>
        <cylinderGeometry args={[radius * 0.56, radius * 0.56, thickness * 0.4, 24]} />
        <meshStandardMaterial
          color="#1E2430"
          metalness={0.85}
          roughness={0.28}
        />
      </mesh>
      {angles.map((ang, i) => (
        <mesh
          key={i}
          position={[
            Math.cos(ang) * boltRadius,
            thickness * 0.55,
            Math.sin(ang) * boltRadius,
          ]}
        >
          <cylinderGeometry args={[boltSize, boltSize, thickness * 0.45, 6]} />
          <meshStandardMaterial
            color="#94a3b8"
            metalness={0.95}
            roughness={0.15}
          />
        </mesh>
      ))}
    </group>
  );
});

const StudioEnvironment = memo(function StudioEnvironment() {
  return (
    <Environment resolution={256} frames={1}>
      <group rotation={[-Math.PI / 3, 0, 1]}>
        <Lightformer
          form="rect"
          intensity={2.6}
          position={[0, 5, -2]}
          scale={[10, 4, 1]}
          color="#fff3e0"
        />
        <Lightformer
          form="rect"
          intensity={2.2}
          position={[-5, 2.5, 2]}
          scale={[6, 2.8, 1]}
          color="#00E5FF"
        />
        <Lightformer
          form="rect"
          intensity={1.6}
          position={[5, 2, 2.5]}
          scale={[5, 2.2, 1]}
          color="#FF5500"
        />
        <Lightformer
          form="ring"
          intensity={0.9}
          position={[0, -3, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[8, 8, 1]}
          color="#1e293b"
        />
      </group>
    </Environment>
  );
});

function CameraRig({
  preset,
  presetTrigger,
  followTcp,
  tcpWorldRef,
  orbitLockedRef,
  demoCameraRef,
  onCancelAutoDemo,
}: {
  preset: CameraPreset;
  presetTrigger: number;
  followTcp: boolean;
  tcpWorldRef: React.RefObject<THREE.Vector3>;
  orbitLockedRef: React.RefObject<boolean>;
  demoCameraRef: React.RefObject<DemoCameraTarget>;
  onCancelAutoDemo: () => void;
}) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const animatingRef = useRef(false);
  const goalPos = useRef(new THREE.Vector3(...CAMERA_PRESETS.ISO.pos));
  const goalTarget = useRef(new THREE.Vector3(...CAMERA_PRESETS.ISO.target));
  const demoPosVec = useRef(new THREE.Vector3());
  const demoTgtVec = useRef(new THREE.Vector3());
  const lastTriggerRef = useRef(-1);
  const deltaFollow = useRef(new THREE.Vector3());
  const userInteractingRef = useRef(false);
  const lastInteractClockRef = useRef(0);

  useEffect(() => {
    if (lastTriggerRef.current !== presetTrigger) {
      lastTriggerRef.current = presetTrigger;
      const cfg = CAMERA_PRESETS[preset];
      goalPos.current.set(...cfg.pos);
      goalTarget.current.set(...cfg.target);
      animatingRef.current = true;
    }
  }, [preset, presetTrigger]);

  useFrame((state, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    controls.enabled = !orbitLockedRef.current;
    const cam = state.camera;

    const demoCam = demoCameraRef.current;
    if (demoCam && demoCam.active) {
      const alpha = Math.min(1, delta * 2.6);
      demoPosVec.current.set(...demoCam.pos);
      demoTgtVec.current.set(...demoCam.target);
      cam.position.lerp(demoPosVec.current, alpha);
      controls.target.lerp(demoTgtVec.current, alpha);
      controls.update();
      return;
    }

    if (followTcp && tcpWorldRef.current) {
      const alpha = Math.min(1, delta * 7);
      deltaFollow.current
        .subVectors(tcpWorldRef.current, controls.target)
        .multiplyScalar(alpha);
      controls.target.add(deltaFollow.current);
      cam.position.add(deltaFollow.current);
      controls.update();
      return;
    }

    if (animatingRef.current) {
      const alpha = Math.min(1, delta * 6.5);
      cam.position.lerp(goalPos.current, alpha);
      controls.target.lerp(goalTarget.current, alpha);
      controls.update();
      if (
        cam.position.distanceTo(goalPos.current) < 0.012 &&
        controls.target.distanceTo(goalTarget.current) < 0.012
      ) {
        animatingRef.current = false;
      }
      return;
    }

    // Subtle idle camera breathing when user isn't orbiting
    if (
      !userInteractingRef.current &&
      !orbitLockedRef.current &&
      state.clock.elapsedTime - lastInteractClockRef.current > 2.5
    ) {
      const t = state.clock.elapsedTime;
      cam.position.set(
        cam.position.x + Math.sin(t * 0.45) * 0.00032,
        cam.position.y + Math.cos(t * 0.35) * 0.00018,
        cam.position.z
      );
      controls.update();
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      target={DEFAULT_ORBIT_TARGET}
      enableDamping
      dampingFactor={0.07}
      minDistance={0.95}
      maxDistance={6.8}
      maxPolarAngle={Math.PI / 2 - 0.03}
      onStart={() => {
        animatingRef.current = false;
        userInteractingRef.current = true;
        onCancelAutoDemo();
      }}
      onEnd={() => {
        userInteractingRef.current = false;
        lastInteractClockRef.current = performance.now() / 1000;
      }}
    />
  );
}

const EndEffectorGizmo = memo(function EndEffectorGizmo() {
  return (
    <group>
      <mesh>
        <sphereGeometry args={[0.014, 14, 14]} />
        <meshStandardMaterial
          color="#00E5FF"
          emissive="#00E5FF"
          emissiveIntensity={2.2}
        />
      </mesh>
      <group rotation={[0, 0, -Math.PI / 2]}>
        <mesh position={[0, 0.055, 0]}>
          <cylinderGeometry args={[0.003, 0.003, 0.11, 8]} />
          <meshBasicMaterial color="#EF4444" />
        </mesh>
        <mesh position={[0, 0.12, 0]}>
          <coneGeometry args={[0.009, 0.022, 10]} />
          <meshBasicMaterial color="#EF4444" />
        </mesh>
      </group>
      <group>
        <mesh position={[0, 0.055, 0]}>
          <cylinderGeometry args={[0.003, 0.003, 0.11, 8]} />
          <meshBasicMaterial color="#10B981" />
        </mesh>
        <mesh position={[0, 0.12, 0]}>
          <coneGeometry args={[0.009, 0.022, 10]} />
          <meshBasicMaterial color="#10B981" />
        </mesh>
      </group>
      <group rotation={[Math.PI / 2, 0, 0]}>
        <mesh position={[0, 0.055, 0]}>
          <cylinderGeometry args={[0.003, 0.003, 0.11, 8]} />
          <meshBasicMaterial color="#00E5FF" />
        </mesh>
        <mesh position={[0, 0.12, 0]}>
          <coneGeometry args={[0.009, 0.022, 10]} />
          <meshBasicMaterial color="#00E5FF" />
        </mesh>
      </group>
    </group>
  );
});

function JointInternalAssembly({
  gearGroupRef,
  thermalCoreMatRef,
  scale = 1,
}: {
  gearGroupRef: React.RefObject<THREE.Group | null>;
  thermalCoreMatRef: React.RefObject<THREE.MeshStandardMaterial | null>;
  scale?: number;
}) {
  const planetAngles = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3];
  return (
    <group scale={scale}>
      <mesh>
        <sphereGeometry args={[0.04, 16, 16]} />
        <meshStandardMaterial
          ref={thermalCoreMatRef}
          color="#00E5FF"
          emissive="#00E5FF"
          emissiveIntensity={2.0}
        />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.066, 0.011, 10, 24]} />
        <meshStandardMaterial
          color="#d97706"
          metalness={0.88}
          roughness={0.22}
          emissive="#92400e"
          emissiveIntensity={0.4}
        />
      </mesh>
      <group ref={gearGroupRef} position={[0, 0, 0.056]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.021, 0.021, 0.014, 12]} />
          <meshStandardMaterial color="#fbbf24" metalness={0.92} roughness={0.18} />
        </mesh>
        {planetAngles.map((a, i) => (
          <mesh
            key={i}
            position={[Math.cos(a) * 0.042, Math.sin(a) * 0.042, 0]}
            rotation={[Math.PI / 2, 0, 0]}
          >
            <cylinderGeometry args={[0.014, 0.014, 0.012, 10]} />
            <meshStandardMaterial color="#f59e0b" metalness={0.92} roughness={0.2} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/**
 * Architectural Robotics R&D Testing Facility Backdrop:
 * Overhead gantry I-beams, distant equipment/server racks, vertical light pillars,
 * and floating micro-dust particles illuminated in the key light cone.
 */
const LabArchitectureBackdrop = memo(function LabArchitectureBackdrop() {
  const [dustObject] = useState(() => {
    const positions = new Float32Array(DUST_COUNT * 3);
    for (let i = 0; i < DUST_COUNT; i++) {
      // Deterministic pseudo-random distribution around work cell
      const s1 = Math.sin(i * 12.9898) * 43758.5453;
      const s2 = Math.sin(i * 78.233) * 43758.5453;
      const s3 = Math.sin(i * 39.425) * 43758.5453;
      const r1 = s1 - Math.floor(s1);
      const r2 = s2 - Math.floor(s2);
      const r3 = s3 - Math.floor(s3);
      positions[i * 3] = -0.8 + r1 * 3.4;
      positions[i * 3 + 1] = 0.25 + r2 * 2.4;
      positions[i * 3 + 2] = -1.8 + r3 * 3.6;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: "#cbd5e1",
      size: 0.016,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    return new THREE.Points(geo, mat);
  });
  const dustRef = useRef<THREE.Points>(dustObject);

  useFrame((_, delta) => {
    const attr = dustRef.current.geometry.attributes
      .position as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < DUST_COUNT; i++) {
      arr[i * 3 + 1] += delta * 0.045;
      if (arr[i * 3 + 1] > 2.7) arr[i * 3 + 1] = 0.25;
    }
    attr.needsUpdate = true;
  });

  const rackPositions: { pos: [number, number, number]; rotY: number }[] = [
    { pos: [-4.2, 1.35, -3.4], rotY: 0.55 },
    { pos: [-4.7, 1.35, -1.6], rotY: 0.15 },
    { pos: [-4.7, 1.35, 1.5], rotY: -0.15 },
    { pos: [-4.1, 1.35, 3.5], rotY: -0.55 },
    { pos: [0.5, 1.35, -5.2], rotY: 0 },
    { pos: [2.4, 1.35, -5.0], rotY: -0.3 },
    { pos: [4.6, 1.35, -3.2], rotY: -0.95 },
  ];

  return (
    <group>
      {/* Floating Micro-Dust Motes */}
      <primitive object={dustObject} />

      {/* Overhead Gantry I-Beams */}
      {[-1.5, 0.6, 2.7].map((xPos, idx) => (
        <group key={idx} position={[xPos, 3.35, 0]}>
          {/* Top & Bottom Flanges + Web */}
          <mesh position={[0, 0.09, 0]}>
            <boxGeometry args={[0.16, 0.025, 9.6]} />
            <meshStandardMaterial color="#111827" metalness={0.8} roughness={0.4} />
          </mesh>
          <mesh position={[0, -0.09, 0]}>
            <boxGeometry args={[0.16, 0.025, 9.6]} />
            <meshStandardMaterial color="#111827" metalness={0.8} roughness={0.4} />
          </mesh>
          <mesh>
            <boxGeometry args={[0.03, 0.16, 9.6]} />
            <meshStandardMaterial color="#0f172a" metalness={0.75} roughness={0.45} />
          </mesh>
          {/* Linear Lab Light Fixture Strip */}
          <mesh position={[0, -0.108, 0]}>
            <boxGeometry args={[0.05, 0.012, 3.4]} />
            <meshBasicMaterial color="#e0f2fe" transparent opacity={0.45} />
          </mesh>
        </group>
      ))}

      {/* Cross Gantry Bridges */}
      {[-3.6, 3.6].map((zPos, idx) => (
        <mesh key={idx} position={[0.6, 3.5, zPos]}>
          <boxGeometry args={[9.2, 0.22, 0.18]} />
          <meshStandardMaterial color="#0f172a" metalness={0.8} roughness={0.45} />
        </mesh>
      ))}

      {/* Distant Silhouetted Server / Equipment Racks */}
      {rackPositions.map((r, i) => (
        <group key={i} position={r.pos} rotation={[0, r.rotY, 0]}>
          <mesh>
            <boxGeometry args={[0.85, 2.7, 0.95]} />
            <meshStandardMaterial color="#0b101b" metalness={0.65} roughness={0.6} />
          </mesh>
          {/* Subtle Telemetry Rack LED Strips */}
          {[0.8, 0.45, 0.1, -0.35].map((ly, j) => (
            <mesh key={j} position={[0, ly, 0.48]}>
              <boxGeometry args={[0.52, 0.016, 0.01]} />
              <meshBasicMaterial
                color={j % 2 === 0 ? "#00E5FF" : "#10B981"}
                transparent
                opacity={0.38}
              />
            </mesh>
          ))}
        </group>
      ))}

      {/* Soft Vertical Architectural Light Pillars */}
      {[
        [-3.4, -3.8, "#00E5FF"],
        [3.6, -3.8, "#FF5500"],
        [-3.4, 3.8, "#00E5FF"],
      ].map(([px, pz, col], idx) => (
        <group key={idx} position={[px as number, 1.8, pz as number]}>
          <mesh>
            <boxGeometry args={[0.04, 3.6, 0.04]} />
            <meshBasicMaterial color={col as string} transparent opacity={0.32} />
          </mesh>
        </group>
      ))}
    </group>
  );
});

const WRIST_CAM_W = 240;
const WRIST_CAM_H = 156;
const WRIST_CAM_RIGHT = 14;
const WRIST_CAM_BOTTOM = 52;

interface WristCamHudRefs {
  yoloBox: React.RefObject<HTMLDivElement | null>;
  yoloLabel: React.RefObject<HTMLSpanElement | null>;
  yoloDist: React.RefObject<HTMLSpanElement | null>;
  yoloConf: React.RefObject<HTMLSpanElement | null>;
}

function updateYoloBoxDom(
  el: HTMLDivElement | null,
  inView: boolean,
  sx: number,
  sy: number,
  boxSize: number
) {
  if (!el) return;
  if (!inView) {
    el.style.display = "none";
    return;
  }
  el.style.display = "block";
  el.style.width = `${boxSize.toFixed(0)}px`;
  el.style.height = `${boxSize.toFixed(0)}px`;
  el.style.transform = `translate3d(${(sx - boxSize / 2).toFixed(1)}px, ${(
    sy -
    boxSize / 2
  ).toFixed(1)}px, 0)`;
}

function setDomText(el: HTMLSpanElement | null, text: string) {
  if (el) el.textContent = text;
}

function renderDepthScene(
  gl: THREE.WebGLRenderer,
  scene: THREE.Scene,
  cam: THREE.Camera,
  depthMat: THREE.Material
) {
  const targetScene = scene;
  const prev = targetScene.overrideMaterial;
  targetScene.overrideMaterial = depthMat;
  gl.render(targetScene, cam);
  targetScene.overrideMaterial = prev;
}

/**
 * Cinema-grade post-processing pipeline (selective emissive Bloom + subtle Vignette + OutputPass)
 * plus optional secondary J6 Wrist-Camera AI Vision Picture-in-Picture scissor render.
 */
function CinemaPostProcessing({
  liveRef,
  wristCam,
  targetWorldRef,
  wristHudRefs,
}: {
  liveRef: React.RefObject<LiveTelemetryState>;
  wristCam: THREE.PerspectiveCamera;
  targetWorldRef: React.RefObject<THREE.Vector3>;
  wristHudRefs: React.RefObject<WristCamHudRefs>;
}) {
  const { gl, scene, camera, size } = useThree();
  const pipelineRef = useRef<{
    composer: EffectComposer;
    bloomPass: UnrealBloomPass;
    depthMat: THREE.MeshDepthMaterial;
    renderTarget: THREE.WebGLRenderTarget;
    projVec: THREE.Vector3;
    camWorldPos: THREE.Vector3;
    prevW: number;
    prevH: number;
    prevDpr: number;
    hudTick: number;
  } | null>(null);

  useEffect(() => {
    const dpr = gl.getPixelRatio();
    const rt = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(size.width * dpr)),
      Math.max(1, Math.floor(size.height * dpr)),
      {
        type: THREE.HalfFloatType,
        samples: 4,
      }
    );
    const composer = new EffectComposer(gl, rt);
    composer.setPixelRatio(dpr);
    composer.setSize(size.width, size.height);

    const renderPass = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(size.width, size.height),
      0.38,
      0.38,
      0.86
    );
    const vignettePass = new ShaderPass(VignetteShader);
    vignettePass.uniforms["offset"].value = 1.02;
    vignettePass.uniforms["darkness"].value = 0.92;
    const outputPass = new OutputPass();

    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(vignettePass);
    composer.addPass(outputPass);

    const depthMat = new THREE.MeshDepthMaterial();
    depthMat.depthPacking = THREE.BasicDepthPacking;

    pipelineRef.current = {
      composer,
      bloomPass,
      depthMat,
      renderTarget: rt,
      projVec: new THREE.Vector3(),
      camWorldPos: new THREE.Vector3(),
      prevW: size.width,
      prevH: size.height,
      prevDpr: dpr,
      hudTick: 0,
    };

    return () => {
      composer.dispose();
      rt.dispose();
      depthMat.dispose();
      pipelineRef.current = null;
    };
    // Re-create only when WebGL renderer, scene, or main camera identity changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera]);

  useFrame(({ clock }) => {
    const p = pipelineRef.current;
    if (!p) return;

    const dpr = gl.getPixelRatio();
    if (
      p.prevW !== size.width ||
      p.prevH !== size.height ||
      p.prevDpr !== dpr
    ) {
      p.prevW = size.width;
      p.prevH = size.height;
      p.prevDpr = dpr;
      p.composer.setPixelRatio(dpr);
      p.composer.setSize(size.width, size.height);
      p.bloomPass.setSize(size.width, size.height);
    }

    p.composer.render();

    const live = liveRef.current;
    if (
      live?.wristCamOpen &&
      size.width >= WRIST_CAM_W + 40 &&
      size.height >= WRIST_CAM_H + 80
    ) {
      const vx = Math.max(0, size.width - WRIST_CAM_W - WRIST_CAM_RIGHT);
      const vy = WRIST_CAM_BOTTOM;

      wristCam.updateMatrixWorld(true);
      wristCam.updateProjectionMatrix();

      gl.setScissorTest(true);
      gl.setViewport(vx, vy, WRIST_CAM_W, WRIST_CAM_H);
      gl.setScissor(vx, vy, WRIST_CAM_W, WRIST_CAM_H);
      gl.clear(true, true, false);

      if (live.wristCamMode === "DEPTH") {
        renderDepthScene(gl, scene, wristCam, p.depthMat);
      } else {
        gl.render(scene, wristCam);
      }

      gl.setScissorTest(false);
      gl.setViewport(0, 0, size.width, size.height);

      // Update live YOLO / OpenCV detection box inside PiP overlay
      const refs = wristHudRefs.current;
      const targetPos = targetWorldRef.current;
      wristCam.getWorldPosition(p.camWorldPos);
      const distMeters = p.camWorldPos.distanceTo(targetPos);
      const distMm = Math.round(distMeters * 1000);

      p.projVec.copy(targetPos).project(wristCam);
      const inView =
        p.projVec.z < 1 &&
        Math.abs(p.projVec.x) <= 0.96 &&
        Math.abs(p.projVec.y) <= 0.96;

      const sx = (p.projVec.x * 0.5 + 0.5) * WRIST_CAM_W;
      const sy = (-p.projVec.y * 0.5 + 0.5) * WRIST_CAM_H;
      const boxSize = Math.max(
        30,
        Math.min(72, 26 / Math.max(0.22, distMeters))
      );
      updateYoloBoxDom(refs.yoloBox.current, inView, sx, sy, boxSize);

      const t = clock.elapsedTime;
      if (t - p.hudTick > 0.08) {
        p.hudTick = t;
        const conf = live.faults.eStop
          ? 0.0
          : Math.min(
              99.9,
              Math.max(88.2, (inView ? 99.3 : 91.4) + Math.sin(t * 4.2) * 0.4)
            );
        setDomText(
          refs.yoloLabel.current,
          live.laserActive
            ? "LASER_WELD_SEAM"
            : live.clickIkEnabled
            ? "IK_WAYPOINT"
            : "AL6061_PUCK"
        );
        setDomText(refs.yoloDist.current, `${distMm}mm`);
        setDomText(refs.yoloConf.current, `${conf.toFixed(1)}%`);
      }
    }
  }, 1);

  return null;
}

function CyberWorkCell({
  liveRef,
  hazardTex,
  onTablePointerDown,
  onTablePointerMove,
}: {
  liveRef: React.RefObject<LiveTelemetryState>;
  hazardTex: THREE.CanvasTexture;
  onTablePointerDown: (e: ThreeEvent<PointerEvent>) => void;
  onTablePointerMove: (e: ThreeEvent<PointerEvent>) => void;
}) {
  const fenceBeamMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const fenceCurtainMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const fencePostCapRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const lidarFanRef = useRef<THREE.Group>(null);
  const lidarFanMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const azimuthRingRef = useRef<THREE.Mesh>(null);
  const j1FloorTickRef = useRef<THREE.Group>(null);
  const radarPulseRef = useRef<THREE.Mesh>(null);
  const radarPulseMatRef = useRef<THREE.MeshBasicMaterial>(null);

  // Holographic Floor Telemetry Azimuth Degree Ring (0° to 360°)
  const azimuthRingTex = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, 1024, 1024);
      const cx = 512;
      const cy = 512;

      // Subtle dual concentric telemetry rings
      ctx.strokeStyle = "rgba(0, 229, 255, 0.38)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 446, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "rgba(16, 185, 129, 0.32)";
      ctx.setLineDash([12, 10]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 388, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      for (let deg = 0; deg < 360; deg += 5) {
        const rad = (deg * Math.PI) / 180;
        const isMajor = deg % 30 === 0;
        const isMid = deg % 15 === 0;
        const rIn = isMajor ? 416 : isMid ? 426 : 434;
        const rOut = 446;

        ctx.strokeStyle = isMajor
          ? "rgba(56, 189, 248, 0.88)"
          : "rgba(0, 229, 255, 0.36)";
        ctx.lineWidth = isMajor ? 3 : 1.5;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(rad) * rIn, cy + Math.sin(rad) * rIn);
        ctx.lineTo(cx + Math.cos(rad) * rOut, cy + Math.sin(rad) * rOut);
        ctx.stroke();

        if (isMajor) {
          ctx.save();
          ctx.translate(cx + Math.cos(rad) * 474, cy + Math.sin(rad) * 474);
          ctx.rotate(rad + Math.PI / 2);
          ctx.fillStyle = "rgba(125, 211, 252, 0.85)";
          ctx.font = "bold 20px monospace";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(`${deg}°`, 0, 0);
          ctx.restore();
        }
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    return tex;
  }, []);

  // Satin Epoxy Resin Lab Floor Texture with CELL-04 // KINETIX-6 Markings
  const epoxyFloorTex = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const grad = ctx.createRadialGradient(512, 512, 20, 512, 512, 512);
      grad.addColorStop(0, "#101829");
      grad.addColorStop(0.55, "#090F1D");
      grad.addColorStop(1, "#060912");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1024, 1024);

      ctx.fillStyle = "rgba(0, 229, 255, 0.36)";
      ctx.font = "bold 24px monospace";
      ctx.fillText("CELL-04 // KINETIX-6", 540, 740);
      ctx.fillStyle = "rgba(148, 163, 184, 0.25)";
      ctx.font = "16px monospace";
      ctx.fillText("HIGH-TORQUE WORK ENVELOPE • 6-DOF HIL", 540, 768);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    return tex;
  }, []);

  // CNC-Slotted Optical Breadboard Worktable Texture
  const etchedTableTex = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#141C2B";
      ctx.fillRect(0, 0, 1024, 1024);

      // M6 optical breadboard hole grid
      ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
      for (let gx = 48; gx < 980; gx += 48) {
        for (let gy = 48; gy < 980; gy += 48) {
          ctx.beginPath();
          ctx.arc(gx, gy, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Laser-etched cyan mm grid lines
      ctx.strokeStyle = "rgba(0, 229, 255, 0.08)";
      ctx.lineWidth = 1;
      const stepX = 1024 / 36;
      const stepY = 1024 / 52;
      for (let x = 0; x <= 1024; x += stepX) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 1024);
        ctx.stroke();
      }
      for (let y = 0; y <= 1024; y += stepY) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(1024, y);
        ctx.stroke();
      }

      ctx.strokeStyle = "rgba(0, 229, 255, 0.22)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(512, 20);
      ctx.lineTo(512, 1004);
      ctx.moveTo(20, 512);
      ctx.lineTo(1004, 512);
      ctx.stroke();

      ctx.fillStyle = "rgba(0, 229, 255, 0.52)";
      ctx.font = "bold 18px monospace";
      ctx.fillText("X+ (0,0) // BREADBOARD M6", 522, 502);
      ctx.fillText("FIXTURE STA-A (-505mm)", 340, 128);
      ctx.fillText("FIXTURE STA-B (+505mm)", 340, 912);

      ctx.strokeStyle = "rgba(0, 229, 255, 0.35)";
      ctx.lineWidth = 4;
      ctx.strokeRect(10, 10, 1004, 1004);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    return tex;
  }, []);

  const colorTarget = useMemo(() => new THREE.Color(), []);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const live = liveRef.current;

    if (azimuthRingRef.current) {
      azimuthRingRef.current.rotation.z = t * 0.05;
    }
    if (j1FloorTickRef.current && live) {
      j1FloorTickRef.current.rotation.y = (live.actualJoints[0] || 0) * DEG2RAD;
    }
    if (radarPulseRef.current && radarPulseMatRef.current) {
      const wave = (t * 0.55) % 1;
      const scale = 0.28 + wave * 1.48;
      radarPulseRef.current.scale.set(scale, scale, 1);
      radarPulseMatRef.current.opacity = (1 - wave) * 0.42;
      if (live?.lidarStatus === "CRITICAL") {
        radarPulseMatRef.current.color.set("#EF4444");
      } else if (live?.lidarStatus === "WARNING") {
        radarPulseMatRef.current.color.set("#F59E0B");
      } else {
        radarPulseMatRef.current.color.set("#00E5FF");
      }
    }

    if (lidarFanRef.current) {
      if (live?.obstacleActive && live.lidarStatus !== "CLEAR") {
        const targetAng = Math.atan2(
          live.obstaclePos[2],
          live.obstaclePos[0]
        );
        lidarFanRef.current.rotation.y = -targetAng + Math.sin(t * 7) * 0.22;
      } else {
        lidarFanRef.current.rotation.y = t * 1.9;
      }
    }

    if (lidarFanMatRef.current && live) {
      if (live.lidarStatus === "CRITICAL") {
        lidarFanMatRef.current.color.set("#EF4444");
        lidarFanMatRef.current.opacity = 0.28 + 0.14 * Math.sin(t * 12);
      } else if (live.lidarStatus === "WARNING") {
        lidarFanMatRef.current.color.set("#F59E0B");
        lidarFanMatRef.current.opacity = 0.22 + 0.1 * Math.sin(t * 7);
      } else {
        lidarFanMatRef.current.color.set("#00E5FF");
        lidarFanMatRef.current.opacity = 0.13;
      }
    }

    if (live && fenceBeamMatRef.current && fenceCurtainMatRef.current) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 6);
      if (
        live.faults.eStop ||
        live.faults.torqueOverload ||
        live.lidarStatus === "CRITICAL"
      ) {
        colorTarget.set("#EF4444");
        fenceBeamMatRef.current.emissiveIntensity = 1.6 + pulse * 1.8;
        fenceCurtainMatRef.current.opacity = 0.08 + pulse * 0.08;
      } else if (
        live.faults.thermalSpikeJ3 ||
        live.faults.packetDrop ||
        live.lidarStatus === "WARNING"
      ) {
        colorTarget.set("#F59E0B");
        fenceBeamMatRef.current.emissiveIntensity = 1.2 + pulse * 1.3;
        fenceCurtainMatRef.current.opacity = 0.06 + pulse * 0.05;
      } else {
        colorTarget.set("#10B981");
        fenceBeamMatRef.current.emissiveIntensity =
          1.1 + 0.2 * Math.sin(t * 2.5);
        fenceCurtainMatRef.current.opacity = 0.035;
      }
      fenceBeamMatRef.current.color.copy(colorTarget);
      fenceBeamMatRef.current.emissive.copy(colorTarget);
      fenceCurtainMatRef.current.color.copy(colorTarget);
      for (const cap of fencePostCapRefs.current) {
        if (cap) {
          cap.color.copy(colorTarget);
          cap.emissive.copy(colorTarget);
        }
      }
    }
  });

  const posts: [number, number][] = [
    [-0.6, -1.06],
    [1.72, -1.06],
    [1.72, 1.06],
    [-0.6, 1.06],
  ];

  const fenceSegments: {
    pos: [number, number, number];
    rotY: number;
    len: number;
  }[] = [
    { pos: [0.56, 0, -1.06], rotY: 0, len: 2.32 },
    { pos: [0.56, 0, 1.06], rotY: 0, len: 2.32 },
    { pos: [-0.6, 0, 0], rotY: Math.PI / 2, len: 2.12 },
    { pos: [1.72, 0, 0], rotY: Math.PI / 2, len: 2.12 },
  ];

  return (
    <group>
      {/* Satin Reflective Epoxy Lab Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <circleGeometry args={[12, 64]} />
        <meshPhysicalMaterial
          map={epoxyFloorTex}
          metalness={0.45}
          roughness={0.26}
          clearcoat={0.88}
          clearcoatRoughness={0.2}
          envMapIntensity={1.35}
        />
      </mesh>

      <Grid
        position={[0, 0.002, 0]}
        args={[14, 14]}
        cellSize={0.25}
        cellThickness={0.5}
        cellColor="#172554"
        sectionSize={1.0}
        sectionThickness={1.0}
        sectionColor="#0e7490"
        fadeDistance={10}
        fadeStrength={1.5}
        infiniteGrid
      />

      {[
        { r: 0.5, color: "#00E5FF", opacity: 0.52 },
        { r: 1.0, color: "#00E5FF", opacity: 0.42 },
        { r: 1.5, color: "#38BDF8", opacity: 0.34 },
      ].map((ring) => (
        <mesh
          key={ring.r}
          position={[0, 0.004, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <ringGeometry args={[ring.r - 0.006, ring.r + 0.006, 72]} />
          <meshBasicMaterial
            color={ring.color}
            transparent
            opacity={ring.opacity}
          />
        </mesh>
      ))}

      {/* Holographic Azimuth Degree Ring (0° - 360°) on Reflective Lab Floor */}
      <mesh
        ref={azimuthRingRef}
        position={[0, 0.0045, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[1.38, 1.38]} />
        <meshBasicMaterial
          map={azimuthRingTex}
          transparent
          opacity={0.78}
          depthWrite={false}
        />
      </mesh>

      {/* Live J1 Yaw Pointer Tick */}
      <group ref={j1FloorTickRef} position={[0, 0.007, 0]}>
        <mesh position={[0.49, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.16, 0.014]} />
          <meshBasicMaterial color="#FF5500" transparent opacity={0.92} />
        </mesh>
        <mesh position={[0.59, 0, 0]} rotation={[-Math.PI / 2, 0, -Math.PI / 2]}>
          <circleGeometry args={[0.024, 3]} />
          <meshBasicMaterial color="#00E5FF" transparent opacity={0.95} />
        </mesh>
      </group>

      {/* Sweeping Radar Pulse Wave */}
      <mesh
        ref={radarPulseRef}
        position={[0, 0.005, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <ringGeometry args={[0.96, 1.0, 64]} />
        <meshBasicMaterial
          ref={radarPulseMatRef}
          color="#00E5FF"
          transparent
          opacity={0.35}
          depthWrite={false}
        />
      </mesh>

      {/* Yellow/Black Safety Perimeter Corner Brackets */}
      {posts.map(([px, pz], idx) => (
        <group key={`bracket-${idx}`} position={[px, 0.006, pz]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.16, 0.16]} />
            <meshStandardMaterial map={hazardTex} roughness={0.45} />
          </mesh>
        </group>
      ))}

      <group ref={lidarFanRef} position={[0, 0.06, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, -Math.PI / 9]}>
          <circleGeometry args={[1.65, 28, 0, (Math.PI * 2) / 9]} />
          <meshBasicMaterial
            ref={lidarFanMatRef}
            color="#00E5FF"
            transparent
            opacity={0.13}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      </group>

      {posts.map(([px, pz], idx) => (
        <group key={idx} position={[px, 0, pz]}>
          <mesh position={[0, 0.34, 0]} castShadow>
            <cylinderGeometry args={[0.02, 0.025, 0.68, 12]} />
            <meshStandardMaterial
              color="#1E2430"
              metalness={0.88}
              roughness={0.22}
            />
          </mesh>
          <mesh position={[0, 0.7, 0]}>
            <cylinderGeometry args={[0.022, 0.022, 0.04, 12]} />
            <meshStandardMaterial
              ref={(el) => {
                fencePostCapRefs.current[idx] = el;
              }}
              color="#10B981"
              emissive="#10B981"
              emissiveIntensity={1.6}
            />
          </mesh>
        </group>
      ))}

      {fenceSegments.map((seg, idx) => (
        <group key={idx} position={seg.pos} rotation={[0, seg.rotY, 0]}>
          {[0.24, 0.44, 0.64].map((h) => (
            <mesh key={h} position={[0, h, 0]}>
              <boxGeometry args={[seg.len, 0.007, 0.007]} />
              <meshStandardMaterial
                ref={idx === 0 && h === 0.24 ? fenceBeamMatRef : undefined}
                color="#10B981"
                emissive="#10B981"
                emissiveIntensity={1.15}
              />
            </mesh>
          ))}
          <mesh position={[0, 0.42, 0]}>
            <planeGeometry args={[seg.len, 0.44]} />
            <meshBasicMaterial
              ref={idx === 0 ? fenceCurtainMatRef : undefined}
              color="#10B981"
              transparent
              opacity={0.035}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}

      {/* Precision CNC-Slotted T-Slot Optical Breadboard Worktable */}
      <group position={[1.02, 0, 0]}>
        <pointLight
          position={[0, 0.09, 0]}
          intensity={1.0}
          distance={1.8}
          color="#C026D3"
        />
        {/* Matte Anodized Structural Slab */}
        <mesh
          position={[0, ARM_DIMENSIONS.worktableTopY - 0.027, 0]}
          receiveShadow
          castShadow
        >
          <boxGeometry args={[0.92, 0.048, 1.32]} />
          <meshStandardMaterial
            color="#141C2B"
            metalness={0.6}
            roughness={0.55}
          />
        </mesh>
        {/* Laser-Etched Optical Breadboard Plate */}
        <mesh
          position={[0, ARM_DIMENSIONS.worktableTopY, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
          onPointerDown={onTablePointerDown}
          onPointerMove={onTablePointerMove}
        >
          <planeGeometry args={[0.918, 1.318]} />
          <meshStandardMaterial
            map={etchedTableTex}
            metalness={0.58}
            roughness={0.56}
          />
        </mesh>
        {/* Machined T-Slot Aluminum Extrusion Side Rails */}
        {[-0.465, 0.465].map((rx, i) => (
          <mesh key={i} position={[rx, ARM_DIMENSIONS.worktableTopY - 0.014, 0]}>
            <boxGeometry args={[0.014, 0.026, 1.33]} />
            <meshStandardMaterial
              color="#D1D9E6"
              metalness={0.9}
              roughness={0.22}
            />
          </mesh>
        ))}
        {/* Physical T-Slot Channels Along Table */}
        {[-0.3, -0.15, 0.15, 0.3].map((tx, i) => (
          <mesh key={i} position={[tx, ARM_DIMENSIONS.worktableTopY + 0.001, 0]}>
            <boxGeometry args={[0.008, 0.002, 1.24]} />
            <meshStandardMaterial color="#090D16" metalness={0.5} roughness={0.7} />
          </mesh>
        ))}

        {/* Brushed Steel Table Legs with Foot Pads */}
        {[
          [-0.4, -0.58],
          [0.4, -0.58],
          [-0.4, 0.58],
          [0.4, 0.58],
        ].map(([lx, lz], idx) => (
          <group key={idx} position={[lx, 0, lz]}>
            <mesh
              position={[0, (ARM_DIMENSIONS.worktableTopY - 0.05) / 2, 0]}
              castShadow
              receiveShadow
            >
              <cylinderGeometry
                args={[0.024, 0.028, ARM_DIMENSIONS.worktableTopY - 0.05, 14]}
              />
              <meshStandardMaterial
                color="#475569"
                metalness={0.86}
                roughness={0.28}
              />
            </mesh>
            <mesh position={[0, 0.008, 0]}>
              <cylinderGeometry args={[0.042, 0.045, 0.016, 16]} />
              <meshStandardMaterial color="#1E2430" metalness={0.8} roughness={0.3} />
            </mesh>
          </group>
        ))}

        {/* Station A & B Fixture Clamps + Alignment Crosshairs */}
        {[-0.505, 0.505].map((sz, sIdx) => (
          <group
            key={sIdx}
            position={[-0.07, ARM_DIMENSIONS.worktableTopY + 0.002, sz]}
          >
            <mesh receiveShadow>
              <cylinderGeometry args={[0.105, 0.115, 0.004, 28]} />
              <meshStandardMaterial
                color="#0f172a"
                metalness={0.6}
                roughness={0.55}
              />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.003, 0]}>
              <torusGeometry args={[0.09, 0.005, 10, 36]} />
              <meshStandardMaterial
                color="#10B981"
                emissive="#10B981"
                emissiveIntensity={1.6}
              />
            </mesh>
            {/* Machined Fixture Clamps with Brass Thumbscrews */}
            {[-0.125, 0.125].map((cx, cIdx) => (
              <group key={cIdx} position={[cx, 0.008, 0]}>
                <mesh castShadow>
                  <boxGeometry args={[0.032, 0.014, 0.042]} />
                  <meshStandardMaterial
                    color="#D1D9E6"
                    metalness={0.9}
                    roughness={0.2}
                  />
                </mesh>
                <mesh position={[0, 0.014, 0]}>
                  <cylinderGeometry args={[0.009, 0.009, 0.014, 12]} />
                  <meshStandardMaterial
                    color="#f59e0b"
                    metalness={0.88}
                    roughness={0.22}
                  />
                </mesh>
              </group>
            ))}
          </group>
        ))}

        {/* Matte Central Laser Weld Coupon */}
        <group position={[0.04, ARM_DIMENSIONS.worktableTopY + 0.003, 0]}>
          <mesh receiveShadow>
            <boxGeometry args={[0.36, 0.005, 0.54]} />
            <meshStandardMaterial
              color="#182235"
              metalness={0.58}
              roughness={0.58}
            />
          </mesh>
        </group>
      </group>
    </group>
  );
}

interface OverlayBadgeRefs {
  estopDiv: React.RefObject<HTMLDivElement | null>;
  j2Div: React.RefObject<HTMLDivElement | null>;
  j3Div: React.RefObject<HTMLDivElement | null>;
  j3Text: React.RefObject<HTMLSpanElement | null>;
  obsDiv: React.RefObject<HTMLDivElement | null>;
  obsText: React.RefObject<HTMLSpanElement | null>;
  pinJ3Div: React.RefObject<HTMLDivElement | null>;
  pinJ3Text: React.RefObject<HTMLSpanElement | null>;
  pinTcpDiv: React.RefObject<HTMLDivElement | null>;
  pinTcpText: React.RefObject<HTMLSpanElement | null>;
  pinWorkDiv: React.RefObject<HTMLDivElement | null>;
  pinWorkText: React.RefObject<HTMLSpanElement | null>;
}

function CompanionRobotArm({
  liveRef,
  compTcpWorldRef,
  compTcpQuatRef,
  j1YokeGeo,
  j2BoomGeo,
  j3ForearmGeo,
}: {
  liveRef: React.RefObject<LiveTelemetryState>;
  compTcpWorldRef: React.RefObject<THREE.Vector3>;
  compTcpQuatRef: React.RefObject<THREE.Quaternion>;
  j1YokeGeo: THREE.ExtrudeGeometry;
  j2BoomGeo: THREE.ExtrudeGeometry;
  j3ForearmGeo: THREE.ExtrudeGeometry;
}) {
  const j1Ref = useRef<THREE.Group>(null);
  const j2Ref = useRef<THREE.Group>(null);
  const j3Ref = useRef<THREE.Group>(null);
  const j4Ref = useRef<THREE.Group>(null);
  const j5Ref = useRef<THREE.Group>(null);
  const j6Ref = useRef<THREE.Group>(null);
  const tcpRef = useRef<THREE.Group>(null);
  const gLeftRef = useRef<THREE.Group>(null);
  const gRightRef = useRef<THREE.Group>(null);
  const groupRef = useRef<THREE.Group>(null);

  useFrame(() => {
    const live = liveRef.current;
    if (!live || !groupRef.current) return;
    groupRef.current.visible = live.dualArmSync;
    if (!live.dualArmSync) return;

    const [j1, j2, j3, j4, j5, j6] = live.companionJoints;
    if (j1Ref.current) j1Ref.current.rotation.y = j1 * DEG2RAD;
    if (j2Ref.current) j2Ref.current.rotation.z = j2 * DEG2RAD;
    if (j3Ref.current) j3Ref.current.rotation.z = j3 * DEG2RAD;
    if (j4Ref.current) j4Ref.current.rotation.x = j4 * DEG2RAD;
    if (j5Ref.current) j5Ref.current.rotation.z = j5 * DEG2RAD;
    if (j6Ref.current) j6Ref.current.rotation.x = j6 * DEG2RAD;

    const jawOff = live.companionGripperClosed ? 0.022 : 0.038;
    if (gLeftRef.current) {
      gLeftRef.current.position.z += (jawOff - gLeftRef.current.position.z) * 0.25;
    }
    if (gRightRef.current) {
      gRightRef.current.position.z += (-jawOff - gRightRef.current.position.z) * 0.25;
    }

    if (tcpRef.current) {
      tcpRef.current.updateWorldMatrix(true, false);
      tcpRef.current.getWorldPosition(compTcpWorldRef.current);
      tcpRef.current.getWorldQuaternion(compTcpQuatRef.current);
    }
  });

  return (
    <group
      ref={groupRef}
      position={ARM_DIMENSIONS.companionBasePos}
      rotation={[0, Math.PI, 0]}
      visible={false}
    >
      {/* Companion Base Pedestal */}
      <mesh position={[0, 0.024, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.28, 0.31, 0.048, 8]} />
        <meshStandardMaterial color="#1E2430" metalness={0.85} roughness={0.28} />
      </mesh>
      <BoltCircleFlange
        radius={0.26}
        thickness={0.016}
        boltRadius={0.23}
        boltSize={0.013}
        position={[0, 0.052, 0]}
      />
      <mesh position={[0, 0.2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.18, 0.215, 0.26, 28]} />
        <meshPhysicalMaterial
          color="#1e293b"
          metalness={0.8}
          roughness={0.24}
          clearcoat={0.75}
        />
      </mesh>
      <mesh position={[0, 0.338, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.186, 0.01, 10, 40]} />
        <meshStandardMaterial
          color="#38BDF8"
          emissive="#38BDF8"
          emissiveIntensity={1.6}
        />
      </mesh>

      {/* J1 */}
      <group ref={j1Ref} position={[0, ARM_DIMENSIONS.baseHeight, 0]}>
        <mesh geometry={j1YokeGeo} castShadow receiveShadow>
          <meshPhysicalMaterial
            color="#2563EB"
            metalness={0.76}
            roughness={0.22}
            clearcoat={0.9}
          />
        </mesh>
        <mesh position={[-0.14, 0.22, 0]} castShadow>
          <boxGeometry args={[0.13, 0.16, 0.18]} />
          <meshStandardMaterial color="#D1D9E6" metalness={0.92} roughness={0.18} />
        </mesh>

        {/* J2 */}
        <group ref={j2Ref} position={ARM_DIMENSIONS.j1ToJ2}>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.114, 0.114, 0.29, 24]} />
            <meshStandardMaterial color="#D1D9E6" metalness={0.92} roughness={0.18} />
          </mesh>
          {[-0.086, 0.086].map((zOff, idx) => (
            <group key={idx} position={[0, 0, zOff]}>
              <mesh geometry={j2BoomGeo} castShadow receiveShadow>
                <meshPhysicalMaterial
                  color="#2563EB"
                  metalness={0.76}
                  roughness={0.22}
                  clearcoat={0.9}
                />
              </mesh>
              <mesh position={[0.085, 0.42, 0]}>
                <boxGeometry args={[0.008, 0.52, 0.018]} />
                <meshStandardMaterial
                  color="#D1D9E6"
                  emissive="#38BDF8"
                  emissiveIntensity={0.45}
                />
              </mesh>
            </group>
          ))}

          {/* J3 */}
          <group ref={j3Ref} position={ARM_DIMENSIONS.j2ToJ3}>
            <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.094, 0.094, 0.24, 24]} />
              <meshStandardMaterial color="#D1D9E6" metalness={0.92} roughness={0.18} />
            </mesh>
            <mesh geometry={j3ForearmGeo} castShadow receiveShadow>
              <meshPhysicalMaterial
                color="#2563EB"
                metalness={0.76}
                roughness={0.22}
                clearcoat={0.9}
              />
            </mesh>

            {/* J4 */}
            <group ref={j4Ref} position={ARM_DIMENSIONS.j3ToJ4}>
              <mesh
                position={[0.11, 0, 0]}
                rotation={[0, 0, Math.PI / 2]}
                castShadow
              >
                <cylinderGeometry args={[0.056, 0.066, 0.21, 20]} />
                <meshStandardMaterial color="#1E2430" metalness={0.84} roughness={0.24} />
              </mesh>

              {/* J5 */}
              <group ref={j5Ref} position={ARM_DIMENSIONS.j4ToJ5}>
                <mesh castShadow>
                  <sphereGeometry args={[0.062, 18, 18]} />
                  <meshPhysicalMaterial
                    color="#38BDF8"
                    metalness={0.8}
                    roughness={0.2}
                    clearcoat={0.88}
                  />
                </mesh>
                <mesh
                  position={[0.075, 0, 0]}
                  rotation={[0, 0, Math.PI / 2]}
                  castShadow
                >
                  <cylinderGeometry args={[0.042, 0.048, 0.15, 16]} />
                  <meshStandardMaterial color="#2563EB" metalness={0.78} roughness={0.24} />
                </mesh>

                {/* J6 */}
                <group ref={j6Ref} position={ARM_DIMENSIONS.j5ToJ6}>
                  <BoltCircleFlange
                    radius={0.056}
                    thickness={0.022}
                    boltRadius={0.044}
                    boltSize={0.004}
                    position={[0.015, 0, 0]}
                    rotation={[0, 0, -Math.PI / 2]}
                  />
                  <mesh position={[0.09, 0, 0]} castShadow>
                    <boxGeometry args={[0.09, 0.068, 0.12]} />
                    <meshStandardMaterial color="#1E2430" metalness={0.86} roughness={0.24} />
                  </mesh>
                  <group ref={gLeftRef} position={[0.175, 0, 0.036]}>
                    <mesh castShadow>
                      <boxGeometry args={[0.088, 0.026, 0.012]} />
                      <meshStandardMaterial color="#D1D9E6" metalness={0.92} roughness={0.18} />
                    </mesh>
                  </group>
                  <group ref={gRightRef} position={[0.175, 0, -0.036]}>
                    <mesh castShadow>
                      <boxGeometry args={[0.088, 0.026, 0.012]} />
                      <meshStandardMaterial color="#D1D9E6" metalness={0.92} roughness={0.18} />
                    </mesh>
                  </group>
                  <group ref={tcpRef} position={ARM_DIMENSIONS.j6ToTcp} />
                </group>
              </group>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}

function ProceduralRobotArm({
  liveRef,
  tcpWorldRef,
  wristCam,
  wristTargetWorldRef,
  busHudRef,
  tempHudRef,
  orbitLockedRef,
  badgeRefsRef,
  calloutPinsEnabled,
  hazardTex,
  rimLightRef,
  fillLightRef,
  onSetObstaclePos,
  onSetObstacleDragging,
}: {
  liveRef: React.RefObject<LiveTelemetryState>;
  tcpWorldRef: React.RefObject<THREE.Vector3>;
  wristCam: THREE.PerspectiveCamera;
  wristTargetWorldRef: React.RefObject<THREE.Vector3>;
  busHudRef: React.RefObject<HTMLSpanElement | null>;
  tempHudRef: React.RefObject<HTMLSpanElement | null>;
  orbitLockedRef: React.MutableRefObject<boolean>;
  badgeRefsRef: React.RefObject<OverlayBadgeRefs>;
  calloutPinsEnabled: boolean;
  hazardTex: THREE.CanvasTexture;
  rimLightRef: React.RefObject<THREE.PointLight | null>;
  fillLightRef: React.RefObject<THREE.PointLight | null>;
  onSetObstaclePos: (x: number, y: number, z: number) => void;
  onSetObstacleDragging: (dragging: boolean) => void;
}) {
  const { camera, size } = useThree();
  const j1Ref = useRef<THREE.Group>(null);
  const j2Ref = useRef<THREE.Group>(null);
  const j3Ref = useRef<THREE.Group>(null);
  const j4Ref = useRef<THREE.Group>(null);
  const j5Ref = useRef<THREE.Group>(null);
  const j6Ref = useRef<THREE.Group>(null);
  const tcpRef = useRef<THREE.Group>(null);

  const gripperLeftRef = useRef<THREE.Group>(null);
  const gripperRightRef = useRef<THREE.Group>(null);
  const workpieceRef = useRef<THREE.Group>(null);

  // Dual Hydraulic Damper Pistons flanking J2 Shoulder
  const pistonRodLeftRef = useRef<THREE.Mesh>(null);
  const pistonRodRightRef = useRef<THREE.Mesh>(null);

  const armorBackupsRef = useRef<ArmorMatBackup[]>([]);
  const registerArmorMat = (mat: THREE.MeshPhysicalMaterial | null) => {
    if (!mat) return;
    const exists = armorBackupsRef.current.some((b) => b.mat === mat);
    if (!exists) {
      const hex = mat.color.getHexString().toLowerCase();
      const role: ArmorMatBackup["role"] =
        hex === "ff5500" ? "primary" : hex === "00e5ff" ? "accent" : "neutral";
      armorBackupsRef.current.push({
        mat,
        role,
        color: mat.color.clone(),
        emissive: mat.emissive.clone(),
        emissiveIntensity: mat.emissiveIntensity,
        roughness: mat.roughness,
        metalness: mat.metalness,
      });
    }
  };
  const lastXrayRef = useRef(false);
  const lastThemeRef = useRef<RobotThemeId>("KUKA_ORANGE");
  const compTcpWorldRef = useRef(new THREE.Vector3(1.02, 0.54, 0));
  const compTcpQuatRef = useRef(new THREE.Quaternion());

  const jLedRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([
    null,
    null,
    null,
    null,
    null,
    null,
  ]);
  const gearRefs = useRef<(THREE.Group | null)[]>([
    null,
    null,
    null,
    null,
    null,
    null,
  ]);
  const coreMatRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([
    null,
    null,
    null,
    null,
    null,
    null,
  ]);

  const baseRingMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const j2HousingMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const j3HousingMatRef = useRef<THREE.MeshStandardMaterial>(null);

  const laserBeamRef = useRef<THREE.Mesh>(null);
  const laserDotRef = useRef<THREE.Mesh>(null);
  const weldLightRef = useRef<THREE.PointLight>(null);
  const reticleRef = useRef<THREE.Group>(null);
  const ikTargetRef = useRef<THREE.Group>(null);
  const obstacleGroupRef = useRef<THREE.Group>(null);
  const obstacleMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const obstacle2GroupRef = useRef<THREE.Group>(null);
  const obstacle2MatRef = useRef<THREE.MeshStandardMaterial>(null);
  const dragPlaneRef = useRef<THREE.Mesh>(null);

  const velArrowRef = useRef<THREE.Group>(null);
  const forceArrowRef = useRef<THREE.Group>(null);
  const forceShaftMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const forceConeMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const prevTcpRef = useRef(new THREE.Vector3(1.08, 1.26, 0));
  const velVecHelper = useMemo(() => new THREE.Vector3(), []);
  const upVecHelper = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const shoulderCenterVec = useMemo(() => new THREE.Vector3(0, 0.72, 0), []);

  const reachGroupRef = useRef<THREE.Group>(null);
  const reachShellMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const reachWireMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const waistPulseRef = useRef<THREE.Mesh>(null);
  const forearmPulseRef = useRef<THREE.Mesh>(null);

  // Sculpted ExtrudeGeometry Cast-Alloy Arm Links & Industrial Stencil Decal Texture
  const {
    j1YokeGeo,
    j2BoomGeo,
    j3ForearmGeo,
    reachDomeGeo,
    armDecalTex,
    waistCurve,
    waistTubeGeo,
    forearmCurve,
    forearmTubeGeo,
    copperHarnessGeo,
  } = useMemo(() => {
    // J1 Saddle Yoke Profile (extruded along Z)
    const yokeShape = new THREE.Shape();
    yokeShape.moveTo(-0.15, 0.08);
    yokeShape.lineTo(0.14, 0.08);
    yokeShape.lineTo(0.16, 0.36);
    yokeShape.lineTo(0.06, 0.42);
    yokeShape.lineTo(-0.1, 0.38);
    yokeShape.lineTo(-0.18, 0.24);
    yokeShape.closePath();
    const yGeo = new THREE.ExtrudeGeometry(yokeShape, {
      depth: 0.19,
      bevelEnabled: true,
      bevelThickness: 0.016,
      bevelSize: 0.014,
      bevelSegments: 3,
    });
    yGeo.translate(0, 0, -0.095);

    // J2 Tapered Dual-Arm Upper Boom Profile (0 -> 0.84m along Y, wider at J2)
    const boomShape = new THREE.Shape();
    boomShape.moveTo(-0.095, -0.02);
    boomShape.lineTo(0.095, -0.02);
    boomShape.lineTo(0.072, 0.84);
    boomShape.lineTo(-0.072, 0.84);
    boomShape.closePath();
    const bGeo = new THREE.ExtrudeGeometry(boomShape, {
      depth: 0.034,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 3,
    });
    bGeo.translate(0, 0, -0.017);

    // J3 Tapered Cast-Alloy Forearm Boom Profile (along +X 0 -> 0.76m)
    const foreShape = new THREE.Shape();
    foreShape.moveTo(-0.12, -0.068);
    foreShape.lineTo(0.75, 0.028);
    foreShape.lineTo(0.75, 0.125);
    foreShape.lineTo(0.08, 0.13);
    foreShape.lineTo(-0.14, 0.085);
    foreShape.closePath();
    const fGeo = new THREE.ExtrudeGeometry(foreShape, {
      depth: 0.11,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.012,
      bevelSegments: 3,
    });
    fGeo.translate(0, 0, -0.055);

    // Procedural Industrial Stencil & Serial Barcode Decal Texture
    const dCanvas = document.createElement("canvas");
    dCanvas.width = 512;
    dCanvas.height = 128;
    const dCtx = dCanvas.getContext("2d");
    if (dCtx) {
      dCtx.fillStyle = "#1E2430";
      dCtx.fillRect(0, 0, 512, 128);
      dCtx.strokeStyle = "#FF5500";
      dCtx.lineWidth = 4;
      dCtx.strokeRect(4, 4, 504, 120);

      dCtx.fillStyle = "#D1D9E6";
      dCtx.font = "bold 28px monospace";
      dCtx.fillText("KINETIX-6 // PAYLOAD 5KG", 20, 46);

      dCtx.fillStyle = "#F59E0B";
      dCtx.font = "bold 18px monospace";
      dCtx.fillText("CAUTION: HIGH TORQUE AXIS", 20, 82);

      // Serial Barcode Strip
      dCtx.fillStyle = "#00E5FF";
      for (let bx = 370; bx < 490; bx += 6) {
        const w = (bx % 12 === 0 ? 4 : 2);
        dCtx.fillRect(bx, 64, w, 40);
      }
      dCtx.fillStyle = "#94a3b8";
      dCtx.font = "13px monospace";
      dCtx.fillText("SN:KX6-04-2026", 370, 118);
    }
    const dTex = new THREE.CanvasTexture(dCanvas);
    dTex.anisotropy = 4;

    const wCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.11, 0.06, -0.095),
      new THREE.Vector3(-0.17, 0.24, -0.12),
      new THREE.Vector3(-0.05, 0.36, -0.1),
      new THREE.Vector3(0.08, 0.37, -0.08),
    ]);
    const fCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.02, 0.12, 0.072),
      new THREE.Vector3(0.24, 0.18, 0.082),
      new THREE.Vector3(0.52, 0.155, 0.075),
      new THREE.Vector3(0.72, 0.1, 0.052),
    ]);
    const cCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.04, 0.11, -0.072),
      new THREE.Vector3(0.28, 0.16, -0.078),
      new THREE.Vector3(0.56, 0.135, -0.07),
      new THREE.Vector3(0.72, 0.095, -0.05),
    ]);

    const reachGeo = new THREE.SphereGeometry(
      1.82,
      36,
      20,
      0,
      Math.PI * 2,
      0.16,
      Math.PI * 0.68
    );
    const rPos = reachGeo.attributes.position as THREE.BufferAttribute;
    const rColors = new Float32Array(rPos.count * 3);
    const cDex = new THREE.Color("#10B981");
    const cCyan = new THREE.Color("#06B6D4");
    const cEdge = new THREE.Color("#EC4899");
    const cSing = new THREE.Color("#EF4444");
    const tmpCol = new THREE.Color();
    for (let i = 0; i < rPos.count; i++) {
      const py = rPos.getY(i);
      const normY = py / 1.82; // ~ +0.98 at pole to ~ -0.78 near bottom skirt
      if (normY > 0.72) {
        const u = Math.min(1, (normY - 0.72) / 0.28);
        tmpCol.copy(cCyan).lerp(cSing, u);
      } else if (normY < -0.25) {
        const u = Math.min(1, (-0.25 - normY) / 0.55);
        tmpCol.copy(cDex).lerp(cEdge, u);
      } else {
        const u = (normY + 0.25) / 0.97;
        tmpCol.copy(cDex).lerp(cCyan, u);
      }
      rColors[i * 3] = tmpCol.r;
      rColors[i * 3 + 1] = tmpCol.g;
      rColors[i * 3 + 2] = tmpCol.b;
    }
    reachGeo.setAttribute("color", new THREE.BufferAttribute(rColors, 3));

    return {
      j1YokeGeo: yGeo,
      j2BoomGeo: bGeo,
      j3ForearmGeo: fGeo,
      reachDomeGeo: reachGeo,
      armDecalTex: dTex,
      waistCurve: wCurve,
      waistTubeGeo: new THREE.TubeGeometry(wCurve, 22, 0.016, 10, false),
      forearmCurve: fCurve,
      forearmTubeGeo: new THREE.TubeGeometry(fCurve, 26, 0.014, 10, false),
      copperHarnessGeo: new THREE.TubeGeometry(cCurve, 24, 0.008, 8, false),
    };
  }, []);

  const [trailObject] = useState(() => {
    const positions = new Float32Array(TRAIL_MAX_POINTS * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setDrawRange(0, 0);
    const mat = new THREE.LineBasicMaterial({
      color: "#00E5FF",
      transparent: true,
      opacity: 0.78,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    return line;
  });
  const trailLineRef = useRef<THREE.Line>(trailObject);

  const [projLineObject] = useState(() => {
    const positions = new Float32Array(6);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineDashedMaterial({
      color: "#00E5FF",
      dashSize: 0.032,
      gapSize: 0.022,
      transparent: true,
      opacity: 0.65,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    return line;
  });
  const projLineRef = useRef<THREE.Line>(projLineObject);

  const [bezierLineObject] = useState(() => {
    const positions = new Float32Array((BEZIER_SEGMENTS + 1) * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: "#EC4899",
      transparent: true,
      opacity: 0.9,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    line.visible = false;
    return line;
  });
  const bezierLineRef = useRef<THREE.Line>(bezierLineObject);

  const [blockedPathObject] = useState(() => {
    const positions = new Float32Array((REROUTE_SEGMENTS + 1) * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineDashedMaterial({
      color: "#EF4444",
      dashSize: 0.045,
      gapSize: 0.025,
      transparent: true,
      opacity: 0.9,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    line.visible = false;
    return line;
  });
  const blockedPathRef = useRef<THREE.Line>(blockedPathObject);

  const [safeSplineObject] = useState(() => {
    const positions = new Float32Array((REROUTE_SEGMENTS + 1) * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: "#10B981",
      transparent: true,
      opacity: 0.95,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    line.visible = false;
    return line;
  });
  const safeSplineRef = useRef<THREE.Line>(safeSplineObject);

  const [lidarBeamObject] = useState(() => {
    const positions = new Float32Array(6);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: "#F59E0B",
      transparent: true,
      opacity: 0.92,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    line.visible = false;
    return line;
  });
  const lidarBeamRef = useRef<THREE.Line>(lidarBeamObject);

  const [lidarBeam2Object] = useState(() => {
    const positions = new Float32Array(6);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: "#F43F5E",
      transparent: true,
      opacity: 0.92,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    line.visible = false;
    return line;
  });
  const lidarBeam2Ref = useRef<THREE.Line>(lidarBeam2Object);

  const [weldTrailObject] = useState(() => {
    const positions = new Float32Array(WELD_MAX_POINTS * 3);
    const colors = new Float32Array(WELD_MAX_POINTS * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.setDrawRange(0, 0);
    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.98,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    return line;
  });
  const weldTrailRef = useRef<THREE.Line>(weldTrailObject);
  const weldTimesRef = useRef<Float32Array>(new Float32Array(WELD_MAX_POINTS));
  const weldCountRef = useRef(0);
  const lastWeldPos = useRef(new THREE.Vector3());

  const [sparkPointsObject] = useState(() => {
    const positions = new Float32Array(SPARK_COUNT * 3);
    const colors = new Float32Array(SPARK_COUNT * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.022,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.visible = false;
    return pts;
  });
  const sparkPointsRef = useRef<THREE.Points>(sparkPointsObject);
  const sparkVelRef = useRef<Float32Array>(new Float32Array(SPARK_COUNT * 3));
  const sparkLifeRef = useRef<Float32Array>(new Float32Array(SPARK_COUNT));

  const trailCountRef = useRef(0);
  const tempVec = useMemo(() => new THREE.Vector3(), []);
  const projHelperRef = useRef(new THREE.Vector3());
  const midBezierRef = useRef(new THREE.Vector3());
  const targetVecRef = useRef(new THREE.Vector3());
  const bezierCurveRef = useRef(
    new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3()
    )
  );
  const tcpDir = useMemo(() => new THREE.Vector3(), []);
  const tcpQuat = useMemo(() => new THREE.Quaternion(), []);
  const carryOffset = useMemo(() => new THREE.Vector3(-0.014, 0, 0), []);
  const lastTrailPos = useMemo(() => new THREE.Vector3(), []);
  const colorTarget = useMemo(() => new THREE.Color(), []);
  const hotColor = useMemo(() => new THREE.Color("#fff7ed"), []);
  const midColor = useMemo(() => new THREE.Color("#fb923c"), []);
  const coolColor = useMemo(() => new THREE.Color("#334155"), []);
  const hudSyncRef = useRef(0);

  const projectToScreenBadge = (
    worldX: number,
    worldY: number,
    worldZ: number,
    el: HTMLDivElement | null,
    visible: boolean,
    anchorBottom = true
  ) => {
    if (!el) return;
    if (!visible) {
      el.style.display = "none";
      return;
    }
    const pv = projHelperRef.current;
    pv.set(worldX, worldY, worldZ).project(camera);
    if (pv.z > 1) {
      el.style.display = "none";
      return;
    }
    const sx = (pv.x * 0.5 + 0.5) * size.width;
    const sy = (-pv.y * 0.5 + 0.5) * size.height;
    el.style.display = "flex";
    el.style.transform = anchorBottom
      ? `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(
          1
        )}px, 0) translate(-50%, -100%)`
      : `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(
          1
        )}px, 0) translate(0%, -100%)`;
  };

  useFrame(({ clock }, delta) => {
    const live = liveRef.current;
    if (!live) return;
    const t = clock.elapsedTime;
    const [j1, j2, j3, j4, j5, j6] = live.actualJoints;

    if (j1Ref.current) j1Ref.current.rotation.y = j1 * DEG2RAD;
    if (j2Ref.current) j2Ref.current.rotation.z = j2 * DEG2RAD;
    if (j3Ref.current) j3Ref.current.rotation.z = j3 * DEG2RAD;
    if (j4Ref.current) j4Ref.current.rotation.x = j4 * DEG2RAD;
    if (j5Ref.current) j5Ref.current.rotation.z = j5 * DEG2RAD;
    if (j6Ref.current) j6Ref.current.rotation.x = j6 * DEG2RAD;

    // Articulated miniature hydraulic piston stroke proportional to J2 shoulder tilt
    const pistonStroke = 0.03 * Math.sin(j2 * DEG2RAD);
    if (pistonRodLeftRef.current) {
      pistonRodLeftRef.current.position.y = 0.14 + pistonStroke;
    }
    if (pistonRodRightRef.current) {
      pistonRodRightRef.current.position.y = 0.14 + pistonStroke;
    }

    if (live.xrayMode !== lastXrayRef.current || live.themeId !== lastThemeRef.current) {
      lastXrayRef.current = live.xrayMode;
      lastThemeRef.current = live.themeId;
      const theme = ROBOT_THEMES[live.themeId];
      if (rimLightRef.current) rimLightRef.current.color.set(theme.rimLight);
      if (fillLightRef.current) fillLightRef.current.color.set(theme.fillLight);

      for (const b of armorBackupsRef.current) {
        if (live.xrayMode) {
          b.mat.transparent = true;
          b.mat.opacity = 0.2;
          b.mat.depthWrite = false;
          b.mat.color.set("#00E5FF");
          b.mat.emissive.set("#00E5FF");
          b.mat.emissiveIntensity = 0.35;
        } else {
          b.mat.transparent = false;
          b.mat.opacity = 1.0;
          b.mat.depthWrite = true;
          if (b.role === "primary") {
            b.mat.color.set(theme.primaryArmor);
            b.mat.emissive.copy(b.emissive);
          } else if (b.role === "accent") {
            b.mat.color.set(theme.accentArmor);
            b.mat.emissive.set(theme.accentArmor);
          } else {
            b.mat.color.copy(b.color);
            b.mat.emissive.copy(b.emissive);
          }
          b.mat.emissiveIntensity = b.emissiveIntensity;
        }
        b.mat.needsUpdate = true;
      }
    }

    for (let i = 0; i < 6; i++) {
      const vel = Math.abs(live.velocities[i] || 0);
      const gear = gearRefs.current[i];
      if (gear) {
        gear.rotation.z += delta * (0.8 + vel * 0.09);
      }
      const jointTemp =
        i === 2
          ? live.temp
          : Math.max(38, live.temp - 6 + vel * 0.14 + (i === 1 ? 4 : 0));
      getThermalColor(jointTemp, colorTarget);

      const coreMat = coreMatRefs.current[i];
      if (coreMat) {
        coreMat.color.copy(colorTarget);
        coreMat.emissive.copy(colorTarget);
        coreMat.emissiveIntensity = live.xrayMode ? 2.4 : 0.5;
      }

      const ledMat = jLedRefs.current[i];
      if (ledMat) {
        if (
          live.faults.eStop ||
          (live.faults.torqueOverload && (i === 1 || i === 2))
        ) {
          ledMat.color.set("#EF4444");
          ledMat.emissive.set("#EF4444");
          ledMat.emissiveIntensity = 1.4 + 1.2 * Math.sin(t * 10);
        } else if (i === 2 && (live.faults.thermalSpikeJ3 || live.temp >= 85)) {
          ledMat.color.set("#EF4444");
          ledMat.emissive.set("#EF4444");
          ledMat.emissiveIntensity = 1.5 + 1.2 * Math.sin(t * 9);
        } else {
          ledMat.color.copy(colorTarget);
          ledMat.emissive.copy(colorTarget);
          ledMat.emissiveIntensity = 1.35 + Math.min(0.9, vel * 0.01);
        }
      }
    }

    if (waistPulseRef.current) {
      waistCurve.getPointAt((t * 0.55) % 1, waistPulseRef.current.position);
    }
    if (forearmPulseRef.current) {
      forearmCurve.getPointAt((t * 0.7) % 1, forearmPulseRef.current.position);
    }

    const jawOffset = live.gripperClosed ? 0.022 : 0.038;
    if (gripperLeftRef.current) {
      gripperLeftRef.current.position.z +=
        (jawOffset - gripperLeftRef.current.position.z) * 0.25;
    }
    if (gripperRightRef.current) {
      gripperRightRef.current.position.z +=
        (-jawOffset - gripperRightRef.current.position.z) * 0.25;
    }

    const pulseFast = 0.5 + 0.5 * Math.sin(t * 10);
    const pulseMed = 0.5 + 0.5 * Math.sin(t * 5);

    if (baseRingMatRef.current) {
      if (
        live.faults.eStop ||
        live.faults.torqueOverload ||
        live.lidarStatus === "CRITICAL"
      ) {
        colorTarget.set("#EF4444");
        baseRingMatRef.current.emissiveIntensity = 1.3 + pulseFast * 1.8;
      } else if (
        live.faults.thermalSpikeJ3 ||
        live.faults.packetDrop ||
        live.lidarStatus === "WARNING"
      ) {
        colorTarget.set("#F59E0B");
        baseRingMatRef.current.emissiveIntensity = 1.1 + pulseMed * 1.4;
      } else {
        colorTarget.set("#10B981");
        baseRingMatRef.current.emissiveIntensity = 1.5;
      }
      baseRingMatRef.current.color.copy(colorTarget);
      baseRingMatRef.current.emissive.copy(colorTarget);
    }

    if (j2HousingMatRef.current) {
      if (live.faults.torqueOverload) {
        j2HousingMatRef.current.emissive.set("#EF4444");
        j2HousingMatRef.current.emissiveIntensity = 0.9 + pulseFast * 2.2;
      } else {
        j2HousingMatRef.current.emissive.set("#FF5500");
        j2HousingMatRef.current.emissiveIntensity = 0.08;
      }
    }

    if (j3HousingMatRef.current) {
      if (live.faults.torqueOverload) {
        j3HousingMatRef.current.emissive.set("#EF4444");
        j3HousingMatRef.current.emissiveIntensity = 1.1 + pulseFast * 2.4;
      } else if (live.faults.thermalSpikeJ3 || live.temp >= 85) {
        j3HousingMatRef.current.emissive.set(
          live.temp >= 88 ? "#EF4444" : "#F59E0B"
        );
        j3HousingMatRef.current.emissiveIntensity = 0.95 + pulseFast * 2.1;
      } else {
        j3HousingMatRef.current.emissive.set("#00E5FF");
        j3HousingMatRef.current.emissiveIntensity = 0.1;
      }
    }

    const bRefs = badgeRefsRef.current;
    projectToScreenBadge(
      0,
      0.46,
      0.22,
      bRefs.estopDiv.current,
      live.faults.eStop
    );
    if (j2Ref.current) {
      j2Ref.current.getWorldPosition(tempVec);
      projectToScreenBadge(
        tempVec.x,
        tempVec.y + 0.35,
        tempVec.z,
        bRefs.j2Div.current,
        live.faults.torqueOverload
      );
    }
    const showThermal = live.faults.thermalSpikeJ3 || live.temp >= 85;
    if (j3Ref.current) {
      j3Ref.current.getWorldPosition(tempVec);
      const j3El = bRefs.j3Text.current;
      if (j3El && showThermal) {
        j3El.textContent = `[WARN] J3 SERVO: ${live.temp.toFixed(
          1
        )}°C — TORQUE DERATED`;
      }
      projectToScreenBadge(
        tempVec.x,
        tempVec.y + 0.22,
        tempVec.z,
        bRefs.j3Div.current,
        showThermal
      );

      // Leader-line callout pin: J3 SERVO DRIVE
      if (bRefs.pinJ3Text.current) {
        bRefs.pinJ3Text.current.textContent = `J3 SERVO • ${live.temp.toFixed(
          1
        )}°C • ${live.current.toFixed(1)}A`;
      }
      projectToScreenBadge(
        tempVec.x,
        tempVec.y + 0.06,
        tempVec.z,
        bRefs.pinJ3Div.current,
        calloutPinsEnabled && !showThermal,
        false
      );
    }

    if (dragPlaneRef.current) {
      dragPlaneRef.current.visible = live.obstacleDragging;
    }
    if (obstacleGroupRef.current) {
      obstacleGroupRef.current.visible = live.obstacleActive;
      obstacleGroupRef.current.position.set(...live.obstaclePos);
      obstacleGroupRef.current.rotation.y = t * 1.4;
    }
    if (obstacle2GroupRef.current) {
      obstacle2GroupRef.current.visible = live.obstacle2Active;
      obstacle2GroupRef.current.position.set(...live.obstacle2Pos);
      obstacle2GroupRef.current.rotation.y = -t * 1.65;
    }
    if (obstacleMatRef.current) {
      if (live.lidarStatus === "CRITICAL") {
        obstacleMatRef.current.color.set("#EF4444");
        obstacleMatRef.current.emissive.set("#EF4444");
        obstacleMatRef.current.emissiveIntensity = 1.6 + pulseFast * 1.6;
      } else if (live.lidarStatus === "WARNING") {
        obstacleMatRef.current.color.set("#F59E0B");
        obstacleMatRef.current.emissive.set("#F59E0B");
        obstacleMatRef.current.emissiveIntensity = 1.3 + pulseMed * 1.1;
      } else {
        obstacleMatRef.current.color.set("#00E5FF");
        obstacleMatRef.current.emissive.set("#00E5FF");
        obstacleMatRef.current.emissiveIntensity = 0.9;
      }
    }
    if (obstacle2MatRef.current) {
      if (live.lidarStatus === "CRITICAL") {
        obstacle2MatRef.current.color.set("#EF4444");
        obstacle2MatRef.current.emissive.set("#EF4444");
        obstacle2MatRef.current.emissiveIntensity = 1.7 + pulseFast * 1.5;
      } else {
        obstacle2MatRef.current.color.set("#F43F5E");
        obstacle2MatRef.current.emissive.set("#F43F5E");
        obstacle2MatRef.current.emissiveIntensity = 1.2 + pulseMed * 1.0;
      }
    }
    const obsEl = bRefs.obsText.current;
    if (obsEl && live.obstacleActive && live.lidarStatus !== "CLEAR") {
      obsEl.textContent =
        live.lidarStatus === "CRITICAL"
          ? `INNER BREACH (${live.lidarDistance.toFixed(2)}m) • HOLD`
          : `PARABOLIC REROUTE (+${(live.rerouteLiftM * 100).toFixed(
              0
            )}cm) • 35%`;
    }
    projectToScreenBadge(
      live.obstaclePos[0],
      live.obstaclePos[1] + 0.18,
      live.obstaclePos[2],
      bRefs.obsDiv.current,
      live.obstacleActive && live.lidarStatus !== "CLEAR"
    );

    const lidarLineObj = lidarBeamRef.current;
    if (live.obstacleActive && live.lidarStatus !== "CLEAR") {
      lidarLineObj.visible = true;
      const lAttr = lidarLineObj.geometry.attributes
        .position as THREE.BufferAttribute;
      const lArr = lAttr.array as Float32Array;
      lArr[0] = 0;
      lArr[1] = 0.14;
      lArr[2] = 0;
      lArr[3] = live.obstaclePos[0];
      lArr[4] = live.obstaclePos[1];
      lArr[5] = live.obstaclePos[2];
      lAttr.needsUpdate = true;
      const lMat = lidarLineObj.material as THREE.LineBasicMaterial;
      lMat.color.set(live.lidarStatus === "CRITICAL" ? "#EF4444" : "#F59E0B");
    } else {
      lidarLineObj.visible = false;
    }

    const lidarLine2Obj = lidarBeam2Ref.current;
    if (live.obstacle2Active && live.lidarStatus !== "CLEAR") {
      lidarLine2Obj.visible = true;
      const l2Attr = lidarLine2Obj.geometry.attributes
        .position as THREE.BufferAttribute;
      const l2Arr = l2Attr.array as Float32Array;
      l2Arr[0] = 0;
      l2Arr[1] = 0.14;
      l2Arr[2] = 0;
      l2Arr[3] = live.obstacle2Pos[0];
      l2Arr[4] = live.obstacle2Pos[1];
      l2Arr[5] = live.obstacle2Pos[2];
      l2Attr.needsUpdate = true;
    } else {
      lidarLine2Obj.visible = false;
    }

    const blockedObj = blockedPathRef.current;
    const safeObj = safeSplineRef.current;
    if (
      live.obstacleActive &&
      live.lidarStatus === "WARNING" &&
      live.mode === "AUTO_TRAJECTORY"
    ) {
      blockedObj.visible = true;
      safeObj.visible = true;
      const bAttr = blockedObj.geometry.attributes
        .position as THREE.BufferAttribute;
      const sAttr = safeObj.geometry.attributes
        .position as THREE.BufferAttribute;
      const bArr = bAttr.array as Float32Array;
      const sArr = sAttr.array as Float32Array;

      const [ox, , oz] = live.obstaclePos;
      const startZ = -0.505;
      const endZ = 0.505;
      const baseX = 0.95;
      const baseY = 0.26;

      for (let i = 0; i <= REROUTE_SEGMENTS; i++) {
        const u = i / REROUTE_SEGMENTS;
        const z = startZ + (endZ - startZ) * u;
        const x = baseX + Math.sin(u * Math.PI) * 0.12;
        const nomY = baseY + Math.sin(u * Math.PI) * 0.14;

        bArr[i * 3] = x;
        bArr[i * 3 + 1] = nomY;
        bArr[i * 3 + 2] = z;

        const dObs = Math.hypot(x - ox, z - oz);
        const prox = Math.max(0, 1 - dObs / 0.62);
        const lift = 0.08 + 0.34 * prox * prox;
        sArr[i * 3] = x;
        sArr[i * 3 + 1] = Math.min(1.18, nomY + lift);
        sArr[i * 3 + 2] = z;
      }
      bAttr.needsUpdate = true;
      sAttr.needsUpdate = true;
      blockedObj.computeLineDistances();
    } else {
      blockedObj.visible = false;
      safeObj.visible = false;
    }

    if (t - hudSyncRef.current > 0.1) {
      hudSyncRef.current = t;
      if (busHudRef.current) {
        busHudRef.current.textContent = `${live.current.toFixed(1)}A`;
      }
      if (tempHudRef.current) {
        tempHudRef.current.textContent = `${live.temp.toFixed(1)}°C`;
        tempHudRef.current.className =
          live.temp >= 88
            ? "text-red-400"
            : live.temp >= 72
            ? "text-amber-400"
            : "text-emerald-400";
      }
    }

    if (tcpRef.current) {
      tcpRef.current.updateWorldMatrix(true, false);
      tcpRef.current.getWorldPosition(tempVec);
      tcpRef.current.getWorldQuaternion(tcpQuat);
      tcpWorldRef.current.copy(tempVec);

      // Update Dynamic 3D Velocity Vector Arrow (Cyan) at TCP
      if (velArrowRef.current) {
        const dtSafe = Math.max(0.008, delta);
        velVecHelper.subVectors(tempVec, prevTcpRef.current).divideScalar(dtSafe);
        prevTcpRef.current.copy(tempVec);
        const speed = velVecHelper.length();
        if (speed > 0.035 && !live.faults.eStop) {
          velArrowRef.current.visible = true;
          velArrowRef.current.position.copy(tempVec);
          velVecHelper.normalize();
          velArrowRef.current.quaternion.setFromUnitVectors(
            upVecHelper,
            velVecHelper
          );
          const arrowLen = Math.min(0.46, 0.08 + speed * 0.24);
          velArrowRef.current.scale.set(1, arrowLen, 1);
        } else {
          velArrowRef.current.visible = false;
        }
      }

      // Update Downward Payload Gravity / Reaction Force Vector Arrow at TCP
      if (forceArrowRef.current) {
        const forceMag =
          0.08 +
          live.payloadMassKg * 0.052 +
          (live.faults.torqueOverload ? 0.14 : 0);
        forceArrowRef.current.visible = !live.faults.eStop;
        forceArrowRef.current.position.copy(tempVec);
        forceArrowRef.current.scale.set(1, Math.min(0.48, forceMag), 1);
        const overloadCol =
          live.faults.torqueOverload || live.payloadMassKg >= 3.5;
        if (forceShaftMatRef.current) {
          forceShaftMatRef.current.color.set(
            overloadCol ? "#EC4899" : "#F59E0B"
          );
        }
        if (forceConeMatRef.current) {
          forceConeMatRef.current.color.set(
            overloadCol ? "#F43F5E" : "#FBBF24"
          );
        }
      }

      // Update 3D Kinematic Reachable Workspace Envelope visibility & boundary pulse
      if (reachGroupRef.current && reachShellMatRef.current && reachWireMatRef.current) {
        reachGroupRef.current.visible = live.reachEnvelopeEnabled;
        if (live.reachEnvelopeEnabled) {
          const distFromShoulder = tempVec.distanceTo(shoulderCenterVec);
          const reachRatio = distFromShoulder / 1.82;
          const nearBoundary = reachRatio > 0.85;
          const pulse = 0.5 + 0.5 * Math.sin(t * 7);
          reachShellMatRef.current.opacity = nearBoundary
            ? 0.11 + pulse * 0.08
            : 0.065;
          reachWireMatRef.current.opacity = nearBoundary
            ? 0.28 + pulse * 0.16
            : 0.14;
          reachWireMatRef.current.color.set(
            nearBoundary ? "#F43F5E" : "#38BDF8"
          );
        }
      }

      // Leader-line callout pin: END-EFFECTOR TCP
      if (bRefs.pinTcpText.current) {
        bRefs.pinTcpText.current.textContent = `TCP [${live.tcp.x.toFixed(
          0
        )}, ${live.tcp.y.toFixed(0)}, ${live.tcp.z.toFixed(0)}] mm`;
      }
      projectToScreenBadge(
        tempVec.x,
        tempVec.y,
        tempVec.z,
        bRefs.pinTcpDiv.current,
        calloutPinsEnabled,
        false
      );

      if (workpieceRef.current) {
        workpieceRef.current.visible = live.preset === "PICK_AND_PLACE";
        if (live.workpiecePhase === "CARRIED") {
          carryOffset.set(-0.014, 0, 0).applyQuaternion(tcpQuat);
          workpieceRef.current.position.copy(tempVec).add(carryOffset);
          workpieceRef.current.quaternion.copy(tcpQuat);
        } else if (live.workpiecePhase === "CARRIED_COMPANION" && live.dualArmSync) {
          carryOffset.set(-0.014, 0, 0).applyQuaternion(compTcpQuatRef.current);
          workpieceRef.current.position
            .copy(compTcpWorldRef.current)
            .add(carryOffset);
          workpieceRef.current.quaternion.copy(compTcpQuatRef.current);
        } else if (live.workpiecePhase === "AT_B") {
          workpieceRef.current.position.set(
            ARM_DIMENSIONS.stationBPos[0],
            ARM_DIMENSIONS.worktableTopY + 0.025,
            ARM_DIMENSIONS.stationBPos[2]
          );
          workpieceRef.current.rotation.set(0, 0, 0);
        } else {
          workpieceRef.current.position.set(
            ARM_DIMENSIONS.stationAPos[0],
            ARM_DIMENSIONS.worktableTopY + 0.025,
            ARM_DIMENSIONS.stationAPos[2]
          );
          workpieceRef.current.rotation.set(0, 0, 0);
        }

        if (bRefs.pinWorkText.current) {
          bRefs.pinWorkText.current.textContent = `AL6061 PUCK • ${live.workpiecePhase}`;
        }
        projectToScreenBadge(
          workpieceRef.current.position.x,
          workpieceRef.current.position.y + 0.02,
          workpieceRef.current.position.z,
          bRefs.pinWorkDiv.current,
          calloutPinsEnabled && live.preset === "PICK_AND_PLACE",
          false
        );
      }

      if (ikTargetRef.current) {
        ikTargetRef.current.visible = live.clickIkEnabled;
        ikTargetRef.current.position.set(...live.ikTarget);
        ikTargetRef.current.rotation.y = t * 1.8;
      }
      const bezObj = bezierLineRef.current;
      if (live.clickIkEnabled) {
        bezObj.visible = true;
        const tVec = targetVecRef.current;
        const mVec = midBezierRef.current;
        const bCurve = bezierCurveRef.current;
        tVec.set(...live.ikTarget);
        mVec.addVectors(tempVec, tVec).multiplyScalar(0.5);
        mVec.setY(mVec.y + Math.max(0.18, tempVec.distanceTo(tVec) * 0.38));
        bCurve.v0.copy(tempVec);
        bCurve.v1.copy(mVec);
        bCurve.v2.copy(tVec);
        const bAttr = bezObj.geometry.attributes
          .position as THREE.BufferAttribute;
        const bArr = bAttr.array as Float32Array;
        for (let i = 0; i <= BEZIER_SEGMENTS; i++) {
          const pt = bCurve.getPoint(i / BEZIER_SEGMENTS, mVec);
          bArr[i * 3] = pt.x;
          bArr[i * 3 + 1] = pt.y;
          bArr[i * 3 + 2] = pt.z;
        }
        bAttr.needsUpdate = true;
      } else {
        bezObj.visible = false;
      }

      const tableSurfaceY = ARM_DIMENSIONS.worktableTopY + 0.008;
      if (reticleRef.current) {
        reticleRef.current.position.set(tempVec.x, tableSurfaceY, tempVec.z);
        reticleRef.current.rotation.y = t * 0.9;
      }
      const projObj = projLineRef.current;
      const projAttr = projObj.geometry.attributes
        .position as THREE.BufferAttribute;
      const projArr = projAttr.array as Float32Array;
      projArr[0] = tempVec.x;
      projArr[1] = tempVec.y;
      projArr[2] = tempVec.z;
      projArr[3] = tempVec.x;
      projArr[4] = tableSurfaceY;
      projArr[5] = tempVec.z;
      projAttr.needsUpdate = true;
      projObj.computeLineDistances();

      const lineObj = trailLineRef.current;
      const posAttr = lineObj.geometry.attributes
        .position as THREE.BufferAttribute;
      const posArr = posAttr.array as Float32Array;
      if (
        trailCountRef.current === 0 ||
        tempVec.distanceTo(lastTrailPos) > 0.005
      ) {
        lastTrailPos.copy(tempVec);
        if (trailCountRef.current < TRAIL_MAX_POINTS) {
          const idx = trailCountRef.current * 3;
          posArr[idx] = tempVec.x;
          posArr[idx + 1] = tempVec.y;
          posArr[idx + 2] = tempVec.z;
          trailCountRef.current++;
        } else {
          posArr.copyWithin(0, 3);
          const idx = (TRAIL_MAX_POINTS - 1) * 3;
          posArr[idx] = tempVec.x;
          posArr[idx + 1] = tempVec.y;
          posArr[idx + 2] = tempVec.z;
        }
        lineObj.geometry.setDrawRange(0, trailCountRef.current);
        posAttr.needsUpdate = true;
      }
      const trailMat = lineObj.material as THREE.LineBasicMaterial;
      trailMat.color.set(live.laserActive ? "#FF5500" : "#00E5FF");

      let hitTable = false;
      let hitX = 0;
      let hitZ = 0;
      const plateY = ARM_DIMENSIONS.worktableTopY + 0.01;
      const safetyStopped =
        live.faults.eStop || live.lidarStatus === "CRITICAL";

      if (laserBeamRef.current && laserDotRef.current) {
        if (safetyStopped) {
          laserBeamRef.current.visible = false;
          laserDotRef.current.visible = false;
          if (weldLightRef.current) weldLightRef.current.intensity = 0;
        } else {
          tcpDir.set(1, 0, 0).applyQuaternion(tcpQuat).normalize();
          let beamLen = live.laserActive ? 0.85 : 0.38;

          if (tcpDir.y < -0.05 && tempVec.y > plateY) {
            const distToPlane = (plateY - tempVec.y) / tcpDir.y;
            if (distToPlane > 0 && distToPlane < 1.35) {
              beamLen = distToPlane;
              hitX = tempVec.x + tcpDir.x * distToPlane;
              hitZ = tempVec.z + tcpDir.z * distToPlane;
              if (hitX > 0.56 && hitX < 1.48 && Math.abs(hitZ) < 0.66) {
                hitTable = true;
                laserDotRef.current.position.set(hitX, plateY + 0.002, hitZ);
                if (weldLightRef.current) {
                  weldLightRef.current.position.set(hitX, plateY + 0.06, hitZ);
                  weldLightRef.current.intensity = live.laserActive ? 2.8 : 0.45;
                  weldLightRef.current.color.set(
                    live.laserActive ? "#fb923c" : "#00E5FF"
                  );
                }
              }
            }
          }

          laserBeamRef.current.visible = true;
          laserBeamRef.current.scale.set(1, beamLen, 1);
          laserBeamRef.current.position.set(beamLen / 2, 0, 0);
          const beamMat = laserBeamRef.current
            .material as THREE.MeshBasicMaterial;
          beamMat.color.set(live.laserActive ? "#fb923c" : "#00E5FF");
          beamMat.opacity = live.laserActive ? 0.72 : 0.2;

          laserDotRef.current.visible = hitTable;
          const dotMat = laserDotRef.current
            .material as THREE.MeshBasicMaterial;
          dotMat.color.set(live.laserActive ? "#fed7aa" : "#00E5FF");
        }
      }

      // Sync target world position for J6 Wrist Camera YOLO bounding box tracking
      if (live.preset === "PICK_AND_PLACE" && workpieceRef.current) {
        wristTargetWorldRef.current.copy(workpieceRef.current.position);
      } else if (live.clickIkEnabled) {
        wristTargetWorldRef.current.set(...live.ikTarget);
      } else if (hitTable) {
        wristTargetWorldRef.current.set(hitX, plateY, hitZ);
      } else {
        wristTargetWorldRef.current.set(
          1.0,
          ARM_DIMENSIONS.worktableTopY + 0.02,
          0
        );
      }

      const sparksObj = sparkPointsRef.current;
      if (live.laserActive && hitTable && !safetyStopped) {
        sparksObj.visible = true;
        const sPosAttr = sparksObj.geometry.attributes
          .position as THREE.BufferAttribute;
        const sColAttr = sparksObj.geometry.attributes
          .color as THREE.BufferAttribute;
        const sPos = sPosAttr.array as Float32Array;
        const sCol = sColAttr.array as Float32Array;
        const sVel = sparkVelRef.current;
        const sLife = sparkLifeRef.current;

        for (let i = 0; i < SPARK_COUNT; i++) {
          sLife[i] -= delta * 2.2;
          if (sLife[i] <= 0) {
            sLife[i] = 0.35 + Math.random() * 0.45;
            sPos[i * 3] = hitX;
            sPos[i * 3 + 1] = plateY + 0.005;
            sPos[i * 3 + 2] = hitZ;
            const ang = Math.random() * Math.PI * 2;
            const spd = 0.28 + Math.random() * 0.55;
            sVel[i * 3] = Math.cos(ang) * spd;
            sVel[i * 3 + 1] = 0.45 + Math.random() * 0.65;
            sVel[i * 3 + 2] = Math.sin(ang) * spd;
          } else {
            sVel[i * 3 + 1] -= 2.4 * delta;
            sPos[i * 3] += sVel[i * 3] * delta;
            sPos[i * 3 + 1] += sVel[i * 3 + 1] * delta;
            sPos[i * 3 + 2] += sVel[i * 3 + 2] * delta;
            if (sPos[i * 3 + 1] < plateY) {
              sPos[i * 3 + 1] = plateY;
              sVel[i * 3 + 1] *= -0.35;
            }
          }
          const heat = Math.max(0, Math.min(1, sLife[i] * 1.5));
          sCol[i * 3] = 1.0;
          sCol[i * 3 + 1] = 0.45 + 0.5 * heat;
          sCol[i * 3 + 2] = 0.15 + 0.7 * heat * heat;
        }
        sPosAttr.needsUpdate = true;
        sColAttr.needsUpdate = true;
      } else {
        sparksObj.visible = false;
      }

      const weldObj = weldTrailRef.current;
      const weldPosAttr = weldObj.geometry.attributes
        .position as THREE.BufferAttribute;
      const weldColAttr = weldObj.geometry.attributes
        .color as THREE.BufferAttribute;
      const wPos = weldPosAttr.array as Float32Array;
      const wCol = weldColAttr.array as Float32Array;
      const wTimes = weldTimesRef.current;

      if (live.laserActive && hitTable && !safetyStopped) {
        const weldY = ARM_DIMENSIONS.worktableTopY + 0.011;
        tempVec.set(hitX, weldY, hitZ);
        if (
          weldCountRef.current === 0 ||
          tempVec.distanceTo(lastWeldPos.current) > 0.008
        ) {
          lastWeldPos.current.copy(tempVec);
          if (weldCountRef.current < WELD_MAX_POINTS) {
            const idx = weldCountRef.current;
            wPos[idx * 3] = hitX;
            wPos[idx * 3 + 1] = weldY;
            wPos[idx * 3 + 2] = hitZ;
            wTimes[idx] = t;
            weldCountRef.current++;
          } else {
            wPos.copyWithin(0, 3);
            wTimes.copyWithin(0, 1);
            const idx = WELD_MAX_POINTS - 1;
            wPos[idx * 3] = hitX;
            wPos[idx * 3 + 1] = weldY;
            wPos[idx * 3 + 2] = hitZ;
            wTimes[idx] = t;
          }
          weldObj.geometry.setDrawRange(0, weldCountRef.current);
          weldPosAttr.needsUpdate = true;
        }
      }

      if (weldCountRef.current > 0) {
        for (let i = 0; i < weldCountRef.current; i++) {
          const age = Math.max(0, t - wTimes[i]);
          if (age < 0.45) {
            colorTarget.copy(hotColor).lerp(midColor, age / 0.45);
          } else if (age < 3.2) {
            colorTarget.copy(midColor).lerp(coolColor, (age - 0.45) / 2.75);
          } else {
            colorTarget.copy(coolColor);
          }
          wCol[i * 3] = colorTarget.r;
          wCol[i * 3 + 1] = colorTarget.g;
          wCol[i * 3 + 2] = colorTarget.b;
        }
        weldColAttr.needsUpdate = true;
      }
      weldObj.visible = live.preset === "LASER_WELD" || weldCountRef.current > 0;
    }
  });

  return (
    <group>
      <CompanionRobotArm
        liveRef={liveRef}
        compTcpWorldRef={compTcpWorldRef}
        compTcpQuatRef={compTcpQuatRef}
        j1YokeGeo={j1YokeGeo}
        j2BoomGeo={j2BoomGeo}
        j3ForearmGeo={j3ForearmGeo}
      />
      <primitive object={trailObject} />
      <primitive object={projLineObject} />
      <primitive object={bezierLineObject} />
      <primitive object={blockedPathObject} />
      <primitive object={safeSplineObject} />
      <primitive object={lidarBeamObject} />
      <primitive object={lidarBeam2Object} />
      <primitive object={weldTrailObject} />
      <primitive object={sparkPointsObject} />

      {/* 3D Kinematic Reachable Workspace Envelope Dome (Shoulder Center) */}
      <group
        ref={reachGroupRef}
        position={[0, ARM_DIMENSIONS.baseHeight + ARM_DIMENSIONS.j1ToJ2[1], 0]}
        visible={false}
      >
        <mesh geometry={reachDomeGeo}>
          <meshBasicMaterial
            ref={reachShellMatRef}
            vertexColors
            transparent
            opacity={0.065}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
        <mesh geometry={reachDomeGeo}>
          <meshBasicMaterial
            ref={reachWireMatRef}
            color="#38BDF8"
            wireframe
            transparent
            opacity={0.14}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Dynamic 3D TCP Velocity Vector Arrow (Cyan, unit Y scaled by velocity) */}
      <group ref={velArrowRef} visible={false}>
        <mesh position={[0, 0.44, 0]}>
          <cylinderGeometry args={[0.0045, 0.0045, 0.88, 10]} />
          <meshBasicMaterial color="#00E5FF" transparent opacity={0.92} />
        </mesh>
        <mesh position={[0, 0.94, 0]}>
          <coneGeometry args={[0.015, 0.12, 12]} />
          <meshBasicMaterial color="#38BDF8" />
        </mesh>
      </group>

      {/* Dynamic 3D TCP Payload Gravity / Reaction Force Vector Arrow (Amber -> Magenta) */}
      <group ref={forceArrowRef} rotation={[0, 0, Math.PI]} visible={false}>
        <mesh position={[0, 0.44, 0]}>
          <cylinderGeometry args={[0.0055, 0.0055, 0.88, 10]} />
          <meshBasicMaterial
            ref={forceShaftMatRef}
            color="#F59E0B"
            transparent
            opacity={0.9}
          />
        </mesh>
        <mesh position={[0, 0.94, 0]}>
          <coneGeometry args={[0.017, 0.12, 12]} />
          <meshBasicMaterial ref={forceConeMatRef} color="#FBBF24" />
        </mesh>
      </group>

      {/* 3D IK Target Reticle */}
      <group
        ref={reticleRef}
        position={[1.0, ARM_DIMENSIONS.worktableTopY + 0.008, 0]}
      >
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.026, 0.032, 24]} />
          <meshBasicMaterial color="#00E5FF" transparent opacity={0.65} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.048, 0.052, 24]} />
          <meshBasicMaterial color="#00E5FF" transparent opacity={0.32} />
        </mesh>
      </group>

      {/* Neon-Magenta Interactive Click-on-Table IK Target Sphere */}
      <group ref={ikTargetRef} visible={false}>
        <mesh>
          <sphereGeometry args={[0.032, 20, 20]} />
          <meshStandardMaterial
            color="#EC4899"
            emissive="#EC4899"
            emissiveIntensity={2.2}
          />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.055, 0.005, 8, 28]} />
          <meshBasicMaterial color="#F472B6" transparent opacity={0.85} />
        </mesh>
      </group>

      {/* Draggable LiDAR Hazard Sphere #1 */}
      <group
        ref={obstacleGroupRef}
        visible={false}
        onPointerDown={(e) => {
          e.stopPropagation();
          orbitLockedRef.current = true;
          onSetObstacleDragging(true);
        }}
      >
        <mesh castShadow>
          <icosahedronGeometry args={[0.09, 1]} />
          <meshStandardMaterial
            ref={obstacleMatRef}
            color="#F59E0B"
            emissive="#F59E0B"
            emissiveIntensity={1.4}
          />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.135, 0.007, 8, 28]} />
          <meshBasicMaterial color="#F59E0B" transparent opacity={0.8} />
        </mesh>
      </group>

      {/* Moving LiDAR Hazard Sphere #2 (Multi-Obstacle Gauntlet) */}
      <group ref={obstacle2GroupRef} visible={false}>
        <mesh castShadow>
          <icosahedronGeometry args={[0.085, 1]} />
          <meshStandardMaterial
            ref={obstacle2MatRef}
            color="#F43F5E"
            emissive="#F43F5E"
            emissiveIntensity={1.5}
          />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.128, 0.007, 8, 28]} />
          <meshBasicMaterial color="#FB7185" transparent opacity={0.85} />
        </mesh>
      </group>

      {/* Invisible Drag Plane */}
      <mesh
        ref={dragPlaneRef}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.34, 0]}
        visible={false}
        onPointerMove={(e) => {
          if (!liveRef.current?.obstacleDragging) return;
          onSetObstaclePos(e.point.x, 0.34, e.point.z);
        }}
        onPointerUp={() => {
          orbitLockedRef.current = false;
          onSetObstacleDragging(false);
        }}
      >
        <planeGeometry args={[12, 12]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>

      {/* Glowing Neon-Cyan Machined Aluminum Cube Workpiece */}
      <group
        ref={workpieceRef}
        position={[
          ARM_DIMENSIONS.stationAPos[0],
          ARM_DIMENSIONS.worktableTopY + 0.025,
          ARM_DIMENSIONS.stationAPos[2],
        ]}
      >
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.046, 0.046, 0.046]} />
          <meshStandardMaterial color="#D1D9E6" metalness={0.92} roughness={0.16} />
        </mesh>
        <mesh>
          <boxGeometry args={[0.05, 0.012, 0.05]} />
          <meshStandardMaterial
            color="#00E5FF"
            emissive="#00E5FF"
            emissiveIntensity={2.0}
          />
        </mesh>
      </group>

      <mesh ref={laserDotRef} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <circleGeometry args={[0.022, 20]} />
        <meshBasicMaterial color="#fed7aa" transparent opacity={0.95} />
      </mesh>
      <pointLight ref={weldLightRef} intensity={0} distance={1.4} decay={2} />

      {/* ================= BASE PEDESTAL ================= */}
      <group position={[0, 0, 0]}>
        {/* Stepped Octagonal Cast-Alloy Plinth */}
        <mesh position={[0, 0.024, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.295, 0.33, 0.048, 8]} />
          <meshStandardMaterial color="#1E2430" metalness={0.84} roughness={0.28} />
        </mesh>
        <BoltCircleFlange
          radius={0.275}
          thickness={0.016}
          boltRadius={0.245}
          boltSize={0.014}
          position={[0, 0.052, 0]}
        />

        {/* Hazard Chevron Collar */}
        <mesh position={[0, 0.088, 0]} castShadow>
          <cylinderGeometry args={[0.228, 0.242, 0.045, 32]} />
          <meshStandardMaterial map={hazardTex} metalness={0.35} roughness={0.5} />
        </mesh>

        {/* Sculpted Pedestal Column */}
        <mesh position={[0, 0.21, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.188, 0.225, 0.22, 32]} />
          <meshPhysicalMaterial
            ref={registerArmorMat}
            color="#1E2430"
            metalness={0.78}
            roughness={0.26}
            clearcoat={0.75}
          />
        </mesh>

        {/* Health Status Ring */}
        <mesh position={[0, 0.338, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.192, 0.011, 12, 48]} />
          <meshStandardMaterial
            ref={baseRingMatRef}
            color="#10B981"
            emissive="#10B981"
            emissiveIntensity={1.5}
          />
        </mesh>
      </group>

      {/* ================= J1: SCULPTED WAIST TURRET (Rotates Y) ================= */}
      <group ref={j1Ref} position={[0, ARM_DIMENSIONS.baseHeight, 0]}>
        <JointInternalAssembly
          gearGroupRef={{
            get current() {
              return gearRefs.current[0];
            },
            set current(v) {
              gearRefs.current[0] = v;
            },
          }}
          thermalCoreMatRef={{
            get current() {
              return coreMatRefs.current[0];
            },
            set current(v) {
              coreMatRefs.current[0] = v;
            },
          }}
          scale={1.35}
        />
        <BoltCircleFlange
          radius={0.188}
          thickness={0.022}
          boltRadius={0.16}
          boltSize={0.008}
          position={[0, 0.014, 0]}
        />
        <mesh position={[0, 0.145, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.178, 0.008, 10, 36]} />
          <meshStandardMaterial
            ref={(el) => {
              jLedRefs.current[0] = el;
            }}
            color="#00E5FF"
            emissive="#00E5FF"
            emissiveIntensity={1.4}
          />
        </mesh>

        {/* Cast-Alloy Extruded Saddle Yoke */}
        <mesh geometry={j1YokeGeo} castShadow receiveShadow>
          <meshPhysicalMaterial
            ref={registerArmorMat}
            color="#FF5500"
            metalness={0.72}
            roughness={0.24}
            clearcoat={0.88}
            clearcoatRoughness={0.14}
          />
        </mesh>
        {/* Brushed Titanium Counterweight Housing */}
        <mesh position={[-0.14, 0.22, 0]} castShadow>
          <boxGeometry args={[0.13, 0.16, 0.18]} />
          <meshStandardMaterial color="#D1D9E6" metalness={0.92} roughness={0.18} />
        </mesh>
        {/* Satin Obsidian Side Cowlings */}
        {[-0.112, 0.112].map((zPos, i) => (
          <mesh key={i} position={[0.02, 0.25, zPos]}>
            <boxGeometry args={[0.18, 0.11, 0.012]} />
            <meshPhysicalMaterial
              ref={registerArmorMat}
              color="#1E2430"
              metalness={0.78}
              roughness={0.24}
              clearcoat={0.8}
            />
          </mesh>
        ))}

        {/* Corrugated Cable Conduit + Animated Data Pulse */}
        <mesh geometry={waistTubeGeo} castShadow>
          <meshStandardMaterial color="#0f172a" metalness={0.45} roughness={0.55} />
        </mesh>
        <mesh ref={waistPulseRef}>
          <sphereGeometry args={[0.02, 10, 10]} />
          <meshBasicMaterial color="#00E5FF" />
        </mesh>

        {/* ================= J2: SHOULDER + DUAL HYDRAULIC PISTONS (Rotates Z) ================= */}
        <group ref={j2Ref} position={ARM_DIMENSIONS.j1ToJ2}>
          <JointInternalAssembly
            gearGroupRef={{
              get current() {
                return gearRefs.current[1];
              },
              set current(v) {
                gearRefs.current[1] = v;
              },
            }}
            thermalCoreMatRef={{
              get current() {
                return coreMatRefs.current[1];
              },
              set current(v) {
                coreMatRefs.current[1] = v;
              },
            }}
            scale={1.25}
          />
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.116, 0.116, 0.3, 28]} />
            <meshStandardMaterial
              ref={j2HousingMatRef}
              color="#D1D9E6"
              metalness={0.92}
              roughness={0.18}
              emissive="#FF5500"
              emissiveIntensity={0.08}
            />
          </mesh>
          <BoltCircleFlange
            radius={0.112}
            thickness={0.018}
            boltRadius={0.088}
            boltSize={0.007}
            position={[0, 0, 0.155]}
            rotation={[Math.PI / 2, 0, 0]}
          />
          <BoltCircleFlange
            radius={0.112}
            thickness={0.018}
            boltRadius={0.088}
            boltSize={0.007}
            position={[0, 0, -0.155]}
            rotation={[-Math.PI / 2, 0, 0]}
          />
          <mesh position={[0, 0, 0.146]}>
            <torusGeometry args={[0.098, 0.008, 10, 32]} />
            <meshStandardMaterial
              ref={(el) => {
                jLedRefs.current[1] = el;
              }}
              color="#00E5FF"
              emissive="#00E5FF"
              emissiveIntensity={1.5}
            />
          </mesh>

          {/* Dual Miniature Hydraulic Damper Pistons flanking J2 */}
          {[-0.128, 0.128].map((pz, pIdx) => (
            <group
              key={pIdx}
              position={[-0.085, 0.06, pz]}
              rotation={[0, 0, -0.25]}
            >
              <mesh position={[0, 0.06, 0]} castShadow>
                <cylinderGeometry args={[0.022, 0.024, 0.15, 14]} />
                <meshStandardMaterial
                  color="#1E2430"
                  metalness={0.85}
                  roughness={0.28}
                />
              </mesh>
              <mesh
                ref={pIdx === 0 ? pistonRodLeftRef : pistonRodRightRef}
                position={[0, 0.14, 0]}
              >
                <cylinderGeometry args={[0.011, 0.011, 0.16, 12]} />
                <meshStandardMaterial
                  color="#e2e8f0"
                  metalness={0.96}
                  roughness={0.12}
                />
              </mesh>
            </group>
          ))}

          {/* Sculpted Tapered Dual-Arm Upper Boom (ExtrudeGeometry with bevels) */}
          {[-0.086, 0.086].map((zOff, idx) => (
            <group key={idx} position={[0, 0, zOff]}>
              <mesh geometry={j2BoomGeo} castShadow receiveShadow>
                <meshPhysicalMaterial
                  ref={registerArmorMat}
                  color="#FF5500"
                  metalness={0.72}
                  roughness={0.24}
                  clearcoat={0.88}
                  clearcoatRoughness={0.14}
                />
              </mesh>
              {/* Recessed Obsidian Weight-Reduction Pocket */}
              <mesh position={[0, 0.42, idx === 0 ? -0.024 : 0.024]}>
                <boxGeometry args={[0.065, 0.44, 0.01]} />
                <meshStandardMaterial
                  color="#1E2430"
                  metalness={0.82}
                  roughness={0.32}
                />
              </mesh>
              {/* Electric Cyan Edge Accent */}
              <mesh position={[0.085, 0.42, 0]}>
                <boxGeometry args={[0.008, 0.52, 0.018]} />
                <meshPhysicalMaterial
                  ref={registerArmorMat}
                  color="#00E5FF"
                  emissive="#00E5FF"
                  emissiveIntensity={0.45}
                  metalness={0.75}
                  roughness={0.2}
                />
              </mesh>
            </group>
          ))}

          {/* Upper Arm Central Spine + Stencil Decal */}
          <mesh position={[0, 0.42, 0]} castShadow>
            <boxGeometry args={[0.092, 0.62, 0.13]} />
            <meshPhysicalMaterial
              ref={registerArmorMat}
              color="#1E2430"
              metalness={0.82}
              roughness={0.28}
              clearcoat={0.72}
            />
          </mesh>
          {/* Metallic P-Clips securing Upper Arm Harness */}
          {[0.22, 0.46, 0.68].map((py, i) => (
            <mesh key={i} position={[-0.08, py, 0.095]}>
              <boxGeometry args={[0.022, 0.016, 0.032]} />
              <meshStandardMaterial color="#D1D9E6" metalness={0.92} roughness={0.2} />
            </mesh>
          ))}

          {/* ================= J3: ELBOW & SCULPTED FOREARM (Rotates Z) ================= */}
          <group ref={j3Ref} position={ARM_DIMENSIONS.j2ToJ3}>
            <JointInternalAssembly
              gearGroupRef={{
                get current() {
                  return gearRefs.current[2];
                },
                set current(v) {
                  gearRefs.current[2] = v;
                },
              }}
              thermalCoreMatRef={{
                get current() {
                  return coreMatRefs.current[2];
                },
                set current(v) {
                  coreMatRefs.current[2] = v;
                },
              }}
              scale={1.1}
            />
            <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.095, 0.095, 0.25, 28]} />
              <meshStandardMaterial
                ref={j3HousingMatRef}
                color="#D1D9E6"
                metalness={0.92}
                roughness={0.18}
                emissive="#00E5FF"
                emissiveIntensity={0.1}
              />
            </mesh>
            <BoltCircleFlange
              radius={0.092}
              thickness={0.016}
              boltRadius={0.072}
              boltSize={0.006}
              position={[0, 0, 0.128]}
              rotation={[Math.PI / 2, 0, 0]}
            />
            <BoltCircleFlange
              radius={0.092}
              thickness={0.016}
              boltRadius={0.072}
              boltSize={0.006}
              position={[0, 0, -0.128]}
              rotation={[-Math.PI / 2, 0, 0]}
            />
            <mesh position={[0, 0, 0.123]}>
              <torusGeometry args={[0.08, 0.008, 10, 28]} />
              <meshStandardMaterial
                ref={(el) => {
                  jLedRefs.current[2] = el;
                }}
                color="#00E5FF"
                emissive="#00E5FF"
                emissiveIntensity={1.5}
              />
            </mesh>

            {/* Sculpted Tapered Cast-Alloy Forearm Boom */}
            <mesh geometry={j3ForearmGeo} castShadow receiveShadow>
              <meshPhysicalMaterial
                ref={registerArmorMat}
                color="#FF5500"
                metalness={0.72}
                roughness={0.24}
                clearcoat={0.88}
                clearcoatRoughness={0.14}
              />
            </mesh>

            {/* Industrial Stencil & Serial Barcode Decal Plates (Left & Right Sides) */}
            <mesh position={[0.34, 0.068, 0.072]} rotation={[0, 0, 0.08]}>
              <planeGeometry args={[0.42, 0.088]} />
              <meshStandardMaterial map={armDecalTex} roughness={0.35} metalness={0.4} />
            </mesh>
            <mesh
              position={[0.34, 0.068, -0.072]}
              rotation={[0, Math.PI, -0.08]}
            >
              <planeGeometry args={[0.42, 0.088]} />
              <meshStandardMaterial map={armDecalTex} roughness={0.35} metalness={0.4} />
            </mesh>

            {/* Electric Cyan Forearm Spine */}
            <mesh position={[0.36, 0.132, 0]} rotation={[0, 0, -0.01]}>
              <boxGeometry args={[0.56, 0.008, 0.044]} />
              <meshPhysicalMaterial
                ref={registerArmorMat}
                color="#00E5FF"
                emissive="#00E5FF"
                emissiveIntensity={0.65}
                metalness={0.75}
                roughness={0.2}
              />
            </mesh>

            {/* Corrugated Cable Conduit + Braided Copper Harness + P-Clips */}
            <mesh geometry={forearmTubeGeo} castShadow>
              <meshStandardMaterial color="#0f172a" metalness={0.45} roughness={0.55} />
            </mesh>
            <mesh geometry={copperHarnessGeo} castShadow>
              <meshStandardMaterial color="#b45309" metalness={0.85} roughness={0.25} />
            </mesh>
            {[0.18, 0.42, 0.64].map((cx, i) => (
              <mesh key={i} position={[cx, 0.14, 0.068]}>
                <boxGeometry args={[0.018, 0.024, 0.026]} />
                <meshStandardMaterial color="#D1D9E6" metalness={0.92} roughness={0.2} />
              </mesh>
            ))}
            <mesh ref={forearmPulseRef}>
              <sphereGeometry args={[0.019, 10, 10]} />
              <meshBasicMaterial color="#00E5FF" />
            </mesh>

            {/* ================= J4: WRIST ROLL (Rotates X) ================= */}
            <group ref={j4Ref} position={ARM_DIMENSIONS.j3ToJ4}>
              <JointInternalAssembly
                gearGroupRef={{
                  get current() {
                    return gearRefs.current[3];
                  },
                  set current(v) {
                    gearRefs.current[3] = v;
                  },
                }}
                thermalCoreMatRef={{
                  get current() {
                    return coreMatRefs.current[3];
                  },
                  set current(v) {
                    coreMatRefs.current[3] = v;
                  },
                }}
                scale={0.72}
              />
              <BoltCircleFlange
                radius={0.068}
                thickness={0.014}
                boltRadius={0.052}
                boltSize={0.005}
                position={[0.012, 0, 0]}
                rotation={[0, 0, -Math.PI / 2]}
              />
              <mesh
                position={[0.11, 0, 0]}
                rotation={[0, 0, Math.PI / 2]}
                castShadow
              >
                <cylinderGeometry args={[0.056, 0.066, 0.21, 22]} />
                <meshPhysicalMaterial
                  ref={registerArmorMat}
                  color="#1E2430"
                  metalness={0.8}
                  roughness={0.24}
                  clearcoat={0.78}
                />
              </mesh>
              <mesh position={[0.15, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
                <torusGeometry args={[0.06, 0.006, 8, 28]} />
                <meshStandardMaterial
                  ref={(el) => {
                    jLedRefs.current[3] = el;
                  }}
                  color="#00E5FF"
                  emissive="#00E5FF"
                  emissiveIntensity={1.6}
                />
              </mesh>

              {/* ================= J5: WRIST PITCH (Rotates Z) ================= */}
              <group ref={j5Ref} position={ARM_DIMENSIONS.j4ToJ5}>
                <JointInternalAssembly
                  gearGroupRef={{
                    get current() {
                      return gearRefs.current[4];
                    },
                    set current(v) {
                      gearRefs.current[4] = v;
                    },
                  }}
                  thermalCoreMatRef={{
                    get current() {
                      return coreMatRefs.current[4];
                    },
                    set current(v) {
                      coreMatRefs.current[4] = v;
                    },
                  }}
                  scale={0.68}
                />
                <mesh castShadow>
                  <sphereGeometry args={[0.062, 20, 20]} />
                  <meshPhysicalMaterial
                    ref={registerArmorMat}
                    color="#00E5FF"
                    metalness={0.75}
                    roughness={0.22}
                    clearcoat={0.88}
                  />
                </mesh>
                <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
                  <cylinderGeometry args={[0.046, 0.046, 0.14, 18]} />
                  <meshStandardMaterial color="#D1D9E6" metalness={0.92} roughness={0.18} />
                </mesh>
                <mesh position={[0, 0, 0.072]}>
                  <torusGeometry args={[0.042, 0.005, 8, 24]} />
                  <meshStandardMaterial
                    ref={(el) => {
                      jLedRefs.current[4] = el;
                    }}
                    color="#00E5FF"
                    emissive="#00E5FF"
                    emissiveIntensity={1.5}
                  />
                </mesh>
                <mesh
                  position={[0.075, 0, 0]}
                  rotation={[0, 0, Math.PI / 2]}
                  castShadow
                >
                  <cylinderGeometry args={[0.042, 0.048, 0.15, 18]} />
                  <meshPhysicalMaterial
                    ref={registerArmorMat}
                    color="#FF5500"
                    metalness={0.72}
                    roughness={0.24}
                    clearcoat={0.85}
                  />
                </mesh>

                {/* ================= J6: CNC TOOL CHANGER, RING LIGHT & PRECISION GRIPPER ================= */}
                <group ref={j6Ref} position={ARM_DIMENSIONS.j5ToJ6}>
                  <JointInternalAssembly
                    gearGroupRef={{
                      get current() {
                        return gearRefs.current[5];
                      },
                      set current(v) {
                        gearRefs.current[5] = v;
                      },
                    }}
                    thermalCoreMatRef={{
                      get current() {
                        return coreMatRefs.current[5];
                      },
                      set current(v) {
                        coreMatRefs.current[5] = v;
                      },
                    }}
                    scale={0.55}
                  />
                  {/* CNC Tool Changer Ring with Hex Bolts */}
                  <BoltCircleFlange
                    radius={0.058}
                    thickness={0.024}
                    boltRadius={0.045}
                    boltSize={0.0045}
                    position={[0.015, 0, 0]}
                    rotation={[0, 0, -Math.PI / 2]}
                  />
                  {/* Integrated Ring-Light LED */}
                  <mesh position={[0.042, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
                    <torusGeometry args={[0.055, 0.0055, 8, 28]} />
                    <meshStandardMaterial
                      ref={(el) => {
                        jLedRefs.current[5] = el;
                      }}
                      color="#00E5FF"
                      emissive="#00E5FF"
                      emissiveIntensity={1.8}
                    />
                  </mesh>

                  {/* End-Effector AI Vision Optical Camera Pod + Mounted Secondary PerspectiveCamera */}
                  <group position={[0.115, 0.052, 0]}>
                    <mesh castShadow>
                      <boxGeometry args={[0.044, 0.026, 0.052]} />
                      <meshStandardMaterial
                        color="#0f172a"
                        metalness={0.82}
                        roughness={0.22}
                      />
                    </mesh>
                    <mesh
                      position={[0.024, 0, 0]}
                      rotation={[0, 0, Math.PI / 2]}
                    >
                      <cylinderGeometry args={[0.009, 0.01, 0.012, 16]} />
                      <meshStandardMaterial
                        color="#38BDF8"
                        emissive="#0284c7"
                        emissiveIntensity={1.2}
                      />
                    </mesh>
                    <group position={[0.032, 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
                      <primitive object={wristCam} rotation={[-0.08, 0, 0]} />
                    </group>
                  </group>

                  {/* Pneumatic Parallel Actuator Chassis */}
                  <mesh position={[0.09, 0, 0]} castShadow>
                    <boxGeometry args={[0.09, 0.068, 0.122]} />
                    <meshStandardMaterial color="#1E2430" metalness={0.86} roughness={0.24} />
                  </mesh>
                  {/* Optical Laser Emitter Barrel & Brass Collimator Lens */}
                  <mesh
                    position={[0.162, 0, 0]}
                    rotation={[0, 0, Math.PI / 2]}
                    castShadow
                  >
                    <cylinderGeometry args={[0.013, 0.019, 0.075, 16]} />
                    <meshStandardMaterial color="#d97706" metalness={0.9} roughness={0.18} />
                  </mesh>
                  <mesh position={[0.201, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
                    <circleGeometry args={[0.01, 16]} />
                    <meshBasicMaterial color="#00E5FF" />
                  </mesh>

                  {/* Dual Servo-Gripper Fingers with Rubberized Grip Pads */}
                  <group ref={gripperLeftRef} position={[0.175, 0, 0.036]}>
                    <mesh castShadow>
                      <boxGeometry args={[0.088, 0.026, 0.012]} />
                      <meshStandardMaterial color="#D1D9E6" metalness={0.92} roughness={0.18} />
                    </mesh>
                    <mesh position={[0.025, 0, -0.007]}>
                      <boxGeometry args={[0.044, 0.024, 0.006]} />
                      <meshStandardMaterial color="#0f172a" metalness={0.2} roughness={0.9} />
                    </mesh>
                  </group>

                  <group ref={gripperRightRef} position={[0.175, 0, -0.036]}>
                    <mesh castShadow>
                      <boxGeometry args={[0.088, 0.026, 0.012]} />
                      <meshStandardMaterial color="#D1D9E6" metalness={0.92} roughness={0.18} />
                    </mesh>
                    <mesh position={[0.025, 0, 0.007]}>
                      <boxGeometry args={[0.044, 0.024, 0.006]} />
                      <meshStandardMaterial color="#0f172a" metalness={0.2} roughness={0.9} />
                    </mesh>
                  </group>

                  <group ref={tcpRef} position={ARM_DIMENSIONS.j6ToTcp}>
                    <EndEffectorGizmo />

                    <mesh
                      ref={laserBeamRef}
                      rotation={[0, 0, Math.PI / 2]}
                      position={[0.22, 0, 0]}
                    >
                      <cylinderGeometry args={[0.003, 0.011, 1, 12, 1, true]} />
                      <meshBasicMaterial
                        color="#00E5FF"
                        transparent
                        opacity={0.22}
                        depthWrite={false}
                        side={THREE.DoubleSide}
                      />
                    </mesh>
                  </group>
                </group>
              </group>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}

export function RoboticArm3D({
  liveRef,
  demoCameraRef,
  demoUi,
  cleanRecordingMode,
  faults,
  preset,
  laserActive,
  xrayMode,
  clickIkEnabled,
  obstacleActive,
  dualArmSync,
  reachEnvelopeEnabled,
  wristCamOpen,
  wristCamMode,
  themeId,
  lidarStatus,
  onToggleXray,
  onToggleClickIk,
  onCommandIkTarget,
  onToggleObstacle,
  onToggleDualArm,
  onToggleReachEnvelope,
  onToggleWristCam,
  onToggleWristCamMode,
  onSetObstaclePos,
  onSetObstacleDragging,
  onCancelAutoDemo,
}: RoboticArm3DProps) {
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("ISO");
  const [presetTrigger, setPresetTrigger] = useState(0);
  const [followTcp, setFollowTcp] = useState(false);
  const [calloutPinsEnabled, setCalloutPinsEnabled] = useState(true);

  const [wristCam] = useState(
    () =>
      new THREE.PerspectiveCamera(
        48,
        WRIST_CAM_W / WRIST_CAM_H,
        0.04,
        2.8
      )
  );
  const wristTargetWorldRef = useRef(
    new THREE.Vector3(
      ARM_DIMENSIONS.stationAPos[0],
      ARM_DIMENSIONS.worktableTopY + 0.025,
      ARM_DIMENSIONS.stationAPos[2]
    )
  );
  const yoloBoxRef = useRef<HTMLDivElement | null>(null);
  const yoloLabelRef = useRef<HTMLSpanElement | null>(null);
  const yoloDistRef = useRef<HTMLSpanElement | null>(null);
  const yoloConfRef = useRef<HTMLSpanElement | null>(null);
  const wristHudRefsRef = useRef<WristCamHudRefs>({
    yoloBox: yoloBoxRef,
    yoloLabel: yoloLabelRef,
    yoloDist: yoloDistRef,
    yoloConf: yoloConfRef,
  });

  const tcpWorldRef = useRef(new THREE.Vector3(1.08, 1.26, 0));
  const busHudRef = useRef<HTMLSpanElement | null>(null);
  const tempHudRef = useRef<HTMLSpanElement | null>(null);
  const orbitLockedRef = useRef(false);
  const rimLightRef = useRef<THREE.PointLight | null>(null);
  const fillLightRef = useRef<THREE.PointLight | null>(null);
  const activeTheme = ROBOT_THEMES[themeId];

  const estopDivRef = useRef<HTMLDivElement | null>(null);
  const j2DivRef = useRef<HTMLDivElement | null>(null);
  const j3DivRef = useRef<HTMLDivElement | null>(null);
  const j3TextRef = useRef<HTMLSpanElement | null>(null);
  const obsDivRef = useRef<HTMLDivElement | null>(null);
  const obsTextRef = useRef<HTMLSpanElement | null>(null);

  const pinJ3DivRef = useRef<HTMLDivElement | null>(null);
  const pinJ3TextRef = useRef<HTMLSpanElement | null>(null);
  const pinTcpDivRef = useRef<HTMLDivElement | null>(null);
  const pinTcpTextRef = useRef<HTMLSpanElement | null>(null);
  const pinWorkDivRef = useRef<HTMLDivElement | null>(null);
  const pinWorkTextRef = useRef<HTMLSpanElement | null>(null);

  const badgeRefsRef = useRef<OverlayBadgeRefs>({
    estopDiv: estopDivRef,
    j2Div: j2DivRef,
    j3Div: j3DivRef,
    j3Text: j3TextRef,
    obsDiv: obsDivRef,
    obsText: obsTextRef,
    pinJ3Div: pinJ3DivRef,
    pinJ3Text: pinJ3TextRef,
    pinTcpDiv: pinTcpDivRef,
    pinTcpText: pinTcpTextRef,
    pinWorkDiv: pinWorkDivRef,
    pinWorkText: pinWorkTextRef,
  });

  // Shared yellow/black industrial hazard chevron texture
  const hazardTex = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#111827";
      ctx.fillRect(0, 0, 256, 64);
      ctx.fillStyle = "#F59E0B";
      for (let x = -64; x < 320; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 64);
        ctx.lineTo(x + 16, 64);
        ctx.lineTo(x + 48, 0);
        ctx.lineTo(x + 32, 0);
        ctx.closePath();
        ctx.fill();
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 1);
    return tex;
  }, []);

  const selectPreset = (nextPreset: CameraPreset) => {
    setFollowTcp(false);
    setCameraPreset(nextPreset);
    setPresetTrigger((n) => n + 1);
  };

  const handleTablePointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (!clickIkEnabled) return;
    e.stopPropagation();
    onCommandIkTarget(e.point.x, ARM_DIMENSIONS.worktableTopY + 0.08, e.point.z);
  };

  const handleTablePointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (!clickIkEnabled || e.buttons !== 1) return;
    e.stopPropagation();
    onCommandIkTarget(e.point.x, ARM_DIMENSIONS.worktableTopY + 0.08, e.point.z);
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#070B14]">
      <Canvas
        shadows="percentage"
        dpr={[1, 2]}
        camera={CANVAS_CAMERA_CONFIG}
        gl={CANVAS_GL_CONFIG}
      >
        <color attach="background" args={["#070B14"]} />
        <fogExp2 attach="fog" args={["#070B14", 0.068]} />

        {/* 3-Point Cinematic Lab Lighting Rig */}
        <ambientLight intensity={0.32} />
        {/* Warm Tungsten-Gold Key Light */}
        <directionalLight
          position={[3.8, 5.6, 3.2]}
          intensity={2.3}
          color="#ffe4c4"
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-near={0.5}
          shadow-camera-far={15}
          shadow-camera-left={-2.6}
          shadow-camera-right={2.6}
          shadow-camera-top={2.6}
          shadow-camera-bottom={-2.6}
          shadow-bias={-0.0004}
        />
        {/* Electric Cyan Rim Light */}
        <pointLight
          ref={rimLightRef}
          position={[-2.4, 2.7, -2.0]}
          intensity={2.2}
          color={activeTheme.rimLight}
        />
        {/* Accent Edge Fill */}
        <pointLight
          ref={fillLightRef}
          position={[1.9, 1.6, 2.4]}
          intensity={1.3}
          color={activeTheme.fillLight}
        />

        <StudioEnvironment />
        <LabArchitectureBackdrop />
        <CyberWorkCell
          liveRef={liveRef}
          hazardTex={hazardTex}
          onTablePointerDown={handleTablePointerDown}
          onTablePointerMove={handleTablePointerMove}
        />
        <ProceduralRobotArm
          liveRef={liveRef}
          tcpWorldRef={tcpWorldRef}
          wristCam={wristCam}
          wristTargetWorldRef={wristTargetWorldRef}
          busHudRef={busHudRef}
          tempHudRef={tempHudRef}
          orbitLockedRef={orbitLockedRef}
          badgeRefsRef={badgeRefsRef}
          calloutPinsEnabled={calloutPinsEnabled}
          hazardTex={hazardTex}
          rimLightRef={rimLightRef}
          fillLightRef={fillLightRef}
          onSetObstaclePos={onSetObstaclePos}
          onSetObstacleDragging={onSetObstacleDragging}
        />
        <CameraRig
          preset={cameraPreset}
          presetTrigger={presetTrigger}
          followTcp={followTcp}
          tcpWorldRef={tcpWorldRef}
          orbitLockedRef={orbitLockedRef}
          demoCameraRef={demoCameraRef}
          onCancelAutoDemo={onCancelAutoDemo}
        />
        <CinemaPostProcessing
          liveRef={liveRef}
          wristCam={wristCam}
          targetWorldRef={wristTargetWorldRef}
          wristHudRefs={wristHudRefsRef}
        />
      </Canvas>

      {/* Projected 3D-to-2D Spatial Callout Pins & Fault Badges */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {/* Toggleable Spatial Leader-Line Callout Pins */}
        <div
          ref={pinJ3DivRef}
          style={{ display: "none" }}
          className="absolute top-0 left-0 items-end"
        >
          <svg width="26" height="26" className="-mr-px shrink-0 overflow-visible">
            <circle cx="0" cy="26" r="3" fill="#00E5FF" />
            <polyline
              points="0,26 14,10 26,10"
              fill="none"
              stroke="#00E5FF"
              strokeWidth="1.2"
              strokeOpacity="0.85"
            />
          </svg>
          <div className="mb-3 rounded border border-cyan-500/45 bg-[#090D16]/85 px-1.5 py-0.5 font-mono text-[9px] font-medium whitespace-nowrap text-cyan-200 backdrop-blur-sm">
            <span ref={pinJ3TextRef}>J3 SERVO</span>
          </div>
        </div>

        <div
          ref={pinTcpDivRef}
          style={{ display: "none" }}
          className="absolute top-0 left-0 items-end"
        >
          <svg width="26" height="26" className="-mr-px shrink-0 overflow-visible">
            <circle cx="0" cy="26" r="3" fill="#FF5500" />
            <polyline
              points="0,26 14,10 26,10"
              fill="none"
              stroke="#FF5500"
              strokeWidth="1.2"
              strokeOpacity="0.85"
            />
          </svg>
          <div className="mb-3 rounded border border-orange-500/50 bg-[#090D16]/85 px-1.5 py-0.5 font-mono text-[9px] font-medium whitespace-nowrap text-orange-200 backdrop-blur-sm">
            <span ref={pinTcpTextRef}>TCP</span>
          </div>
        </div>

        <div
          ref={pinWorkDivRef}
          style={{ display: "none" }}
          className="absolute top-0 left-0 items-end"
        >
          <svg width="24" height="24" className="-mr-px shrink-0 overflow-visible">
            <circle cx="0" cy="24" r="3" fill="#10B981" />
            <polyline
              points="0,24 12,10 24,10"
              fill="none"
              stroke="#10B981"
              strokeWidth="1.2"
              strokeOpacity="0.85"
            />
          </svg>
          <div className="mb-2.5 rounded border border-emerald-500/45 bg-[#090D16]/85 px-1.5 py-0.5 font-mono text-[9px] font-medium whitespace-nowrap text-emerald-200 backdrop-blur-sm">
            <span ref={pinWorkTextRef}>AL6061 PUCK</span>
          </div>
        </div>

        {/* Fault Callouts */}
        <div
          ref={estopDivRef}
          style={{ display: "none" }}
          className="absolute top-0 left-0 items-center gap-1.5 whitespace-nowrap rounded border border-red-500/80 bg-red-950/90 px-2.5 py-1 font-mono text-[10px] font-bold tracking-wider text-red-200 shadow-lg backdrop-blur-sm"
        >
          <span className="h-2 w-2 animate-ping rounded-full bg-red-400" />
          E-STOP LATCHED
        </div>

        <div
          ref={j2DivRef}
          style={{ display: "none" }}
          className="absolute top-0 left-0 items-center gap-1.5 whitespace-nowrap rounded border border-red-500 bg-red-950/90 px-2.5 py-1 font-mono text-[10px] font-bold text-red-200 shadow-xl backdrop-blur-md"
        >
          <span className="h-2 w-2 animate-ping rounded-full bg-red-400" />
          [CRIT] TORQUE OVERLOAD • COLLISION
        </div>

        <div
          ref={j3DivRef}
          style={{ display: "none" }}
          className="absolute top-0 left-0 items-center gap-1.5 whitespace-nowrap rounded border border-amber-500/90 bg-red-950/90 px-2.5 py-1 font-mono text-[10px] font-bold text-amber-200 shadow-[0_0_20px_rgba(245,158,11,0.35)] backdrop-blur-md"
        >
          <span className="h-2 w-2 animate-pulse rounded-full bg-red-400" />
          <span ref={j3TextRef}>
            [WARN] J3 SERVO: 89.4°C — TORQUE DERATED
          </span>
        </div>

        <div
          ref={obsDivRef}
          style={{ display: "none" }}
          className="absolute top-0 left-0 items-center gap-1.5 whitespace-nowrap rounded border border-amber-500/80 bg-slate-950/90 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-200 shadow-lg backdrop-blur-md"
        >
          <span className="h-2 w-2 animate-ping rounded-full bg-amber-400" />
          <span ref={obsTextRef}>PARABOLIC REROUTE • 35%</span>
        </div>
      </div>

      {/* Top-Edge Auto Demo Progress Bar */}
      {demoUi.active && (
        <div className="pointer-events-none absolute top-0 right-0 left-0 z-20">
          <div className="h-[3px] w-full bg-[#090D16]/80">
            <div
              className="prismatic-bottom-line h-full transition-none"
              style={{
                width: `${(demoUi.elapsedSec / AUTO_DEMO_DURATION_SEC) * 100}%`,
              }}
            />
          </div>
          <div className="flex justify-center pt-1.5">
            <div className="rounded-full border border-cyan-400/40 bg-[#090D16]/85 px-3 py-0.5 font-mono text-[9.5px] font-semibold tracking-wider text-cyan-200 shadow-lg backdrop-blur-md">
              DEMO SEQUENCE •{" "}
              <span className="text-white">
                {demoUi.elapsedSec.toFixed(1)}s
              </span>{" "}
              / {AUTO_DEMO_DURATION_SEC.toFixed(1)}s
            </div>
          </div>
        </div>
      )}

      {/* Top-Left Viewport Overlay */}
      <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap items-center gap-2">
        <div className="rounded border border-[#1E293B] border-t-white/10 bg-[#111827]/85 px-2.5 py-1 backdrop-blur-md">
          <div className="flex items-center gap-2 font-mono text-[10px] tracking-wider text-slate-200">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                faults.eStop || lidarStatus === "CRITICAL"
                  ? "animate-ping bg-red-500"
                  : lidarStatus === "WARNING"
                  ? "animate-pulse bg-amber-400"
                  : laserActive
                  ? "animate-pulse bg-orange-400"
                  : "bg-cyan-400"
              }`}
            />
            <span>
              {faults.eStop
                ? "TOOL_PWR: LOCKED"
                : lidarStatus === "CRITICAL"
                ? "LIDAR BREACH: SAFETY HOLD"
                : lidarStatus === "WARNING"
                ? "PARABOLIC REROUTE: 35% VEL"
                : clickIkEnabled
                ? "CLICK-TABLE IK: ARMED"
                : laserActive
                ? "LASER_WELD: ACTIVE"
                : preset === "PICK_AND_PLACE"
                ? "GRIPPER_CYCLE: ACTIVE"
                : "TCP_TRACKING: ACTIVE"}
            </span>
          </div>
        </div>
        <div className="rounded border border-[#1E293B] border-t-white/10 bg-[#111827]/85 px-2.5 py-1 font-mono text-[10px] text-slate-400 backdrop-blur-md">
          BUS:{" "}
          <span ref={busHudRef} className="text-cyan-300">
            1.4A
          </span>{" "}
          • J3:{" "}
          <span ref={tempHudRef} className="text-emerald-400">
            42.1°C
          </span>
        </div>
      </div>

      {/* Top-Right [SHOWCASE MODES] Bar (hidden during Clean HUD or Auto Demo) */}
      {!cleanRecordingMode && !demoUi.active && (
        <div className="absolute top-3 right-3 flex flex-wrap items-center gap-1 rounded-md border border-[#1E293B] border-t-white/10 bg-[#111827]/88 p-1 shadow-lg backdrop-blur-md">
          <span className="px-1.5 font-mono text-[9px] font-semibold uppercase tracking-widest text-slate-400">
            SHOWCASE
          </span>

          <button
            type="button"
            onClick={() => setCalloutPinsEnabled((p) => !p)}
            className={`rounded border px-2 py-1 font-mono text-[10px] font-semibold transition ${
              calloutPinsEnabled
                ? "border-sky-400/60 bg-sky-500/20 text-sky-200"
                : "border-[#1E293B] bg-[#090D16]/70 text-slate-400 hover:text-slate-200"
            }`}
          >
            CALLOUT PINS
          </button>

          <button
            type="button"
            onClick={onToggleXray}
            className={`rounded border px-2 py-1 font-mono text-[10px] font-semibold transition ${
              xrayMode
                ? "border-cyan-400/70 bg-cyan-500/20 text-cyan-200 shadow-[0_0_12px_rgba(0,229,255,0.28)]"
                : "border-[#1E293B] bg-[#090D16]/70 text-slate-300 hover:border-cyan-500/40 hover:text-cyan-200"
            }`}
          >
            X-RAY / THERMAL
          </button>

          <button
            type="button"
            onClick={onToggleClickIk}
            className={`rounded border px-2 py-1 font-mono text-[10px] font-semibold transition ${
              clickIkEnabled
                ? "border-pink-400/70 bg-pink-500/20 text-pink-200 shadow-[0_0_12px_rgba(236,72,153,0.28)]"
                : "border-[#1E293B] bg-[#090D16]/70 text-slate-300 hover:border-pink-500/40 hover:text-pink-200"
            }`}
          >
            CLICK-TABLE IK
          </button>

          <button
            type="button"
            onClick={onToggleDualArm}
            className={`rounded border px-2 py-1 font-mono text-[10px] font-semibold transition ${
              dualArmSync
                ? "border-blue-400/80 bg-blue-500/25 text-blue-200 shadow-[0_0_12px_rgba(37,99,235,0.35)]"
                : "border-[#1E293B] bg-[#090D16]/70 text-slate-300 hover:border-blue-500/40 hover:text-blue-200"
            }`}
          >
            DUAL-ARM SYNC
          </button>

          <button
            type="button"
            onClick={onToggleReachEnvelope}
            className={`rounded border px-2 py-1 font-mono text-[10px] font-semibold transition ${
              reachEnvelopeEnabled
                ? "border-emerald-400/80 bg-emerald-500/20 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.3)]"
                : "border-[#1E293B] bg-[#090D16]/70 text-slate-300 hover:border-emerald-500/40 hover:text-emerald-200"
            }`}
          >
            REACH ENVELOPE
          </button>

          <button
            type="button"
            onClick={onToggleWristCam}
            className={`rounded border px-2 py-1 font-mono text-[10px] font-semibold transition ${
              wristCamOpen
                ? "border-violet-400/80 bg-violet-500/25 text-violet-200 shadow-[0_0_12px_rgba(139,92,246,0.35)]"
                : "border-[#1E293B] bg-[#090D16]/70 text-slate-300 hover:border-violet-500/40 hover:text-violet-200"
            }`}
          >
            WRIST CAM
          </button>

          <button
            type="button"
            onClick={onToggleObstacle}
            className={`rounded border px-2 py-1 font-mono text-[10px] font-semibold transition ${
              obstacleActive
                ? lidarStatus === "CRITICAL"
                  ? "border-red-500/80 bg-red-500/25 text-red-200 shadow-[0_0_12px_rgba(239,68,68,0.35)]"
                  : "border-amber-400/70 bg-amber-500/20 text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.3)]"
                : "border-[#1E293B] bg-[#090D16]/70 text-slate-300 hover:border-amber-500/40 hover:text-amber-200"
            }`}
          >
            {obstacleActive ? "CLEAR OBSTACLE" : "SPAWN OBSTACLE"}
          </button>
        </div>
      )}

      {!cleanRecordingMode && !demoUi.active && (clickIkEnabled || obstacleActive) && (
        <div className="pointer-events-none absolute top-14 right-3 rounded border border-[#1E293B] bg-[#111827]/85 px-2.5 py-1 font-mono text-[9.5px] text-slate-300 backdrop-blur-md">
          {clickIkEnabled && (
            <span className="text-pink-300">
              Click or drag on optical breadboard for live 6-DOF IK •{" "}
            </span>
          )}
          {obstacleActive && (
            <span className="text-amber-300">
              Drag Hazard Sphere: dashed red = blocked, emerald = parabolic clearance
            </span>
          )}
        </div>
      )}

      {/* Cinematic Lower-Third Caption Pill during Auto Demo */}
      {demoUi.active && (
        <div className="pointer-events-none absolute right-0 bottom-3 left-0 z-20 flex justify-center px-4">
          <div className="tactile-card flex items-center gap-3 rounded-full bg-[#090D16]/90 px-4 py-1.5 backdrop-blur-xl">
            <span className="h-2 w-2 animate-ping rounded-full bg-cyan-400" />
            <div className="flex flex-wrap items-baseline gap-2 font-mono">
              <span className="text-[11px] font-bold tracking-wider text-white">
                {demoUi.stageTitle}
              </span>
              <span className="text-[10px] font-medium text-cyan-300">
                {demoUi.stageMetric}
              </span>
            </div>
            <span className="hidden rounded border border-[#1E293B] bg-[#111827] px-1.5 py-0.5 font-mono text-[8.5px] text-slate-400 sm:inline-block">
              H: HUD • DRAG: OVERRIDE
            </span>
          </div>
        </div>
      )}

      {/* Bottom-Left Camera Presets + FOLLOW TCP (hidden in Clean HUD or Auto Demo) */}
      {!cleanRecordingMode && !demoUi.active && (
        <div className="absolute bottom-3 left-3 flex items-center gap-1 rounded border border-[#1E293B] border-t-white/10 bg-[#111827]/85 p-1 backdrop-blur-md">
          <span className="px-1.5 font-mono text-[9px] uppercase tracking-widest text-slate-500">
            CAM
          </span>
          {(["ISO", "SIDE", "FRONT", "TOP"] as CameraPreset[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => selectPreset(p)}
              className={`rounded px-2 py-0.5 font-mono text-[10px] transition ${
                !followTcp && cameraPreset === p
                  ? "border border-cyan-400/50 bg-cyan-500/20 text-cyan-200"
                  : "border border-transparent text-slate-400 hover:bg-slate-800/80 hover:text-slate-200"
              }`}
            >
              {p}
            </button>
          ))}
          <div className="mx-0.5 h-3.5 w-px bg-[#1E293B]" />
          <button
            type="button"
            onClick={() => setFollowTcp((f) => !f)}
            className={`flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[10px] transition ${
              followTcp
                ? "border border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                : "border border-transparent text-slate-400 hover:bg-slate-800/80 hover:text-slate-200"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                followTcp ? "animate-pulse bg-emerald-400" : "bg-slate-600"
              }`}
            />
            FOLLOW TCP
          </button>
        </div>
      )}

      {/* Live End-Effector AI Vision Wrist Camera PiP HUD Overlay */}
      {wristCamOpen && (
        <div
          style={{
            width: WRIST_CAM_W,
            height: WRIST_CAM_H,
            right: WRIST_CAM_RIGHT,
            bottom: WRIST_CAM_BOTTOM,
          }}
          className="tactile-card pointer-events-auto absolute z-20 overflow-hidden rounded-md border border-cyan-400/60 shadow-[0_0_24px_rgba(6,182,212,0.28)]"
        >
          {/* Optional Depth-Map Grid Tint Overlay */}
          {wristCamMode === "DEPTH" && (
            <div
              className="pointer-events-none absolute inset-0 opacity-35 mix-blend-screen"
              style={{
                backgroundImage:
                  "linear-gradient(to right, rgba(6,182,212,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(16,185,129,0.45) 1px, transparent 1px)",
                backgroundSize: "16px 16px",
              }}
            />
          )}

          {/* Simulated YOLO / OpenCV Target Tracking Bounding Box */}
          <div
            ref={yoloBoxRef}
            style={{ display: "none" }}
            className="pointer-events-none absolute top-0 left-0 border border-emerald-400/90 bg-emerald-500/10 shadow-[0_0_10px_rgba(16,185,129,0.45)]"
          >
            <div className="absolute -top-4 left-0 whitespace-nowrap rounded-t bg-emerald-500/90 px-1 py-0.5 font-mono text-[8px] font-bold text-slate-950">
              <span ref={yoloLabelRef}>AL6061_PUCK</span>{" "}
              <span ref={yoloConfRef}>99.4%</span>
            </div>
            <span className="absolute -top-0.5 -left-0.5 h-1.5 w-1.5 border-t-2 border-l-2 border-cyan-300" />
            <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 border-t-2 border-r-2 border-cyan-300" />
            <span className="absolute -bottom-0.5 -left-0.5 h-1.5 w-1.5 border-b-2 border-l-2 border-cyan-300" />
            <span className="absolute -right-0.5 -bottom-0.5 h-1.5 w-1.5 border-r-2 border-b-2 border-cyan-300" />
          </div>

          {/* Optical Center Reticle Crosshair */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="relative h-6 w-6 opacity-75">
              <span className="absolute top-1/2 left-0 h-px w-2 bg-cyan-300" />
              <span className="absolute top-1/2 right-0 h-px w-2 bg-cyan-300" />
              <span className="absolute top-0 left-1/2 h-2 w-px bg-cyan-300" />
              <span className="absolute bottom-0 left-1/2 h-2 w-px bg-cyan-300" />
            </div>
          </div>

          {/* Top PiP Header Bar */}
          <div className="absolute top-0 right-0 left-0 flex items-center justify-between border-b border-cyan-500/30 bg-[#070B14]/80 px-1.5 py-1 backdrop-blur-sm">
            <div className="flex items-center gap-1 font-mono text-[8.5px] font-bold tracking-wider text-cyan-200">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              <span>WRIST CAM {"//"} AI VISION</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onToggleWristCamMode}
                className={`rounded border px-1 py-0.5 font-mono text-[8px] font-bold transition ${
                  wristCamMode === "DEPTH"
                    ? "border-violet-400/70 bg-violet-500/30 text-violet-200"
                    : "border-cyan-500/40 bg-cyan-500/20 text-cyan-200"
                }`}
              >
                {wristCamMode}
              </button>
              <button
                type="button"
                onClick={onToggleWristCam}
                title="Close Wrist Cam"
                className="rounded border border-slate-700 bg-slate-900/90 px-1 py-0.5 font-mono text-[8px] text-slate-300 hover:border-red-400/60 hover:text-red-300"
              >
                ×
              </button>
            </div>
          </div>

          {/* Bottom Inference Telemetry Strip */}
          <div className="pointer-events-none absolute right-0 bottom-0 left-0 flex items-center justify-between border-t border-cyan-500/30 bg-[#070B14]/85 px-1.5 py-0.5 font-mono text-[8px] text-slate-300 backdrop-blur-sm">
            <span>
              DIST:{" "}
              <span ref={yoloDistRef} className="font-bold text-cyan-300">
                142mm
              </span>
            </span>
            <span className="rounded bg-emerald-500/20 px-1 font-bold text-emerald-300">
              60 FPS
            </span>
          </div>
        </div>
      )}

      {/* Bottom-Right Gizmo Legend (hidden in Clean HUD or Auto Demo) */}
      {!cleanRecordingMode && !demoUi.active && (
        <div className="pointer-events-none absolute bottom-3 right-3 rounded border border-[#1E293B] border-t-white/10 bg-[#111827]/80 px-2.5 py-1 font-mono text-[10px] text-slate-400 backdrop-blur-md">
          TCP AXES: <span className="text-red-400">X</span>{" "}
          <span className="text-emerald-400">Y</span>{" "}
          <span className="text-cyan-400">Z</span> • DRAG ORBIT / SCROLL ZOOM
        </div>
      )}
    </div>
  );
}
