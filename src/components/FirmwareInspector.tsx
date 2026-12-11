"use client";

import React, { useEffect, useRef } from "react";
import { Cpu, X } from "lucide-react";
import { FirmwareFocusBlock } from "@/hooks/useTelemetryEngine";
import { FaultFlags, LidarZoneStatus } from "@/types/telemetry";

interface FirmwareInspectorProps {
  open: boolean;
  onClose: () => void;
  focusBlock: FirmwareFocusBlock;
  speedMultiplier: number;
  payloadMassKg: number;
  current: number;
  temp: number;
  faults: FaultFlags;
  lidarStatus: LidarZoneStatus;
  lidarDistance: number;
  rerouteLiftM: number;
}

export function FirmwareInspector({
  open,
  onClose,
  focusBlock,
  speedMultiplier,
  payloadMassKg,
  current,
  temp,
  faults,
  lidarStatus,
  lidarDistance,
  rerouteLiftM,
}: FirmwareInspectorProps) {
  const ikRef = useRef<HTMLDivElement>(null);
  const focRef = useRef<HTMLDivElement>(null);
  const thermalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const target =
      focusBlock === "IK_PLANNER"
        ? ikRef.current
        : focusBlock === "FOC_LOOP"
        ? focRef.current
        : thermalRef.current;
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [focusBlock, open]);

  if (!open) return null;

  const derateFactor =
    faults.thermalSpikeJ3 || temp >= 85 ? 0.52 : 1.0;
  const iqLimit = (8.5 + payloadMassKg * 1.45).toFixed(2);
  const lidarThrottle =
    lidarStatus === "CRITICAL" ? 0.0 : lidarStatus === "WARNING" ? 0.35 : 1.0;

  return (
    <aside className="fixed top-12 right-0 bottom-0 z-40 flex w-full max-w-[460px] flex-col border-l border-cyan-500/35 bg-[#090D16]/95 shadow-2xl backdrop-blur-xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#1E293B] bg-[#111827]/90 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-cyan-400" />
          <div>
            <h2 className="font-mono text-xs font-bold tracking-wider text-slate-100">
              STM32H743 // FreeRTOS FIRMWARE C++
            </h2>
            <p className="font-mono text-[9.5px] text-slate-400">
              Live RTOS task bindings (kinetix6_ctrl.cpp • 1kHz FOC / 60Hz IK)
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded border border-[#1E293B] bg-[#090D16] p-1 text-slate-400 hover:text-slate-200"
          aria-label="Close Firmware C++ Inspector"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Reactive C++ Code Blocks */}
      <div className="hud-scroll flex-1 space-y-3 overflow-y-auto p-3 font-mono text-[10.5px] leading-[1.55]">
        {/* Block 1: Inverse Kinematics & Parabolic Obstacle Rerouting */}
        <div
          ref={ikRef}
          className={`rounded-md border p-2.5 transition ${
            focusBlock === "IK_PLANNER"
              ? "border-cyan-400/70 bg-cyan-950/20 shadow-[0_0_18px_rgba(0,229,255,0.12)]"
              : "border-[#1E293B] bg-[#0d1322]"
          }`}
        >
          <div className="mb-1.5 flex items-center justify-between border-b border-[#1E293B] pb-1">
            <span className="font-bold text-cyan-300">
              [TASK_01] vTaskInverseKinematics()
            </span>
            <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-[9px] text-cyan-300">
              {lidarStatus === "WARNING" ? "REROUTE_35" : "60Hz PLANNER"}
            </span>
          </div>

          <pre className="whitespace-pre-wrap text-slate-300">
            <span className="text-purple-400">void</span>{" "}
            <span className="text-sky-300">vTaskInverseKinematics</span>(
            <span className="text-purple-400">void</span>* pv) {"{\n"}
            {"  "}float speed_scale ={" "}
            <span className="text-amber-300">
              {speedMultiplier.toFixed(2)}f
            </span>{" "}
            * <span className="text-amber-300">{lidarThrottle.toFixed(2)}f</span>;
            {"\n"}
            <span className="block rounded bg-cyan-500/10 px-1 text-cyan-200">
              {`  // LIVE: cycle_speed = ${speedMultiplier.toFixed(2)}x | lidar_r = ${lidarDistance.toFixed(2)}m`}
            </span>
            {"  "}if (lidar_dist &lt;{" "}
            <span className="text-amber-300">1.55f</span> &amp;&amp; lidar_dist &gt;={" "}
            <span className="text-amber-300">1.05f</span>) {"{\n"}
            {"    "}tcp_target.y +={" "}
            <span className="text-emerald-300">computeParabolicLift</span>
            (tcp_target, obs_pos);
            {"\n"}
            <span className="block rounded bg-emerald-500/10 px-1 text-emerald-300">
              {`    // LIVE: Z_CLEARANCE = +${rerouteLiftM.toFixed(2)}m [${lidarStatus === "WARNING" ? "ACTIVE" : "STANDBY"}]`}
            </span>
            {"  }\n"}
            {"  "}solve6DofClosedFormIK(tcp_target, &amp;q_setpoint);{"\n"}
            {"}"}
          </pre>
        </div>

        {/* Block 2: FOC Motor Current & Payload Gravity Compensation */}
        <div
          ref={focRef}
          className={`rounded-md border p-2.5 transition ${
            focusBlock === "FOC_LOOP"
              ? "border-pink-400/70 bg-pink-950/20 shadow-[0_0_18px_rgba(236,72,153,0.12)]"
              : "border-[#1E293B] bg-[#0d1322]"
          }`}
        >
          <div className="mb-1.5 flex items-center justify-between border-b border-[#1E293B] pb-1">
            <span className="font-bold text-pink-300">
              [TASK_02] vTaskFocCurrentLoop()
            </span>
            <span className="rounded bg-pink-500/15 px-1.5 py-0.5 text-[9px] text-pink-300">
              {faults.torqueOverload ? "OVERLOAD TRIP" : "1kHz FOC"}
            </span>
          </div>

          <pre className="whitespace-pre-wrap text-slate-300">
            <span className="text-purple-400">void</span>{" "}
            <span className="text-sky-300">vTaskFocCurrentLoop</span>(
            <span className="text-purple-400">float</span> payload_kg) {"{\n"}
            {"  "}float g_ff = computeGravityTorque(q_meas,{" "}
            <span className="text-amber-300">{payloadMassKg.toFixed(1)}f</span>
            );{"\n"}
            {"  "}float iq_cmd = clamp(pid_vel + g_ff, -
            <span className="text-amber-300">{iqLimit}f</span>,{" "}
            <span className="text-amber-300">{iqLimit}f</span>);{"\n"}
            <span className="block rounded bg-pink-500/10 px-1 text-pink-200">
              {`  // LIVE: payload_kg = ${payloadMassKg.toFixed(1)}f -> Iq_limit = ${iqLimit}A | bus_I = ${current.toFixed(2)}A`}
            </span>
            {"  "}if (iq_meas &gt;{" "}
            <span className="text-red-400">18.0f</span>) {"{\n"}
            {"    "}rtos_set_fault(ERR_TORQUE_OVERLOAD);{"\n"}
            <span
              className={`block rounded px-1 ${
                faults.torqueOverload
                  ? "bg-red-500/20 text-red-300"
                  : "text-slate-500"
              }`}
            >
              {`    // LIVE: TORQUE_OVERLOAD = ${faults.torqueOverload ? "TRUE [FAULT]" : "FALSE"}`}
            </span>
            {"  }\n"}
            {"}"}
          </pre>
        </div>

        {/* Block 3: Thermal Derating & Hardware E-Stop Supervisor */}
        <div
          ref={thermalRef}
          className={`rounded-md border p-2.5 transition ${
            focusBlock === "THERMAL_SUPERVISOR"
              ? "border-amber-400/70 bg-amber-950/20 shadow-[0_0_18px_rgba(245,158,11,0.12)]"
              : "border-[#1E293B] bg-[#0d1322]"
          }`}
        >
          <div className="mb-1.5 flex items-center justify-between border-b border-[#1E293B] pb-1">
            <span className="font-bold text-amber-300">
              [TASK_03] vTaskThermalSafetySupervisor()
            </span>
            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] text-amber-300">
              {faults.eStop
                ? "E-STOP"
                : faults.thermalSpikeJ3 || temp >= 85
                ? "DERATED"
                : "GUARD OK"}
            </span>
          </div>

          <pre className="whitespace-pre-wrap text-slate-300">
            <span className="text-purple-400">void</span>{" "}
            <span className="text-sky-300">vTaskThermalSupervisor</span>(){" {\n"}
            {"  "}float t_j3 = readNtcCelsius(ADC_CH_J3);{"\n"}
            {"  "}if (t_j3 &gt;= <span className="text-amber-300">85.0f</span>)
            {" {\n"}
            {"    "}torque_derate ={" "}
            <span className="text-amber-300">{derateFactor.toFixed(2)}f</span>;
            {"\n"}
            <span
              className={`block rounded px-1 ${
                faults.thermalSpikeJ3 || temp >= 85
                  ? "bg-amber-500/20 text-amber-200"
                  : "text-slate-400"
              }`}
            >
              {`    // LIVE: T_j3 = ${temp.toFixed(1)}C -> derate = ${derateFactor.toFixed(2)}f [${faults.thermalSpikeJ3 || temp >= 85 ? "THROTTLED" : "NOMINAL"}]`}
            </span>
            {"  }\n"}
            {"  "}if (gpio_estop_latched) engageHardwareBrakes();{"\n"}
            {"}"}
          </pre>
        </div>
      </div>
    </aside>
  );
}
