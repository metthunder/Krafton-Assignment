# 🪙 Multiplayer Coin Collection Game

A real-time multiplayer game demonstrating authoritative server architecture, client-side prediction, and network interpolation techniques.

## 📁 Project Structure

```
coin-multiplayer/
├── server/
│   ├── package.json
│   └── server.js
├── client/
│   ├── index.html
│   └── client.js
└── README.md
```

## 🚀 How to Run

### Server Setup

1. Navigate to the server directory:
```bash
cd server
```

2. Install dependencies:
```bash
npm install
```

3. Start the server:
```bash
node server.js
```

Server will run on `ws://localhost:3000`

### Client Setup

1. Open a new terminal and navigate to the client directory:
```bash
cd client
```

2. Start a static HTTP server:
```bash
npx http-server -p 8080
```

Or use Python:
```bash
python -m http.server 8080
```

3. Open your browser and go to:
```
http://localhost:8080
```

4. Open multiple browser tabs/windows to test multiplayer functionality

## 🎮 How to Play

- **Movement**: Use WASD or Arrow Keys
- **Objective**: Collect yellow coins to increase your score
- **Multiplayer**: Game starts automatically when 2+ players connect
- **Your player**: Green circle
- **Other players**: Red circles

## 🏗️ Architecture

### Server-Authoritative Design

```
┌─────────────┐         ┌─────────────┐         ┌─────────────┐
│   Client 1  │         │   Server    │         │   Client 2  │
│             │         │             │         │             │
│  [Inputs]   │────────▶│  Validates  │◀───────│  [Inputs]   │
│             │         │  Computes   │         │             │
│  Predicts   │         │  Positions  │         │  Predicts   │
│  Locally    │         │  Detects    │         │  Locally    │
│             │         │  Collisions │         │             │
│  Renders    │◀────── ─│  Broadcasts │───────▶│  Renders    │
│  w/ Interp  │         │  Snapshots  │         │  w/ Interp  │
└─────────────┘         └─────────────┘         └─────────────┘
```

### Key Components

#### 1. **Authoritative Server** (`server.js`)
- **Game Loop**: Runs at 30Hz (every ~33ms)
- **Input Processing**: Only accepts input states from clients
- **Position Calculation**: Server computes all positions based on inputs
- **Collision Detection**: Server determines coin pickups
- **State Broadcasting**: Sends authoritative snapshots to all clients

#### 2. **Client** (`client.js`)
- **Input Sending**: Sends only keyboard input state to server
- **Snapshot Buffering**: Stores recent server snapshots
- **Interpolation**: Renders game state 300ms in the past for smoothness
- **Local Prediction**: Predicts own movement immediately
- **Server Reconciliation**: Corrects prediction when server snapshot arrives

## 🔒 Anti-Cheat Measures

### What Clients CANNOT Do:

❌ **Set their own position**
```javascript
// This would be IGNORED by the server
ws.send({ type: 'position', x: 500, y: 500 });
```

❌ **Trigger coin pickups**
```javascript
// This would be IGNORED by the server
ws.send({ type: 'pickupCoin', coinId: 'c5' });
```

❌ **Modify their score**
```javascript
// Impossible - score only exists on server
```

### What Clients CAN Do:

✅ **Send input state only**
```javascript
// Only this is accepted
ws.send({ 
  type: 'input', 
  inputs: { up: true, down: false, left: false, right: false }
});
```

### Server Authority Implementation

```javascript
// In server.js - only processes inputs
ws.on('message', (message) => {
  const data = JSON.parse(message);
  
  if (data.type === 'input' && players[playerId]) {
    players[playerId].inputs = data.inputs;  // ✅ Accepted
  }
  // Any other message types are IGNORED  // ❌ Rejected
});
```

## 🌐 Network Smoothing Techniques

### 1. Latency Simulation

Both server and client simulate 200ms network latency:

**Server (Outbound)**:
```javascript
function sendWithLatency(ws, data) {
  setTimeout(() => {
    ws.send(JSON.stringify(data));
  }, 200);
}
```

**Client (Outbound)**:
```javascript
function sendWithLatency(data) {
  setTimeout(() => {
    ws.send(JSON.stringify(data));
  }, 200);
}
```

**Server (Inbound)**:
```javascript
ws.on('message', (message) => {
  setTimeout(() => {
    // Process message
  }, 200);
});
```

### 2. Snapshot Interpolation

The client maintains a buffer of recent snapshots and renders the game 300ms in the past:

```javascript
const INTERPOLATION_DELAY = 300; // ms

function getInterpolatedState() {
  const now = Date.now();
  const renderTime = now - INTERPOLATION_DELAY;
  
  // Find snapshots before and after renderTime
  // Interpolate positions between them using lerp
}
```

**Why 300ms?**
- 200ms network latency (simulated)
- 100ms buffer for jitter protection
- Results in smooth movement even with packet delay

### 3. Linear Interpolation (Lerp)

Smoothly transitions between two snapshot states:

```javascript
function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Interpolate player position
x = lerp(snapshot1.x, snapshot2.x, alpha);
y = lerp(snapshot1.y, snapshot2.y, alpha);
```

### 4. Client-Side Prediction

For the local player, the client predicts movement immediately:

```javascript
// Move instantly on input
if (inputs.up) predictedY -= speed;

// Later, when server snapshot arrives:
// Smoothly correct if prediction was wrong
predictedX += (serverX - predictedX) * 0.2;
```

## 📊 Technical Specifications

| Feature | Value |
|---------|-------|
| **Tick Rate** | 30 Hz (33ms intervals) |
| **Simulated Latency** | 200ms (both directions) |
| **Interpolation Delay** | 300ms |
| **Player Speed** | 200 pixels/second |
| **World Size** | 800x600 pixels |
| **Coin Spawn Rate** | Every 2 seconds |
| **Max Coins** | 10 simultaneous |
| **Pickup Distance** | 30 pixels |

## 🎯 Assignment Checklist

✅ **Server Authoritative**: Server computes all game logic
✅ **Clients Send Inputs Only**: No position/collision data from clients
✅ **Coin Spawning**: Server-side random coin generation
✅ **Collision Detection**: Server-side pickup detection
✅ **State Broadcasting**: Snapshots sent to all clients
✅ **Latency Simulation**: ~200ms delay on all messages
✅ **Smooth Interpolation**: 300ms delay buffer with lerp
✅ **Multiple Clients**: 2+ players can connect and play
✅ **Lobby System**: Game starts when 2 players connect
✅ **Anti-Cheat**: Ignores position/pickup cheats

## 🧪 Testing Instructions

### Test 1: Normal Gameplay
1. Start server
2. Open 2+ browser tabs to `http://localhost:8080`
3. Game should start automatically
4. Move around with WASD/Arrows
5. Collect coins - score should update

### Test 2: Anti-Cheat (Position Spoofing)
1. Open browser console
2. Try to send fake position:
```javascript
// This should be IGNORED by server
ws.send(JSON.stringify({ type: 'position', x: 999, y: 999 }));
```
3. Your player should NOT teleport
4. Server only uses inputs for movement

### Test 3: Anti-Cheat (Coin Pickup Spoofing)
1. Open browser console
2. Try to fake coin pickup:
```javascript
// This should be IGNORED by server
ws.send(JSON.stringify({ type: 'pickupCoin', coinId: 'c1' }));
```
3. Score should NOT increase
4. Server only detects collisions on its side

### Test 4: Network Conditions
1. Observe smooth movement despite 200ms latency
2. Without interpolation, you would see:
   - Jittery movement
   - Players teleporting
   - Stuttering
3. With interpolation (implemented):
   - Smooth transitions
   - Natural movement
   - No visible lag

## 🔧 Troubleshooting

**Server won't start:**
- Make sure port 3000 is not in use
- Run `npm install` in server directory

**Client won't connect:**
- Ensure server is running first
- Check WebSocket URL in `client.js` matches server

**Game doesn't start:**
- Need at least 2 clients connected
- Check browser console for errors

## 📚 Key Concepts Demonstrated

1. **Authoritative Server Architecture**
   - Server owns game state
   - Prevents cheating
   - Single source of truth

2. **Network Compensation**
   - Latency simulation
   - Snapshot buffering
   - Interpolation for smoothness

3. **Client-Side Prediction**
   - Immediate local feedback
   - Server reconciliation
   - Error correction

4. **Deterministic Simulation**
   - Fixed tick rate
   - Consistent physics
   - Reproducible results
