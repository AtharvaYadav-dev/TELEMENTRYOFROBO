"use client";

import React, { useState } from "react";
import {
  Cable,
  Check,
  Code2,
  Copy,
  Download,
  Globe,
  Play,
  Usb,
  X,
} from "lucide-react";
import { BridgeConnectionState, BridgeProtocol } from "@/types/telemetry";

interface BridgeDrawerProps {
  open: boolean;
  onClose: () => void;
  bridgeProtocol: BridgeProtocol;
  setBridgeProtocol: (p: BridgeProtocol) => void;
  bridgeState: BridgeConnectionState;
  baudRate: number;
  setBaudRate: (b: number) => void;
  wsUrl: string;
  setWsUrl: (u: string) => void;
  bridgeNote: string;
  onConnectBridge: (overrideProtocol?: BridgeProtocol) => void;
  onDisconnectBridge: () => void;
  onInjectSamplePacket: () => void;
}

const FIRMWARE_SKETCH_INO = `/*
 * KINETIX-6 // ESP32 / STM32 FreeRTOS HIL Telemetry Streamer
 * Streams 60Hz newline-delimited JSON packets over USB CDC (115200 baud)
 * Compatible with KINETIX-6 WebSerial & WebSocket Digital Twin Bridge
 */

#include <Arduino.h>

const uint32_t TELEMETRY_PERIOD_MS = 16; // ~60Hz
uint32_t lastTickMs = 0;

void setup() {
  Serial.begin(115200);
  while (!Serial) { delay(10); }
}

void loop() {
  uint32_t now = millis();
  if (now - lastTickMs < TELEMETRY_PERIOD_MS) return;
  uint32_t jitterUs = micros();
  lastTickMs = now;

  float t = now * 0.001f;
  // Sample 6-axis encoders (deg) — replace with AS5048A / CANopen feedback
  float j1 = 22.0f * sinf(t * 1.1f);
  float j2 = -24.0f + 5.0f * cosf(t * 2.2f);
  float j3 = -26.0f - 5.0f * cosf(t * 2.2f);
  float j4 = 4.0f * sinf(t * 1.1f);
  float j5 = -90.0f - (j2 + j3);
  float j6 = 35.0f * sinf(t * 0.55f);

  float busCurrentA = 2.85f + 0.45f * fabsf(cosf(t * 2.2f));
  float j3TempC     = 46.2f + 1.5f * sinf(t * 0.2f);
  uint8_t errMask   = 0;

  Serial.printf(
    "{\\"ts\\":%lu,\\"j\\":[%.1f,%.1f,%.1f,%.1f,%.1f,%.1f],\\"curr\\":%.2f,\\"temp\\":%.1f,\\"err\\":%u}\\n",
    (unsigned long)now, j1, j2, j3, j4, j5, j6, busCurrentA, j3TempC, errMask
  );
  (void)jitterUs;
}
`;

export function BridgeDrawer({
  open,
  onClose,
  bridgeProtocol,
  setBridgeProtocol,
  bridgeState,
  baudRate,
  setBaudRate,
  wsUrl,
  setWsUrl,
  bridgeNote,
  onConnectBridge,
  onDisconnectBridge,
  onInjectSamplePacket,
}: BridgeDrawerProps) {
  const [copiedSketch, setCopiedSketch] = useState(false);
  const [showSketch, setShowSketch] = useState(false);

  if (!open) return null;

  const handleDownloadSketch = () => {
    const blob = new Blob([FIRMWARE_SKETCH_INO], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "kinetix6_hil_streamer.ino";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopySketch = async () => {
    try {
      await navigator.clipboard.writeText(FIRMWARE_SKETCH_INO);
      setCopiedSketch(true);
      setTimeout(() => setCopiedSketch(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl rounded-lg border border-[#1E293B] bg-[#111827]/95 shadow-2xl backdrop-blur-xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-[#1E293B] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded border border-sky-500/40 bg-sky-500/15 text-sky-400">
              <Cable className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-mono text-xs font-bold tracking-wider text-slate-100">
                SERIAL / WEBSOCKET HIL BRIDGE
              </h2>
              <p className="font-mono text-[10px] text-slate-400">
                Stream live newline-delimited JSON from ESP32 / STM32 hardware
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                bridgeState === "CONNECTED"
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                  : bridgeState === "ERROR" || bridgeState === "UNSUPPORTED"
                  ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                  : "border-[#1E293B] bg-[#090D16] text-slate-400"
              }`}
            >
              {bridgeState}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-[#1E293B] bg-[#090D16] p-1 text-slate-400 transition hover:text-slate-200"
              aria-label="Close bridge modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex flex-col gap-3 p-4">
          {/* Option 1: WebSerial USB Hardware */}
          <div
            className={`rounded-md border p-3 transition ${
              bridgeProtocol === "WEBSERIAL"
                ? "border-sky-500/50 bg-[#090D16]/90"
                : "border-[#1E293B] bg-[#090D16]/60"
            }`}
          >
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Usb className="h-4 w-4 text-sky-400" />
                <span className="font-mono text-xs font-semibold text-slate-200">
                  1. USB Hardware Stream (WebSerial)
                </span>
              </div>
              <select
                value={baudRate}
                onChange={(e) => {
                  setBridgeProtocol("WEBSERIAL");
                  setBaudRate(Number(e.target.value));
                }}
                className="rounded border border-[#1E293B] bg-[#111827] px-2 py-1 font-mono text-[10px] text-slate-200 outline-none focus:border-sky-500"
              >
                <option value={115200}>115200 baud</option>
                <option value={230400}>230400 baud</option>
                <option value={921600}>921600 baud</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onConnectBridge("WEBSERIAL")}
                className="flex flex-1 items-center justify-center gap-2 rounded border border-sky-500/50 bg-sky-500/20 px-3 py-2 font-mono text-xs font-semibold text-sky-200 transition hover:bg-sky-500/30"
              >
                <Usb className="h-3.5 w-3.5" />
                Connect USB Hardware (WebSerial)
              </button>
              {bridgeState === "CONNECTED" && bridgeProtocol === "WEBSERIAL" && (
                <button
                  type="button"
                  onClick={onDisconnectBridge}
                  className="rounded border border-red-500/50 bg-red-500/15 px-3 py-2 font-mono text-xs font-semibold text-red-300 hover:bg-red-500/25"
                >
                  Disconnect
                </button>
              )}
            </div>
          </div>

          {/* Option 2: Local WebSocket Bridge */}
          <div
            className={`rounded-md border p-3 transition ${
              bridgeProtocol === "WEBSOCKET"
                ? "border-sky-500/50 bg-[#090D16]/90"
                : "border-[#1E293B] bg-[#090D16]/60"
            }`}
          >
            <div className="mb-2 flex items-center gap-2">
              <Globe className="h-4 w-4 text-emerald-400" />
              <span className="font-mono text-xs font-semibold text-slate-200">
                2. Local WebSocket Telemetry Daemon
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={wsUrl}
                onChange={(e) => {
                  setBridgeProtocol("WEBSOCKET");
                  setWsUrl(e.target.value);
                }}
                placeholder="ws://localhost:8765"
                className="flex-1 rounded border border-[#1E293B] bg-[#111827] px-2.5 py-1.5 font-mono text-xs text-slate-200 outline-none focus:border-sky-500"
              />
              {bridgeState === "CONNECTED" && bridgeProtocol === "WEBSOCKET" ? (
                <button
                  type="button"
                  onClick={onDisconnectBridge}
                  className="rounded border border-red-500/50 bg-red-500/15 px-3 py-1.5 font-mono text-xs font-semibold text-red-300 hover:bg-red-500/25"
                >
                  Disconnect
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onConnectBridge("WEBSOCKET")}
                  className="rounded border border-emerald-500/50 bg-emerald-500/15 px-3 py-1.5 font-mono text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                >
                  Connect WS
                </button>
              )}
            </div>
          </div>

          {/* Option 3: Firmware Sketch Download & Loopback Test */}
          <div className="rounded-md border border-[#1E293B] bg-[#090D16]/75 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Code2 className="h-4 w-4 text-amber-400" />
                <span className="font-mono text-xs font-semibold text-slate-200">
                  3. ESP32 / STM32 Microcontroller Sketch
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowSketch((s) => !s)}
                  className="rounded border border-[#1E293B] bg-[#111827] px-2 py-1 font-mono text-[10px] text-slate-300 hover:border-slate-600"
                >
                  {showSketch ? "HIDE CODE" : "PREVIEW .INO"}
                </button>
                <button
                  type="button"
                  onClick={handleCopySketch}
                  className="flex items-center gap-1 rounded border border-[#1E293B] bg-[#111827] px-2 py-1 font-mono text-[10px] text-slate-300 hover:border-slate-600"
                >
                  {copiedSketch ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" />
                      COPIED
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      COPY
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadSketch}
                className="flex flex-1 items-center justify-center gap-2 rounded border border-amber-500/45 bg-amber-500/15 px-3 py-1.5 font-mono text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/25"
              >
                <Download className="h-3.5 w-3.5" />
                Download ESP32 / STM32 Firmware Sketch (.ino)
              </button>
              <button
                type="button"
                onClick={onInjectSamplePacket}
                className="flex items-center gap-1.5 rounded border border-[#1E293B] bg-[#111827] px-3 py-1.5 font-mono text-[11px] text-slate-300 hover:border-sky-500/40 hover:text-sky-300"
              >
                <Play className="h-3 w-3 text-sky-400" />
                Test RX Frame
              </button>
            </div>

            {showSketch && (
              <pre className="hud-scroll mt-2.5 max-h-44 overflow-auto rounded border border-[#1E293B] bg-[#05080f] p-2.5 font-mono text-[10px] leading-relaxed text-emerald-300/90">
                {FIRMWARE_SKETCH_INO}
              </pre>
            )}
          </div>

          {/* Status Bar */}
          <div className="flex items-center justify-between rounded border border-[#1E293B] bg-[#090D16] px-3 py-1.5 font-mono text-[10px] text-slate-400">
            <span className="truncate">{bridgeNote}</span>
            <button
              type="button"
              onClick={onClose}
              className="ml-3 shrink-0 font-semibold text-sky-400 hover:text-sky-300"
            >
              DONE
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
