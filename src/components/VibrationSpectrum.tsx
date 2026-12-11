"use client";

import React, { useEffect, useRef } from "react";
import { LiveTelemetryState } from "@/hooks/useTelemetryEngine";

interface VibrationSpectrumProps {
  liveRef: React.RefObject<LiveTelemetryState>;
  powerWatts: number;
  efficiencyPct: number;
}

const BAND_COUNT = 16;

export function VibrationSpectrum({
  liveRef,
  powerWatts,
  efficiencyPct,
}: VibrationSpectrumProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const smoothed = new Float32Array(BAND_COUNT);
    let rafId = 0;
    let width = 240;
    let height = 42;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const draw = (now: number) => {
      const live = liveRef.current;
      ctx.clearRect(0, 0, width, height);

      const t = now * 0.001;
      const vel = live ? Math.min(2.0, live.totalVelNorm) : 0.2;
      const payload = live ? live.payloadMassKg / 5.0 : 0.3;
      const overload = live?.faults.torqueOverload ? 1.0 : 0.0;
      const estop = live?.faults.eStop || live?.lidarStatus === "CRITICAL";

      const barGap = 3;
      const barWidth = Math.max(
        3,
        (width - barGap * (BAND_COUNT - 1)) / BAND_COUNT
      );

      for (let i = 0; i < BAND_COUNT; i++) {
        const freqNorm = i / (BAND_COUNT - 1);
        let energy = 0.04;
        if (!estop) {
          // Fundamental drive harmonic (low bands) + gear mesh (mid) + overload chatter (high)
          const lowMode = Math.exp(-Math.pow((freqNorm - 0.15) * 4.5, 2)) * (0.28 + vel * 0.55 + payload * 0.22);
          const midMode = Math.exp(-Math.pow((freqNorm - 0.48) * 5.0, 2)) * (0.14 + vel * 0.42);
          const highFault = Math.exp(-Math.pow((freqNorm - 0.82) * 4.2, 2)) * (overload * 0.92 + vel * 0.12);
          const ripple = 0.06 * Math.abs(Math.sin(t * (7 + i * 1.4) + i));
          energy = Math.min(1, lowMode + midMode + highFault + ripple);
        }
        smoothed[i] += (energy - smoothed[i]) * 0.25;

        const barH = Math.max(2, smoothed[i] * (height - 4));
        const x = i * (barWidth + barGap);
        const y = height - barH;

        const grad = ctx.createLinearGradient(0, height, 0, 0);
        grad.addColorStop(0, "#06B6D4");
        grad.addColorStop(0.55, "#8B5CF6");
        grad.addColorStop(1, overload > 0.5 ? "#EF4444" : "#EC4899");

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, 1.5);
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [liveRef]);

  return (
    <div className="tactile-card rounded-md bg-gradient-to-br from-[#0F172A]/95 via-[#17153B]/80 to-[#0F172A]/95 px-2.5 py-2">
      <div className="mb-1.5 flex items-center justify-between border-b border-violet-500/25 pb-1">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-violet-200">
          Servo FFT & Efficiency
        </span>
        <span className="font-mono text-[9px] text-cyan-300">20Hz–1.6kHz</span>
      </div>

      {/* Power Draw (W) & Efficiency (%) Gauge */}
      <div className="mb-1.5 grid grid-cols-2 gap-1.5">
        <div className="rounded border border-amber-500/30 bg-[#090D16]/80 px-2 py-1">
          <div className="font-mono text-[8px] uppercase text-amber-300/80">
            Bus Power
          </div>
          <div className="font-mono text-[11px] font-bold tabular-nums text-amber-300">
            {powerWatts.toFixed(0)}
            <span className="ml-0.5 text-[9px] text-slate-400">W</span>
          </div>
        </div>
        <div className="rounded border border-emerald-500/30 bg-[#090D16]/80 px-2 py-1">
          <div className="font-mono text-[8px] uppercase text-emerald-300/80">
            Drive Eff.
          </div>
          <div className="font-mono text-[11px] font-bold tabular-nums text-emerald-300">
            {efficiencyPct.toFixed(1)}
            <span className="ml-0.5 text-[9px] text-slate-400">%</span>
          </div>
        </div>
      </div>

      <canvas ref={canvasRef} className="block h-[42px] w-full" />
    </div>
  );
}
