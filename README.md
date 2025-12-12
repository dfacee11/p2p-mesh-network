# message-p2p

An Electron application with React and TypeScript featuring advanced peer-to-peer mesh networking capabilities.

## Features

### Enhanced Mesh Networking

This application implements advanced mesh networking with the following features:

- **Routing Table**: Each node maintains a routing table mapping destination IDs to optimal next hops and distances
- **Backward Learning Algorithm**: Nodes automatically learn routes by inspecting incoming packets
- **Smart Forwarding**: 
  - Unicast routing when a path is known (efficient)
  - Broadcast flooding when discovering new routes
- **Automatic Acknowledgments**: MESSAGE packets automatically trigger ACK responses

## Recommended IDE Setup

- [VSCode](https://code.visualstudio.com/) + [ESLint](https://marketplace.visualstudio.com/items?itemName=dbaeumer.vscode-eslint) + [Prettier](https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode)

## Project Setup

### Install

```bash
$ npm install
```

### Development

```bash
$ npm run dev
```

### Testing

Test the mesh networking with simulation (uses actual P2PNetwork class):

```bash
$ npm run simulate
```

Run type checking:

```bash
$ npm run typecheck
```

### Build

```bash
# For windows
$ npm run build:win

# For macOS
$ npm run build:mac

# For Linux
$ npm run build:linux
```

## Project Structure

- **src/main/network.ts**: P2P Network implementation with enhanced mesh networking
  - Routing table management
  - Backward learning algorithm  
  - Smart packet forwarding (unicast/broadcast)
  - Automatic acknowledgments
  - UDP/TCP communication layer

- **src/simulation/**: Network simulation using actual P2PNetwork class
  - Demonstrates routing features
  - Tests route discovery and learning
  - Shows ACK generation
  - See [src/simulation/README.md](src/simulation/README.md) for details

- **src/renderer/**: React UI for the messaging application

## How It Works

When you run the application with `npm run dev`, multiple instances can discover each other on the local network and establish mesh connections. The routing features work automatically:

1. **Discovery**: When a node first sends a message, it broadcasts to find the destination
2. **Learning**: As messages flow through the network, each node learns optimal routes
3. **Optimization**: Subsequent messages use learned routes for efficient unicast delivery
4. **Acknowledgments**: Recipients automatically send ACK packets back to confirm delivery

Check the console logs to see routing information:
- "Learned route to X: nextHop=Y, distance=Z"
- "📤 Sent DM via X (routing table, distance: Y)"
- "✅ Received ACK from X"

