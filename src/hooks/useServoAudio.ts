"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LiveTelemetryState } from "@/hooks/useTelemetryEngine";
import { FaultFlags, LidarZoneStatus } from "@/types/telemetry";

export function useServoAudio({
  liveRef,
  faults,
  lidarStatus,
  gripperClosed,
}: {
  liveRef: React.RefObject<LiveTelemetryState>;
  faults: FaultFlags;
  lidarStatus: LidarZoneStatus;
  gripperClosed: boolean;
}) {
  const [sfxEnabled, setSfxEnabled] = useState(false);

  const ctxRef = useRef<AudioContext | null>(null);
  const oscMainRef = useRef<OscillatorNode | null>(null);
  const oscHarmonicRef = useRef<OscillatorNode | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const servoGainRef = useRef<GainNode | null>(null);

  const prevGripperRef = useRef(gripperClosed);
  const prevAlertSigRef = useRef("");

  const ensureContext = useCallback(() => {
    if (ctxRef.current) return ctxRef.current;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.35;
    masterGain.connect(ctx.destination);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 1400;
    filter.Q.value = 1.2;

    const servoGain = ctx.createGain();
    servoGain.gain.value = 0;

    const oscMain = ctx.createOscillator();
    oscMain.type = "triangle";
    oscMain.frequency.value = 220;

    const oscHarm = ctx.createOscillator();
    oscHarm.type = "sine";
    oscHarm.frequency.value = 440;

    const harmGain = ctx.createGain();
    harmGain.gain.value = 0.25;

    oscMain.connect(filter);
    oscHarm.connect(harmGain);
    harmGain.connect(filter);
    filter.connect(servoGain);
    servoGain.connect(masterGain);

    oscMain.start();
    oscHarm.start();

    ctxRef.current = ctx;
    masterGainRef.current = masterGain;
    servoGainRef.current = servoGain;
    oscMainRef.current = oscMain;
    oscHarmonicRef.current = oscHarm;
    return ctx;
  }, []);

  const toggleSfx = useCallback(() => {
    setSfxEnabled((prev) => {
      const next = !prev;
      if (next) {
        const ctx = ensureContext();
        if (ctx && ctx.state === "suspended") {
          void ctx.resume();
        }
      } else if (servoGainRef.current && ctxRef.current) {
        servoGainRef.current.gain.setTargetAtTime(
          0,
          ctxRef.current.currentTime,
          0.03
        );
      }
      return next;
    });
  }, [ensureContext]);

  // Continuous pitch & gain modulation for servo whine
  useEffect(() => {
    if (!sfxEnabled) return;
    let rafId = 0;
    const update = () => {
      const ctx = ctxRef.current;
      const oscMain = oscMainRef.current;
      const oscHarm = oscHarmonicRef.current;
      const sGain = servoGainRef.current;
      const live = liveRef.current;

      if (ctx && oscMain && oscHarm && sGain && live) {
        const now = ctx.currentTime;
        const vel =
          live.faults.eStop || live.lidarStatus === "CRITICAL"
            ? 0
            : Math.min(2.0, live.totalVelNorm);
        const freq = 195 + vel * 210;
        const targetGain = vel > 0.03 ? Math.min(0.055, 0.01 + vel * 0.025) : 0;

        oscMain.frequency.setTargetAtTime(freq, now, 0.04);
        oscHarm.frequency.setTargetAtTime(freq * 2.02, now, 0.04);
        sGain.gain.setTargetAtTime(targetGain, now, 0.05);
      }
      rafId = requestAnimationFrame(update);
    };
    rafId = requestAnimationFrame(update);
    return () => cancelAnimationFrame(rafId);
  }, [liveRef, sfxEnabled]);

  // Pneumatic gripper click transient
  useEffect(() => {
    if (prevGripperRef.current === gripperClosed) return;
    prevGripperRef.current = gripperClosed;
    if (!sfxEnabled || !ctxRef.current || !masterGainRef.current) return;

    const ctx = ctxRef.current;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(gripperClosed ? 1400 : 980, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.026);

    clickGain.gain.setValueAtTime(0.08, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);

    osc.connect(clickGain);
    clickGain.connect(masterGainRef.current);
    osc.start(now);
    osc.stop(now + 0.032);
  }, [gripperClosed, sfxEnabled]);

  // Subtle double-beep on fault or LiDAR breach
  useEffect(() => {
    const sig = `${faults.thermalSpikeJ3}-${faults.torqueOverload}-${faults.eStop}-${lidarStatus}`;
    if (prevAlertSigRef.current === "") {
      prevAlertSigRef.current = sig;
      return;
    }
    if (prevAlertSigRef.current === sig) return;
    const prevSig = prevAlertSigRef.current;
    prevAlertSigRef.current = sig;

    const hasNewAlert =
      (faults.thermalSpikeJ3 ||
        faults.torqueOverload ||
        faults.eStop ||
        lidarStatus !== "CLEAR") &&
      sig !== prevSig;

    if (!hasNewAlert || !sfxEnabled || !ctxRef.current || !masterGainRef.current) {
      return;
    }

    const ctx = ctxRef.current;
    const now = ctx.currentTime;
    [0, 0.11].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(idx === 0 ? 860 : 1140, now + offset);
      g.gain.setValueAtTime(0.07, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.075);
      osc.connect(g);
      g.connect(masterGainRef.current!);
      osc.start(now + offset);
      osc.stop(now + offset + 0.08);
    });
  }, [faults, lidarStatus, sfxEnabled]);

  useEffect(() => {
    return () => {
      if (ctxRef.current) {
        void ctxRef.current.close();
        ctxRef.current = null;
      }
    };
  }, []);

  return { sfxEnabled, toggleSfx };
}
