import * as dgram from "dgram";
import * as net from "net";
import { ipcMain, BrowserWindow } from "electron";
import { v4 as uuidv4 } from "uuid";

// ============= Types =============
interface Neighbor {
  id: string;
  ip: string;
  port: number;
  tcpPort: number;
  latency: number; // ping time in ms (lower = better route)
  lastSeen: number;
}

interface RouteEntry {
  nextHop: string; // The neighbor ID to forward packets to
  distance: number; // Number of hops to destination
}

interface Message {
  id: string;
  type:
    | "HELLO"
    | "PING"
    | "PONG"
    | "DM"
    | "ACK"
    | "BROADCAST"
    | "NEIGHBOR_SHARE";
  senderId: string;
  senderPort: number;
  tcpPort: number;
  sourceId?: string; // Original sender (for backward learning)
  targetId?: string;
  text?: string;
  ttl?: number;
  path?: string[];
  timestamp?: number;
  neighbors?: { id: string; ip: string; port: number; tcpPort: number }[]; // For neighbor sharing
}

// ============= Constants =============
const UNKNOWN_LATENCY = 999; // Default latency for unknown/new neighbors
const MAX_SEEN_MESSAGES = 1000; // Maximum number of message IDs to track before cleanup

// ============= P2P Network Manager =============
export class P2PNetwork {
  private myId: string;
  private myPort: number;
  private tcpPort: number;
  private neighbors: Map<string, Neighbor> = new Map();
  private routingTable: Map<string, RouteEntry> = new Map(); // Enhanced routing table
  private seenMessages: Set<string> = new Set();
  private udp: dgram.Socket | null = null;
  private tcpServer: net.Server | null = null;
  private mainWindow: BrowserWindow | null = null;
  private pingTimers: Map<string, number> = new Map(); // For measuring latency

  constructor() {
    this.myId = uuidv4().slice(0, 8);
    this.myPort = 42000 + Math.floor(Math.random() * 1000);
    this.tcpPort = 43000 + Math.floor(Math.random() * 1000);
  }

  setMainWindow(window: BrowserWindow): void {
    this.mainWindow = window;
  }

  private sendToRenderer(channel: string, data: unknown): void {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send(channel, data);
    }
  }

  private log(message: string): void {
    console.log(`[P2P] ${message}`);
    this.sendToRenderer("p2p:log", message);
  }

  start(): void {
    this.startUDP();
    this.startTCP();
    this.startDiscovery();
    this.startPingRoutine();
    this.cleanupRoutine();
    this.log(
      `Node ${this.myId} started on UDP:${this.myPort} TCP:${this.tcpPort}`,
    );
  }

  private startUDP(): void {
    this.udp = dgram.createSocket("udp4");

    this.udp.bind(this.myPort, () => {
      this.udp?.setBroadcast(true);
    });

    this.udp.on("message", (data, rinfo) => {
      try {
        const msg: Message = JSON.parse(data.toString());
        this.handleUDPMessage(msg, rinfo);
      } catch {
        // Ignore malformed messages
      }
    });

    this.udp.on("error", (err) => {
      this.log(`UDP Error: ${err.message}`);
    });
  }

  private startTCP(): void {
    this.tcpServer = net.createServer((socket) => {
      let buffer = "";

      socket.on("data", (data) => {
        buffer += data.toString();
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (line.trim()) {
            try {
              const msg: Message = JSON.parse(line);
              this.handleTCPMessage(msg);
            } catch {
              // Ignore malformed messages
            }
          }
        }
      });
    });

    this.tcpServer.listen(this.tcpPort);
  }

  private startDiscovery(): void {
    // Send HELLO every 3 seconds
    setInterval(() => {
      const msg: Message = {
        id: uuidv4(),
        type: "HELLO",
        senderId: this.myId,
        senderPort: this.myPort,
        tcpPort: this.tcpPort,
      };
      this.broadcastUDP(msg);
    }, 3000);
  }

  private startPingRoutine(): void {
    // Ping all neighbors every 5 seconds to measure latency
    setInterval(() => {
      for (const [id, neighbor] of this.neighbors) {
        this.sendPing(id, neighbor);
      }
    }, 5000);
  }

  private sendPing(_targetId: string, neighbor: Neighbor): void {
    const pingId = uuidv4();
    const msg: Message = {
      id: pingId,
      type: "PING",
      senderId: this.myId,
      senderPort: this.myPort,
      tcpPort: this.tcpPort,
      timestamp: Date.now(),
    };

    this.pingTimers.set(pingId, Date.now());
    this.sendUDPTo(msg, neighbor.port, neighbor.ip);
  }

  private handleUDPMessage(msg: Message, rinfo: dgram.RemoteInfo): void {
    if (msg.senderId === this.myId) return;

    switch (msg.type) {
      case "HELLO":
        this.handleHello(msg, rinfo);
        break;
      case "PING":
        this.handlePing(msg, rinfo);
        break;
      case "PONG":
        this.handlePong(msg);
        break;
      case "DM":
        this.handleDM(msg);
        break;
      case "ACK":
        this.handleACK(msg);
        break;
      case "NEIGHBOR_SHARE":
        this.handleNeighborShare(msg, rinfo);
        break;
    }
  }

  private handleHello(msg: Message, rinfo: dgram.RemoteInfo): void {
    const existingNeighbor = this.neighbors.get(msg.senderId);
    const isNew = !existingNeighbor;
    const latency = existingNeighbor?.latency || UNKNOWN_LATENCY;

    this.neighbors.set(msg.senderId, {
      id: msg.senderId,
      ip: rinfo.address,
      port: msg.senderPort,
      tcpPort: msg.tcpPort,
      latency,
      lastSeen: Date.now(),
    });

    // Only log when new neighbor is discovered
    if (isNew) {
      this.log(
        `✅ New neighbor: ${msg.senderId} @ ${rinfo.address}:${msg.senderPort}`,
      );
      // Share our known neighbors with the new peer (gossip protocol)
      this.shareNeighborsWith(msg.senderId, msg.senderPort, rinfo.address);
    }
    this.sendToRenderer("p2p:neighbors", this.getNeighborsList());
  }

  // Gossip protocol: Share known neighbors with a peer
  private shareNeighborsWith(
    targetId: string,
    targetPort: number,
    targetIp: string,
  ): void {
    const knownNeighbors = Array.from(this.neighbors.values())
      .filter((n) => n.id !== targetId) // Don't send back the target's own info
      .map((n) => ({
        id: n.id,
        ip: n.ip,
        port: n.port,
        tcpPort: n.tcpPort,
      }));

    if (knownNeighbors.length === 0) return;

    const msg: Message = {
      id: uuidv4(),
      type: "NEIGHBOR_SHARE",
      senderId: this.myId,
      senderPort: this.myPort,
      tcpPort: this.tcpPort,
      neighbors: knownNeighbors,
    };

    this.sendUDPTo(msg, targetPort, targetIp);
  }

  // Handle received neighbor information from other peers
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  private handleNeighborShare(msg: Message, _rinfo: dgram.RemoteInfo): void {
    if (!msg.neighbors) return;

    for (const sharedNeighbor of msg.neighbors) {
      // Don't add ourselves
      if (sharedNeighbor.id === this.myId) continue;

      // Only add if we don't know this neighbor
      if (!this.neighbors.has(sharedNeighbor.id)) {
        this.neighbors.set(sharedNeighbor.id, {
          id: sharedNeighbor.id,
          ip: sharedNeighbor.ip,
          port: sharedNeighbor.port,
          tcpPort: sharedNeighbor.tcpPort,
          latency: UNKNOWN_LATENCY, // Unknown latency initially
          lastSeen: Date.now(),
        });
        this.log(
          `🔗 Discovered via gossip: ${sharedNeighbor.id} @ ${sharedNeighbor.ip}:${sharedNeighbor.port}`,
        );

        // Try to establish direct contact with the new neighbor
        const hello: Message = {
          id: uuidv4(),
          type: "HELLO",
          senderId: this.myId,
          senderPort: this.myPort,
          tcpPort: this.tcpPort,
        };
        this.sendUDPTo(hello, sharedNeighbor.port, sharedNeighbor.ip);
      }
    }
    this.sendToRenderer("p2p:neighbors", this.getNeighborsList());
  }

  private handlePing(msg: Message, rinfo: dgram.RemoteInfo): void {
    // Respond with PONG
    const pong: Message = {
      id: msg.id, // Same ID to match
      type: "PONG",
      senderId: this.myId,
      senderPort: this.myPort,
      tcpPort: this.tcpPort,
      timestamp: msg.timestamp,
    };
    this.sendUDPTo(pong, msg.senderPort, rinfo.address);
  }

  private handlePong(msg: Message): void {
    const sentTime = this.pingTimers.get(msg.id);
    if (sentTime) {
      const latency = Date.now() - sentTime;
      this.pingTimers.delete(msg.id);

      const neighbor = this.neighbors.get(msg.senderId);
      if (neighbor) {
        neighbor.latency = latency;
        neighbor.lastSeen = Date.now();
        this.neighbors.set(msg.senderId, neighbor);
        this.sendToRenderer("p2p:neighbors", this.getNeighborsList());
      }
    }
  }

  private handleDM(msg: Message): void {
    if (this.seenMessages.has(msg.id)) return;
    this.seenMessages.add(msg.id);

    // *** BACKWARD LEARNING ***
    // Learn route to the source from the incoming message
    this.learnRoute(msg);

    // Check if this message is for us
    if (msg.targetId === this.myId) {
      this.log(`📩 DM from ${msg.sourceId || msg.senderId}: ${msg.text}`);
      this.sendToRenderer("p2p:dm", {
        from: msg.sourceId || msg.senderId,
        text: msg.text,
        timestamp: Date.now(),
      });

      // *** AUTOMATIC ACK GENERATION ***
      this.sendACK(msg);
      return;
    }

    // Forward the message using best route
    if (msg.ttl && msg.ttl > 0 && msg.targetId) {
      this.forwardDM(msg);
    }
  }

  /**
   * Backward learning: Update routing table based on incoming message
   */
  private learnRoute(msg: Message): void {
    const sourceId = msg.sourceId || msg.senderId;
    const senderId = msg.senderId; // Immediate sender (neighbor)
    const path = msg.path || [];
    const distance = path.length;

    // Only learn if senderId is a known neighbor
    if (!this.neighbors.has(senderId)) {
      // Log for debugging - might indicate timing issue or network topology change
      this.log(
        `Cannot learn route to ${sourceId} via unknown neighbor ${senderId}`,
      );
      return;
    }

    // Check if we should update the routing table
    const existingRoute = this.routingTable.get(sourceId);

    if (!existingRoute || distance < existingRoute.distance) {
      // New route or better route found
      this.routingTable.set(sourceId, {
        nextHop: senderId,
        distance: distance,
      });
      this.log(
        `Learned route to ${sourceId}: nextHop=${senderId}, distance=${distance}`,
      );
    }
  }

  /**
   * Send an acknowledgment back to the message source
   */
  private sendACK(originalMsg: Message): void {
    const sourceId = originalMsg.sourceId || originalMsg.senderId;
    const ackMsg: Message = {
      id: `ack-${originalMsg.id}`,
      type: "ACK",
      senderId: this.myId,
      senderPort: this.myPort,
      tcpPort: this.tcpPort,
      sourceId: this.myId,
      targetId: sourceId,
      ttl: 10,
      path: [this.myId],
    };

    this.seenMessages.add(ackMsg.id);
    this.log(`Sending ACK to ${sourceId}`);

    // Use routing table if available
    const route = this.routingTable.get(sourceId);
    const neighbor = route ? this.neighbors.get(route.nextHop) : null;

    if (neighbor) {
      this.log(`Routing ACK via ${neighbor.id}`);
      this.sendUDPTo(ackMsg, neighbor.port, neighbor.ip);
    } else {
      // Fallback to sender of original message
      const directNeighbor = this.neighbors.get(originalMsg.senderId);
      if (directNeighbor) {
        this.log(`Routing ACK directly to ${originalMsg.senderId}`);
        this.sendUDPTo(ackMsg, directNeighbor.port, directNeighbor.ip);
      } else {
        // Last resort: broadcast (shouldn't normally happen)
        this.log(`Broadcasting ACK to ${sourceId} (no direct route available)`);
        this.broadcastUDP(ackMsg);
      }
    }
  }

  /**
   * Handle incoming ACK messages
   */
  private handleACK(msg: Message): void {
    if (this.seenMessages.has(msg.id)) return;
    this.seenMessages.add(msg.id);

    // Learn route from ACK
    this.learnRoute(msg);

    // Check if this ACK is for us
    if (msg.targetId === this.myId) {
      this.log(`✅ Received ACK from ${msg.sourceId || msg.senderId}`);
      return;
    }

    // Forward the ACK
    if (msg.ttl && msg.ttl > 0 && msg.targetId) {
      this.forwardACK(msg);
    }
  }

  /**
   * Forward ACK message using routing table
   */
  private forwardACK(msg: Message): void {
    const path = msg.path || [];
    if (path.includes(this.myId)) return; // Loop prevention

    // Use routing table for forwarding
    const route = this.routingTable.get(msg.targetId!);
    const neighbor = route ? this.neighbors.get(route.nextHop) : null;

    if (neighbor) {
      // Explicitly preserve sourceId for backward learning
      const forwardedMsg: Message = {
        ...msg,
        senderId: this.myId, // Update immediate sender
        senderPort: this.myPort,
        sourceId: msg.sourceId || msg.senderId, // Preserve original source
        ttl: (msg.ttl || 10) - 1,
        path: [...path, this.myId],
      };
      this.log(
        `📤 Forwarding ACK to ${msg.targetId} via ${neighbor.id} (unicast)`,
      );
      this.sendUDPTo(forwardedMsg, neighbor.port, neighbor.ip);
    } else {
      this.log(`No route to forward ACK to ${msg.targetId}`);
    }
  }

  private handleTCPMessage(msg: Message): void {
    // TCP is primarily used for reliable DM and ACK delivery
    // Discovery messages (HELLO, PING, PONG, NEIGHBOR_SHARE) use UDP
    if (msg.type === "DM") {
      this.handleDM(msg);
    } else if (msg.type === "ACK") {
      this.handleACK(msg);
    }
    // Other message types are not expected over TCP in this implementation
  }

  private forwardDM(msg: Message): void {
    const path = msg.path || [];
    if (path.includes(this.myId)) return; // Loop prevention

    // Create forwarded message with updated fields
    // Explicitly preserve sourceId for backward learning while updating immediate sender info
    const forwardedMsg: Message = {
      ...msg,
      senderId: this.myId, // Update immediate sender
      senderPort: this.myPort,
      sourceId: msg.sourceId || msg.senderId, // Preserve original source
      ttl: (msg.ttl || 10) - 1,
      path: [...path, this.myId],
    };

    // *** SMART FORWARDING ***
    // First check routing table for known route
    const route = this.routingTable.get(msg.targetId!);
    const routedNeighbor = route ? this.neighbors.get(route.nextHop) : null;

    if (routedNeighbor) {
      // Use routing table - UNICAST
      this.log(
        `📤 Forwarding DM to ${msg.targetId} via ${routedNeighbor.id} (unicast)`,
      );
      this.sendUDPTo(forwardedMsg, routedNeighbor.port, routedNeighbor.ip);
    } else {
      // Fallback to best neighbor based on latency - still targeted
      const nextHop = this.findBestRoute(msg.targetId!, path);
      if (nextHop) {
        this.log(
          `📤 Forwarding DM to ${msg.targetId} via ${nextHop.id} (best latency)`,
        );
        this.sendUDPTo(forwardedMsg, nextHop.port, nextHop.ip);
      } else {
        // Last resort: broadcast
        this.log(`📡 Broadcasting DM to ${msg.targetId} (no route)`);
        this.broadcastUDP(forwardedMsg);
      }
    }
  }

  // Find best next hop based on latency (ping time)
  private findBestRoute(
    targetId: string,
    excludePath: string[],
  ): Neighbor | null {
    // Direct neighbor?
    const direct = this.neighbors.get(targetId);
    if (direct) return direct;

    // Find neighbor with lowest latency that's not in the path
    let bestNeighbor: Neighbor | null = null;
    let bestLatency = Infinity;

    for (const [id, neighbor] of this.neighbors) {
      if (excludePath.includes(id)) continue;
      if (neighbor.latency < bestLatency) {
        bestLatency = neighbor.latency;
        bestNeighbor = neighbor;
      }
    }

    return bestNeighbor;
  }

  private broadcastUDP(msg: Message): void {
    if (!this.udp) return;
    const data = JSON.stringify(msg);

    // Send to all ports in range (for local testing)
    for (let p = 42000; p < 43000; p++) {
      if (p !== this.myPort) {
        this.udp.send(data, p, "127.0.0.1");
      }
    }

    // Also broadcast to local network
    try {
      this.udp.send(data, this.myPort, "255.255.255.255");
    } catch {
      // Broadcast may fail on some networks
    }
  }

  private sendUDPTo(msg: Message, port: number, ip: string): void {
    if (!this.udp) return;
    const data = JSON.stringify(msg);
    this.udp.send(data, port, ip);
  }

  private cleanupRoutine(): void {
    // Remove inactive neighbors every 30 seconds
    setInterval(() => {
      const now = Date.now();
      for (const [id, neighbor] of this.neighbors) {
        if (now - neighbor.lastSeen > 30000) {
          this.neighbors.delete(id);
          // Also remove routes through this neighbor
          for (const [destId, route] of this.routingTable) {
            if (route.nextHop === id) {
              this.routingTable.delete(destId);
            }
          }
          this.log(`Neighbor ${id} went offline`);
        }
      }
      this.sendToRenderer("p2p:neighbors", this.getNeighborsList());

      // Cleanup old seen messages
      if (this.seenMessages.size > MAX_SEEN_MESSAGES) {
        this.seenMessages.clear();
      }
    }, 30000);
  }

  // Public API
  getMyId(): string {
    return this.myId;
  }

  getNeighborsList(): { id: string; latency: number; ip: string }[] {
    return Array.from(this.neighbors.values()).map((n) => ({
      id: n.id,
      latency: n.latency,
      ip: n.ip,
    }));
  }

  sendDM(targetId: string, text: string): void {
    const msg: Message = {
      id: uuidv4(),
      type: "DM",
      senderId: this.myId,
      senderPort: this.myPort,
      tcpPort: this.tcpPort,
      sourceId: this.myId, // For backward learning
      targetId,
      text,
      ttl: 10,
      path: [this.myId],
    };

    this.seenMessages.add(msg.id);

    // *** SMART FORWARDING ***
    // Check routing table first
    const route = this.routingTable.get(targetId);
    const routedNeighbor = route ? this.neighbors.get(route.nextHop) : null;

    if (routedNeighbor && route) {
      // Use routing table - UNICAST
      this.sendUDPTo(msg, routedNeighbor.port, routedNeighbor.ip);
      this.log(
        `📤 Sent DM to ${targetId} via ${routedNeighbor.id} (routing table, distance: ${route.distance})`,
      );
    } else {
      // Fallback to best neighbor by latency
      const bestRoute = this.findBestRoute(targetId, [this.myId]);
      if (bestRoute) {
        this.sendUDPTo(msg, bestRoute.port, bestRoute.ip);
        this.log(
          `📤 Sent DM to ${targetId} via ${bestRoute.id} (latency: ${bestRoute.latency}ms)`,
        );
      } else {
        // Broadcast if no route
        this.broadcastUDP(msg);
        this.log(`📡 Broadcast DM to ${targetId} (discovery)`);
      }
    }
  }

  stop(): void {
    this.udp?.close();
    this.tcpServer?.close();
    this.log("P2P Network stopped");
  }
}

// ============= IPC Setup =============
export function setupP2PIPC(network: P2PNetwork): void {
  ipcMain.handle("p2p:getMyId", () => network.getMyId());
  ipcMain.handle("p2p:getNeighbors", () => network.getNeighborsList());
  ipcMain.on("p2p:sendDM", (_, targetId: string, text: string) => {
    network.sendDM(targetId, text);
  });
}
