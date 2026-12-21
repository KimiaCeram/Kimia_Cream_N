export type WeighbridgeMode = "disconnected" | "serial" | "simulator";

export type WeighbridgeStatus = {
  mode: WeighbridgeMode;
  connected: boolean;
  weight: number | null;
  stable: boolean;
  lastRaw: string;
  error: string | null;
  portLabel: string;
};

export type SerialSettings = {
  baudRate: number;
};

export const DEFAULT_SERIAL: SerialSettings = { baudRate: 9600 };

export const BAUD_OPTIONS = [2400, 4800, 9600, 19200, 38400, 57600, 115200] as const;
