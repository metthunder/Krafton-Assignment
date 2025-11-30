// Canvas setup
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// Game state
let myPlayerId = null;
let worldWidth = 800;
let worldHeight = 600;
let gameStarted = false;

// Snapshot buffer for interpolation
let snapshotBuffer = [];
const INTERPOLATION_DELAY = 300; // 300ms delay for smooth interpolation

// Input state
let inputs = {
  up: false,
  down: false,
  left: false,
  right: false
};

// Local prediction state
let predictedX = 0;
let predictedY = 0;
let lastServerX = 0;
let lastServerY = 0;

// WebSocket connection
const ws = new WebSocket('ws://localhost:3000');
const LATENCY_MS = 200; // Client-side latency simulation

// Send message with latency
function sendWithLatency(data) {
  setTimeout(() => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(data));
    }
  }, LATENCY_MS);
}

// WebSocket event handlers
ws.onopen = () => {
  console.log('Connected to server');
  updateStatus('Connected! Waiting for players...', 'waiting');
};

ws.onmessage = (event) => {
  const data = JSON.parse(event.data);
  
  switch(data.type) {
    case 'init':
      myPlayerId = data.playerId;
      worldWidth = data.worldWidth;
      worldHeight = data.worldHeight;
      console.log('My player ID:', myPlayerId);
      break;
      
    case 'start':
      gameStarted = true;
      updateStatus('Game started! Collect coins!', 'playing');
      console.log('Game started');
      break;
      
    case 'snapshot':
      // Add snapshot to buffer for interpolation
      snapshotBuffer.push({
        timestamp: data.timestamp,
        players: data.players,
        coins: data.coins
      });
      
      // Keep buffer size manageable (last 1 second of snapshots)
      if (snapshotBuffer.length > 60) {
        snapshotBuffer.shift();
      }
      
      // Update local prediction correction
      const myPlayer = data.players.find(p => p.id === myPlayerId);
      if (myPlayer) {
        lastServerX = myPlayer.x;
        lastServerY = myPlayer.y;
        
        // If prediction is too far off, snap to server position
        const errorX = Math.abs(predictedX - lastServerX);
        const errorY = Math.abs(predictedY - lastServerY);
        
        if (errorX > 50 || errorY > 50) {
          predictedX = lastServerX;
          predictedY = lastServerY;
        } else {
          // Smooth correction
          predictedX += (lastServerX - predictedX) * 0.2;
          predictedY += (lastServerY - predictedY) * 0.2;
        }
      }
      break;
      
    case 'coinPickup':
      console.log(`Player ${data.playerId} picked up coin ${data.coinId}`);
      break;
  }
};

ws.onerror = (error) => {
  console.error('WebSocket error:', error);
  updateStatus('Connection error!', 'waiting');
};

ws.onclose = () => {
  console.log('Disconnected from server');
  updateStatus('Disconnected from server', 'waiting');
};

// Keyboard input handling
const keyMap = {
  'w': 'up',
  'W': 'up',
  'ArrowUp': 'up',
  's': 'down',
  'S': 'down',
  'ArrowDown': 'down',
  'a': 'left',
  'A': 'left',
  'ArrowLeft': 'left',
  'd': 'right',
  'D': 'right',
  'ArrowRight': 'right'
};

document.addEventListener('keydown', (e) => {
  const input = keyMap[e.key];
  if (input && !inputs[input]) {
    inputs[input] = true;
    sendInputState();
    
    // Local prediction
    updateLocalPrediction();
  }
});

document.addEventListener('keyup', (e) => {
  const input = keyMap[e.key];
  if (input && inputs[input]) {
    inputs[input] = false;
    sendInputState();
  }
});

// Send input state to server
function sendInputState() {
  sendWithLatency({
    type: 'input',
    inputs: inputs
  });
}

// Local prediction for own player
function updateLocalPrediction() {
  const PLAYER_SPEED = 200;
  const deltaTime = 1/60; // Approximate frame time
  
  let vx = 0;
  let vy = 0;
  
  if (inputs.up) vy -= PLAYER_SPEED;
  if (inputs.down) vy += PLAYER_SPEED;
  if (inputs.left) vx -= PLAYER_SPEED;
  if (inputs.right) vx += PLAYER_SPEED;
  
  // Normalize diagonal
  if (vx !== 0 && vy !== 0) {
    const magnitude = Math.sqrt(vx * vx + vy * vy);
    vx = (vx / magnitude) * PLAYER_SPEED;
    vy = (vy / magnitude) * PLAYER_SPEED;
  }
  
  predictedX += vx * deltaTime;
  predictedY += vy * deltaTime;
  
  // Clamp
  predictedX = Math.max(20, Math.min(worldWidth - 20, predictedX));
  predictedY = Math.max(20, Math.min(worldHeight - 20, predictedY));
}

// Linear interpolation helper
function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Get interpolated game state
function getInterpolatedState() {
  const now = Date.now();
  const renderTime = now - INTERPOLATION_DELAY;
  
  // Find two snapshots to interpolate between
  let snapshot1 = null;
  let snapshot2 = null;
  
  for (let i = 0; i < snapshotBuffer.length - 1; i++) {
    if (snapshotBuffer[i].timestamp <= renderTime && 
        snapshotBuffer[i + 1].timestamp >= renderTime) {
      snapshot1 = snapshotBuffer[i];
      snapshot2 = snapshotBuffer[i + 1];
      break;
    }
  }
  
  // If no snapshots found, use latest
  if (!snapshot1 && snapshotBuffer.length > 0) {
    return snapshotBuffer[snapshotBuffer.length - 1];
  }
  
  if (!snapshot1 || !snapshot2) {
    return null;
  }
  
  // Calculate interpolation factor
  const timeDiff = snapshot2.timestamp - snapshot1.timestamp;
  const timeOffset = renderTime - snapshot1.timestamp;
  const alpha = timeDiff > 0 ? timeOffset / timeDiff : 0;
  
  // Interpolate player positions
  const interpolatedPlayers = snapshot1.players.map((p1, index) => {
    const p2 = snapshot2.players.find(p => p.id === p1.id);
    
    if (!p2) return p1;
    
    return {
      id: p1.id,
      x: lerp(p1.x, p2.x, alpha),
      y: lerp(p1.y, p2.y, alpha),
      score: p2.score
    };
  });
  
  return {
    players: interpolatedPlayers,
    coins: snapshot2.coins // Coins don't need interpolation
  };
}

// Update status display
function updateStatus(message, className) {
  const statusEl = document.getElementById('status');
  statusEl.textContent = message;
  statusEl.className = className;
}

// Render game
function render() {
  // Clear canvas
  ctx.fillStyle = '#16213e';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  
  if (!gameStarted) {
    ctx.fillStyle = '#ffd700';
    ctx.font = '24px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('Waiting for players...', canvas.width / 2, canvas.height / 2);
    return;
  }
  
  const state = getInterpolatedState();
  if (!state) return;
  
  // Render coins
  state.coins.forEach(coin => {
    ctx.fillStyle = '#ffd700';
    ctx.beginPath();
    ctx.arc(coin.x, coin.y, 10, 0, Math.PI * 2);
    ctx.fill();
    
    // Coin glow
    ctx.strokeStyle = 'rgba(255, 215, 0, 0.3)';
    ctx.lineWidth = 3;
    ctx.stroke();
  });
  
  // Render players
  state.players.forEach(player => {
    const isMe = player.id === myPlayerId;
    
    // Use predicted position for local player
    const x = isMe ? predictedX : player.x;
    const y = isMe ? predictedY : player.y;
    
    // Draw player
    ctx.fillStyle = isMe ? '#00ff00' : '#ff6b6b';
    ctx.beginPath();
    ctx.arc(x, y, 15, 0, Math.PI * 2);
    ctx.fill();
    
    // Player outline
    ctx.strokeStyle = isMe ? '#00cc00' : '#cc5555';
    ctx.lineWidth = 3;
    ctx.stroke();
    
    // Player label
    ctx.fillStyle = '#fff';
    ctx.font = '12px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(isMe ? 'YOU' : 'P', x, y - 25);
    
    // Score
    ctx.fillStyle = '#ffd700';
    ctx.fillText(`${player.score}`, x, y + 30);
  });
  
  // Update UI
  updateUI(state);
}

// Update UI elements
function updateUI(state) {
  const myPlayer = state.players.find(p => p.id === myPlayerId);
  
  if (myPlayer) {
    document.getElementById('yourScore').textContent = myPlayer.score;
  }
  
  // Update players list
  const playersList = document.getElementById('playersList');
  const otherPlayers = state.players.filter(p => p.id !== myPlayerId);
  
  if (otherPlayers.length > 0) {
    playersList.innerHTML = '<div class="player-info">Other Players:</div>' +
      otherPlayers.map(p => `<div class="player-info">Player: ${p.score} coins</div>`).join('');
  } else {
    playersList.innerHTML = '';
  }
}

// Game loop
function gameLoop() {
  render();
  requestAnimationFrame(gameLoop);
}

// Start game loop
gameLoop();