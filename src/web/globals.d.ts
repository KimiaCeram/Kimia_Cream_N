declare const __APP_VERSION__: string;
declare const __APP_TARGET__: "web" | "electron" | "android";
declare const __GITHUB_REPO__: string;

interface Window {
  kimiaDesktop?: {
    version: string;
    onUpdate(cb: (s: { state: "downloading" | "ready" | "manual"; version: string; percent?: number; url?: string }) => void): void;
    installUpdate(): void;
    openExternal(url: string): void;
  };
}
