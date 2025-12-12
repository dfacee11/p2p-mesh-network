import { ElectronAPI } from "@electron-toolkit/preload";

interface P2PAPI {
  getMyId: () => Promise<string>;
  getNeighbors: () => Promise<{ id: string; latency: number; ip: string }[]>;
  sendDM: (targetId: string, text: string) => void;
  onLog: (callback: (log: string) => void) => () => void;
  onNeighbors: (
    callback: (
      neighbors: { id: string; latency: number; ip: string }[],
    ) => void,
  ) => () => void;
  onDM: (
    callback: (msg: { from: string; text: string; timestamp: number }) => void,
  ) => () => void;
}

interface WindowControlAPI {
  minimize: () => void;
  maximize: () => void;
  close: () => void;
}

declare global {
  interface Window {
    electron: ElectronAPI;
    p2p: P2PAPI;
    windowControl: WindowControlAPI;
  }
}
