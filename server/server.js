const WebSocket = require('ws');

const wss = new WebSocket.Server({ port: 3000 });

// Game state
const players = {};
const coins = {};
let gameStarted = false;
let coinIdCounter = 0;

// Game constants
const TICK_RATE = 30; // 30Hz
const TICK_INTERVAL = 1000 / TICK_RATE;
const LATENCY_MS = 200; // Simulated latency
const PLAYER_SPEED = 200; // pixels per second
const COIN_SPAWN_INTERVAL = 2000;
const MAX_COINS = 10;
const WORLD_WIDTH = 800;
const WORLD_HEIGHT = 600;
const COIN_PICKUP_DISTANCE = 30;

// Latency wrapper for outbound messages
function sendWithLatency(ws, data) {
  setTimeout(() => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(data));
    }
  }, LATENCY_MS);
}

// Broadcast to all players with latency
function broadcastWithLatency(data) {
  Object.values(players).forEach(player => {
    sendWithLatency(player.ws, data);
  });
}

// Spawn a coin at random position
function spawnCoin() {
  if (Object.keys(coins).length >= MAX_COINS) return;
  
  const coinId = `c${coinIdCounter++}`;
  coins[coinId] = {
    id: coinId,
    x: Math.random() * (WORLD_WIDTH - 40) + 20,
    y: Math.random() * (WORLD_HEIGHT - 40) + 20
  };
}

// Initialize coins
function initializeCoins() {
  for (let i = 0; i < 5; i++) {
    spawnCoin();
  }
}

// Game tick loop - runs at 30Hz
function gameTick() {
  if (!gameStarted) return;
  
  const deltaTime = TICK_INTERVAL / 1000; // Convert to seconds
  
  // Update all players based on their inputs (SERVER AUTHORITATIVE)
  Object.values(players).forEach(player => {
    const inputs = player.inputs;
    let vx = 0;
    let vy = 0;
    
    // Calculate velocity from inputs
    if (inputs.up) vy -= PLAYER_SPEED;
    if (inputs.down) vy += PLAYER_SPEED;
    if (inputs.left) vx -= PLAYER_SPEED;
    if (inputs.right) vx += PLAYER_SPEED;
    
    // Normalize diagonal movement
    if (vx !== 0 && vy !== 0) {
      const magnitude = Math.sqrt(vx * vx + vy * vy);
      vx = (vx / magnitude) * PLAYER_SPEED;
      vy = (vy / magnitude) * PLAYER_SPEED;
    }
    
    // Update position (server computes this, not client)
    player.x += vx * deltaTime;
    player.y += vy * deltaTime;
    
    // Clamp to world bounds
    player.x = Math.max(20, Math.min(WORLD_WIDTH - 20, player.x));
    player.y = Math.max(20, Math.min(WORLD_HEIGHT - 20, player.y));
    
    // Check coin pickups (SERVER AUTHORITATIVE - prevents cheating)
    Object.values(coins).forEach(coin => {
      const dx = player.x - coin.x;
      const dy = player.y - coin.y;
      const distance = Math.sqrt(dx * dx + dy * dy);
      
      if (distance < COIN_PICKUP_DISTANCE) {
        player.score++;
        delete coins[coin.id];
        
        // Notify all clients about coin pickup
        broadcastWithLatency({
          type: 'coinPickup',
          playerId: player.id,
          coinId: coin.id,
          score: player.score
        });
      }
    });
  });
  
  // Send authoritative snapshot to all clients
  const snapshot = {
    type: 'snapshot',
    timestamp: Date.now(),
    players: Object.values(players).map(p => ({
      id: p.id,
      x: p.x,
      y: p.y,
      score: p.score
    })),
    coins: Object.values(coins)
  };
  
  broadcastWithLatency(snapshot);
}

// Start game tick loop
setInterval(gameTick, TICK_INTERVAL);

// Coin spawner
setInterval(() => {
  if (gameStarted) {
    spawnCoin();
  }
}, COIN_SPAWN_INTERVAL);

// WebSocket connection handler
wss.on('connection', (ws) => {
  const playerId = `p${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  
  console.log(`Player ${playerId} connected`);
  
  // Initialize player
  players[playerId] = {
    id: playerId,
    ws: ws,
    x: Math.random() * (WORLD_WIDTH - 100) + 50,
    y: Math.random() * (WORLD_HEIGHT - 100) + 50,
    inputs: { up: false, down: false, left: false, right: false },
    score: 0
  };
  
  // Send player their ID
  sendWithLatency(ws, {
    type: 'init',
    playerId: playerId,
    worldWidth: WORLD_WIDTH,
    worldHeight: WORLD_HEIGHT
  });
  
  // Check if we should start the game (2+ players - LOBBY LOGIC)
  const playerCount = Object.keys(players).length;
  if (playerCount >= 2 && !gameStarted) {
    gameStarted = true;
    initializeCoins();
    
    broadcastWithLatency({
      type: 'start'
    });
    
    console.log('Game started with', playerCount, 'players');
  } else if (gameStarted) {
    // Send start to newly joined player
    sendWithLatency(ws, { type: 'start' });
  }
  
  // Handle incoming messages with latency simulation
  ws.on('message', (message) => {
    setTimeout(() => {
      try {
        const data = JSON.parse(message);
        
        // ANTI-CHEAT: Only accept input updates (server authoritative)
        // Client can ONLY send inputs, not positions or pickups
        if (data.type === 'input' && players[playerId]) {
          players[playerId].inputs = data.inputs;
        }
        
        // Any other message types (position, pickupCoin, etc.) are IGNORED
        // This prevents cheating
        
      } catch (error) {
        console.error('Error parsing message:', error);
      }
    }, LATENCY_MS); // Inbound latency simulation
  });
  
  // Handle disconnection
  ws.on('close', () => {
    console.log(`Player ${playerId} disconnected`);
    delete players[playerId];
    
    // Stop game if less than 2 players
    if (Object.keys(players).length < 2) {
      gameStarted = false;
    }
  });
});

console.log('Server running on ws://localhost:3000');
console.log('Waiting for players to connect...');
console.log('Game will start when 2+ players connect');