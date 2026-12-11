"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Pause,
  Play,
  Terminal,
  Trash2,
} from "lucide-react";
import { SerialLogEntry } from "@/types/telemetry";

interface SerialConsoleProps {
  logs: SerialLogEntry[];
  paused: boolean;
  onTogglePause: () => void;
  onClear: () => void;
  onExportCsv: () => void;
}

function JsonField({
  k,
  v,
  valueClass,
  comma = true,
}: {
  k: string;
  v: string;
  valueClass: string;
  comma?: boolean;
}) {
  return (
    <span className="inline-block whitespace-nowrap">
      <span className="text-sky-400/90">&quot;{k}&quot;</span>
      <span className="text-slate-500">:</span>
      <span className={valueClass}>{v}</span>
      {comma && <span className="text-slate-500">,</span>}
    </span>
  );
}

export function SerialConsole({
  logs,
  paused,
  onTogglePause,
  onClear,
  onExportCsv,
}: SerialConsoleProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!paused && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs, paused]);

  const handleCopy = async () => {
    try {
      const payload = logs.map((l) => l.raw).join("\n");
      if (!payload) return;
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  return (
    <div className="tactile-card flex min-h-[170px] flex-1 flex-col rounded bg-[#090D16]/85">
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-1 border-b border-[#1E293B] px-2 py-1.5">
        <div className="flex items-center gap-1">
          <Terminal className="h-3 w-3 shrink-0 text-sky-400" />
          <span className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-300">
            RTOS Serial
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onExportCsv}
            title="Export HIL Validation Report (.CSV)"
            className="flex items-center gap-0.5 rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[8.5px] font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
          >
            <Download className="h-2.5 w-2.5" />
            CSV
          </button>

          <button
            type="button"
            onClick={onTogglePause}
            title={paused ? "Resume stream" : "Pause stream"}
            className={`flex items-center gap-0.5 rounded border px-1.5 py-0.5 font-mono text-[8.5px] transition ${
              paused
                ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                : "border-[#1E293B] bg-[#111827] text-slate-400 hover:text-slate-200"
            }`}
          >
            {paused ? (
              <Play className="h-2.5 w-2.5" />
            ) : (
              <Pause className="h-2.5 w-2.5" />
            )}
          </button>

          <button
            type="button"
            onClick={handleCopy}
            title="Copy JSON telemetry frames"
            className={`flex items-center gap-0.5 rounded border px-1.5 py-0.5 font-mono text-[8.5px] transition ${
              copied
                ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                : "border-[#1E293B] bg-[#111827] text-slate-400 hover:text-slate-200"
            }`}
          >
            {copied ? (
              <Check className="h-2.5 w-2.5" />
            ) : (
              <Copy className="h-2.5 w-2.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onClear}
            title="Clear serial buffer"
            className="flex items-center gap-0.5 rounded border border-[#1E293B] bg-[#111827] px-1.5 py-0.5 font-mono text-[8.5px] text-slate-400 transition hover:text-slate-200"
          >
            <Trash2 className="h-2.5 w-2.5" />
          </button>
        </div>
      </div>

      {/* Syntax-Highlighted Non-Breaking JSON Token Stream */}
      <div
        ref={scrollRef}
        className="hud-scroll flex-1 overflow-y-auto px-2 py-1.5 font-mono text-[9.5px] leading-[1.45]"
      >
        {logs.length === 0 ? (
          <div className="py-4 text-center text-slate-600">
            Waiting for RTOS UART frames...
          </div>
        ) : (
          logs.map((entry) => {
            const { frame, level } = entry;
            const rowBg =
              level === "ERROR"
                ? "bg-red-950/25 border-red-900/40"
                : level === "WARN"
                ? "bg-amber-950/20 border-amber-900/30"
                : "border-slate-900/70";
            const stateClass =
              frame.state === "ESTOP" ||
              frame.state === "LIDAR_HOLD" ||
              frame.state === "TORQUE_OVERLOAD"
                ? "text-red-400 font-semibold"
                : frame.state === "NOMINAL"
                ? "text-emerald-400"
                : "text-amber-300 font-semibold";
            const tempClass =
              frame.temp >= 88
                ? "text-red-400 font-semibold"
                : frame.temp >= 72
                ? "text-amber-300"
                : "text-emerald-300";
            const errClass =
              frame.err !== 0 ? "text-red-400 font-semibold" : "text-slate-400";
            const jitterClass =
              frame.jitter >= 20
                ? "text-amber-300 font-semibold"
                : "text-slate-300";

            return (
              <div
                key={entry.id}
                className={`flex flex-wrap items-baseline gap-x-1.5 border-b px-1 py-1 ${rowBg}`}
              >
                <span className="text-slate-500">{"{"}</span>
                <JsonField
                  k="ts"
                  v={String(frame.ts)}
                  valueClass="text-slate-300"
                />
                <JsonField
                  k="state"
                  v={`"${frame.state}"`}
                  valueClass={stateClass}
                />
                <JsonField
                  k="j"
                  v={`[${frame.j.map((n) => n.toFixed(1)).join(",")}]`}
                  valueClass="text-cyan-200/90"
                />
                <JsonField
                  k="curr"
                  v={frame.curr.toFixed(2)}
                  valueClass={
                    frame.curr >= 15
                      ? "text-red-400 font-semibold"
                      : "text-sky-300"
                  }
                />
                <JsonField
                  k="temp"
                  v={frame.temp.toFixed(1)}
                  valueClass={tempClass}
                />
                <JsonField
                  k="jitter"
                  v={frame.jitter.toFixed(2)}
                  valueClass={jitterClass}
                />
                <JsonField
                  k="err"
                  v={String(frame.err)}
                  valueClass={errClass}
                  comma={Boolean(frame.msg)}
                />
                {frame.msg && (
                  <JsonField
                    k="msg"
                    v={`"${frame.msg}"`}
                    valueClass={
                      level === "ERROR" ? "text-red-300" : "text-amber-300"
                    }
                    comma={false}
                  />
                )}
                <span className="text-slate-500">{"}"}</span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
