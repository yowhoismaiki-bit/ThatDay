
// FOUNDING TITAN — PERSONNEL DASHBOARD

// Replace with your actual Render backend URL before deployment.
const API_BASE = 'https://YOUR-RENDER-SERVICE.onrender.com';

const $ = id => document.getElementById(id);

async function api(endpoint, options = {}) {
  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || 'Request failed.');
  }

  return data;
}

// LOAD PERSONNEL INFORMATION
async function load() {
  try {
    const data = await api('/api/world');
    const player = data.player;

    $('welcome').textContent = `Welcome, ${player.name}.`;
    $('pid').textContent = player.id || 'Pending';
    $('gold').textContent = Number(player.gold).toLocaleString();
    $('bank').textContent = Number(player.bank).toLocaleString();
    $('level').textContent = player.level;
    $('survival').textContent = `${player.survival}/100`;
    $('rep').textContent = player.reputation;
    $('district').textContent = player.district;
    $('wall').textContent = player.wall;

    const migrationButton = $('migrate');

    if (data.nextWall) {
      $('migrationInfo').textContent =
        `Next destination: ${data.nextWall} • Migration fee: ${Number(data.migrationCost).toLocaleString()} Gold.`;

      migrationButton.classList.toggle(
        'hidden',
        !data.migrationAvailable
      );

      migrationButton.disabled = !data.migrationAvailable;
    } else {
      $('migrationInfo').textContent =
        'You have reached Wall Sina, the innermost territory.';
      migrationButton.classList.add('hidden');
    }

  } catch (error) {
    console.error('Dashboard loading failed:', error);
    location.href = '/index.html';
  }
}

// MIGRATE
$('migrate').addEventListener('click', async () => {
  const button = $('migrate');
  const message = $('migrationMsg');

  button.disabled = true;
  message.textContent = 'Processing migration request...';

  try {
    await api('/api/migrate', {
      method: 'POST',
      body: JSON.stringify({})
    });

    message.textContent =
      'Migration approved. Welcome to your new territory.';

    await load();

  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

// LOGOUT
$('logout').addEventListener('click', async () => {
  const button = $('logout');
  button.disabled = true;

  try {
    await api('/api/logout', {
      method: 'POST',
      body: JSON.stringify({})
    });
  } catch (error) {
    console.error('Logout error:', error);
  }

  location.href = '/index.html';
});

// INITIALIZE
load();
