import * as THREE from "three";

export type JointAngles = [number, number, number, number, number, number];

export type OperatingMode =
  | "AUTO_TRAJECTORY"
  | "MANUAL_FK"
  | "IK_TARGET"
  | "SERIAL_BRIDGE";

export type TrajectoryPreset =
  | "PICK_AND_PLACE"
  | "LASER_WELD"
  | "CALIBRATION_HOME";

export type BridgeProtocol = "WEBSERIAL" | "WEBSOCKET";

export type BridgeConnectionState =
  | "DISCONNECTED"
  | "CONNECTING"
  | "CONNECTED"
  | "UNSUPPORTED"
  | "ERROR";

export type SystemHealth = "NOMINAL" | "WARNING" | "CRITICAL";

export type WorkpiecePhase = "AT_A" | "CARRIED" | "CARRIED_COMPANION" | "AT_B";

export type LidarZoneStatus = "CLEAR" | "WARNING" | "CRITICAL";

export type WristCamMode = "RGB" | "DEPTH";

export type RobotThemeId =
  | "KUKA_ORANGE"
  | "CYBER_NEON"
  | "QUANTUM_VIOLET"
  | "EMERALD_MATRIX";

export interface RobotThemeConfig {
  id: RobotThemeId;
  label: string;
  dotColor: string;
  primaryArmor: string;
  accentArmor: string;
  rimLight: string;
  fillLight: string;
  uiAccent: string;
  uiSecondary: string;
}

export const ROBOT_THEMES: Record<RobotThemeId, RobotThemeConfig> = {
  KUKA_ORANGE: {
    id: "KUKA_ORANGE",
    label: "KUKA ORANGE",
    dotColor: "#FF5500",
    primaryArmor: "#FF5500",
    accentArmor: "#00E5FF",
    rimLight: "#00E5FF",
    fillLight: "#FF5500",
    uiAccent: "#FF5500",
    uiSecondary: "#06B6D4",
  },
  CYBER_NEON: {
    id: "CYBER_NEON",
    label: "CYBER NEON",
    dotColor: "#00E5FF",
    primaryArmor: "#06B6D4",
    accentArmor: "#EC4899",
    rimLight: "#EC4899",
    fillLight: "#00E5FF",
    uiAccent: "#00E5FF",
    uiSecondary: "#EC4899",
  },
  QUANTUM_VIOLET: {
    id: "QUANTUM_VIOLET",
    label: "QUANTUM VIOLET",
    dotColor: "#A855F7",
    primaryArmor: "#7C3AED",
    accentArmor: "#F59E0B",
    rimLight: "#C084FC",
    fillLight: "#F59E0B",
    uiAccent: "#A855F7",
    uiSecondary: "#F59E0B",
  },
  EMERALD_MATRIX: {
    id: "EMERALD_MATRIX",
    label: "EMERALD MATRIX",
    dotColor: "#10B981",
    primaryArmor: "#059669",
    accentArmor: "#38BDF8",
    rimLight: "#34D399",
    fillLight: "#38BDF8",
    uiAccent: "#10B981",
    uiSecondary: "#38BDF8",
  },
};

export const PER_AXIS_COLORS = [
  { hex: "#06B6D4", text: "text-cyan-300", bar: "bg-cyan-400" },
  { hex: "#38BDF8", text: "text-sky-300", bar: "bg-sky-400" },
  { hex: "#10B981", text: "text-emerald-300", bar: "bg-emerald-400" },
  { hex: "#8B5CF6", text: "text-violet-300", bar: "bg-violet-400" },
  { hex: "#EC4899", text: "text-pink-300", bar: "bg-pink-400" },
  { hex: "#F97316", text: "text-orange-300", bar: "bg-orange-400" },
] as const;

export type RtosStateCode =
  | "NOMINAL"
  | "REROUTE_35"
  | "THERMAL_DERATE"
  | "PKT_LATENCY"
  | "TORQUE_OVERLOAD"
  | "LIDAR_HOLD"
  | "ESTOP";

export interface FaultFlags {
  thermalSpikeJ3: boolean;
  packetDrop: boolean;
  torqueOverload: boolean;
  eStop: boolean;
}

export interface TcpPose {
  x: number; // mm
  y: number; // mm
  z: number; // mm
  roll: number; // deg
  pitch: number; // deg
  yaw: number; // deg
}

export interface TelemetryFrame {
  ts: number; // strictly monotonic RTOS tick ms
  state: RtosStateCode;
  j: JointAngles; // deg
  curr: number; // Amps
  temp: number; // Celsius (peak / J3 core)
  jitter: number; // ms
  err: number; // bitmask
  msg?: string;
}

export interface HilReportRow {
  ts: number;
  state: RtosStateCode;
  j: JointAngles;
  tcp: TcpPose;
  curr: number;
  temp: number;
  jitter: number;
  err: number;
}

export interface BlackboxFrame {
  ts: number;
  state: RtosStateCode;
  actualJoints: JointAngles;
  targetJoints: JointAngles;
  companionJoints: JointAngles;
  companionGripperClosed: boolean;
  tcp: TcpPose;
  current: number;
  temp: number;
  jitter: number;
  powerWatts: number;
  efficiencyPct: number;
  errMask: number;
  health: SystemHealth;
  faults: FaultFlags;
  gripperClosed: boolean;
  workpiecePhase: WorkpiecePhase;
  laserActive: boolean;
  obstacleActive: boolean;
  obstaclePos: [number, number, number];
  lidarStatus: LidarZoneStatus;
  lidarDistance: number;
  rerouteLiftM: number;
  totalVelNorm: number;
}

export type PlaybackMode = "LIVE" | "PAUSED" | "REPLAY";

export interface BlackboxMeta {
  count: number;
  cursor: number;
  elapsedSec: number;
  durationSec: number;
  faultMarkers: { pct: number; level: "WARN" | "CRIT" }[];
}

export interface SerialLogEntry {
  id: number;
  frame: TelemetryFrame;
  raw: string;
  level: "INFO" | "WARN" | "ERROR";
}

export interface TelemetryHistoryPoint {
  ts: number;
  current: number;
  temp: number;
  jitter: number;
}

export interface JointConfig {
  id: string;
  name: string;
  shortLabel: string;
  axis: "X" | "Y" | "Z";
  min: number;
  max: number;
  home: number;
  maxVelocity: number; // deg/s
}

export const JOINT_CONFIGS: readonly JointConfig[] = [
  {
    id: "J1",
    name: "J1 Base",
    shortLabel: "WAIST Y",
    axis: "Y",
    min: -180,
    max: 180,
    home: 0,
    maxVelocity: 115,
  },
  {
    id: "J2",
    name: "J2 Shoulder",
    shortLabel: "SHLDR Z",
    axis: "Z",
    min: -180,
    max: 180,
    home: -18,
    maxVelocity: 95,
  },
  {
    id: "J3",
    name: "J3 Elbow",
    shortLabel: "ELBOW Z",
    axis: "Z",
    min: -180,
    max: 180,
    home: -22,
    maxVelocity: 110,
  },
  {
    id: "J4",
    name: "J4 Wrist Roll",
    shortLabel: "ROLL X",
    axis: "X",
    min: -180,
    max: 180,
    home: 0,
    maxVelocity: 165,
  },
  {
    id: "J5",
    name: "J5 Wrist Pitch",
    shortLabel: "PITCH Z",
    axis: "Z",
    min: -180,
    max: 180,
    home: -50,
    maxVelocity: 150,
  },
  {
    id: "J6",
    name: "J6 Wrist Flange",
    shortLabel: "FLANGE X",
    axis: "X",
    min: -180,
    max: 180,
    home: 0,
    maxVelocity: 210,
  },
] as const;

export const HOME_JOINTS: JointAngles = [0, -18, -22, 0, -50, 0];

export const ARM_DIMENSIONS = {
  baseHeight: 0.36,
  j1ToJ2: [0.1, 0.36, 0] as const,
  j2ToJ3: [0, 0.84, 0] as const,
  j3ToJ4: [0.76, 0.08, 0] as const,
  j4ToJ5: [0.22, 0, 0] as const,
  j5ToJ6: [0.15, 0, 0] as const,
  j6ToTcp: [0.23, 0, 0] as const,
  worktableTopY: 0.18,
  stationAPos: [0.95, 0.18, -0.505] as const,
  stationBPos: [0.95, 0.18, 0.505] as const,
  companionBasePos: [2.04, 0, 0] as const,
  lidarWarnRadius: 1.55,
  lidarCritRadius: 1.05,
} as const;

export const ERR_THERMAL_DERATE = 1;
export const ERR_PACKET_DROP = 2;
export const ERR_TORQUE_OVERLOAD = 4;
export const ERR_ESTOP = 8;
export const ERR_LIDAR_HOLD = 16;

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

const _m = new THREE.Matrix4();
const _t = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, "XYZ");

export function computeTcpPose(joints: JointAngles): TcpPose {
  const [j1, j2, j3, j4, j5, j6] = joints;

  _m.identity();
  _t.makeTranslation(0, ARM_DIMENSIONS.baseHeight, 0);
  _m.multiply(_t);
  _t.makeRotationY(j1 * DEG2RAD);
  _m.multiply(_t);

  _t.makeTranslation(...ARM_DIMENSIONS.j1ToJ2);
  _m.multiply(_t);
  _t.makeRotationZ(j2 * DEG2RAD);
  _m.multiply(_t);

  _t.makeTranslation(...ARM_DIMENSIONS.j2ToJ3);
  _m.multiply(_t);
  _t.makeRotationZ(j3 * DEG2RAD);
  _m.multiply(_t);

  _t.makeTranslation(...ARM_DIMENSIONS.j3ToJ4);
  _m.multiply(_t);
  _t.makeRotationX(j4 * DEG2RAD);
  _m.multiply(_t);

  _t.makeTranslation(...ARM_DIMENSIONS.j4ToJ5);
  _m.multiply(_t);
  _t.makeRotationZ(j5 * DEG2RAD);
  _m.multiply(_t);

  _t.makeTranslation(...ARM_DIMENSIONS.j5ToJ6);
  _m.multiply(_t);
  _t.makeRotationX(j6 * DEG2RAD);
  _m.multiply(_t);

  _t.makeTranslation(...ARM_DIMENSIONS.j6ToTcp);
  _m.multiply(_t);

  _m.decompose(_pos, _quat, _scale);
  _euler.setFromQuaternion(_quat, "XYZ");

  return {
    x: Number((_pos.x * 1000).toFixed(1)),
    y: Number((_pos.y * 1000).toFixed(1)),
    z: Number((_pos.z * 1000).toFixed(1)),
    roll: Number((_euler.x * RAD2DEG).toFixed(1)),
    pitch: Number((_euler.z * RAD2DEG).toFixed(1)),
    yaw: Number((_euler.y * RAD2DEG).toFixed(1)),
  };
}

export function solveInverseKinematics(
  targetX: number,
  targetY: number,
  targetZ: number
): JointAngles {
  const safeX =
    Math.abs(targetX) < 0.05 && Math.abs(targetZ) < 0.05 ? 0.5 : targetX;
  const j1Rad = Math.atan2(-targetZ, safeX);

  const rTotal = Math.hypot(safeX, targetZ);
  const d1 = ARM_DIMENSIONS.j1ToJ2[0];
  const shoulderY = ARM_DIMENSIONS.baseHeight + ARM_DIMENSIONS.j1ToJ2[1];
  const toolLen = ARM_DIMENSIONS.j5ToJ6[0] + ARM_DIMENSIONS.j6ToTcp[0];

  const rRaw = rTotal - d1;
  const uRaw = targetY + toolLen - shoulderY;

  const lUpper = ARM_DIMENSIONS.j2ToJ3[1];
  const foreX = ARM_DIMENSIONS.j3ToJ4[0] + ARM_DIMENSIONS.j4ToJ5[0];
  const foreY = ARM_DIMENSIONS.j3ToJ4[1];
  const lFore = Math.hypot(foreX, foreY);
  const phi = Math.atan2(foreY, foreX);

  const maxReach = lUpper + lFore - 0.05;
  const minReach = 0.32;
  let dist = Math.hypot(rRaw, uRaw);
  let r = rRaw;
  let u = uRaw;

  if (dist > maxReach && dist > 1e-5) {
    const s = maxReach / dist;
    r *= s;
    u *= s;
    dist = maxReach;
  } else if (dist < minReach) {
    const s = dist > 1e-5 ? minReach / dist : 1;
    r = dist > 1e-5 ? r * s : minReach;
    u = dist > 1e-5 ? u * s : 0;
    dist = minReach;
  }

  const alpha = Math.atan2(u, r);
  const cosBeta = Math.max(
    -1,
    Math.min(
      1,
      (lUpper * lUpper + dist * dist - lFore * lFore) / (2 * lUpper * dist)
    )
  );
  const beta = Math.acos(cosBeta);
  const thetaUpper = alpha + beta;

  const cosGamma = Math.max(
    -1,
    Math.min(
      1,
      (lUpper * lUpper + lFore * lFore - dist * dist) / (2 * lUpper * lFore)
    )
  );
  const gamma = Math.acos(cosGamma);

  const thetaForeCenter = thetaUpper + gamma - Math.PI;
  const thetaFore = thetaForeCenter - phi;

  const j1 = Math.max(-180, Math.min(180, j1Rad * RAD2DEG));
  const j2 = Math.max(-180, Math.min(180, thetaUpper * RAD2DEG - 90));
  const j3 = Math.max(-180, Math.min(180, thetaFore * RAD2DEG - j2));
  const j4 = 0;
  const j5 = Math.max(-180, Math.min(180, -90 - (j2 + j3)));
  const j6 = 0;

  return [j1, j2, j3, j4, j5, j6];
}
