"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  Code2,
  Cpu,
  Crosshair,
  Eye,
  EyeOff,
  GitMerge,
  OctagonAlert,
  Play,
  Radio,
  Square,
  Terminal,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useTelemetryEngine } from "@/hooks/useTelemetryEngine";
import { useAutoDemoDirector } from "@/hooks/useAutoDemoDirector";
import { useServoAudio } from "@/hooks/useServoAudio";
import { ControlDock } from "@/components/ControlDock";
import { TelemetryCharts } from "@/components/TelemetryCharts";
import { VibrationSpectrum } from "@/components/VibrationSpectrum";
import { SerialConsole } from "@/components/SerialConsole";
import { BlackboxTimeline } from "@/components/BlackboxTimeline";
import { BridgeDrawer } from "@/components/BridgeDrawer";
import { FirmwareInspector } from "@/components/FirmwareInspector";
import { CommandTerminal } from "@/components/CommandTerminal";
import {
  OperatingMode,
  ROBOT_THEMES,
  RobotThemeId,
} from "@/types/telemetry";

const RoboticArm3D = dynamic(
  () => import("@/components/RoboticArm3D").then((m) => m.RoboticArm3D),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-[#070B14] font-mono text-xs text-cyan-300">
        INITIALIZING WEBGL DIGITAL TWIN...
      </div>
    ),
  }
);

const MODE_OPTIONS: { id: OperatingMode; label: string }[] = [
  { id: "AUTO_TRAJECTORY", label: "AUTO TRAJECTORY" },
  { id: "MANUAL_FK", label: "MANUAL FK" },
  { id: "SERIAL_BRIDGE", label: "SERIAL / WS BRIDGE" },
];

const THEME_LIST = Object.values(ROBOT_THEMES);

export default function HomePage() {
  const {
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
    setMultiObstacleGauntlet,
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
    clearSerialLogs,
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
  } = useTelemetryEngine();

  const { sfxEnabled, toggleSfx } = useServoAudio({
    liveRef,
    faults,
    lidarStatus,
    gripperClosed: uiSnapshot.gripperClosed,
  });

  const [bridgeDrawerOpen, setBridgeDrawerOpen] = useState(false);
  const [firmwareOpen, setFirmwareOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const {
    autoDemoActive,
    cleanRecordingMode,
    toggleCleanRecordingMode,
    demoUi,
    demoCameraRef,
    toggleAutoDemo,
    stopAutoDemo,
  } = useAutoDemoDirector({
    setMode,
    setPreset,
    setSpeedMultiplier,
    setDualArmSync,
    setXrayMode,
    setReachEnvelopeEnabled,
    setWristCamOpen,
    setThemeId,
    setObstacleActive,
    setMultiObstacleGauntlet,
    triggerThermalSpike,
    resetAllFaults,
    setFirmwareOpen,
    returnToLive,
  });

  // Wrap interactive controls so any manual user input gracefully yields Auto Demo
  const withOverride = <T extends unknown[]>(fn: (...args: T) => void) => {
    return (...args: T) => {
      stopAutoDemo();
      fn(...args);
    };
  };

  const activeTheme = ROBOT_THEMES[themeId];

  const handleSelectMode = (nextMode: OperatingMode) => {
    stopAutoDemo();
    setMode(nextMode);
    if (nextMode === "SERIAL_BRIDGE") {
      setBridgeDrawerOpen(true);
    }
  };

  const handleInjectSamplePacket = () => {
    const sample = JSON.stringify({
      ts: uiSnapshot.ts + 1,
      state: "NOMINAL",
      j: [14.5, -28.0, -18.5, 5.0, -44.0, 22.0],
      curr: 3.42,
      temp: 51.4,
      err: 0,
      msg: "UART_RX_TEST_OK",
    });
    ingestExternalJsonLine(sample);
  };

  const healthColor =
    uiSnapshot.health === "CRITICAL"
      ? "border-rose-500/60 bg-rose-500/20 text-rose-200 shadow-[0_0_14px_rgba(244,63,94,0.25)]"
      : uiSnapshot.health === "WARNING"
      ? "border-amber-400/60 bg-amber-500/20 text-amber-200 shadow-[0_0_14px_rgba(245,158,11,0.2)]"
      : "border-emerald-400/50 bg-emerald-500/15 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.18)]";

  const healthDot =
    uiSnapshot.health === "CRITICAL"
      ? "bg-rose-500 animate-ping"
      : uiSnapshot.health === "WARNING"
      ? "bg-amber-400 animate-pulse"
      : "bg-emerald-400";

  const streamStatusText =
    playbackMode !== "LIVE"
      ? `BLACKBOX ${playbackMode}`
      : faults.eStop
      ? `E-STOP ACTIVE • ${uiSnapshot.hz}Hz`
      : lidarStatus === "CRITICAL"
      ? `LIDAR SAFETY HOLD • ${uiSnapshot.hz}Hz`
      : lidarStatus === "WARNING"
      ? `REROUTE_35 • ${uiSnapshot.hz}Hz`
      : faults.torqueOverload
      ? `TORQUE FAULT • ${uiSnapshot.hz}Hz`
      : faults.packetDrop
      ? `PKT LATENCY 250ms • ${uiSnapshot.hz}Hz`
      : faults.thermalSpikeJ3
      ? `THERMAL DERATE • ${uiSnapshot.hz}Hz`
      : `LIVE STREAM • ${uiSnapshot.hz}Hz`;

  return (
    <div
      className={`flex h-screen w-screen flex-col overflow-hidden bg-[#070B14] text-slate-100 ${
        cleanRecordingMode ? "clean-recording-mode" : ""
      }`}
    >
      {/* ================= TOP COMMAND BAR WITH PRISMATIC BORDER ================= */}
      <header className="relative flex h-12 shrink-0 items-center justify-between bg-gradient-to-r from-[#0B1120] via-[#131932] to-[#1A102B] px-3 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-2">
            <div
              className="flex h-7 w-7 items-center justify-center rounded border text-white shadow-md transition-colors"
              style={{
                borderColor: `${activeTheme.uiAccent}80`,
                backgroundColor: `${activeTheme.uiAccent}26`,
                color: activeTheme.uiAccent,
              }}
            >
              <Cpu className="h-4 w-4" />
            </div>
            <div className="flex items-baseline gap-2">
              <h1 className="font-mono text-xs font-bold tracking-widest text-slate-100 sm:text-sm">
                KINETIX-6{" "}
                <span style={{ color: activeTheme.uiAccent }}>{"//"}</span> HIL
                DIGITAL TWIN
              </h1>
              <span className="hidden rounded border border-indigo-500/30 bg-indigo-950/50 px-2 py-0.5 font-mono text-[9.5px] text-indigo-200 2xl:inline-block">
                FW v2.4.1-RTOS
              </span>
            </div>
          </div>

          <div
            className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold xl:flex ${healthColor}`}
          >
            <span className="relative flex h-2 w-2">
              <span
                className={`absolute inline-flex h-full w-full rounded-full opacity-80 ${healthDot}`}
              />
              <span
                className={`relative inline-flex h-2 w-2 rounded-full ${
                  uiSnapshot.health === "CRITICAL"
                    ? "bg-rose-500"
                    : uiSnapshot.health === "WARNING"
                    ? "bg-amber-400"
                    : "bg-emerald-400"
                }`}
              />
            </span>
            <Radio className="h-3 w-3 opacity-85" />
            <span>{streamStatusText}</span>
          </div>
        </div>

        {/* Center Mode Switcher */}
        <nav
          aria-label="Operating Mode"
          className="hidden items-center gap-1 rounded-md border border-[#1E293B] bg-[#090D16]/90 p-0.5 lg:flex"
        >
          {MODE_OPTIONS.map((opt) => {
            const active = mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectMode(opt.id)}
                className={`rounded px-2 py-1 font-mono text-[10px] font-semibold tracking-wider transition ${
                  active
                    ? "border bg-white/10 text-white shadow-sm"
                    : "border border-transparent text-slate-400 hover:text-slate-200"
                }`}
                style={
                  active
                    ? {
                        borderColor: `${activeTheme.uiSecondary}80`,
                        boxShadow: `0 0 12px ${activeTheme.uiSecondary}33`,
                      }
                    : undefined
                }
              >
                {opt.label}
              </button>
            );
          })}
        </nav>

        {/* Right: 4-Dot Theme Switcher, DUAL-ARM SYNC, FIRMWARE C++, SFX, E-STOP */}
        <div className="flex items-center gap-1.5">
          {/* 4-Dot Visual Livery / UI Theme Switcher */}
          <div
            className="hidden items-center gap-1.5 rounded-full border border-[#1E293B] bg-[#090D16]/90 px-2 py-1 sm:flex"
            title={`Theme: ${activeTheme.label}`}
          >
            <span className="font-mono text-[8.5px] uppercase tracking-wider text-slate-500">
              LIVERY
            </span>
            {THEME_LIST.map((t) => {
              const selected = themeId === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => withOverride(setThemeId)(t.id as RobotThemeId)}
                  title={t.label}
                  aria-label={`Switch theme to ${t.label}`}
                  className={`h-3 w-3 rounded-full transition-transform ${
                    selected
                      ? "scale-125 ring-2 ring-white/90 ring-offset-1 ring-offset-[#090D16]"
                      : "opacity-70 hover:scale-110 hover:opacity-100"
                  }`}
                  style={{ backgroundColor: t.dotColor }}
                />
              );
            })}
          </div>

          <button
            type="button"
            onClick={withOverride(toggleDualArmSync)}
            className={`hidden items-center gap-1 rounded border px-2 py-1 font-mono text-[10px] font-semibold transition xl:flex ${
              dualArmSync
                ? "border-blue-400/70 bg-blue-500/20 text-blue-200 shadow-[0_0_12px_rgba(37,99,235,0.3)]"
                : "border-[#1E293B] bg-[#090D16] text-slate-300 hover:border-blue-400/40 hover:text-blue-200"
            }`}
          >
            <GitMerge className="h-3.5 w-3.5 text-blue-400" />
            <span>DUAL-ARM</span>
          </button>

          <button
            type="button"
            onClick={toggleAutoDemo}
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold tracking-wider transition ${
              autoDemoActive
                ? "animate-pulse border-cyan-300 bg-gradient-to-r from-cyan-500 via-violet-500 to-orange-500 text-white shadow-[0_0_18px_rgba(6,182,212,0.55)]"
                : "border-cyan-400/50 bg-gradient-to-r from-cyan-500/20 via-violet-500/20 to-orange-500/20 text-cyan-200 shadow-[0_0_12px_rgba(6,182,212,0.22)] hover:from-cyan-500/35 hover:to-orange-500/35 hover:text-white"
            }`}
          >
            {autoDemoActive ? (
              <Square className="h-2.5 w-2.5 fill-current" />
            ) : (
              <Play className="h-2.5 w-2.5 fill-current" />
            )}
            <span>{autoDemoActive ? "STOP DEMO" : "AUTO DEMO"}</span>
          </button>

          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            title="Open Command & Stress Scenarios Palette (Ctrl+K)"
            className="hidden items-center gap-1 rounded border border-[#1E293B] bg-[#090D16] px-2 py-1 font-mono text-[9.5px] font-semibold text-amber-200 transition hover:border-amber-400/50 hover:bg-amber-500/15 md:flex"
          >
            <Terminal className="h-3 w-3 text-amber-400" />
            <span>MACROS</span>
            <kbd className="rounded bg-slate-800 px-1 text-[8px] text-slate-400">
              ⌘K
            </kbd>
          </button>

          <button
            type="button"
            onClick={toggleCleanRecordingMode}
            title="Toggle Clean HUD / Hide Sidebars (Shortcut: H)"
            className={`hidden items-center gap-1 rounded border px-1.5 py-1 font-mono text-[9.5px] font-semibold transition lg:flex ${
              cleanRecordingMode
                ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
                : "border-[#1E293B] bg-[#090D16] text-slate-400 hover:text-slate-200"
            }`}
          >
            {cleanRecordingMode ? (
              <EyeOff className="h-3 w-3 text-emerald-400" />
            ) : (
              <Eye className="h-3 w-3" />
            )}
            <span>CLEAN HUD</span>
          </button>

          <button
            type="button"
            onClick={() => {
              stopAutoDemo();
              setFirmwareOpen((f) => !f);
            }}
            className={`flex items-center gap-1 rounded border px-2 py-1 font-mono text-[10px] font-semibold transition ${
              firmwareOpen
                ? "border-cyan-400/60 bg-cyan-500/20 text-cyan-200 shadow-[0_0_10px_rgba(0,229,255,0.2)]"
                : "border-[#1E293B] bg-[#090D16] text-slate-300 hover:border-cyan-500/40 hover:text-cyan-200"
            }`}
          >
            <Code2 className="h-3.5 w-3.5 text-cyan-400" />
            <span className="hidden md:inline">FIRMWARE C++</span>
          </button>

          <button
            type="button"
            onClick={toggleSfx}
            title="Toggle Procedural WebAudio Servo Soundscape"
            className={`flex items-center gap-1 rounded border px-2 py-1 font-mono text-[10px] font-semibold transition ${
              sfxEnabled
                ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                : "border-[#1E293B] bg-[#090D16] text-slate-400 hover:text-slate-200"
            }`}
          >
            {sfxEnabled ? (
              <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">SFX</span>
          </button>

          <button
            type="button"
            onClick={withOverride(toggleEStop)}
            className={`flex items-center gap-1.5 rounded border px-3 py-1.5 font-mono text-xs font-bold tracking-widest transition ${
              faults.eStop
                ? "animate-pulse border-rose-300 bg-rose-600 text-white shadow-[0_0_20px_rgba(244,63,94,0.8)]"
                : "border-rose-500/80 bg-gradient-to-r from-rose-600 to-red-600 text-white shadow-[0_0_12px_rgba(244,63,94,0.4)] hover:from-rose-500 hover:to-red-500"
            }`}
          >
            <OctagonAlert className="h-3.5 w-3.5" />
            {faults.eStop ? "RELEASE E-STOP" : "E-STOP"}
          </button>
        </div>

        {/* Animated Prismatic Gradient Bottom Border */}
        <div className="prismatic-bottom-line pointer-events-none absolute right-0 bottom-0 left-0 h-[2px]" />
      </header>

      {/* ================= MAIN 3-COLUMN HUD WORKSPACE ================= */}
      <main
        className={`grid min-h-0 flex-1 grid-cols-1 ${
          cleanRecordingMode ? "" : "lg:grid-cols-[17.5%_65%_17.5%]"
        }`}
      >
        {/* Left Control Dock (17.5%) */}
        {!cleanRecordingMode && (
          <div className="min-h-0 min-w-0 overflow-hidden">
            <ControlDock
              mode={mode}
              preset={preset}
              speedMultiplier={speedMultiplier}
              payloadMassKg={payloadMassKg}
              powerWatts={uiSnapshot.powerWatts}
              actualJoints={uiSnapshot.actualJoints}
              targetJoints={uiSnapshot.targetJoints}
              faults={faults}
              bridgeState={bridgeState}
              onOpenBridgeDrawer={() => {
                stopAutoDemo();
                setBridgeDrawerOpen(true);
              }}
              onSpeedChange={withOverride(setSpeedMultiplier)}
              onPayloadChange={withOverride(setPayloadMassKg)}
              onSelectPreset={withOverride(setPreset)}
              onManualJointChange={withOverride(setManualJoint)}
              onTriggerThermalSpike={withOverride(triggerThermalSpike)}
              onTogglePacketDrop={withOverride(togglePacketDrop)}
              onTriggerTorqueOverload={withOverride(triggerTorqueOverload)}
              onResetAllFaults={withOverride(resetAllFaults)}
            />
          </div>
        )}

        {/* Center 3D WebGL Viewport + Quick Scenarios + Blackbox Scrubber (65%) */}
        <section className="flex min-h-[320px] min-w-0 flex-col overflow-hidden">
          <div className="relative min-h-0 flex-1 overflow-hidden">
            <RoboticArm3D
              liveRef={liveRef}
              demoCameraRef={demoCameraRef}
              demoUi={demoUi}
              cleanRecordingMode={cleanRecordingMode}
              faults={faults}
              preset={preset}
              laserActive={
                mode === "AUTO_TRAJECTORY" &&
                preset === "LASER_WELD" &&
                !faults.eStop
              }
              xrayMode={xrayMode}
              clickIkEnabled={clickIkEnabled}
              obstacleActive={obstacleActive}
              dualArmSync={dualArmSync}
              reachEnvelopeEnabled={reachEnvelopeEnabled}
              wristCamOpen={wristCamOpen}
              wristCamMode={wristCamMode}
              themeId={themeId}
              lidarStatus={lidarStatus}
              onToggleXray={withOverride(toggleXrayMode)}
              onToggleClickIk={withOverride(toggleClickIk)}
              onCommandIkTarget={withOverride(commandIkTarget)}
              onToggleObstacle={withOverride(toggleObstacle)}
              onToggleDualArm={withOverride(toggleDualArmSync)}
              onToggleReachEnvelope={withOverride(toggleReachEnvelope)}
              onToggleWristCam={withOverride(toggleWristCam)}
              onToggleWristCamMode={toggleWristCamMode}
              onSetObstaclePos={setObstaclePos}
              onSetObstacleDragging={setObstacleDragging}
              onCancelAutoDemo={stopAutoDemo}
            />
          </div>

          {!cleanRecordingMode && !demoUi.active && (
            <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[#1E293B] bg-[#0B1120]/95 px-2.5 py-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-[9px] font-bold tracking-widest text-slate-400">
                  QUICK SCENARIOS
                </span>
                <button
                  type="button"
                  onClick={withOverride(macroMaxPayloadSpeed)}
                  className="rounded border border-amber-500/45 bg-amber-500/15 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-amber-200 transition hover:bg-amber-500/25"
                >
                  STRESS: MAX PAYLOAD 5KG + 2.0X SPEED
                </button>
                <button
                  type="button"
                  onClick={withOverride(macroMultiObstacleGauntlet)}
                  className="rounded border border-emerald-500/45 bg-emerald-500/15 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
                >
                  STRESS: MULTI-OBSTACLE GAUNTLET
                </button>
                <button
                  type="button"
                  onClick={withOverride(macroThermalRunawayEStop)}
                  className="rounded border border-rose-500/45 bg-rose-500/15 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-rose-200 transition hover:bg-rose-500/25"
                >
                  STRESS: THERMAL RUNAWAY -&gt; E-STOP
                </button>
              </div>
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                className="rounded border border-cyan-500/35 bg-cyan-500/10 px-2 py-0.5 font-mono text-[9px] font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
              >
                CMD PALETTE (CTRL+K)
              </button>
            </div>
          )}

          <BlackboxTimeline
            playbackMode={playbackMode}
            meta={blackboxMeta}
            onScrub={withOverride(scrubBlackbox)}
            onTogglePlay={withOverride(toggleReplayPlay)}
            onReturnLive={withOverride(returnToLive)}
          />
        </section>

        {/* Right Telemetry & Diagnostics Panel (17.5% Cosmic Navy-Violet) */}
        {!cleanRecordingMode && (
          <aside className="hud-scroll flex min-h-0 min-w-0 flex-col gap-2 overflow-y-auto border-l border-[#1E293B] border-t border-t-white/10 bg-gradient-to-b from-[#0F172A]/95 via-[#151536]/85 to-[#0D1324]/95 p-2.5 backdrop-blur-md">
          {/* End-Effector TCP XYZ Digital Readouts */}
          <section className="tactile-card rounded-md bg-gradient-to-br from-[#0F172A]/95 via-[#1E1B4B]/70 to-[#0F172A]/95 p-2">
            <div className="mb-1.5 flex items-center justify-between border-b border-indigo-500/25 pb-1">
              <h2 className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-indigo-200">
                <Crosshair className="h-3.5 w-3.5 text-cyan-400" />
                End-Effector TCP
              </h2>
              <span className="rounded bg-cyan-500/15 px-1 font-mono text-[8.5px] font-semibold text-cyan-300">
                WORLD FK
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1">
              {[
                {
                  label: "X",
                  val: uiSnapshot.tcp.x,
                  unit: "mm",
                  color: "text-rose-400",
                  border: "border-rose-500/35",
                },
                {
                  label: "Y",
                  val: uiSnapshot.tcp.y,
                  unit: "mm",
                  color: "text-emerald-400",
                  border: "border-emerald-500/35",
                },
                {
                  label: "Z",
                  val: uiSnapshot.tcp.z,
                  unit: "mm",
                  color: "text-sky-400",
                  border: "border-sky-500/35",
                },
              ].map((coord) => (
                <div
                  key={coord.label}
                  className={`rounded border ${coord.border} bg-[#090D16]/80 px-1.5 py-1`}
                >
                  <div className={`font-mono text-[8.5px] font-bold ${coord.color}`}>
                    {coord.label} ({coord.unit})
                  </div>
                  <div className="font-mono text-[11px] font-bold tabular-nums text-white">
                    {coord.val.toFixed(1)}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-1 grid grid-cols-3 gap-1">
              {[
                { label: "ROLL", val: uiSnapshot.tcp.roll },
                { label: "PITCH", val: uiSnapshot.tcp.pitch },
                { label: "YAW", val: uiSnapshot.tcp.yaw },
              ].map((ori) => (
                <div
                  key={ori.label}
                  className="rounded border border-indigo-500/20 bg-[#090D16]/60 px-1.5 py-1"
                >
                  <div className="font-mono text-[8px] text-indigo-300/70">
                    {ori.label}
                  </div>
                  <div className="font-mono text-[10.5px] tabular-nums text-slate-200">
                    {ori.val >= 0 ? "+" : ""}
                    {ori.val.toFixed(1)}°
                  </div>
                </div>
              ))}
            </div>
          </section>

          <TelemetryCharts
            historyRef={historyRef}
            current={uiSnapshot.current}
            temp={uiSnapshot.temp}
            jitter={uiSnapshot.jitter}
          />

          <VibrationSpectrum
            liveRef={liveRef}
            powerWatts={uiSnapshot.powerWatts}
            efficiencyPct={uiSnapshot.efficiencyPct}
          />

          <SerialConsole
            logs={serialLogs}
            paused={consolePaused}
            onTogglePause={() => setConsolePaused((p) => !p)}
            onClear={clearSerialLogs}
            onExportCsv={exportHilCsvReport}
          />
        </aside>
        )}
      </main>

      {/* Ctrl+K Interactive Command Terminal & Quick Scenario Macros */}
      <CommandTerminal
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        onMacroMaxPayloadSpeed={withOverride(macroMaxPayloadSpeed)}
        onMacroMultiObstacleGauntlet={withOverride(macroMultiObstacleGauntlet)}
        onMacroThermalRunawayEStop={withOverride(macroThermalRunawayEStop)}
        onToggleAutoDemo={toggleAutoDemo}
        onToggleReachEnvelope={withOverride(toggleReachEnvelope)}
        onToggleWristCam={withOverride(toggleWristCam)}
        onToggleXray={withOverride(toggleXrayMode)}
        onToggleDualArm={withOverride(toggleDualArmSync)}
        onToggleClickIk={withOverride(toggleClickIk)}
        onResetFaults={withOverride(resetAllFaults)}
        onToggleEStop={withOverride(toggleEStop)}
        onChangeTheme={withOverride(setThemeId)}
      />

      {/* Reactive STM32H7 FreeRTOS C++ Firmware Inspector */}
      <FirmwareInspector
        open={firmwareOpen}
        onClose={() => setFirmwareOpen(false)}
        focusBlock={firmwareFocus}
        speedMultiplier={speedMultiplier}
        payloadMassKg={payloadMassKg}
        current={uiSnapshot.current}
        temp={uiSnapshot.temp}
        faults={faults}
        lidarStatus={lidarStatus}
        lidarDistance={uiSnapshot.lidarDistance}
        rerouteLiftM={uiSnapshot.rerouteLiftM}
      />

      {/* Serial / WebSocket Bridge Modal */}
      <BridgeDrawer
        open={bridgeDrawerOpen}
        onClose={() => setBridgeDrawerOpen(false)}
        bridgeProtocol={bridgeProtocol}
        setBridgeProtocol={setBridgeProtocol}
        bridgeState={bridgeState}
        baudRate={baudRate}
        setBaudRate={setBaudRate}
        wsUrl={wsUrl}
        setWsUrl={setWsUrl}
        bridgeNote={bridgeNote}
        onConnectBridge={connectBridge}
        onDisconnectBridge={disconnectBridge}
        onInjectSamplePacket={handleInjectSamplePacket}
      />
    </div>
  );
}
