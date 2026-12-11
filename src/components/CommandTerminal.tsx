"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { RobotThemeId } from "@/types/telemetry";

interface CommandTerminalProps {
  open: boolean;
  onClose: () => void;
  onMacroMaxPayloadSpeed: () => void;
  onMacroMultiObstacleGauntlet: () => void;
  onMacroThermalRunawayEStop: () => void;
  onToggleAutoDemo: () => void;
  onToggleReachEnvelope: () => void;
  onToggleWristCam: () => void;
  onToggleXray: () => void;
  onToggleDualArm: () => void;
  onToggleClickIk: () => void;
  onResetFaults: () => void;
  onToggleEStop: () => void;
  onChangeTheme: (id: RobotThemeId) => void;
}

interface CommandItem {
  id: string;
  cmd: string;
  title: string;
  desc: string;
  badge: string;
  accent: string;
  run: () => void;
}

export function CommandTerminal({
  open,
  onClose,
  onMacroMaxPayloadSpeed,
  onMacroMultiObstacleGauntlet,
  onMacroThermalRunawayEStop,
  onToggleAutoDemo,
  onToggleReachEnvelope,
  onToggleWristCam,
  onToggleXray,
  onToggleDualArm,
  onToggleClickIk,
  onResetFaults,
  onToggleEStop,
  onChangeTheme,
}: CommandTerminalProps) {
  const [query, setQuery] = useState("");
  const [logLine, setLogLine] = useState<string>(
    "READY • Type a macro or select a stress scenario below"
  );
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleClose = () => {
    setQuery("");
    onClose();
  };

  useEffect(() => {
    if (open) {
      const id = setTimeout(() => inputRef.current?.focus(), 20);
      return () => clearTimeout(id);
    }
  }, [open]);

  const commands: CommandItem[] = useMemo(
    () => [
      {
        id: "macro-payload",
        cmd: "stress payload",
        title: "STRESS: MAX PAYLOAD 5KG + 2.0X SPEED",
        desc: "Drive peak bus current, FFT motor vibration & downward TCP load vector",
        badge: "MACRO 01",
        accent: "border-amber-500/50 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20",
        run: onMacroMaxPayloadSpeed,
      },
      {
        id: "macro-gauntlet",
        cmd: "stress gauntlet",
        title: "STRESS: MULTI-OBSTACLE GAUNTLET",
        desc: "Spawn dual moving hazard spheres + Dual-Arm Sync + live Z-lift rerouting",
        badge: "MACRO 02",
        accent: "border-emerald-500/50 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20",
        run: onMacroMultiObstacleGauntlet,
      },
      {
        id: "macro-thermal",
        cmd: "stress thermal",
        title: "STRESS: THERMAL RUNAWAY -> E-STOP",
        desc: "Cascading J3 overheat into automatic RTOS safety cutoff at 95.5°C",
        badge: "MACRO 03",
        accent: "border-red-500/50 bg-red-500/10 text-red-200 hover:bg-red-500/20",
        run: onMacroThermalRunawayEStop,
      },
      {
        id: "cmd-demo",
        cmd: "demo",
        title: "TOGGLE 30S DIRECTOR'S CUT AUTO DEMO",
        desc: "Start or stop hands-free 5-act choreographed feature showcase",
        badge: "SHOWCASE",
        accent: "border-cyan-500/40 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20",
        run: onToggleAutoDemo,
      },
      {
        id: "cmd-wrist",
        cmd: "wrist",
        title: "TOGGLE WRIST CAM // AI VISION PIP",
        desc: "Open/close J6 secondary perspective camera with YOLO target tracking",
        badge: "VISION",
        accent: "border-violet-500/40 bg-violet-500/10 text-violet-200 hover:bg-violet-500/20",
        run: onToggleWristCam,
      },
      {
        id: "cmd-reach",
        cmd: "reach",
        title: "TOGGLE 3D REACHABLE WORKSPACE ENVELOPE",
        desc: "Display geodesic dexterity vs singularity kinematic dome",
        badge: "KINEMATICS",
        accent: "border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20",
        run: onToggleReachEnvelope,
      },
      {
        id: "cmd-xray",
        cmd: "xray",
        title: "TOGGLE X-RAY / THERMAL SHADER",
        desc: "Inspect rotating planetary gearboxes and thermal joint cores",
        badge: "SHADERS",
        accent: "border-sky-500/40 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20",
        run: onToggleXray,
      },
      {
        id: "cmd-dual",
        cmd: "dual",
        title: "TOGGLE DUAL-ARM COOPERATIVE SYNC",
        desc: "Spawn mirrored Cobalt-Blue companion 6-axis robot for handover",
        badge: "CO-OP",
        accent: "border-blue-500/40 bg-blue-500/10 text-blue-200 hover:bg-blue-500/20",
        run: onToggleDualArm,
      },
      {
        id: "cmd-ik",
        cmd: "ik",
        title: "TOGGLE CLICK-TABLE 6-DOF IK",
        desc: "Click any point on the optical breadboard to command live 6-DOF IK",
        badge: "IK SOLVER",
        accent: "border-pink-500/40 bg-pink-500/10 text-pink-200 hover:bg-pink-500/20",
        run: onToggleClickIk,
      },
      {
        id: "cmd-reset",
        cmd: "reset",
        title: "RESET ALL FAULTS & CLEAR OBSTACLES",
        desc: "Return servos, E-stop latch, and LiDAR barriers to NOMINAL state",
        badge: "RTOS",
        accent: "border-slate-600/60 bg-slate-800/40 text-slate-200 hover:bg-slate-700/50",
        run: onResetFaults,
      },
      {
        id: "cmd-estop",
        cmd: "estop",
        title: "TRIGGER / RELEASE EMERGENCY STOP",
        desc: "Latch or clear hardware safety relay cutoff",
        badge: "SAFETY",
        accent: "border-red-500/40 bg-red-950/50 text-red-200 hover:bg-red-900/60",
        run: onToggleEStop,
      },
    ],
    [
      onMacroMaxPayloadSpeed,
      onMacroMultiObstacleGauntlet,
      onMacroThermalRunawayEStop,
      onToggleAutoDemo,
      onToggleWristCam,
      onToggleReachEnvelope,
      onToggleXray,
      onToggleDualArm,
      onToggleClickIk,
      onResetFaults,
      onToggleEStop,
    ]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.cmd.toLowerCase().includes(q) ||
        c.desc.toLowerCase().includes(q)
    );
  }, [commands, query]);

  if (!open) return null;

  const executeTextCommand = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = query.trim().toLowerCase();
    if (!raw) return;

    if (raw.startsWith("theme ")) {
      if (raw.includes("cyber")) onChangeTheme("CYBER_NEON");
      else if (raw.includes("violet") || raw.includes("quantum"))
        onChangeTheme("QUANTUM_VIOLET");
      else if (raw.includes("emerald") || raw.includes("matrix"))
        onChangeTheme("EMERALD_MATRIX");
      else onChangeTheme("KUKA_ORANGE");
      setLogLine(`EXEC > Switched livery theme (${raw})`);
      handleClose();
      return;
    }

    const match = filtered[0];
    if (match) {
      match.run();
      setLogLine(`EXEC > ${match.title}`);
      handleClose();
    } else {
      setLogLine(`ERR > Unknown command "${raw}" — try "stress", "wrist", "reach"`);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#04070E]/75 px-4 pt-16 backdrop-blur-md"
      onClick={handleClose}
    >
      <div
        className="tactile-card w-full max-w-2xl overflow-hidden rounded-xl border border-cyan-500/40 bg-[#0B1120]/95 shadow-[0_0_50px_rgba(6,182,212,0.22)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="prismatic-bottom-line h-[2px] w-full" />
        <form
          onSubmit={executeTextCommand}
          className="flex items-center gap-2.5 border-b border-[#1E293B] bg-[#090D16]/90 px-3.5 py-2.5"
        >
          <span className="font-mono text-xs font-bold text-cyan-400">
            KINETIX&gt;_
          </span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Run scenario macro or type command (stress, wrist, reach, xray, demo, reset)..."
            className="w-full bg-transparent font-mono text-xs text-slate-100 placeholder-slate-500 outline-none"
          />
          <button
            type="button"
            onClick={handleClose}
            className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-400 hover:text-white"
          >
            ESC
          </button>
        </form>

        <div className="max-h-[60vh] space-y-1.5 overflow-y-auto p-3">
          <div className="mb-1 flex items-center justify-between px-1 font-mono text-[9.5px] text-slate-400">
            <span>QUICK SCENARIOS {"//"} STRESS MACROS & COMMANDS</span>
            <span className="text-cyan-400">{filtered.length} AVAILABLE</span>
          </div>

          {filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                item.run();
                handleClose();
              }}
              className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition ${item.accent}`}
            >
              <div>
                <div className="font-mono text-[11px] font-bold tracking-wide">
                  {item.title}
                </div>
                <div className="mt-0.5 font-mono text-[10px] opacity-80">
                  {item.desc}
                </div>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className="rounded border border-white/15 bg-black/30 px-1.5 py-0.5 font-mono text-[8.5px] font-bold">
                  {item.badge}
                </span>
                <span className="font-mono text-[9px] opacity-65">
                  &gt; {item.cmd}
                </span>
              </div>
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between border-t border-[#1E293B] bg-[#070B14] px-3.5 py-1.5 font-mono text-[9.5px] text-slate-400">
          <span className="truncate text-cyan-300/90">{logLine}</span>
          <span className="shrink-0 text-slate-500">
            CTRL+K TOGGLE • ENTER EXEC
          </span>
        </div>
      </div>
    </div>
  );
}
