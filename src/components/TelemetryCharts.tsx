"use client";

import React, { useEffect, useRef } from "react";
import { TelemetryHistoryPoint } from "@/types/telemetry";

interface SparklineCardProps {
  label: string;
  unit: string;
  value: number;
  decimals: number;
  historyRef: React.RefObject<TelemetryHistoryPoint[]>;
  accessor: (pt: TelemetryHistoryPoint) => number;
  minVal: number;
  maxVal: number;
  warnThreshold?: number;
  critThreshold?: number;
  gradientStops: readonly [string, string, string];
  accentClass: string;
}

function SparklineCanvas({
  historyRef,
  accessor,
  minVal,
  maxVal,
  warnThreshold,
  gradientStops,
}: Omit<
  SparklineCardProps,
  "label" | "unit" | "value" | "decimals" | "critThreshold" | "accentClass"
>) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let width = 240;
    let height = 46;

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

    const draw = () => {
      const points = historyRef.current ?? [];
      ctx.clearRect(0, 0, width, height);

      // Subtle baseline grid
      ctx.strokeStyle = "rgba(30, 41, 59, 0.7)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, height * 0.5);
      ctx.lineTo(width, height * 0.5);
      ctx.stroke();

      if (points.length >= 2) {
        let localMax = maxVal;
        for (let i = 0; i < points.length; i++) {
          const v = accessor(points[i]);
          if (v > localMax) localMax = v * 1.1;
        }
        const span = Math.max(0.001, localMax - minVal);
        const latestVal = accessor(points[points.length - 1]);

        if (warnThreshold !== undefined && warnThreshold <= localMax) {
          const ty =
            height -
            ((warnThreshold - minVal) / span) * (height - 8) -
            4;
          ctx.save();
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = "rgba(245, 158, 11, 0.42)";
          ctx.beginPath();
          ctx.moveTo(0, ty);
          ctx.lineTo(width, ty);
          ctx.stroke();
          ctx.restore();
        }

        // Multi-stop horizontal neon stroke gradient
        const strokeGrad = ctx.createLinearGradient(0, 0, width, 0);
        strokeGrad.addColorStop(0, gradientStops[0]);
        strokeGrad.addColorStop(0.55, gradientStops[1]);
        strokeGrad.addColorStop(1, gradientStops[2]);

        const stepX = width / Math.max(1, points.length - 1);
        ctx.beginPath();
        for (let i = 0; i < points.length; i++) {
          const v = accessor(points[i]);
          const norm = Math.max(0, Math.min(1, (v - minVal) / span));
          const x = i * stepX;
          const y = height - norm * (height - 8) - 4;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        ctx.save();
        ctx.shadowColor = gradientStops[2];
        ctx.shadowBlur = 7;
        ctx.strokeStyle = strokeGrad;
        ctx.lineWidth = 1.9;
        ctx.lineJoin = "round";
        ctx.stroke();
        ctx.restore();

        // Glowing translucent area fill below curve
        ctx.lineTo(width, height);
        ctx.lineTo(0, height);
        ctx.closePath();
        const fillGrad = ctx.createLinearGradient(0, 0, 0, height);
        fillGrad.addColorStop(0, `${gradientStops[2]}44`);
        fillGrad.addColorStop(0.55, `${gradientStops[1]}22`);
        fillGrad.addColorStop(1, `${gradientStops[0]}00`);
        ctx.fillStyle = fillGrad;
        ctx.fill();

        // Glowing endpoint bead
        const lastNorm = Math.max(
          0,
          Math.min(1, (latestVal - minVal) / span)
        );
        const lastY = height - lastNorm * (height - 8) - 4;
        ctx.beginPath();
        ctx.arc(width - 2.5, lastY, 2.7, 0, Math.PI * 2);
        ctx.fillStyle = gradientStops[2];
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [accessor, gradientStops, historyRef, maxVal, minVal, warnThreshold]);

  return <canvas ref={canvasRef} className="block h-[46px] w-full" />;
}

function SparklineCard(props: SparklineCardProps) {
  const {
    label,
    unit,
    value,
    decimals,
    warnThreshold,
    critThreshold,
    accentClass,
  } = props;

  let valueColor = accentClass;
  if (critThreshold !== undefined && value >= critThreshold) {
    valueColor = "text-red-400";
  } else if (warnThreshold !== undefined && value >= warnThreshold) {
    valueColor = "text-amber-400";
  }

  return (
    <div className="tactile-card rounded-md bg-gradient-to-br from-[#0F172A]/95 via-[#18163A]/75 to-[#0F172A]/95 px-2.5 py-1.5">
      <div className="mb-1 flex items-baseline justify-between border-b border-indigo-500/25 pb-1">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-indigo-200">
          {label}
        </span>
        <span
          className={`font-mono text-xs font-semibold tabular-nums ${valueColor}`}
        >
          {value.toFixed(decimals)}
          <span className="ml-0.5 text-[10px] text-slate-500">{unit}</span>
        </span>
      </div>
      <SparklineCanvas
        historyRef={props.historyRef}
        accessor={props.accessor}
        minVal={props.minVal}
        maxVal={props.maxVal}
        warnThreshold={props.warnThreshold}
        gradientStops={props.gradientStops}
      />
    </div>
  );
}

interface TelemetryChartsProps {
  historyRef: React.RefObject<TelemetryHistoryPoint[]>;
  current: number;
  temp: number;
  jitter: number;
}

const getCurrent = (pt: TelemetryHistoryPoint) => pt.current;
const getTemp = (pt: TelemetryHistoryPoint) => pt.temp;
const getJitter = (pt: TelemetryHistoryPoint) => pt.jitter;

const CURRENT_GRADIENT = ["#00E5FF", "#A855F7", "#EC4899"] as const;
const TEMP_GRADIENT = ["#10B981", "#F59E0B", "#EF4444"] as const;
const JITTER_GRADIENT = ["#00E5FF", "#10B981", "#F59E0B"] as const;

export function TelemetryCharts({
  historyRef,
  current,
  temp,
  jitter,
}: TelemetryChartsProps) {
  return (
    <div className="flex flex-col gap-2">
      <SparklineCard
        label="Motor Current"
        unit="A"
        value={current}
        decimals={2}
        historyRef={historyRef}
        accessor={getCurrent}
        minVal={0}
        maxVal={14}
        warnThreshold={12}
        critThreshold={16}
        gradientStops={CURRENT_GRADIENT}
        accentClass="text-pink-300"
      />
      <SparklineCard
        label="Core Temp (J3)"
        unit="°C"
        value={temp}
        decimals={1}
        historyRef={historyRef}
        accessor={getTemp}
        minVal={30}
        maxVal={100}
        warnThreshold={75}
        critThreshold={88}
        gradientStops={TEMP_GRADIENT}
        accentClass="text-emerald-300"
      />
      <SparklineCard
        label="Loop Jitter"
        unit="ms"
        value={jitter}
        decimals={2}
        historyRef={historyRef}
        accessor={getJitter}
        minVal={0}
        maxVal={2.5}
        warnThreshold={20}
        critThreshold={180}
        gradientStops={JITTER_GRADIENT}
        accentClass="text-cyan-300"
      />
    </div>
  );
}
