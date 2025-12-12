# P2P Network Simulation

This simulation uses the **actual P2PNetwork class** from `src/main/network.ts` to test the mesh networking features in a Node.js environment without the Electron UI.

## What It Tests

The simulation creates multiple P2PNetwork instances and demonstrates:

1. **Node Discovery**: Nodes discover each other via UDP broadcast (HELLO messages)
2. **Route Learning**: Backward learning algorithm learns optimal routes from incoming packets
3. **Smart Forwarding**: 
   - Broadcast flooding during initial discovery
   - Unicast routing once routes are learned
4. **Automatic ACKs**: Recipients automatically generate ACK packets
5. **Routing Tables**: Each node maintains and uses routing tables

## Key Difference from Previous Simulation

This simulation uses the **real P2PNetwork class**, not a standalone implementation:
- ✅ Tests the actual production code
- ✅ Same behavior as the Electron app
- ✅ UDP/TCP networking works exactly like in production
- ✅ All routing features are tested in real network conditions

## How to Run

From the project root:

```bash
npm run simulate
```

## What to Expect

The simulation will:

1. Create 3 nodes (NodeA, NodeB, NodeC)
2. Start all nodes (they discover each other)
3. Display initial network status
4. Run 3 test scenarios:
   - **Scenario 1**: NodeA → NodeC (discovery + learning)
   - **Scenario 2**: NodeC → NodeA (optimized routing)
   - **Scenario 3**: NodeB → NodeA (route usage)
5. Display final network status
6. Show summary

## Expected Output

Look for these log messages that prove the routing features work:

### Route Learning
```
Learned route to NodeA: nextHop=NodeB, distance=1
```

### Smart Forwarding
```
📤 Sent DM via NodeB (routing table, distance: 2)
```
or during discovery:
```
📡 Broadcast DM to NodeC (discovery)
```

### Automatic ACKs
```
✅ Received ACK from NodeA
```

### Message Delivery
```
📩 DM from NodeA: "Hello from NodeA!"
```

## Network Topology

The nodes create a mesh network based on UDP broadcast discovery:

```
NodeA ←→ NodeB ←→ NodeC
  └──────────────────┘
```

All nodes can reach each other, but the simulation tests:
- How routes are discovered
- How the routing table is built
- How subsequent messages use learned routes

## Implementation Details

- Uses actual P2PNetwork from `src/main/network.ts`
- Mocks BrowserWindow for IPC (not needed in simulation)
- Real UDP/TCP sockets
- Real message passing between nodes
- All routing logic is production code

## Troubleshooting

### Ports in Use
If you get "address already in use" errors, the simulation or previous runs may have left sockets open. Wait a few seconds and try again.

### No Messages Delivered
Check that:
1. Firewall allows UDP traffic on ports 42000-43000
2. Nodes have time to discover each other (5 second wait)
3. You're running on localhost (127.0.0.1)

### Verbose Logging
The P2PNetwork class logs to console, so you'll see detailed information about:
- Node startup
- Neighbor discovery
- Route learning
- Message forwarding
- ACK generation

This is normal and helps verify the routing features work correctly.
