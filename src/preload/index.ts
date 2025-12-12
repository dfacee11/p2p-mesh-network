import { contextBridge, ipcRenderer } from "electron";
import { electronAPI } from "@electron-toolkit/preload";

// P2P Network API
const p2pAPI = {
  getMyId: (): Promise<string> => ipcRenderer.invoke("p2p:getMyId"),
  getNeighbors: (): Promise<{ id: string; latency: number; ip: string }[]> =>
    ipcRenderer.invoke("p2p:getNeighbors"),
  sendDM: (targetId: string, text: string): void => {
    ipcRenderer.send("p2p:sendDM", targetId, text);
  },
  onLog: (callback: (log: string) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, log: string): void =>
      callback(log);
    ipcRenderer.on("p2p:log", handler);
    return () => ipcRenderer.removeListener("p2p:log", handler);
  },
  onNeighbors: (
    callback: (
      neighbors: { id: string; latency: number; ip: string }[],
    ) => void,
  ): (() => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      neighbors: { id: string; latency: number; ip: string }[],
    ): void => callback(neighbors);
    ipcRenderer.on("p2p:neighbors", handler);
    return () => ipcRenderer.removeListener("p2p:neighbors", handler);
  },
  onDM: (
    callback: (msg: { from: string; text: string; timestamp: number }) => void,
  ): (() => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      msg: { from: string; text: string; timestamp: number },
    ): void => callback(msg);
    ipcRenderer.on("p2p:dm", handler);
    return () => ipcRenderer.removeListener("p2p:dm", handler);
  },
};

// Window control API for custom title bar
const windowAPI = {
  minimize: (): void => ipcRenderer.send("window:minimize"),
  maximize: (): void => ipcRenderer.send("window:maximize"),
  close: (): void => ipcRenderer.send("window:close"),
};

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld("electron", electronAPI);
    contextBridge.exposeInMainWorld("p2p", p2pAPI);
    contextBridge.exposeInMainWorld("windowControl", windowAPI);
  } catch (error) {
    console.error(error);
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI;
  // @ts-ignore (define in dts)
  window.p2p = p2pAPI;
  // @ts-ignore (define in dts)
  window.windowControl = windowAPI;
}
