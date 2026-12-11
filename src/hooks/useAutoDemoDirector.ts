"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RobotThemeId } from "@/types/telemetry";

export const AUTO_DEMO_DURATION_SEC = 30.0;

export interface DemoCameraTarget {
  active: boolean;
  pos: [number, number, number];
  target: [number, number, number];
}

export interface AutoDemoUiState {
  active: boolean;
  elapsedSec: number;
  stageIndex: number;
  stageTitle: string;
  stageMetric: string;
}

interface DirectorCallbacks {
  setMode: (m: "AUTO_TRAJECTORY" | "MANUAL_FK" | "SERIAL_BRIDGE") => void;
  setPreset: (p: "PICK_AND_PLACE" | "LASER_WELD" | "CALIBRATION_HOME") => void;
  setSpeedMultiplier: (v: number) => void;
  setDualArmSync: (enabled: boolean) => void;
  setXrayMode: (enabled: boolean) => void;
  setReachEnvelopeEnabled: (enabled: boolean) => void;
  setWristCamOpen: (open: boolean) => void;
  setThemeId: (id: RobotThemeId) => void;
  setObstacleActive: (enabled: boolean) => void;
  setMultiObstacleGauntlet: (enabled: boolean) => void;
  triggerThermalSpike: () => void;
  resetAllFaults: () => void;
  setFirmwareOpen: (open: boolean) => void;
  returnToLive: () => void;
}

const STAGES: {
  start: number;
  end: number;
  title: string;
  metric: string;
}[] = [
  {
    start: 0.0,
    end: 5.0,
    title: "ACT 01 // HERO ORBIT & TCP FORCE VECTORS",
    metric: "HOLOGRAPHIC FLOOR RADAR • 6-DOF VELOCITY & LOAD VECTORS",
  },
  {
    start: 5.0,
    end: 10.0,
    title: "ACT 02 // DUAL-ARM SYNC + AI WRIST VISION",
    metric: "12-DOF HANDOVER • WRIST CAM YOLO TARGET LOCK",
  },
  {
    start: 10.0,
    end: 16.0,
    title: "ACT 03 // REACH ENVELOPE & X-RAY THERMAL",
    metric: "GEODESIC DEXTERITY DOME • PLANETARY GEAR HEAT CORES",
  },
  {
    start: 16.0,
    end: 23.0,
    title: "ACT 04 // MULTI-OBSTACLE GAUNTLET REROUTE",
    metric: "DUAL LIDAR HAZARDS • PARABOLIC Z-LIFT SPLINES",
  },
  {
    start: 23.0,
    end: 30.0,
    title: "ACT 05 // THERMAL SPIKE & RTOS FIRMWARE AUDIT",
    metric: "J3 > 88°C -> 52% DERATE -> NOMINAL RECOVERY",
  },
];

function getStageIndex(t: number): number {
  for (let i = 0; i < STAGES.length; i++) {
    if (t >= STAGES[i].start && t < STAGES[i].end) return i;
  }
  return 0;
}

function evaluateDemoCamera(
  t: number
): { pos: [number, number, number]; target: [number, number, number] } {
  // Act 1 (0 - 5s): Hero ISO slowly orbiting right +20 deg
  if (t < 5.0) {
    const u = t / 5.0;
    const baseAngle = Math.atan2(2.38, 2.42 - 0.55);
    const radius = Math.hypot(2.42 - 0.55, 2.38);
    const ang = baseAngle - u * ((20 * Math.PI) / 180);
    return {
      pos: [0.55 + radius * Math.cos(ang), 1.72, radius * Math.sin(ang)],
      target: [0.55, 0.58, 0],
    };
  }
  // Act 2 (5 - 10s): Elevated wide angle framing Dual-Arm handover + PiP space
  if (t < 10.0) {
    const u = (t - 5.0) / 5.0;
    return {
      pos: [1.02 + Math.sin(u * Math.PI) * 0.22, 2.24, 3.08],
      target: [1.02, 0.54, 0],
    };
  }
  // Act 3 (10 - 16s): Reach Envelope pull-back then smooth zoom toward J3 planetary gears
  if (t < 16.0) {
    const u = (t - 10.0) / 6.0;
    if (u < 0.42) {
      return {
        pos: [2.75, 2.15, 2.75],
        target: [0.35, 0.72, 0],
      };
    }
    const zU = (u - 0.42) / 0.58;
    return {
      pos: [1.58 - zU * 0.16, 1.54, 1.42 + Math.sin(zU * Math.PI) * 0.14],
      target: [0.42, 1.16, 0],
    };
  }
  // Act 4 (16 - 23s): Side-angled view showcasing multi-obstacle gauntlet + clearance arcs
  if (t < 23.0) {
    const u = (t - 16.0) / 7.0;
    return {
      pos: [1.14 + Math.sin(u * Math.PI) * 0.24, 1.52, 2.76],
      target: [0.95, 0.52, 0],
    };
  }
  // Act 5 (23 - 30s): Return smoothly to 3/4 hero angle
  return {
    pos: [2.42, 1.72, 2.38],
    target: [0.55, 0.58, 0],
  };
}

export function useAutoDemoDirector(callbacks: DirectorCallbacks) {
  const [autoDemoActive, setAutoDemoActive] = useState(false);
  const [cleanRecordingMode, setCleanRecordingMode] = useState(false);
  const [demoUi, setDemoUi] = useState<AutoDemoUiState>({
    active: false,
    elapsedSec: 0,
    stageIndex: 0,
    stageTitle: STAGES[0].title,
    stageMetric: STAGES[0].metric,
  });

  const demoCameraRef = useRef<DemoCameraTarget>({
    active: false,
    pos: [2.42, 1.72, 2.38],
    target: [0.55, 0.58, 0],
  });

  const callbacksRef = useRef(callbacks);
  useEffect(() => {
    callbacksRef.current = callbacks;
  }, [callbacks]);

  const activeRef = useRef(false);
  const stageTriggeredRef = useRef<number>(-1);
  const firmwareOpenedRef = useRef(false);
  const stage5ClearedRef = useRef(false);

  const stopAutoDemo = useCallback(() => {
    if (!activeRef.current) return;
    activeRef.current = false;
    demoCameraRef.current.active = false;
    setAutoDemoActive(false);
    setDemoUi((prev) => ({ ...prev, active: false }));
  }, []);

  const startAutoDemo = useCallback(() => {
    const cb = callbacksRef.current;
    cb.returnToLive();
    cb.resetAllFaults();
    cb.setFirmwareOpen(false);
    cb.setMode("AUTO_TRAJECTORY");
    cb.setPreset("PICK_AND_PLACE");
    cb.setSpeedMultiplier(1.35);
    cb.setDualArmSync(false);
    cb.setXrayMode(false);
    cb.setReachEnvelopeEnabled(false);
    cb.setWristCamOpen(false);
    cb.setThemeId("KUKA_ORANGE");
    cb.setMultiObstacleGauntlet(false);
    cb.setObstacleActive(false);

    stageTriggeredRef.current = -1;
    firmwareOpenedRef.current = false;
    stage5ClearedRef.current = false;
    activeRef.current = true;
    demoCameraRef.current.active = true;
    setAutoDemoActive(true);
  }, []);

  const toggleAutoDemo = useCallback(() => {
    if (activeRef.current) {
      stopAutoDemo();
    } else {
      startAutoDemo();
    }
  }, [startAutoDemo, stopAutoDemo]);

  // 'H' keyboard shortcut for Clean Recording Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }
      if (e.key === "h" || e.key === "H") {
        setCleanRecordingMode((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // 24-second Choreography Loop
  useEffect(() => {
    if (!autoDemoActive) return;
    const startTime = performance.now();
    let rafId = 0;
    let lastUiTick = 0;

    const step = (now: number) => {
      if (!activeRef.current) return;
      const elapsed = ((now - startTime) / 1000) % AUTO_DEMO_DURATION_SEC;
      const sIdx = getStageIndex(elapsed);
      const cb = callbacksRef.current;

      // Update camera target smoothly every frame
      const cam = evaluateDemoCamera(elapsed);
      demoCameraRef.current = {
        active: true,
        pos: cam.pos,
        target: cam.target,
      };

      // Stage entry actions
      if (stageTriggeredRef.current !== sIdx) {
        stageTriggeredRef.current = sIdx;

        if (sIdx === 0) {
          firmwareOpenedRef.current = false;
          stage5ClearedRef.current = false;
          cb.resetAllFaults();
          cb.setFirmwareOpen(false);
          cb.setXrayMode(false);
          cb.setReachEnvelopeEnabled(false);
          cb.setWristCamOpen(false);
          cb.setDualArmSync(false);
          cb.setMultiObstacleGauntlet(false);
          cb.setObstacleActive(false);
          cb.setThemeId("KUKA_ORANGE");
          cb.setMode("AUTO_TRAJECTORY");
          cb.setPreset("PICK_AND_PLACE");
          cb.setSpeedMultiplier(1.35);
        } else if (sIdx === 1) {
          cb.setDualArmSync(true);
          cb.setWristCamOpen(true);
          cb.setSpeedMultiplier(1.25);
        } else if (sIdx === 2) {
          cb.setDualArmSync(false);
          cb.setWristCamOpen(false);
          cb.setReachEnvelopeEnabled(true);
          cb.setXrayMode(true);
          cb.setThemeId("CYBER_NEON");
          cb.setSpeedMultiplier(1.2);
        } else if (sIdx === 3) {
          cb.setXrayMode(false);
          cb.setReachEnvelopeEnabled(false);
          cb.setThemeId("KUKA_ORANGE");
          cb.setSpeedMultiplier(1.1);
          cb.setMultiObstacleGauntlet(true);
        } else if (sIdx === 4) {
          cb.setMultiObstacleGauntlet(false);
          cb.setObstacleActive(false);
          cb.setDualArmSync(false);
          cb.triggerThermalSpike();
          firmwareOpenedRef.current = false;
          stage5ClearedRef.current = false;
        }
      }

      // Timed mid-stage triggers in Act 5 (23s - 30s)
      if (sIdx === 4) {
        if (elapsed >= 23.4 && elapsed < 27.6 && !firmwareOpenedRef.current) {
          firmwareOpenedRef.current = true;
          cb.setFirmwareOpen(true);
        }
        if (elapsed >= 27.8 && !stage5ClearedRef.current) {
          stage5ClearedRef.current = true;
          cb.setFirmwareOpen(false);
          cb.resetAllFaults();
        }
      }

      // Sync lightweight UI progress & caption at ~15Hz
      if (now - lastUiTick >= 66) {
        lastUiTick = now;
        const st = STAGES[sIdx];
        setDemoUi({
          active: true,
          elapsedSec: elapsed,
          stageIndex: sIdx,
          stageTitle: st.title,
          stageMetric: st.metric,
        });
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [autoDemoActive]);

  return {
    autoDemoActive,
    cleanRecordingMode,
    toggleCleanRecordingMode: () => setCleanRecordingMode((p) => !p),
    demoUi,
    demoCameraRef,
    toggleAutoDemo,
    stopAutoDemo,
  };
}
