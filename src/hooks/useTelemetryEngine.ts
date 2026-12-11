"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ARM_DIMENSIONS,
  BlackboxFrame,
  BlackboxMeta,
  BridgeConnectionState,
  BridgeProtocol,
  computeTcpPose,
  ERR_ESTOP,
  ERR_LIDAR_HOLD,
  ERR_PACKET_DROP,
  ERR_THERMAL_DERATE,
  ERR_TORQUE_OVERLOAD,
  FaultFlags,
  HilReportRow,
  HOME_JOINTS,
  JOINT_CONFIGS,
  JointAngles,
  LidarZoneStatus,
  OperatingMode,
  PlaybackMode,
  RobotThemeId,
  RtosStateCode,
  SerialLogEntry,
  solveInverseKinematics,
  SystemHealth,
  TcpPose,
  TelemetryFrame,
  TelemetryHistoryPoint,
  TrajectoryPreset,
  WorkpiecePhase,
  WristCamMode,
} from "@/types/telemetry";

interface SerialPortLike {
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
}

interface NavigatorWithSerial extends Navigator {
  serial?: {
    requestPort: () => Promise<SerialPortLike>;
  };
}

export type FirmwareFocusBlock =
  | "IK_PLANNER"
  | "FOC_LOOP"
  | "THERMAL_SUPERVISOR";

export interface LiveTelemetryState {
  ts: number;
  state: RtosStateCode;
  actualJoints: JointAngles;
  targetJoints: JointAngles;
  nominalJoints: JointAngles;
  companionJoints: JointAngles;
  companionTargetJoints: JointAngles;
  companionGripperClosed: boolean;
  velocities: JointAngles;
  tcp: TcpPose;
  nominalTcp: TcpPose;
  current: number;
  temp: number;
  jitter: number;
  powerWatts: number;
  efficiencyPct: number;
  errMask: number;
  faults: FaultFlags;
  mode: OperatingMode;
  preset: TrajectoryPreset;
  health: SystemHealth;
  laserActive: boolean;
  gripperClosed: boolean;
  workpiecePhase: WorkpiecePhase;
  speedMultiplier: number;
  payloadMassKg: number;
  xrayMode: boolean;
  clickIkEnabled: boolean;
  ikTarget: [number, number, number];
  obstacleActive: boolean;
  obstacleDragging: boolean;
  obstaclePos: [number, number, number];
  obstacle2Active: boolean;
  obstacle2Pos: [number, number, number];
  lidarStatus: LidarZoneStatus;
  lidarDistance: number;
  rerouteLiftM: number;
  totalVelNorm: number;
  dualArmSync: boolean;
  reachEnvelopeEnabled: boolean;
  wristCamOpen: boolean;
  wristCamMode: WristCamMode;
  thermalRunawayArmed: boolean;
  themeId: RobotThemeId;
  playbackMode: PlaybackMode;
}

const HISTORY_CAPACITY = 180;
const MAX_SERIAL_LOGS = 80;
const MAX_HIL_REPORT_ROWS = 1200;
const BLACKBOX_CAPACITY = 900; // 30s at 30Hz

interface Waypoint {
  joints: JointAngles;
  duration: number;
  gripperClosed: boolean;
  workpiecePhase: WorkpiecePhase;
}

const PICK_PLACE_WAYPOINTS: Waypoint[] = [
  { joints: [28, -18, -22, 0, -50, 0], duration: 0.75, gripperClosed: false, workpiecePhase: "AT_A" },
  { joints: [28, -31.5, -30, 0, -28.5, 0], duration: 0.65, gripperClosed: false, workpiecePhase: "AT_A" },
  { joints: [28, -31.5, -30, 0, -28.5, 0], duration: 0.35, gripperClosed: true, workpiecePhase: "CARRIED" },
  { joints: [28, -14, -22, 0, -54, 0], duration: 0.65, gripperClosed: true, workpiecePhase: "CARRIED" },
  { joints: [-28, -14, -22, 0, -54, 0], duration: 1.0, gripperClosed: true, workpiecePhase: "CARRIED" },
  { joints: [-28, -31.5, -30, 0, -28.5, 0], duration: 0.65, gripperClosed: true, workpiecePhase: "CARRIED" },
  { joints: [-28, -31.5, -30, 0, -28.5, 0], duration: 0.35, gripperClosed: false, workpiecePhase: "AT_B" },
  { joints: [-28, -18, -22, 0, -50, 0], duration: 0.65, gripperClosed: false, workpiecePhase: "AT_B" },
  { joints: [-28, -31.5, -30, 0, -28.5, 0], duration: 0.65, gripperClosed: false, workpiecePhase: "AT_B" },
  { joints: [-28, -31.5, -30, 0, -28.5, 0], duration: 0.35, gripperClosed: true, workpiecePhase: "CARRIED" },
  { joints: [-28, -14, -22, 0, -54, 0], duration: 0.65, gripperClosed: true, workpiecePhase: "CARRIED" },
  { joints: [28, -14, -22, 0, -54, 0], duration: 1.0, gripperClosed: true, workpiecePhase: "CARRIED" },
  { joints: [28, -31.5, -30, 0, -28.5, 0], duration: 0.65, gripperClosed: true, workpiecePhase: "CARRIED" },
  { joints: [28, -31.5, -30, 0, -28.5, 0], duration: 0.35, gripperClosed: false, workpiecePhase: "AT_A" },
];

const PICK_PLACE_TOTAL_DURATION = PICK_PLACE_WAYPOINTS.reduce(
  (acc, wp) => acc + wp.duration,
  0
);

// Dual-Arm Cooperative Handover Waypoints (world coordinates)
interface DualWaypoint {
  duration: number;
  pPos: [number, number, number];
  cPos: [number, number, number];
  pGrip: boolean;
  cGrip: boolean;
  phase: WorkpiecePhase;
}

const DUAL_HANDOVER_WAYPOINTS: DualWaypoint[] = [
  // Primary picks at Station A, Companion hovers ready
  { duration: 0.7, pPos: [0.95, 0.38, -0.505], cPos: [1.14, 0.58, 0.16], pGrip: false, cGrip: false, phase: "AT_A" },
  { duration: 0.55, pPos: [0.95, 0.233, -0.505], cPos: [1.12, 0.55, 0.12], pGrip: false, cGrip: false, phase: "AT_A" },
  { duration: 0.35, pPos: [0.95, 0.233, -0.505], cPos: [1.10, 0.54, 0.08], pGrip: true, cGrip: false, phase: "CARRIED" },
  // Primary brings cube to mid-air handover zone; Companion approaches
  { duration: 0.85, pPos: [0.97, 0.54, 0.0], cPos: [1.07, 0.54, 0.0], pGrip: true, cGrip: false, phase: "CARRIED" },
  // Mid-air handover: Companion clamps, Primary releases
  { duration: 0.4, pPos: [0.97, 0.54, 0.0], cPos: [1.05, 0.54, 0.0], pGrip: false, cGrip: true, phase: "CARRIED_COMPANION" },
  // Primary withdraws, Companion delivers to Station B
  { duration: 0.9, pPos: [0.85, 0.58, -0.25], cPos: [0.95, 0.38, 0.505], pGrip: false, cGrip: true, phase: "CARRIED_COMPANION" },
  { duration: 0.55, pPos: [0.85, 0.58, -0.25], cPos: [0.95, 0.233, 0.505], pGrip: false, cGrip: true, phase: "CARRIED_COMPANION" },
  { duration: 0.35, pPos: [0.85, 0.58, -0.25], cPos: [0.95, 0.233, 0.505], pGrip: false, cGrip: false, phase: "AT_B" },
  // Companion lifts & picks from Station B -> hands back to Primary
  { duration: 0.55, pPos: [0.90, 0.56, -0.1], cPos: [0.95, 0.233, 0.505], pGrip: false, cGrip: false, phase: "AT_B" },
  { duration: 0.35, pPos: [0.92, 0.54, -0.05], cPos: [0.95, 0.233, 0.505], pGrip: false, cGrip: true, phase: "CARRIED_COMPANION" },
  { duration: 0.85, pPos: [0.97, 0.54, 0.0], cPos: [1.05, 0.54, 0.0], pGrip: false, cGrip: true, phase: "CARRIED_COMPANION" },
  { duration: 0.4, pPos: [0.97, 0.54, 0.0], cPos: [1.07, 0.54, 0.0], pGrip: true, cGrip: false, phase: "CARRIED" },
  { duration: 0.8, pPos: [0.95, 0.233, -0.505], cPos: [1.14, 0.58, 0.16], pGrip: true, cGrip: false, phase: "CARRIED" },
  { duration: 0.35, pPos: [0.95, 0.233, -0.505], cPos: [1.14, 0.58, 0.16], pGrip: false, cGrip: false, phase: "AT_A" },
];

const DUAL_TOTAL_DURATION = DUAL_HANDOVER_WAYPOINTS.reduce(
  (acc, wp) => acc + wp.duration,
  0
);

function smoothStep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

function solveCompanionWorldIk(wx: number, wy: number, wz: number): JointAngles {
  // Companion base is at [2.04, 0, 0] rotated 180 deg around Y
  const localX = ARM_DIMENSIONS.companionBasePos[0] - wx;
  const localZ = -wz;
  return solveInverseKinematics(localX, wy, localZ);
}

function evaluateTrajectory(
  preset: TrajectoryPreset,
  timeSec: number,
  dualArmSync: boolean
): {
  joints: JointAngles;
  companionJoints: JointAngles;
  laserActive: boolean;
  gripperClosed: boolean;
  companionGripperClosed: boolean;
  workpiecePhase: WorkpiecePhase;
} {
  if (preset === "CALIBRATION_HOME") {
    return {
      joints: [...HOME_JOINTS] as JointAngles,
      companionJoints: [...HOME_JOINTS] as JointAngles,
      laserActive: false,
      gripperClosed: false,
      companionGripperClosed: false,
      workpiecePhase: "AT_A",
    };
  }

  if (preset === "LASER_WELD") {
    const w = 1.15;
    const j1 = 20 * Math.sin(w * timeSec);
    const j2 = -24 + 4.2 * Math.cos(2 * w * timeSec);
    const j3 = -26 - 5.2 * Math.cos(2 * w * timeSec);
    const j4 = 4 * Math.sin(w * timeSec);
    const j5 = -90 - (j2 + j3);
    const j6 = 35 * Math.sin(0.5 * w * timeSec);
    const compJ: JointAngles = dualArmSync
      ? [-18 * Math.sin(w * timeSec), -16, -24, 0, -50, 0]
      : [...HOME_JOINTS] as JointAngles;
    return {
      joints: [j1, j2, j3, j4, j5, j6],
      companionJoints: compJ,
      laserActive: true,
      gripperClosed: false,
      companionGripperClosed: false,
      workpiecePhase: "AT_A",
    };
  }

  if (dualArmSync) {
    const cycleT = timeSec % DUAL_TOTAL_DURATION;
    let elapsed = 0;
    for (let i = 0; i < DUAL_HANDOVER_WAYPOINTS.length; i++) {
      const curr = DUAL_HANDOVER_WAYPOINTS[i];
      const next =
        DUAL_HANDOVER_WAYPOINTS[(i + 1) % DUAL_HANDOVER_WAYPOINTS.length];
      if (cycleT <= elapsed + curr.duration) {
        const localT = smoothStep((cycleT - elapsed) / curr.duration);
        const px = curr.pPos[0] + (next.pPos[0] - curr.pPos[0]) * localT;
        const py = curr.pPos[1] + (next.pPos[1] - curr.pPos[1]) * localT;
        const pz = curr.pPos[2] + (next.pPos[2] - curr.pPos[2]) * localT;
        const cx = curr.cPos[0] + (next.cPos[0] - curr.cPos[0]) * localT;
        const cy = curr.cPos[1] + (next.cPos[1] - curr.cPos[1]) * localT;
        const cz = curr.cPos[2] + (next.cPos[2] - curr.cPos[2]) * localT;
        return {
          joints: solveInverseKinematics(px, py, pz),
          companionJoints: solveCompanionWorldIk(cx, cy, cz),
          laserActive: false,
          gripperClosed: curr.pGrip,
          companionGripperClosed: curr.cGrip,
          workpiecePhase: curr.phase,
        };
      }
      elapsed += curr.duration;
    }
  }

  const cycleT = timeSec % PICK_PLACE_TOTAL_DURATION;
  let elapsed = 0;
  for (let i = 0; i < PICK_PLACE_WAYPOINTS.length; i++) {
    const curr = PICK_PLACE_WAYPOINTS[i];
    const next = PICK_PLACE_WAYPOINTS[(i + 1) % PICK_PLACE_WAYPOINTS.length];
    if (cycleT <= elapsed + curr.duration) {
      const localT = smoothStep((cycleT - elapsed) / curr.duration);
      const interpolated = curr.joints.map(
        (start, idx) => start + (next.joints[idx] - start) * localT
      ) as JointAngles;
      return {
        joints: interpolated,
        companionJoints: [...HOME_JOINTS] as JointAngles,
        laserActive: false,
        gripperClosed: curr.gripperClosed,
        companionGripperClosed: false,
        workpiecePhase: curr.workpiecePhase,
      };
    }
    elapsed += curr.duration;
  }

  return {
    joints: [...HOME_JOINTS] as JointAngles,
    companionJoints: [...HOME_JOINTS] as JointAngles,
    laserActive: false,
    gripperClosed: false,
    companionGripperClosed: false,
    workpiecePhase: "AT_A",
  };
}

function computeErrMask(
  faults: FaultFlags,
  temp: number,
  lidarStatus: LidarZoneStatus
): number {
  let err = 0;
  if (faults.thermalSpikeJ3 || temp >= 85) err |= ERR_THERMAL_DERATE;
  if (faults.packetDrop) err |= ERR_PACKET_DROP;
  if (faults.torqueOverload) err |= ERR_TORQUE_OVERLOAD;
  if (faults.eStop) err |= ERR_ESTOP;
  if (lidarStatus === "CRITICAL") err |= ERR_LIDAR_HOLD;
  return err;
}

function computeRtosState(
  faults: FaultFlags,
  temp: number,
  lidarStatus: LidarZoneStatus
): RtosStateCode {
  if (faults.eStop) return "ESTOP";
  if (lidarStatus === "CRITICAL") return "LIDAR_HOLD";
  if (faults.torqueOverload) return "TORQUE_OVERLOAD";
  if (faults.thermalSpikeJ3 || temp >= 85) return "THERMAL_DERATE";
  if (lidarStatus === "WARNING") return "REROUTE_35";
  if (faults.packetDrop) return "PKT_LATENCY";
  return "NOMINAL";
}

function computeHealth(
  faults: FaultFlags,
  temp: number,
  lidarStatus: LidarZoneStatus
): SystemHealth {
  if (
    faults.eStop ||
    faults.torqueOverload ||
    temp >= 88 ||
    lidarStatus === "CRITICAL"
  ) {
    return "CRITICAL";
  }
  if (
    faults.thermalSpikeJ3 ||
    faults.packetDrop ||
    temp >= 72 ||
    lidarStatus === "WARNING"
  ) {
    return "WARNING";
  }
  return "NOMINAL";
}

function compactFrame(frame: TelemetryFrame): TelemetryFrame {
  const out: TelemetryFrame = {
    ts: frame.ts,
    state: frame.state,
    j: frame.j.map((v) => Number(v.toFixed(1))) as JointAngles,
    curr: Number(frame.curr.toFixed(2)),
    temp: Number(frame.temp.toFixed(1)),
    jitter: Number(frame.jitter.toFixed(2)),
    err: frame.err,
  };
  if (frame.msg) {
    out.msg = frame.msg;
  }
  return out;
}

export function useTelemetryEngine() {
  const [mode, setModeState] = useState<OperatingMode>("AUTO_TRAJECTORY");
  const [preset, setPresetState] = useState<TrajectoryPreset>("PICK_AND_PLACE");
  const [speedMultiplier, setSpeedMultiplierState] = useState<number>(1.15);
  const [payloadMassKg, setPayloadMassKgState] = useState<number>(1.5);
  const [xrayMode, setXrayModeState] = useState<boolean>(false);
  const [clickIkEnabled, setClickIkEnabledState] = useState<boolean>(false);
  const [obstacleActive, setObstacleActiveState] = useState<boolean>(false);
  const [lidarStatus, setLidarStatus] = useState<LidarZoneStatus>("CLEAR");
  const [firmwareFocus, setFirmwareFocus] =
    useState<FirmwareFocusBlock>("IK_PLANNER");
  const [dualArmSync, setDualArmSyncState] = useState<boolean>(false);
  const [reachEnvelopeEnabled, setReachEnvelopeState] = useState<boolean>(false);
  const [wristCamOpen, setWristCamOpenState] = useState<boolean>(false);
  const [wristCamMode, setWristCamModeState] = useState<WristCamMode>("RGB");
  const [themeId, setThemeIdState] = useState<RobotThemeId>("KUKA_ORANGE");
  const [playbackMode, setPlaybackModeState] = useState<PlaybackMode>("LIVE");
  const [blackboxMeta, setBlackboxMeta] = useState<BlackboxMeta>({
    count: 0,
    cursor: 0,
    elapsedSec: 0,
    durationSec: 0,
    faultMarkers: [],
  });

  const [faults, setFaults] = useState<FaultFlags>({
    thermalSpikeJ3: false,
    packetDrop: false,
    torqueOverload: false,
    eStop: false,
  });

  const [uiSnapshot, setUiSnapshot] = useState<{
    ts: number;
    state: RtosStateCode;
    actualJoints: JointAngles;
    targetJoints: JointAngles;
    tcp: TcpPose;
    current: number;
    temp: number;
    jitter: number;
    powerWatts: number;
    efficiencyPct: number;
    errMask: number;
    health: SystemHealth;
    hz: number;
    gripperClosed: boolean;
    lidarDistance: number;
    rerouteLiftM: number;
  }>(() => ({
    ts: 0,
    state: "NOMINAL",
    actualJoints: [...HOME_JOINTS] as JointAngles,
    targetJoints: [...HOME_JOINTS] as JointAngles,
    tcp: computeTcpPose(HOME_JOINTS),
    current: 1.4,
    temp: 42.1,
    jitter: 0.21,
    powerWatts: 67.2,
    efficiencyPct: 94.2,
    errMask: 0,
    health: "NOMINAL",
    hz: 60,
    gripperClosed: false,
    lidarDistance: 3.0,
    rerouteLiftM: 0,
  }));

  const [serialLogs, setSerialLogs] = useState<SerialLogEntry[]>([]);
  const [consolePaused, setConsolePaused] = useState(false);

  const [bridgeProtocol, setBridgeProtocol] =
    useState<BridgeProtocol>("WEBSERIAL");
  const [bridgeState, setBridgeState] =
    useState<BridgeConnectionState>("DISCONNECTED");
  const [baudRate, setBaudRate] = useState<number>(115200);
  const [wsUrl, setWsUrl] = useState<string>("ws://localhost:8765");
  const [bridgeNote, setBridgeNote] = useState<string>(
    "Ready for STM32/ESP32 newline-delimited JSON stream."
  );

  const liveRef = useRef<LiveTelemetryState>({
    ts: 0,
    state: "NOMINAL",
    actualJoints: [...HOME_JOINTS] as JointAngles,
    targetJoints: [...HOME_JOINTS] as JointAngles,
    nominalJoints: [...HOME_JOINTS] as JointAngles,
    companionJoints: [...HOME_JOINTS] as JointAngles,
    companionTargetJoints: [...HOME_JOINTS] as JointAngles,
    companionGripperClosed: false,
    velocities: [0, 0, 0, 0, 0, 0],
    tcp: computeTcpPose(HOME_JOINTS),
    nominalTcp: computeTcpPose(HOME_JOINTS),
    current: 1.4,
    temp: 42.1,
    jitter: 0.21,
    powerWatts: 67.2,
    efficiencyPct: 94.2,
    errMask: 0,
    faults: {
      thermalSpikeJ3: false,
      packetDrop: false,
      torqueOverload: false,
      eStop: false,
    },
    mode: "AUTO_TRAJECTORY",
    preset: "PICK_AND_PLACE",
    health: "NOMINAL",
    laserActive: false,
    gripperClosed: false,
    workpiecePhase: "AT_A",
    speedMultiplier: 1.15,
    payloadMassKg: 1.5,
    xrayMode: false,
    clickIkEnabled: false,
    ikTarget: [0.95, 0.26, 0.0],
    obstacleActive: false,
    obstacleDragging: false,
    obstaclePos: [1.14, 0.34, 0.08],
    obstacle2Active: false,
    obstacle2Pos: [1.04, 0.34, -0.28],
    lidarStatus: "CLEAR",
    lidarDistance: 3.0,
    rerouteLiftM: 0,
    totalVelNorm: 0,
    dualArmSync: false,
    reachEnvelopeEnabled: false,
    wristCamOpen: false,
    wristCamMode: "RGB",
    thermalRunawayArmed: false,
    themeId: "KUKA_ORANGE",
    playbackMode: "LIVE",
  });

  const historyRef = useRef<TelemetryHistoryPoint[]>([]);
  const hilReportRef = useRef<HilReportRow[]>([]);
  const blackboxRef = useRef<BlackboxFrame[]>([]);
  const replayCursorRef = useRef<number>(0);

  const logIdRef = useRef(1);
  const lastLogTsRef = useRef(0);
  const consolePausedRef = useRef(false);
  const simTimeRef = useRef(0);
  const obstacleTimeRef = useRef(0);
  const bootTimeRef = useRef<number>(0);
  const packetHoldTimerRef = useRef(0);
  const derateWarnedRef = useRef(false);
  const lastLidarStatusRef = useRef<LidarZoneStatus>("CLEAR");

  const serialPortRef = useRef<SerialPortLike | null>(null);
  const serialReaderRef = useRef<ReadableStreamDefaultReader<string> | null>(
    null
  );
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    consolePausedRef.current = consolePaused;
  }, [consolePaused]);

  const applyBlackboxFrame = useCallback((frame: BlackboxFrame) => {
    const live = liveRef.current;
    live.ts = frame.ts;
    live.state = frame.state;
    live.actualJoints = [...frame.actualJoints] as JointAngles;
    live.targetJoints = [...frame.targetJoints] as JointAngles;
    live.companionJoints = [...frame.companionJoints] as JointAngles;
    live.companionGripperClosed = frame.companionGripperClosed;
    live.tcp = { ...frame.tcp };
    live.current = frame.current;
    live.temp = frame.temp;
    live.jitter = frame.jitter;
    live.powerWatts = frame.powerWatts;
    live.efficiencyPct = frame.efficiencyPct;
    live.errMask = frame.errMask;
    live.health = frame.health;
    live.faults = { ...frame.faults };
    live.gripperClosed = frame.gripperClosed;
    live.workpiecePhase = frame.workpiecePhase;
    live.laserActive = frame.laserActive;
    live.obstacleActive = frame.obstacleActive;
    live.obstaclePos = [...frame.obstaclePos];
    live.lidarStatus = frame.lidarStatus;
    live.lidarDistance = frame.lidarDistance;
    live.rerouteLiftM = frame.rerouteLiftM;
    live.totalVelNorm = frame.totalVelNorm;

    setUiSnapshot({
      ts: Math.round(frame.ts),
      state: frame.state,
      actualJoints: [...frame.actualJoints] as JointAngles,
      targetJoints: [...frame.targetJoints] as JointAngles,
      tcp: { ...frame.tcp },
      current: frame.current,
      temp: frame.temp,
      jitter: frame.jitter,
      powerWatts: frame.powerWatts,
      efficiencyPct: frame.efficiencyPct,
      errMask: frame.errMask,
      health: frame.health,
      hz: 30,
      gripperClosed: frame.gripperClosed,
      lidarDistance: frame.lidarDistance,
      rerouteLiftM: frame.rerouteLiftM,
    });
  }, []);

  const scrubBlackbox = useCallback(
    (index: number) => {
      const buf = blackboxRef.current;
      if (buf.length === 0) return;
      const clamped = Math.max(0, Math.min(buf.length - 1, Math.round(index)));
      replayCursorRef.current = clamped;
      liveRef.current.playbackMode = "PAUSED";
      setPlaybackModeState("PAUSED");
      applyBlackboxFrame(buf[clamped]);
      setBlackboxMeta((prev) => ({
        ...prev,
        cursor: clamped,
        elapsedSec: Number((clamped / 30).toFixed(1)),
      }));
    },
    [applyBlackboxFrame]
  );

  const toggleReplayPlay = useCallback(() => {
    const buf = blackboxRef.current;
    if (buf.length < 2) return;
    setPlaybackModeState((prev) => {
      const next: PlaybackMode = prev === "REPLAY" ? "PAUSED" : "REPLAY";
      if (prev === "LIVE") {
        replayCursorRef.current = Math.max(0, buf.length - 150);
      } else if (replayCursorRef.current >= buf.length - 1) {
        replayCursorRef.current = 0;
      }
      liveRef.current.playbackMode = next;
      return next;
    });
  }, []);

  const returnToLive = useCallback(() => {
    liveRef.current.playbackMode = "LIVE";
    setPlaybackModeState("LIVE");
  }, []);

  const appendSerialLog = useCallback(
    (
      frame: Omit<TelemetryFrame, "ts"> & { ts?: number },
      level?: "INFO" | "WARN" | "ERROR"
    ) => {
      if (consolePausedRef.current) return;
      const rawTs = Math.round(frame.ts ?? liveRef.current.ts);
      const monotonicTs = Math.max(lastLogTsRef.current + 1, rawTs);
      lastLogTsRef.current = monotonicTs;

      const compacted = compactFrame({ ...frame, ts: monotonicTs });
      const resolvedLevel =
        level ??
        (compacted.err & (ERR_ESTOP | ERR_TORQUE_OVERLOAD | ERR_LIDAR_HOLD)
          ? "ERROR"
          : compacted.err !== 0 || compacted.state === "REROUTE_35"
          ? "WARN"
          : "INFO");
      const entry: SerialLogEntry = {
        id: logIdRef.current++,
        frame: compacted,
        raw: JSON.stringify(compacted),
        level: resolvedLevel,
      };
      setSerialLogs((prev) => {
        const next = [...prev, entry];
        return next.length > MAX_SERIAL_LOGS
          ? next.slice(next.length - MAX_SERIAL_LOGS)
          : next;
      });
    },
    []
  );

  useEffect(() => {
    liveRef.current.mode = mode;
  }, [mode]);

  useEffect(() => {
    liveRef.current.preset = preset;
  }, [preset]);

  useEffect(() => {
    liveRef.current.faults = faults;
  }, [faults]);

  const setThemeId = useCallback((id: RobotThemeId) => {
    setThemeIdState(id);
    liveRef.current.themeId = id;
  }, []);

  const setDualArmSync = useCallback(
    (enabled: boolean) => {
      setDualArmSyncState(enabled);
      liveRef.current.dualArmSync = enabled;
      returnToLive();
      if (enabled) {
        setPresetState("PICK_AND_PLACE");
        liveRef.current.preset = "PICK_AND_PLACE";
        setModeState("AUTO_TRAJECTORY");
        liveRef.current.mode = "AUTO_TRAJECTORY";
      }
    },
    [returnToLive]
  );

  const toggleDualArmSync = useCallback(() => {
    setDualArmSyncState((prev) => {
      const next = !prev;
      liveRef.current.dualArmSync = next;
      returnToLive();
      if (next) {
        setPresetState("PICK_AND_PLACE");
        liveRef.current.preset = "PICK_AND_PLACE";
        setModeState("AUTO_TRAJECTORY");
        liveRef.current.mode = "AUTO_TRAJECTORY";
      }
      return next;
    });
  }, [returnToLive]);

  const setXrayMode = useCallback((enabled: boolean) => {
    setXrayModeState(enabled);
    liveRef.current.xrayMode = enabled;
  }, []);

  const toggleXrayMode = useCallback(() => {
    setXrayModeState((prev) => {
      const next = !prev;
      liveRef.current.xrayMode = next;
      return next;
    });
  }, []);

  const toggleClickIk = useCallback(() => {
    returnToLive();
    setFirmwareFocus("IK_PLANNER");
    setClickIkEnabledState((prev) => {
      const next = !prev;
      liveRef.current.clickIkEnabled = next;
      if (next) {
        setModeState("IK_TARGET");
        liveRef.current.mode = "IK_TARGET";
      } else {
        setModeState("AUTO_TRAJECTORY");
        liveRef.current.mode = "AUTO_TRAJECTORY";
      }
      return next;
    });
  }, [returnToLive]);

  const commandIkTarget = useCallback(
    (x: number, y: number, z: number) => {
      returnToLive();
      setFirmwareFocus("IK_PLANNER");
      const clampedY = Math.max(0.22, Math.min(1.4, y));
      liveRef.current.ikTarget = [x, clampedY, z];
      liveRef.current.clickIkEnabled = true;
      setClickIkEnabledState(true);
      setModeState("IK_TARGET");
      liveRef.current.mode = "IK_TARGET";
      liveRef.current.nominalJoints = solveInverseKinematics(x, clampedY, z);
      liveRef.current.targetJoints = liveRef.current.nominalJoints;
    },
    [returnToLive]
  );

  const setReachEnvelopeEnabled = useCallback((enabled: boolean) => {
    setReachEnvelopeState(enabled);
    liveRef.current.reachEnvelopeEnabled = enabled;
  }, []);

  const toggleReachEnvelope = useCallback(() => {
    setReachEnvelopeState((prev) => {
      const next = !prev;
      liveRef.current.reachEnvelopeEnabled = next;
      return next;
    });
  }, []);

  const setWristCamOpen = useCallback((open: boolean) => {
    setWristCamOpenState(open);
    liveRef.current.wristCamOpen = open;
  }, []);

  const toggleWristCam = useCallback(() => {
    setWristCamOpenState((prev) => {
      const next = !prev;
      liveRef.current.wristCamOpen = next;
      return next;
    });
  }, []);

  const toggleWristCamMode = useCallback(() => {
    setWristCamModeState((prev) => {
      const next: WristCamMode = prev === "RGB" ? "DEPTH" : "RGB";
      liveRef.current.wristCamMode = next;
      return next;
    });
  }, []);

  const setObstacleActive = useCallback(
    (enabled: boolean) => {
      returnToLive();
      setFirmwareFocus("IK_PLANNER");
      setObstacleActiveState(enabled);
      liveRef.current.obstacleActive = enabled;
      if (enabled) {
        obstacleTimeRef.current = 0;
        liveRef.current.obstaclePos = [1.14, 0.34, 0.14];
      } else {
        liveRef.current.obstacle2Active = false;
        liveRef.current.lidarStatus = "CLEAR";
        liveRef.current.rerouteLiftM = 0;
        setLidarStatus("CLEAR");
      }
    },
    [returnToLive]
  );

  const setMultiObstacleGauntlet = useCallback(
    (enabled: boolean) => {
      returnToLive();
      setFirmwareFocus("IK_PLANNER");
      setObstacleActiveState(enabled);
      liveRef.current.obstacleActive = enabled;
      liveRef.current.obstacle2Active = enabled;
      if (enabled) {
        obstacleTimeRef.current = 0;
        liveRef.current.obstaclePos = [1.14, 0.34, 0.18];
        liveRef.current.obstacle2Pos = [1.06, 0.34, -0.24];
      } else {
        liveRef.current.lidarStatus = "CLEAR";
        liveRef.current.rerouteLiftM = 0;
        setLidarStatus("CLEAR");
      }
    },
    [returnToLive]
  );

  const toggleObstacle = useCallback(() => {
    returnToLive();
    setFirmwareFocus("IK_PLANNER");
    setObstacleActiveState((prev) => {
      const next = !prev;
      liveRef.current.obstacleActive = next;
      if (next) {
        obstacleTimeRef.current = 0;
        liveRef.current.obstaclePos = [1.14, 0.34, 0.14];
      } else {
        liveRef.current.obstacle2Active = false;
        liveRef.current.lidarStatus = "CLEAR";
        liveRef.current.rerouteLiftM = 0;
        setLidarStatus("CLEAR");
      }
      return next;
    });
  }, [returnToLive]);

  const setObstaclePos = useCallback((x: number, y: number, z: number) => {
    liveRef.current.obstaclePos = [x, y, z];
  }, []);

  const setObstacleDragging = useCallback((dragging: boolean) => {
    liveRef.current.obstacleDragging = dragging;
  }, []);

  const setSpeedMultiplier = useCallback(
    (val: number) => {
      returnToLive();
      const clamped = Math.max(0.25, Math.min(2.0, val));
      setSpeedMultiplierState(clamped);
      liveRef.current.speedMultiplier = clamped;
      setFirmwareFocus("IK_PLANNER");
    },
    [returnToLive]
  );

  const setPayloadMassKg = useCallback(
    (val: number) => {
      returnToLive();
      const clamped = Math.max(0.0, Math.min(5.0, val));
      setPayloadMassKgState(clamped);
      liveRef.current.payloadMassKg = clamped;
      setFirmwareFocus("FOC_LOOP");
    },
    [returnToLive]
  );

  const setMode = useCallback(
    (nextMode: OperatingMode) => {
      returnToLive();
      setModeState(nextMode);
      liveRef.current.mode = nextMode;
      if (nextMode !== "IK_TARGET") {
        setClickIkEnabledState(false);
        liveRef.current.clickIkEnabled = false;
      }
      if (nextMode === "MANUAL_FK") {
        liveRef.current.targetJoints = [
          ...liveRef.current.actualJoints,
        ] as JointAngles;
        liveRef.current.nominalJoints = [
          ...liveRef.current.targetJoints,
        ] as JointAngles;
      }
    },
    [returnToLive]
  );

  const setPreset = useCallback(
    (nextPreset: TrajectoryPreset) => {
      returnToLive();
      setPresetState(nextPreset);
      liveRef.current.preset = nextPreset;
      setClickIkEnabledState(false);
      liveRef.current.clickIkEnabled = false;
      setModeState("AUTO_TRAJECTORY");
      liveRef.current.mode = "AUTO_TRAJECTORY";
      setFirmwareFocus("IK_PLANNER");
    },
    [returnToLive]
  );

  const setManualJoint = useCallback(
    (index: number, angleDeg: number) => {
      returnToLive();
      const clamped = Math.max(-180, Math.min(180, angleDeg));
      setClickIkEnabledState(false);
      liveRef.current.clickIkEnabled = false;
      setModeState("MANUAL_FK");
      liveRef.current.mode = "MANUAL_FK";
      const nextTargets = [...liveRef.current.targetJoints] as JointAngles;
      nextTargets[index] = clamped;
      liveRef.current.targetJoints = nextTargets;
      liveRef.current.nominalJoints = nextTargets;
    },
    [returnToLive]
  );

  const triggerThermalSpike = useCallback(() => {
    returnToLive();
    setFirmwareFocus("THERMAL_SUPERVISOR");
    setFaults((prev) => {
      const next = { ...prev, thermalSpikeJ3: true };
      liveRef.current.faults = next;
      return next;
    });
    derateWarnedRef.current = false;
    appendSerialLog(
      {
        state: "THERMAL_DERATE",
        j: liveRef.current.actualJoints,
        curr: liveRef.current.current,
        temp: Math.max(88.4, liveRef.current.temp),
        jitter: liveRef.current.jitter,
        err: ERR_THERMAL_DERATE,
        msg: "FAULT_INJECT: J3_THERMAL_SPIKE",
      },
      "WARN"
    );
  }, [appendSerialLog, returnToLive]);

  const togglePacketDrop = useCallback(() => {
    returnToLive();
    setFaults((prev) => {
      const nextVal = !prev.packetDrop;
      const next = { ...prev, packetDrop: nextVal };
      liveRef.current.faults = next;
      appendSerialLog(
        {
          state: nextVal ? "PKT_LATENCY" : "NOMINAL",
          j: liveRef.current.actualJoints,
          curr: liveRef.current.current,
          temp: liveRef.current.temp,
          jitter: nextVal ? 252.4 : 0.24,
          err: nextVal ? ERR_PACKET_DROP : 0,
          msg: nextVal
            ? "FAULT_INJECT: UART_PKT_DROP_250MS"
            : "UART_LINK_RECOVERED",
        },
        nextVal ? "WARN" : "INFO"
      );
      return next;
    });
  }, [appendSerialLog, returnToLive]);

  const triggerTorqueOverload = useCallback(() => {
    returnToLive();
    setFirmwareFocus("FOC_LOOP");
    setFaults((prev) => {
      const next = { ...prev, torqueOverload: true };
      liveRef.current.faults = next;
      return next;
    });
    appendSerialLog(
      {
        state: "TORQUE_OVERLOAD",
        j: liveRef.current.actualJoints,
        curr: 21.8,
        temp: liveRef.current.temp,
        jitter: liveRef.current.jitter,
        err: ERR_TORQUE_OVERLOAD,
        msg: "COLLISION_DETECTED: J2_J3_TORQUE_OVERLOAD",
      },
      "ERROR"
    );
  }, [appendSerialLog, returnToLive]);

  const toggleEStop = useCallback(() => {
    returnToLive();
    setFirmwareFocus("THERMAL_SUPERVISOR");
    setFaults((prev) => {
      const nextEStop = !prev.eStop;
      const next = { ...prev, eStop: nextEStop };
      liveRef.current.faults = next;
      if (nextEStop) {
        liveRef.current.velocities = [0, 0, 0, 0, 0, 0];
      }
      appendSerialLog(
        {
          state: nextEStop ? "ESTOP" : "NOMINAL",
          j: liveRef.current.actualJoints,
          curr: nextEStop ? 0.14 : liveRef.current.current,
          temp: liveRef.current.temp,
          jitter: liveRef.current.jitter,
          err: nextEStop ? ERR_ESTOP : 0,
          msg: nextEStop
            ? "HARDWARE_ESTOP_ENGAGED: SERVO_PWR_CUT"
            : "ESTOP_RELEASED: SERVO_BUS_ARMED",
        },
        nextEStop ? "ERROR" : "INFO"
      );
      return next;
    });
  }, [appendSerialLog, returnToLive]);

  const resetAllFaults = useCallback(() => {
    returnToLive();
    const clean: FaultFlags = {
      thermalSpikeJ3: false,
      packetDrop: false,
      torqueOverload: false,
      eStop: false,
    };
    setFaults(clean);
    liveRef.current.faults = clean;
    liveRef.current.thermalRunawayArmed = false;
    derateWarnedRef.current = false;
    packetHoldTimerRef.current = 0;
    setObstacleActiveState(false);
    liveRef.current.obstacleActive = false;
    liveRef.current.obstacle2Active = false;
    liveRef.current.lidarStatus = "CLEAR";
    liveRef.current.rerouteLiftM = 0;
    setLidarStatus("CLEAR");
    appendSerialLog(
      {
        state: "NOMINAL",
        j: liveRef.current.actualJoints,
        curr: liveRef.current.current,
        temp: liveRef.current.temp,
        jitter: 0.2,
        err: 0,
        msg: "RTOS_FAULT_CLR: ALL_AXES_NOMINAL",
      },
      "INFO"
    );
  }, [appendSerialLog, returnToLive]);

  const macroMaxPayloadSpeed = useCallback(() => {
    resetAllFaults();
    setDualArmSync(false);
    setPreset("PICK_AND_PLACE");
    setPayloadMassKg(5.0);
    setSpeedMultiplier(2.0);
    setFirmwareFocus("FOC_LOOP");
    appendSerialLog(
      {
        state: "NOMINAL",
        j: liveRef.current.actualJoints,
        curr: liveRef.current.current,
        temp: liveRef.current.temp,
        jitter: liveRef.current.jitter,
        err: 0,
        msg: "MACRO_RUN: MAX_PAYLOAD_5KG_2.0X",
      },
      "WARN"
    );
  }, [
    appendSerialLog,
    resetAllFaults,
    setDualArmSync,
    setPayloadMassKg,
    setPreset,
    setSpeedMultiplier,
  ]);

  const macroMultiObstacleGauntlet = useCallback(() => {
    resetAllFaults();
    setDualArmSync(true);
    setPreset("PICK_AND_PLACE");
    setSpeedMultiplier(1.25);
    setMultiObstacleGauntlet(true);
    appendSerialLog(
      {
        state: "REROUTE_35",
        j: liveRef.current.actualJoints,
        curr: liveRef.current.current,
        temp: liveRef.current.temp,
        jitter: liveRef.current.jitter,
        err: 0,
        msg: "MACRO_RUN: MULTI_OBSTACLE_GAUNTLET",
      },
      "WARN"
    );
  }, [
    appendSerialLog,
    resetAllFaults,
    setDualArmSync,
    setMultiObstacleGauntlet,
    setPreset,
    setSpeedMultiplier,
  ]);

  const macroThermalRunawayEStop = useCallback(() => {
    returnToLive();
    setFirmwareFocus("THERMAL_SUPERVISOR");
    liveRef.current.thermalRunawayArmed = true;
    setFaults((prev) => {
      const next = { ...prev, thermalSpikeJ3: true, eStop: false };
      liveRef.current.faults = next;
      return next;
    });
    derateWarnedRef.current = false;
    appendSerialLog(
      {
        state: "THERMAL_DERATE",
        j: liveRef.current.actualJoints,
        curr: liveRef.current.current,
        temp: Math.max(88.5, liveRef.current.temp),
        jitter: liveRef.current.jitter,
        err: ERR_THERMAL_DERATE,
        msg: "MACRO_RUN: THERMAL_RUNAWAY_SEQUENCE",
      },
      "ERROR"
    );
  }, [appendSerialLog, returnToLive]);

  const exportHilCsvReport = useCallback(() => {
    const rows = hilReportRef.current;
    const header =
      "timestamp_ms,rtos_state,j1_deg,j2_deg,j3_deg,j4_deg,j5_deg,j6_deg,tcp_x_mm,tcp_y_mm,tcp_z_mm,motor_current_A,j3_temp_C,loop_jitter_ms,err_mask";
    const lines = rows.map((r) =>
      [
        r.ts,
        r.state,
        ...r.j.map((v) => v.toFixed(2)),
        r.tcp.x.toFixed(1),
        r.tcp.y.toFixed(1),
        r.tcp.z.toFixed(1),
        r.curr.toFixed(2),
        r.temp.toFixed(1),
        r.jitter.toFixed(2),
        `0x${r.err.toString(16).padStart(2, "0").toUpperCase()}`,
      ].join(",")
    );
    const csv = [header, ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kinetix6_hil_report_${Math.round(liveRef.current.ts)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, []);

  const ingestExternalJsonLine = useCallback(
    (line: string) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      try {
        const parsed = JSON.parse(trimmed) as Partial<TelemetryFrame>;
        if (Array.isArray(parsed.j) && parsed.j.length === 6) {
          const validJoints = parsed.j.map((v, idx) => {
            const num = Number(v);
            if (!Number.isFinite(num)) return liveRef.current.targetJoints[idx];
            return Math.max(-180, Math.min(180, num));
          }) as JointAngles;
          liveRef.current.targetJoints = validJoints;
          liveRef.current.nominalJoints = validJoints;
        }
        if (typeof parsed.temp === "number" && Number.isFinite(parsed.temp)) {
          liveRef.current.temp = parsed.temp;
        }
        if (typeof parsed.curr === "number" && Number.isFinite(parsed.curr)) {
          liveRef.current.current = parsed.curr;
        }
        appendSerialLog({
          ts: typeof parsed.ts === "number" ? parsed.ts : undefined,
          state: parsed.state ?? liveRef.current.state,
          j: liveRef.current.actualJoints,
          curr: liveRef.current.current,
          temp: liveRef.current.temp,
          jitter: liveRef.current.jitter,
          err: typeof parsed.err === "number" ? parsed.err : 0,
          msg: parsed.msg,
        });
      } catch {
        appendSerialLog(
          {
            state: "PKT_LATENCY",
            j: liveRef.current.actualJoints,
            curr: liveRef.current.current,
            temp: liveRef.current.temp,
            jitter: liveRef.current.jitter,
            err: ERR_PACKET_DROP,
            msg: `RX_PARSE_ERR: ${trimmed.slice(0, 42)}`,
          },
          "WARN"
        );
      }
    },
    [appendSerialLog]
  );

  const disconnectBridge = useCallback(async () => {
    try {
      if (serialReaderRef.current) {
        await serialReaderRef.current.cancel();
        serialReaderRef.current = null;
      }
      if (serialPortRef.current) {
        await serialPortRef.current.close();
        serialPortRef.current = null;
      }
    } catch {
      // ignore close errors
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setBridgeState("DISCONNECTED");
    setBridgeNote("Bridge disconnected.");
  }, []);

  const connectBridge = useCallback(
    async (overrideProtocol?: BridgeProtocol) => {
      const proto = overrideProtocol ?? bridgeProtocol;
      if (overrideProtocol) setBridgeProtocol(overrideProtocol);
      await disconnectBridge();
      setMode("SERIAL_BRIDGE");

      if (proto === "WEBSERIAL") {
        const nav = navigator as NavigatorWithSerial;
        if (!nav.serial) {
          setBridgeState("UNSUPPORTED");
          setBridgeNote(
            "WebSerial requires Chrome/Edge over HTTPS or localhost. Use WebSocket or Test RX."
          );
          return;
        }
        try {
          setBridgeState("CONNECTING");
          setBridgeNote("Select STM32 / ESP32 USB CDC port...");
          const port = await nav.serial.requestPort();
          await port.open({ baudRate });
          serialPortRef.current = port;
          setBridgeState("CONNECTED");
          setBridgeNote(`Connected via WebSerial @ ${baudRate} baud`);

          if (port.readable) {
            const decoder = new TextDecoderStream();
            void port.readable.pipeTo(
              decoder.writable as unknown as WritableStream<Uint8Array>
            );
            const reader = decoder.readable.getReader();
            serialReaderRef.current = reader;
            let buffer = "";
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              if (value) {
                buffer += value;
                const lines = buffer.split("\n");
                buffer = lines.pop() ?? "";
                for (const l of lines) {
                  ingestExternalJsonLine(l);
                }
              }
            }
          }
        } catch (err) {
          const message =
            err instanceof Error ? err.message : "Serial port canceled";
          setBridgeState("ERROR");
          setBridgeNote(message);
        }
        return;
      }

      try {
        setBridgeState("CONNECTING");
        setBridgeNote(`Dialing ${wsUrl}...`);
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          setBridgeState("CONNECTED");
          setBridgeNote(`WebSocket live: ${wsUrl}`);
        };
        ws.onmessage = (evt) => {
          if (typeof evt.data === "string") {
            for (const line of evt.data.split("\n")) {
              ingestExternalJsonLine(line);
            }
          }
        };
        ws.onerror = () => {
          setBridgeState("ERROR");
          setBridgeNote(`WebSocket connection failed (${wsUrl})`);
        };
        ws.onclose = () => {
          setBridgeState((prev) =>
            prev === "ERROR" ? "ERROR" : "DISCONNECTED"
          );
        };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Invalid WebSocket URL";
        setBridgeState("ERROR");
        setBridgeNote(message);
      }
    },
    [
      baudRate,
      bridgeProtocol,
      disconnectBridge,
      ingestExternalJsonLine,
      setMode,
      wsUrl,
    ]
  );

  useEffect(() => {
    return () => {
      void disconnectBridge();
    };
  }, [disconnectBridge]);

  // Main 60Hz RTOS, Physics, Blackbox Recorder & Replay Loop
  useEffect(() => {
    bootTimeRef.current = performance.now();
    let rafId = 0;
    let lastFrameTime = performance.now();
    let lastUiSyncTime = 0;
    let lastLogEmitTime = 0;
    let lastCsvRecordTime = 0;
    let lastBlackboxTime = 0;
    let lastMetaSyncTime = 0;
    let frameCounter = 0;
    let hzWindowStart = performance.now();
    let measuredHz = 60;

    const tick = (now: number) => {
      const rawDtMs = now - lastFrameTime;
      lastFrameTime = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDtMs / 1000));

      frameCounter++;
      if (now - hzWindowStart >= 500) {
        measuredHz = Math.round(
          (frameCounter * 1000) / Math.max(1, now - hzWindowStart)
        );
        frameCounter = 0;
        hzWindowStart = now;
      }

      const live = liveRef.current;

      // Handle Blackbox REPLAY / PAUSED modes
      if (live.playbackMode !== "LIVE") {
        const buf = blackboxRef.current;
        if (live.playbackMode === "REPLAY" && buf.length > 0 && now - lastBlackboxTime >= 33) {
          lastBlackboxTime = now;
          const nextIdx = (replayCursorRef.current + 1) % buf.length;
          replayCursorRef.current = nextIdx;
          applyBlackboxFrame(buf[nextIdx]);
          historyRef.current.push({
            ts: buf[nextIdx].ts,
            current: buf[nextIdx].current,
            temp: buf[nextIdx].temp,
            jitter: buf[nextIdx].jitter,
          });
          if (historyRef.current.length > HISTORY_CAPACITY) {
            historyRef.current.shift();
          }
        }
        if (now - lastMetaSyncTime >= 100) {
          lastMetaSyncTime = now;
          setBlackboxMeta((prev) => ({
            ...prev,
            cursor: replayCursorRef.current,
            elapsedSec: Number((replayCursorRef.current / 30).toFixed(1)),
          }));
        }
        rafId = requestAnimationFrame(tick);
        return;
      }

      const activeFaults = live.faults;
      live.ts = now - bootTimeRef.current;

      let currentLidarStatus: LidarZoneStatus = "CLEAR";
      if (live.obstacleActive) {
        if (!live.obstacleDragging) {
          obstacleTimeRef.current += dt;
          const ot = obstacleTimeRef.current;
          const zSweep = 0.42 * Math.sin(ot * 0.55);
          const xSweep = 1.12 + 0.16 * Math.cos(ot * 0.7);
          live.obstaclePos = [xSweep, 0.34, zSweep];
          if (live.obstacle2Active) {
            live.obstacle2Pos = [
              1.08 + 0.14 * Math.sin(ot * 0.65),
              0.34,
              -0.38 * Math.cos(ot * 0.52),
            ];
          }
        }
        const dist1 = Math.hypot(live.obstaclePos[0], live.obstaclePos[2]);
        const dist2 = live.obstacle2Active
          ? Math.hypot(live.obstacle2Pos[0], live.obstacle2Pos[2])
          : 9.9;
        const dist = Math.min(dist1, dist2);
        live.lidarDistance = dist;
        if (dist < ARM_DIMENSIONS.lidarCritRadius) {
          currentLidarStatus = "CRITICAL";
        } else if (dist < ARM_DIMENSIONS.lidarWarnRadius) {
          currentLidarStatus = "WARNING";
        } else {
          currentLidarStatus = "CLEAR";
        }
      } else {
        live.lidarDistance = 3.0;
        currentLidarStatus = "CLEAR";
      }

      live.lidarStatus = currentLidarStatus;
      if (currentLidarStatus !== lastLidarStatusRef.current) {
        lastLidarStatusRef.current = currentLidarStatus;
        setLidarStatus(currentLidarStatus);
        if (currentLidarStatus === "WARNING") {
          appendSerialLog(
            {
              state: "REROUTE_35",
              j: live.actualJoints,
              curr: live.current,
              temp: live.temp,
              jitter: live.jitter,
              err: computeErrMask(activeFaults, live.temp, currentLidarStatus),
              msg: "PARABOLIC_REROUTE: ACTIVE (35% VEL)",
            },
            "WARN"
          );
        } else if (currentLidarStatus === "CRITICAL") {
          appendSerialLog(
            {
              state: "LIDAR_HOLD",
              j: live.actualJoints,
              curr: live.current,
              temp: live.temp,
              jitter: live.jitter,
              err: computeErrMask(activeFaults, live.temp, currentLidarStatus),
              msg: "INNER_ZONE_BREACH: SAFETY_HOLD",
            },
            "ERROR"
          );
        } else {
          appendSerialLog(
            {
              state: "NOMINAL",
              j: live.actualJoints,
              curr: live.current,
              temp: live.temp,
              jitter: live.jitter,
              err: computeErrMask(activeFaults, live.temp, currentLidarStatus),
              msg: "LIDAR_ZONE_CLEAR: NOMINAL_RESUME",
            },
            "INFO"
          );
        }
      }

      if (activeFaults.packetDrop) {
        if (packetHoldTimerRef.current <= 0 && Math.random() < 0.035) {
          packetHoldTimerRef.current = 0.25;
        } else if (packetHoldTimerRef.current > 0) {
          packetHoldTimerRef.current = Math.max(
            0,
            packetHoldTimerRef.current - dt
          );
        }
      } else {
        packetHoldTimerRef.current = 0;
      }

      const packetStalled = packetHoldTimerRef.current > 0;
      const thermalDerated = activeFaults.thermalSpikeJ3 || live.temp >= 85;
      const safetyHold = activeFaults.eStop || currentLidarStatus === "CRITICAL";
      const lidarThrottle = currentLidarStatus === "WARNING" ? 0.35 : 1.0;

      const speedScale = safetyHold
        ? 0
        : (thermalDerated ? 0.52 : 1.0) * lidarThrottle * live.speedMultiplier;

      let rerouteLiftM = 0;

      if (live.mode === "AUTO_TRAJECTORY" && !safetyHold) {
        simTimeRef.current += dt * speedScale;
        const evalOut = evaluateTrajectory(
          live.preset,
          simTimeRef.current,
          live.dualArmSync
        );
        live.nominalJoints = evalOut.joints;
        live.nominalTcp = computeTcpPose(evalOut.joints);
        live.companionTargetJoints = evalOut.companionJoints;
        live.companionGripperClosed = evalOut.companionGripperClosed;

        if (!packetStalled) {
          if (live.obstacleActive && currentLidarStatus === "WARNING") {
            const nx = live.nominalTcp.x / 1000;
            const ny = live.nominalTcp.y / 1000;
            const nz = live.nominalTcp.z / 1000;
            const d1 = Math.hypot(
              nx - live.obstaclePos[0],
              nz - live.obstaclePos[2]
            );
            const d2 = live.obstacle2Active
              ? Math.hypot(
                  nx - live.obstacle2Pos[0],
                  nz - live.obstacle2Pos[2]
                )
              : 9.9;
            const horizDist = Math.min(d1, d2);
            const influenceRadius = 0.65;
            const proximity = Math.max(0, 1 - horizDist / influenceRadius);
            rerouteLiftM = 0.08 + 0.36 * proximity * proximity;
            const safeY = Math.min(1.18, ny + rerouteLiftM);
            const safeTargetJoints = solveInverseKinematics(nx, safeY, nz);
            safeTargetJoints[5] = evalOut.joints[5];
            live.targetJoints = safeTargetJoints;
          } else {
            live.targetJoints = evalOut.joints;
          }
        }
        live.laserActive = evalOut.laserActive;
        live.gripperClosed = evalOut.gripperClosed;
        live.workpiecePhase = evalOut.workpiecePhase;
      } else if (safetyHold) {
        live.laserActive = false;
      } else {
        live.laserActive = live.preset === "LASER_WELD" && !safetyHold;
      }

      live.rerouteLiftM = rerouteLiftM;

      let totalAngVelNorm = 0;
      const nextActual = [...live.actualJoints] as JointAngles;
      const nextCompanion = [...live.companionJoints] as JointAngles;
      const nextVel = [...live.velocities] as JointAngles;

      for (let i = 0; i < 6; i++) {
        if (safetyHold) {
          nextVel[i] = 0;
          continue;
        }
        let target = live.targetJoints[i];
        if (activeFaults.torqueOverload && (i === 1 || i === 2)) {
          target += Math.sin(now * 0.045 + i) * 1.4;
        }

        const error = target - live.actualJoints[i];
        const maxSpeed =
          JOINT_CONFIGS[i].maxVelocity * Math.max(0.2, speedScale);
        const desiredVel = Math.max(
          -maxSpeed,
          Math.min(maxSpeed, error * (7.5 + 2.5 * live.speedMultiplier))
        );
        const accelBlend = 1 - Math.exp(-15 * dt);
        const vel =
          live.velocities[i] + (desiredVel - live.velocities[i]) * accelBlend;
        nextVel[i] = vel;
        nextActual[i] = Math.max(
          -180,
          Math.min(180, live.actualJoints[i] + vel * dt)
        );
        totalAngVelNorm += Math.abs(vel) / JOINT_CONFIGS[i].maxVelocity;

        // Companion arm smooth tracking
        const compErr = live.companionTargetJoints[i] - live.companionJoints[i];
        const compStep = Math.max(
          -maxSpeed * dt,
          Math.min(maxSpeed * dt, compErr * Math.min(1, dt * 8.5))
        );
        nextCompanion[i] = Math.max(
          -180,
          Math.min(180, live.companionJoints[i] + compStep)
        );
      }

      live.actualJoints = nextActual;
      live.companionJoints = nextCompanion;
      live.velocities = nextVel;
      live.totalVelNorm = totalAngVelNorm;
      live.tcp = computeTcpPose(nextActual);

      const carriedBonusKg =
        live.preset === "PICK_AND_PLACE" &&
        (live.workpiecePhase === "CARRIED" ||
          live.workpiecePhase === "CARRIED_COMPANION")
          ? 0.85
          : 0;
      const effectivePayloadKg = live.payloadMassKg + carriedBonusKg;
      const momentArm =
        0.5 +
        0.95 * Math.abs(Math.sin((nextActual[1] * Math.PI) / 180)) +
        0.55 *
          Math.abs(
            Math.cos(((nextActual[1] + nextActual[2]) * Math.PI) / 180)
          );
      const gravityLoad = 0.85 + momentArm * (0.68 + effectivePayloadKg * 0.58);
      const dynamicInertialLoad =
        totalAngVelNorm * (2.9 + effectivePayloadKg * 1.05);

      let targetCurrent = safetyHold
        ? 0.16
        : gravityLoad +
          dynamicInertialLoad +
          (Math.random() - 0.5) * 0.14;
      if (live.dualArmSync && !safetyHold) {
        targetCurrent *= 1.32;
      }
      if (activeFaults.torqueOverload && !safetyHold) {
        targetCurrent += 16.5 + Math.sin(now * 0.03) * 2.4;
      }
      if (
        thermalDerated &&
        !safetyHold &&
        !activeFaults.torqueOverload
      ) {
        targetCurrent *= 0.72;
      }
      live.current += (targetCurrent - live.current) * Math.min(1, dt * 10);

      // 48V Bus Power & Motor Efficiency
      live.powerWatts = 48.0 * live.current;
      const copperLossRatio = Math.min(0.28, (live.current * live.current) * 0.00055);
      const thermalPenalty = Math.max(0, (live.temp - 48) * 0.0028);
      live.efficiencyPct = safetyHold
        ? 0
        : Math.max(
            62.0,
            Math.min(97.4, (0.955 - copperLossRatio - thermalPenalty) * 100)
          );

      const ambientEquilibrium =
        36.8 + live.current * 1.48 + effectivePayloadKg * 0.75;
      if (activeFaults.thermalSpikeJ3) {
        const spikeTarget = live.thermalRunawayArmed
          ? 98.5
          : 91.6 + Math.sin(now * 0.004) * 1.2;
        const rate = live.thermalRunawayArmed ? 2.6 : 1.9;
        live.temp += (spikeTarget - live.temp) * Math.min(1, dt * rate);
        if (live.temp >= 88 && !derateWarnedRef.current) {
          derateWarnedRef.current = true;
          appendSerialLog(
            {
              state: "THERMAL_DERATE",
              j: live.actualJoints,
              curr: live.current,
              temp: live.temp,
              jitter: live.jitter,
              err: computeErrMask(activeFaults, live.temp, currentLidarStatus),
              msg: "DERATED_TORQUE_52PCT",
            },
            "WARN"
          );
        }
        if (live.thermalRunawayArmed && live.temp >= 95.5 && !activeFaults.eStop) {
          live.thermalRunawayArmed = false;
          live.velocities = [0, 0, 0, 0, 0, 0];
          const tripped: FaultFlags = { ...activeFaults, eStop: true };
          live.faults = tripped;
          setFaults(tripped);
          appendSerialLog(
            {
              state: "ESTOP",
              j: live.actualJoints,
              curr: 0.14,
              temp: live.temp,
              jitter: live.jitter,
              err: computeErrMask(tripped, live.temp, currentLidarStatus),
              msg: "CRITICAL_THERMAL_RUNAWAY: AUTO_ESTOP_TRIPPED",
            },
            "ERROR"
          );
        }
      } else {
        live.temp += (ambientEquilibrium - live.temp) * Math.min(1, dt * 0.48);
      }

      const baseJitter =
        0.16 + Math.abs(Math.sin(now * 0.009)) * 0.18 + Math.random() * 0.09;
      const targetJitter = activeFaults.packetDrop
        ? packetStalled
          ? 248 + Math.random() * 24
          : 185 + Math.random() * 68
        : baseJitter;
      live.jitter += (targetJitter - live.jitter) * Math.min(1, dt * 12);

      live.errMask = computeErrMask(activeFaults, live.temp, currentLidarStatus);
      live.state = computeRtosState(activeFaults, live.temp, currentLidarStatus);
      live.health = computeHealth(activeFaults, live.temp, currentLidarStatus);

      historyRef.current.push({
        ts: live.ts,
        current: live.current,
        temp: live.temp,
        jitter: live.jitter,
      });
      if (historyRef.current.length > HISTORY_CAPACITY) {
        historyRef.current.shift();
      }

      // Record Blackbox frame at 30Hz (30s ring buffer)
      if (now - lastBlackboxTime >= 33) {
        lastBlackboxTime = now;
        blackboxRef.current.push({
          ts: live.ts,
          state: live.state,
          actualJoints: [...live.actualJoints] as JointAngles,
          targetJoints: [...live.targetJoints] as JointAngles,
          companionJoints: [...live.companionJoints] as JointAngles,
          companionGripperClosed: live.companionGripperClosed,
          tcp: { ...live.tcp },
          current: live.current,
          temp: live.temp,
          jitter: live.jitter,
          powerWatts: live.powerWatts,
          efficiencyPct: live.efficiencyPct,
          errMask: live.errMask,
          health: live.health,
          faults: { ...live.faults },
          gripperClosed: live.gripperClosed,
          workpiecePhase: live.workpiecePhase,
          laserActive: live.laserActive,
          obstacleActive: live.obstacleActive,
          obstaclePos: [...live.obstaclePos],
          lidarStatus: live.lidarStatus,
          lidarDistance: live.lidarDistance,
          rerouteLiftM: live.rerouteLiftM,
          totalVelNorm: live.totalVelNorm,
        });
        if (blackboxRef.current.length > BLACKBOX_CAPACITY) {
          blackboxRef.current.shift();
        }
        replayCursorRef.current = blackboxRef.current.length - 1;
      }

      // Update Blackbox timeline metadata at ~6Hz
      if (now - lastMetaSyncTime >= 160) {
        lastMetaSyncTime = now;
        const buf = blackboxRef.current;
        const markers: { pct: number; level: "WARN" | "CRIT" }[] = [];
        const step = Math.max(1, Math.floor(buf.length / 45));
        for (let i = 0; i < buf.length; i += step) {
          const f = buf[i];
          if (f.health === "CRITICAL") {
            markers.push({
              pct: (i / Math.max(1, buf.length - 1)) * 100,
              level: "CRIT",
            });
          } else if (f.health === "WARNING") {
            markers.push({
              pct: (i / Math.max(1, buf.length - 1)) * 100,
              level: "WARN",
            });
          }
        }
        setBlackboxMeta({
          count: buf.length,
          cursor: Math.max(0, buf.length - 1),
          elapsedSec: Number((buf.length / 30).toFixed(1)),
          durationSec: Number((buf.length / 30).toFixed(1)),
          faultMarkers: markers,
        });
      }

      if (now - lastCsvRecordTime >= 50) {
        lastCsvRecordTime = now;
        hilReportRef.current.push({
          ts: Math.round(live.ts),
          state: live.state,
          j: [...live.actualJoints] as JointAngles,
          tcp: { ...live.tcp },
          curr: live.current,
          temp: live.temp,
          jitter: live.jitter,
          err: live.errMask,
        });
        if (hilReportRef.current.length > MAX_HIL_REPORT_ROWS) {
          hilReportRef.current.shift();
        }
      }

      const logIntervalMs = activeFaults.packetDrop ? 260 : 120;
      if (now - lastLogEmitTime >= logIntervalMs) {
        lastLogEmitTime = now;
        appendSerialLog({
          state: live.state,
          j: live.actualJoints,
          curr: live.current,
          temp: live.temp,
          jitter: live.jitter,
          err: live.errMask,
        });
      }

      if (now - lastUiSyncTime >= 32) {
        lastUiSyncTime = now;
        setUiSnapshot({
          ts: Math.round(live.ts),
          state: live.state,
          actualJoints: [...live.actualJoints] as JointAngles,
          targetJoints: [...live.targetJoints] as JointAngles,
          tcp: { ...live.tcp },
          current: live.current,
          temp: live.temp,
          jitter: live.jitter,
          powerWatts: live.powerWatts,
          efficiencyPct: live.efficiencyPct,
          errMask: live.errMask,
          health: live.health,
          hz: measuredHz,
          gripperClosed: live.gripperClosed,
          lidarDistance: live.lidarDistance,
          rerouteLiftM: live.rerouteLiftM,
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [appendSerialLog, applyBlackboxFrame]);

  return {
    liveRef,
    historyRef,
    mode,
    preset,
    speedMultiplier,
    setSpeedMultiplier,
    payloadMassKg,
    setPayloadMassKg,
    xrayMode,
    setXrayMode,
    toggleXrayMode,
    clickIkEnabled,
    toggleClickIk,
    commandIkTarget,
    obstacleActive,
    setObstacleActive,
    setMultiObstacleGauntlet,
    toggleObstacle,
    setObstaclePos,
    setObstacleDragging,
    lidarStatus,
    firmwareFocus,
    dualArmSync,
    setDualArmSync,
    toggleDualArmSync,
    reachEnvelopeEnabled,
    setReachEnvelopeEnabled,
    toggleReachEnvelope,
    wristCamOpen,
    setWristCamOpen,
    toggleWristCam,
    wristCamMode,
    toggleWristCamMode,
    macroMaxPayloadSpeed,
    macroMultiObstacleGauntlet,
    macroThermalRunawayEStop,
    themeId,
    setThemeId,
    playbackMode,
    blackboxMeta,
    scrubBlackbox,
    toggleReplayPlay,
    returnToLive,
    faults,
    uiSnapshot,
    serialLogs,
    consolePaused,
    setConsolePaused,
    clearSerialLogs: () => setSerialLogs([]),
    exportHilCsvReport,
    bridgeProtocol,
    setBridgeProtocol,
    bridgeState,
    baudRate,
    setBaudRate,
    wsUrl,
    setWsUrl,
    bridgeNote,
    connectBridge,
    disconnectBridge,
    ingestExternalJsonLine,
    setMode,
    setPreset,
    setManualJoint,
    triggerThermalSpike,
    togglePacketDrop,
    triggerTorqueOverload,
    toggleEStop,
    resetAllFaults,
  };
}
