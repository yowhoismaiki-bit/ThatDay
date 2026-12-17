
const API_BASE = 'https://YOUR-RENDER-SERVICE.onrender.com';

const $ = (id) => document.getElementById(id);

async function api(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || data.message || 'Request failed.');
  }

  return data;
}

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = value ?? '—';
}

function showMessage(id, message, isError = false) {
  const element = $(id);
  if (!element) return;

  element.textContent = message;
  element.classList.toggle('error', isError);
}

function openMenu() {
  $('menuOverlay')?.classList.add('active');
  $('sideMenu')?.classList.add('active');
}

function closeMenu() {
  $('menuOverlay')?.classList.remove('active');
  $('sideMenu')?.classList.remove('active');
}

const sections = {
  personal: {
    title: 'Personal Files',
    description: 'Your personnel record, financial status and survival statistics.'
  },
  marketplace: {
    title: 'Marketplace',
    description: 'The trading network is currently under development.'
  },
  cards: {
    title: 'Titan Chronicle Cards',
    description: 'Collectible character cards and trading features are coming soon.'
  },
  regiments: {
    title: 'Military Regiments',
    description: 'Choose your path: Scouts, Garrison or Military Police.'
  },
  leaderboards: {
    title: 'Leaderboards',
    description: 'See the survivors making their mark across Paradis.'
  },
  walls: {
    title: 'The Three Walls',
    description: 'Explore the territories and their living conditions.'
  },
  settings: {
    title: 'Settings',
    description: 'Account and personnel customization options.'
  }
};

function showSection(sectionName) {
  const section = sections[sectionName] || sections.personal;
  const personal = $('personal');
  const other = $('otherSection');

  if (personal) {
    personal.classList.toggle('hidden', sectionName !== 'personal');
  }

  if (other) {
    other.classList.toggle('hidden', sectionName === 'personal');
  }

  setText('sectionEyebrow', 'PARADIS PERSONNEL NETWORK');
  setText('sectionTitle', section.title);
  setText('sectionDescription', section.description);

  closeMenu();
}

function setupMenu() {
  $('openMenu')?.addEventListener('click', openMenu);
  $('closeMenu')?.addEventListener('click', closeMenu);
  $('menuOverlay')?.addEventListener('click', closeMenu);

  document.querySelectorAll('[data-section]').forEach((item) => {
    item.addEventListener('click', () => {
      showSection(item.dataset.section);
    });
  });

  document.querySelectorAll('[data-menu]').forEach((item) => {
    item.addEventListener('click', () => {
      showSection(item.dataset.menu);
    });
  });

  // Fallback for menu buttons that use their visible labels.
  const menu = $('sideMenu');

  menu?.querySelectorAll('button, a').forEach((item) => {
    if (item.dataset.section || item.dataset.menu) return;

    item.addEventListener('click', () => {
      const label = item.textContent.toLowerCase();

      const match = Object.keys(sections).find((key) =>
        label.includes(key)
      );

      if (match) showSection(match);
    });
  });
}

async function loadDashboard() {
  try {
    const data = await api('/api/world');
    const player = data.player || data;

    setText('welcome', `Welcome, ${player.displayName || player.display_name || 'Survivor'}.`);
    setText('pid', player.personnelId || player.personnel_id);
    setText('gold', Number(player.gold || 0).toLocaleString());
    setText('bank', Number(player.bank || 0).toLocaleString());
    setText('level', player.level);
    setText('survival', player.survival);
    setText('rep', player.reputation);
    setText('district', player.district);
    setText('wall', player.wall);
    setText('titanKills', player.titanKills ?? player.titan_kills ?? 0);

    const migrationButton = $('migrate');
    const migrationInfo = $('migrationInfo');

    const nextWall = data.nextWall || data.next_wall;
    const migrationCost = data.migrationCost ?? data.migration_cost;

    if (nextWall && migrationButton) {
      migrationButton.classList.remove('hidden');
      migrationButton.disabled = false;

      if (migrationInfo) {
        migrationInfo.textContent =
          `Next territory: ${nextWall}. Migration cost: ${Number(migrationCost || 0).toLocaleString()} gold.`;
      }
    } else {
      migrationButton?.classList.add('hidden');

      if (migrationInfo) {
        migrationInfo.textContent =
          'You are currently unable to migrate to another territory.';
      }
    }
  } catch (error) {
    console.error('Dashboard error:', error);

    if (error.message.toLowerCase().includes('session') ||
        error.message.toLowerCase().includes('unauthorized')) {
      window.location.href = '/';
      return;
    }

    showMessage('migrationMsg', error.message, true);
  }
}

async function migrate() {
  const button = $('migrate');

  if (button) button.disabled = true;
  showMessage('migrationMsg', 'Submitting migration request...');

  try {
    const result = await api('/api/migrate', {
      method: 'POST',
      body: JSON.stringify({})
    });

    showMessage(
      'migrationMsg',
      result.message || 'Migration completed successfully.'
    );

    await loadDashboard();
  } catch (error) {
    showMessage('migrationMsg', error.message, true);
  } finally {
    if (button) button.disabled = false;
  }
}

async function logout() {
  try {
    await api('/api/logout', { method: 'POST' });
  } catch (error) {
    console.error('Logout error:', error);
  }

  window.location.href = '/';
}

function setupDashboard() {
  setupMenu();

  $('migrate')?.addEventListener('click', migrate);
  $('logout')?.addEventListener('click', logout);
  $('menuLogout')?.addEventListener('click', logout);

  showSection('personal');
  loadDashboard();
}

document.addEventListener('DOMContentLoaded', setupDashboard);
