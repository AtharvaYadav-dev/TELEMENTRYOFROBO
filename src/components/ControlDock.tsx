"use client";

import React from "react";
import {
  Activity,
  AlertTriangle,
  Cable,
  Flame,
  Gauge,
  Home,
  Play,
  RotateCcw,
  Sliders,
  WifiOff,
  Zap,
} from "lucide-react";
import {
  BridgeConnectionState,
  FaultFlags,
  JOINT_CONFIGS,
  JointAngles,
  OperatingMode,
  PER_AXIS_COLORS,
  TrajectoryPreset,
} from "@/types/telemetry";

interface ControlDockProps {
  mode: OperatingMode;
  preset: TrajectoryPreset;
  speedMultiplier: number;
  payloadMassKg: number;
  powerWatts: number;
  actualJoints: JointAngles;
  targetJoints: JointAngles;
  faults: FaultFlags;
  bridgeState: BridgeConnectionState;
  onOpenBridgeDrawer: () => void;
  onSpeedChange: (val: number) => void;
  onPayloadChange: (val: number) => void;
  onSelectPreset: (preset: TrajectoryPreset) => void;
  onManualJointChange: (index: number, value: number) => void;
  onTriggerThermalSpike: () => void;
  onTogglePacketDrop: () => void;
  onTriggerTorqueOverload: () => void;
  onResetAllFaults: () => void;
}

const PRESET_ITEMS: {
  id: TrajectoryPreset;
  label: string;
  sub: string;
  icon: React.ReactNode;
}[] = [
  {
    id: "PICK_AND_PLACE",
    label: "Pick & Place Cycle",
    sub: "6-DOF Dual Station",
    icon: <Play className="h-3.5 w-3.5" />,
  },
  {
    id: "LASER_WELD",
    label: "Laser Weld Path",
    sub: "Continuous Seam Track",
    icon: <Activity className="h-3.5 w-3.5" />,
  },
  {
    id: "CALIBRATION_HOME",
    label: "Calibration Home",
    sub: "Zero Reference Pose",
    icon: <Home className="h-3.5 w-3.5" />,
  },
];

export function ControlDock({
  mode,
  preset,
  speedMultiplier,
  payloadMassKg,
  powerWatts,
  actualJoints,
  targetJoints,
  faults,
  bridgeState,
  onOpenBridgeDrawer,
  onSpeedChange,
  onPayloadChange,
  onSelectPreset,
  onManualJointChange,
  onTriggerThermalSpike,
  onTogglePacketDrop,
  onTriggerTorqueOverload,
  onResetAllFaults,
}: ControlDockProps) {
  const anyFault =
    faults.thermalSpikeJ3 ||
    faults.packetDrop ||
    faults.torqueOverload ||
    faults.eStop;

  return (
    <aside className="hud-scroll flex h-full w-full flex-col gap-2 overflow-y-auto border-r border-[#1E293B] border-t border-t-white/10 bg-gradient-to-b from-[#0D1324]/95 via-[#10172B]/90 to-[#140F24]/90 p-2.5 pb-10 backdrop-blur-md">
      {/* Bridge Quick Banner when in SERIAL_BRIDGE mode */}
      {mode === "SERIAL_BRIDGE" && (
        <section className="tactile-card rounded-md bg-gradient-to-br from-cyan-950/60 via-[#0F172A]/90 to-indigo-950/60 p-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
              <Cable className="h-3.5 w-3.5 shrink-0" />
              <span>HIL Bridge</span>
            </div>
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
                bridgeState === "CONNECTED"
                  ? "bg-emerald-500/20 text-emerald-300"
                  : bridgeState === "ERROR" || bridgeState === "UNSUPPORTED"
                  ? "bg-amber-500/20 text-amber-300"
                  : "bg-slate-800 text-slate-400"
              }`}
            >
              {bridgeState}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenBridgeDrawer}
            className="mt-1.5 w-full rounded border border-cyan-400/50 bg-cyan-500/20 py-1 font-mono text-[10px] font-semibold text-cyan-200 transition hover:bg-cyan-500/30"
          >
            Configure USB / WS / .INO
          </button>
        </section>
      )}

      {/* Automated Trajectory Presets (Electric Cyan & Indigo Identity) */}
      <section className="tactile-card rounded-md bg-gradient-to-br from-cyan-950/35 via-[#0B1222]/90 to-indigo-950/40 p-2">
        <div className="mb-1.5 flex items-center justify-between border-b border-cyan-500/25 pb-1">
          <h2 className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-200">
            <Activity className="h-3.5 w-3.5 text-cyan-400" />
            Trajectory Presets
          </h2>
          <span className="rounded bg-indigo-500/20 px-1 font-mono text-[8.5px] font-semibold text-indigo-300">
            AUTO-FK
          </span>
        </div>
        <div className="flex flex-col gap-1">
          {PRESET_ITEMS.map((item) => {
            const active = mode === "AUTO_TRAJECTORY" && preset === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={faults.eStop}
                onClick={() => onSelectPreset(item.id)}
                className={`flex items-center justify-between rounded border px-2 py-1.5 text-left transition ${
                  active
                    ? "border-cyan-400/70 bg-gradient-to-r from-cyan-500/25 to-indigo-500/20 text-cyan-100 shadow-[0_0_14px_rgba(6,182,212,0.2)]"
                    : "border-[#1E293B] bg-[#0F172A]/75 text-slate-300 hover:border-cyan-500/40 hover:bg-indigo-950/40"
                } disabled:cursor-not-allowed disabled:opacity-45`}
              >
                <div className="flex items-center gap-2">
                  <span className={active ? "text-cyan-300" : "text-indigo-400"}>
                    {item.icon}
                  </span>
                  <div>
                    <div className="text-[11px] font-medium leading-tight">
                      {item.label}
                    </div>
                    <div className="font-mono text-[9px] text-slate-400">
                      {item.sub}
                    </div>
                  </div>
                </div>
                {active && (
                  <span className="h-2 w-2 shrink-0 rounded-full bg-cyan-400 shadow-[0_0_8px_#06B6D4]" />
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Dynamics & Load (Vivid Amber-Gold Identity) */}
      <section className="tactile-card rounded-md bg-gradient-to-br from-amber-950/30 via-[#0E1322]/90 to-orange-950/25 p-2">
        <div className="mb-1.5 flex items-center justify-between border-b border-amber-500/25 pb-1">
          <h2 className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-amber-200">
            <Gauge className="h-3.5 w-3.5 text-amber-400" />
            Dynamics & Load
          </h2>
          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[8.5px] font-bold text-amber-300">
            {powerWatts.toFixed(0)}W
          </span>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] text-slate-200">
                Cycle Speed
              </span>
              <span className="font-mono text-[10px] font-bold tabular-nums text-amber-300">
                {speedMultiplier.toFixed(2)}x
              </span>
            </div>
            <div className="relative flex items-center">
              <div className="pointer-events-none absolute h-1.5 w-full overflow-hidden rounded-full bg-[#090D16]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-400"
                  style={{
                    width: `${((speedMultiplier - 0.25) / 1.75) * 100}%`,
                  }}
                />
              </div>
              <input
                type="range"
                min={0.25}
                max={2.0}
                step={0.05}
                value={speedMultiplier}
                onChange={(e) => onSpeedChange(parseFloat(e.target.value))}
                className="kinetix-slider relative z-10 w-full"
                aria-label="Cycle Speed Multiplier"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] text-slate-200">
                Payload Mass
              </span>
              <span className="font-mono text-[10px] font-bold tabular-nums text-orange-300">
                {payloadMassKg.toFixed(1)} kg
              </span>
            </div>
            <div className="relative flex items-center">
              <div className="pointer-events-none absolute h-1.5 w-full overflow-hidden rounded-full bg-[#090D16]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-yellow-400 to-orange-500"
                  style={{ width: `${(payloadMassKg / 5.0) * 100}%` }}
                />
              </div>
              <input
                type="range"
                min={0.0}
                max={5.0}
                step={0.1}
                value={payloadMassKg}
                onChange={(e) => onPayloadChange(parseFloat(e.target.value))}
                className="kinetix-slider relative z-10 w-full"
                aria-label="Payload Mass kg"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Multi-Color Per-Axis Joint Kinematics (J1-J6) */}
      <section className="tactile-card rounded-md bg-gradient-to-br from-[#0F172A]/95 via-[#131932]/85 to-[#0F172A]/95 p-2">
        <div className="mb-1.5 flex items-center justify-between border-b border-violet-500/25 pb-1">
          <h2 className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-violet-200">
            <Sliders className="h-3.5 w-3.5 text-violet-400" />
            Joint Kinematics
          </h2>
          <span
            className={`font-mono text-[9px] font-semibold ${
              mode === "MANUAL_FK"
                ? "text-sky-400"
                : mode === "IK_TARGET"
                ? "text-pink-400"
                : "text-emerald-400"
            }`}
          >
            {mode === "MANUAL_FK"
              ? "MANUAL"
              : mode === "IK_TARGET"
              ? "IK TARGET"
              : "TRACKING"}
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          {JOINT_CONFIGS.map((joint, idx) => {
            const actual = actualJoints[idx] ?? 0;
            const target = targetJoints[idx] ?? 0;
            const axisColor = PER_AXIS_COLORS[idx] ?? PER_AXIS_COLORS[0];
            const isJ3Fault =
              idx === 2 && (faults.thermalSpikeJ3 || faults.torqueOverload);
            const isJ2Fault = idx === 1 && faults.torqueOverload;
            const hasFault = isJ3Fault || isJ2Fault;
            const barPct = ((actual + 180) / 360) * 100;

            return (
              <div key={joint.id} className="flex flex-col gap-0.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1">
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: axisColor.hex }}
                    />
                    <span
                      className={`font-mono text-[10px] font-semibold ${
                        hasFault ? "text-amber-300" : "text-slate-200"
                      }`}
                    >
                      {joint.name}
                    </span>
                    <span className="rounded bg-[#090D16] px-1 font-mono text-[8px] text-slate-400">
                      {joint.axis}
                    </span>
                  </div>
                  <span
                    className={`font-mono text-[10.5px] font-semibold tabular-nums ${
                      hasFault ? "text-amber-300" : axisColor.text
                    }`}
                  >
                    {actual >= 0 ? "+" : ""}
                    {actual.toFixed(1)}°
                  </span>
                </div>
                <div className="relative flex items-center">
                  <div className="pointer-events-none absolute h-1.5 w-full overflow-hidden rounded-full bg-[#090D16]">
                    <div
                      className={`h-full rounded-full ${
                        hasFault ? "bg-red-500" : axisColor.bar
                      } opacity-75`}
                      style={{ width: `${Math.max(2, Math.min(100, barPct))}%` }}
                    />
                  </div>
                  <input
                    type="range"
                    min={joint.min}
                    max={joint.max}
                    step={0.5}
                    disabled={faults.eStop}
                    value={mode === "MANUAL_FK" ? target : actual}
                    onChange={(e) =>
                      onManualJointChange(idx, parseFloat(e.target.value))
                    }
                    className="kinetix-slider relative z-10 w-full"
                    aria-label={joint.name}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Fault Injection & Stress Test Panel (Neon Crimson/Rose & Amber Identity) */}
      <section className="tactile-card mt-auto rounded-md bg-gradient-to-br from-rose-950/35 via-[#130D1B]/90 to-amber-950/25 p-2">
        <div className="mb-1.5 flex items-center justify-between border-b border-rose-500/30 pb-1">
          <h2 className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-rose-200">
            <AlertTriangle className="h-3.5 w-3.5 text-rose-400" />
            Fault Injection
          </h2>
          <span
            className={`rounded px-1.5 py-0.5 font-mono text-[8.5px] font-bold ${
              anyFault
                ? "animate-pulse bg-rose-500/25 text-rose-200 ring-1 ring-rose-500/50"
                : "bg-emerald-500/15 text-emerald-300"
            }`}
          >
            {anyFault ? "FAULT ACTIVE" : "IDLE"}
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            onClick={onTriggerThermalSpike}
            className={`flex w-full items-start justify-between gap-2 rounded border px-2 py-1.5 text-left transition ${
              faults.thermalSpikeJ3
                ? "border-amber-400/80 bg-amber-500/20 text-amber-100 ring-1 ring-amber-400/40"
                : "border-[#1E293B] bg-[#0F172A]/80 text-slate-200 hover:border-amber-500/50"
            }`}
          >
            <div className="flex items-start gap-1.5">
              <Flame className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <div className="whitespace-normal font-mono text-[10px] leading-tight">
                <div className="font-semibold">Thermal Spike</div>
                <div className="text-[9px] text-slate-400">
                  J3 Servo 88°C+ Derate
                </div>
              </div>
            </div>
            <span
              className={`mt-0.5 shrink-0 rounded px-1 py-0.5 font-mono text-[8px] font-bold ${
                faults.thermalSpikeJ3
                  ? "bg-amber-500/30 text-amber-200"
                  : "bg-slate-800 text-slate-400"
              }`}
            >
              {faults.thermalSpikeJ3 ? "ACTIVE" : "IDLE"}
            </span>
          </button>

          <button
            type="button"
            onClick={onTogglePacketDrop}
            className={`flex w-full items-start justify-between gap-2 rounded border px-2 py-1.5 text-left transition ${
              faults.packetDrop
                ? "border-amber-400/80 bg-amber-500/20 text-amber-100 ring-1 ring-amber-400/40"
                : "border-[#1E293B] bg-[#0F172A]/80 text-slate-200 hover:border-amber-500/50"
            }`}
          >
            <div className="flex items-start gap-1.5">
              <WifiOff className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <div className="whitespace-normal font-mono text-[10px] leading-tight">
                <div className="font-semibold">Packet Drop / Latency</div>
                <div className="text-[9px] text-slate-400">
                  Inject 250ms UART Jitter
                </div>
              </div>
            </div>
            <span
              className={`mt-0.5 shrink-0 rounded px-1 py-0.5 font-mono text-[8px] font-bold ${
                faults.packetDrop
                  ? "bg-amber-500/30 text-amber-200"
                  : "bg-slate-800 text-slate-400"
              }`}
            >
              {faults.packetDrop ? "ACTIVE" : "IDLE"}
            </span>
          </button>

          <button
            type="button"
            onClick={onTriggerTorqueOverload}
            className={`flex w-full items-start justify-between gap-2 rounded border px-2 py-1.5 text-left transition ${
              faults.torqueOverload
                ? "border-rose-500/80 bg-rose-500/25 text-rose-100 ring-1 ring-rose-500/50"
                : "border-[#1E293B] bg-[#0F172A]/80 text-slate-200 hover:border-rose-500/50"
            }`}
          >
            <div className="flex items-start gap-1.5">
              <Zap className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
              <div className="whitespace-normal font-mono text-[10px] leading-tight">
                <div className="font-semibold">Torque Overload</div>
                <div className="text-[9px] text-slate-400">
                  Simulate Axis Collision
                </div>
              </div>
            </div>
            <span
              className={`mt-0.5 shrink-0 rounded px-1 py-0.5 font-mono text-[8px] font-bold ${
                faults.torqueOverload
                  ? "bg-rose-500/30 text-rose-200"
                  : "bg-slate-800 text-slate-400"
              }`}
            >
              {faults.torqueOverload ? "ACTIVE" : "IDLE"}
            </span>
          </button>

          <button
            type="button"
            onClick={onResetAllFaults}
            className="mt-0.5 flex items-center justify-center gap-1.5 rounded border border-emerald-400/50 bg-emerald-500/15 px-2 py-1.5 font-mono text-[10px] font-bold text-emerald-200 transition hover:bg-emerald-500/25"
          >
            <RotateCcw className="h-3 w-3" />
            Reset All Faults
          </button>
        </div>
      </section>
    </aside>
  );
}
