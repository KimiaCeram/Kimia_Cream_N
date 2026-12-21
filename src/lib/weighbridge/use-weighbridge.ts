import { useCallback, useEffect, useRef, useState } from "react";
import { parseWeightBytes, type ParseResult } from "./parser";
import { BAUD_OPTIONS, DEFAULT_SERIAL, type SerialSettings, type WeighbridgeStatus } from "./types";

type SerialPortLike = {
  open: (opts: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  getInfo?: () => { usbVendorId?: number; usbProductId?: number };
};

function serialSupported() {
  return typeof navigator !== "undefined" && "serial" in navigator;
}

const empty: WeighbridgeStatus = {
  mode: "disconnected",
  connected: false,
  weight: null,
  stable: false,
  lastRaw: "",
  error: null,
  portLabel: "",
};

function hexPreview(bytes: Uint8Array, max = 48): string {
  const slice = bytes.length > max ? bytes.slice(bytes.length - max) : bytes;
  return [...slice].map((b) => b.toString(16).padStart(2, "0")).join(" ");
}

export function useWeighbridge() {
  const [status, setStatus] = useState<WeighbridgeStatus>(empty);
  const [settings, setSettings] = useState<SerialSettings>(() => {
    try {
      const raw = localStorage.getItem("kimia-scale-settings");
      if (raw) return { ...DEFAULT_SERIAL, ...JSON.parse(raw) };
    } catch { /* ignore */ }
    return DEFAULT_SERIAL;
  });

  const portRef = useRef<SerialPortLike | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const bufferRef = useRef<Uint8Array>(new Uint8Array(0));
  const simTimer = useRef<number | undefined>(undefined);
  const stableRef = useRef<{ value: number | null; count: number }>({ value: null, count: 0 });
  const stopFlag = useRef(false);

  const saveSettings = useCallback((s: SerialSettings) => {
    setSettings(s);
    try {
      localStorage.setItem("kimia-scale-settings", JSON.stringify(s));
    } catch { /* ignore */ }
  }, []);

  const applyParse = useCallback((result: ParseResult | null, rawHint: string) => {
    if (!result) {
      setStatus((s) => ({ ...s, lastRaw: rawHint, error: null }));
      return;
    }
    const w = result.weight;
    const st = stableRef.current;
    // اگر دستگاه خودش stable فرستاد، همان را اولویت بده؛ وگرنه از تکرار مقدار
    if (result.stable === true) {
      st.value = w;
      st.count = 3;
    } else if (result.stable === false) {
      st.value = w;
      st.count = 1;
    } else if (st.value != null && Math.abs(st.value - w) < 0.15) {
      st.count += 1;
    } else {
      st.value = w;
      st.count = 1;
    }
    setStatus((s) => ({
      ...s,
      weight: w,
      stable: st.count >= 3 || result.stable === true,
      lastRaw: rawHint,
      error: null,
    }));
  }, []);

  const disconnect = useCallback(async () => {
    stopFlag.current = true;
    window.clearInterval(simTimer.current);
    simTimer.current = undefined;
    try {
      await readerRef.current?.cancel();
    } catch { /* ignore */ }
    readerRef.current = null;
    try {
      await portRef.current?.close();
    } catch { /* ignore */ }
    portRef.current = null;
    bufferRef.current = new Uint8Array(0);
    stableRef.current = { value: null, count: 0 };
    setStatus(empty);
  }, []);

  const appendBuffer = useCallback((chunk: Uint8Array) => {
    const prev = bufferRef.current;
    const next = new Uint8Array(prev.length + chunk.length);
    next.set(prev, 0);
    next.set(chunk, prev.length);
    // سقف بافر ~4KB
    bufferRef.current = next.length > 4096 ? next.slice(next.length - 2048) : next;
    return bufferRef.current;
  }, []);

  const readLoop = useCallback(
    async (port: SerialPortLike) => {
      while (port.readable && !stopFlag.current) {
        const reader = port.readable.getReader();
        readerRef.current = reader;
        try {
          while (!stopFlag.current) {
            const { value, done } = await reader.read();
            if (done) break;
            if (!value?.length) continue;
            const buf = appendBuffer(value);
            const parsed = parseWeightBytes(buf);
            applyParse(parsed, hexPreview(buf) + (parsed ? ` · ${parsed.via}` : ""));
          }
        } catch (e) {
          if (!stopFlag.current) {
            setStatus((s) => ({
              ...s,
              error: e instanceof Error ? e.message : "قطع ارتباط سریال",
              connected: false,
            }));
          }
        } finally {
          try {
            reader.releaseLock();
          } catch { /* ignore */ }
        }
        if (stopFlag.current) break;
      }
    },
    [appendBuffer, applyParse],
  );

  const connectSerial = useCallback(async () => {
    if (!serialSupported()) {
      setStatus((s) => ({
        ...s,
        error: "این مرورگر از Web Serial پشتیبانی نمی‌کند. از Chrome/Edge روی دسکتاپ استفاده کنید یا حالت شبیه‌ساز را روشن کنید.",
      }));
      return;
    }
    await disconnect();
    stopFlag.current = false;
    try {
      // @ts-expect-error Web Serial
      const port = (await navigator.serial.requestPort()) as SerialPortLike;
      await port.open({ baudRate: settings.baudRate });
      portRef.current = port;
      const info = port.getInfo?.() ?? {};
      const label =
        info.usbVendorId != null
          ? `USB ${info.usbVendorId.toString(16)}:${(info.usbProductId ?? 0).toString(16)}`
          : "پورت سریال";
      setStatus({
        mode: "serial",
        connected: true,
        weight: null,
        stable: false,
        lastRaw: "",
        error: null,
        portLabel: label,
      });
      void readLoop(port);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/cancel|abort/i.test(msg)) return;
      setStatus((s) => ({ ...s, error: "اتصال برقرار نشد: " + msg, connected: false, mode: "disconnected" }));
    }
  }, [disconnect, readLoop, settings.baudRate]);

  const startSimulator = useCallback(async () => {
    await disconnect();
    stopFlag.current = false;
    setStatus({
      mode: "simulator",
      connected: true,
      weight: 12450,
      stable: true,
      lastRaw: "SIM",
      error: null,
      portLabel: "شبیه‌ساز باسکول",
    });
    let base = 12450;
    let phase: "tare" | "gross" = "tare";
    simTimer.current = window.setInterval(() => {
      const noise = (Math.random() - 0.5) * 2;
      if (Math.random() < 0.02) {
        phase = phase === "tare" ? "gross" : "tare";
        base = phase === "tare" ? 12450 + Math.random() * 200 : 28000 + Math.random() * 1500;
      }
      const w = Math.round((base + noise) * 10) / 10;
      applyParse({ weight: w, stable: true, via: "sim" }, `SIM ${w}`);
    }, 400);
  }, [applyParse, disconnect]);

  useEffect(() => {
    return () => {
      stopFlag.current = true;
      window.clearInterval(simTimer.current);
      void disconnect();
    };
  }, [disconnect]);

  return {
    status,
    settings,
    baudOptions: BAUD_OPTIONS,
    serialSupported: serialSupported(),
    setBaudRate: (baudRate: number) => saveSettings({ ...settings, baudRate }),
    connectSerial,
    startSimulator,
    disconnect,
  };
}
