"use client";

import React from "react";
import { Disc, Pause, Play, Radio } from "lucide-react";
import { BlackboxMeta, PlaybackMode } from "@/types/telemetry";

interface BlackboxTimelineProps {
  playbackMode: PlaybackMode;
  meta: BlackboxMeta;
  onScrub: (index: number) => void;
  onTogglePlay: () => void;
  onReturnLive: () => void;
}

export function BlackboxTimeline({
  playbackMode,
  meta,
  onScrub,
  onTogglePlay,
  onReturnLive,
}: BlackboxTimelineProps) {
  const maxIdx = Math.max(1, meta.count - 1);
  const progressPct = meta.count > 1 ? (meta.cursor / maxIdx) * 100 : 100;

  return (
    <div className="flex h-11 shrink-0 items-center gap-3 border-t border-[#1E293B] bg-gradient-to-r from-[#0B1120] via-[#111827] to-[#131129] px-3 backdrop-blur-md">
      {/* Flight Recorder Badge */}
      <div className="flex items-center gap-2 shrink-0">
        <div
          className={`flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold tracking-wider ${
            playbackMode === "LIVE"
              ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
              : playbackMode === "REPLAY"
              ? "border-cyan-400/60 bg-cyan-500/20 text-cyan-200"
              : "border-amber-400/60 bg-amber-500/20 text-amber-200"
          }`}
        >
          <Disc
            className={`h-3 w-3 ${
              playbackMode === "LIVE"
                ? "animate-pulse text-red-400"
                : playbackMode === "REPLAY"
                ? "animate-spin text-cyan-300"
                : "text-amber-300"
            }`}
          />
          <span>BLACKBOX • {playbackMode}</span>
        </div>

        <button
          type="button"
          disabled={meta.count < 2}
          onClick={onTogglePlay}
          title={playbackMode === "REPLAY" ? "Pause Replay" : "Play Blackbox Replay"}
          className="flex h-6 w-6 items-center justify-center rounded border border-[#1E293B] bg-[#090D16] text-slate-200 transition hover:border-cyan-400/50 hover:text-cyan-300 disabled:opacity-40"
        >
          {playbackMode === "REPLAY" ? (
            <Pause className="h-3 w-3" />
          ) : (
            <Play className="h-3 w-3" />
          )}
        </button>

        {playbackMode !== "LIVE" && (
          <button
            type="button"
            onClick={onReturnLive}
            className="flex items-center gap-1 rounded border border-emerald-500/50 bg-emerald-500/15 px-2 py-0.5 font-mono text-[9.5px] font-bold text-emerald-300 transition hover:bg-emerald-500/25"
          >
            <Radio className="h-2.5 w-2.5" />
            GO LIVE
          </button>
        )}
      </div>

      {/* Interactive Scrubber with Fault Markers */}
      <div className="relative flex flex-1 items-center">
        <div className="relative h-2 w-full overflow-hidden rounded-full bg-[#090D16] ring-1 ring-[#1E293B]">
          {/* Active gradient fill */}
          <div
            className="h-full rounded-full bg-gradient-to-r from-cyan-500 via-violet-500 to-orange-500 transition-none"
            style={{ width: `${Math.max(0, Math.min(100, progressPct))}%` }}
          />
        </div>

        {/* Fault Marker Ticks (!) */}
        {meta.faultMarkers.map((m, idx) => (
          <span
            key={idx}
            title={m.level === "CRIT" ? "Critical Fault Event" : "Warning Event"}
            className={`pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 font-mono text-[9px] font-black ${
              m.level === "CRIT" ? "text-red-400" : "text-amber-300"
            }`}
            style={{ left: `${m.pct}%` }}
          >
            !
          </span>
        ))}

        <input
          type="range"
          min={0}
          max={maxIdx}
          step={1}
          value={Math.min(maxIdx, meta.cursor)}
          onChange={(e) => onScrub(Number(e.target.value))}
          aria-label="HIL Blackbox Timeline Scrubber"
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>

      {/* Timestamp Readout */}
      <div className="shrink-0 font-mono text-[10px] tabular-nums text-slate-300">
        <span className="text-cyan-300">{meta.elapsedSec.toFixed(1)}s</span>
        <span className="text-slate-500"> / {meta.durationSec.toFixed(1)}s</span>
      </div>
    </div>
  );
}
