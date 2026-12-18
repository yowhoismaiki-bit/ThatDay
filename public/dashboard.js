const API_BASE = ''; // Netlify proxies /api and /uploads to Render.
const $ = (id) => document.getElementById(id);

async function api(endpoint, options = {}) {
  const headers = { ...(options.headers || {}) };
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (!isFormData && options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${API_BASE}${endpoint}`, {
    credentials: 'include',
    ...options,
    headers
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || data.message || `Request failed (${response.status}).`);
  return data;
}

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = value ?? '—';
}
function setValue(id, value) {
  const element = $(id);
  if (element) element.value = value ?? '';
}
function showMessage(id, message, isError = false) {
  const element = $(id);
  if (!element) return;
  element.textContent = message;
  element.classList.toggle('error', isError);
}
function money(value) { return Number(value || 0).toLocaleString(); }
function imageUrl(path) { return path ? `${API_BASE}${path}` : ''; }

function openMenu() { $('menuOverlay')?.classList.add('open'); $('sideMenu')?.classList.add('open'); }
function closeMenu() { $('menuOverlay')?.classList.remove('open'); $('sideMenu')?.classList.remove('open'); }

const sections = {
  personal: { title: 'Personal Files', description: 'Your personnel record, financial status and survival statistics.' },
  marketplace: { title: 'Marketplace', description: 'The trading network is currently under development.' },
  cards: { title: 'Titan Chronicle Cards', description: 'Collectible character cards and trading features are coming soon.' },
  regiments: { title: 'Military Regiments', description: 'Choose your path: Scouts, Garrison or Military Police.' },
  leaderboards: { title: 'Leaderboards', description: 'Live rankings calculated from the Paradis personnel database.' },
  walls: { title: 'The Three Walls', description: 'Explore the territories and their living conditions.' },
  settings: { title: 'Settings', description: 'Account security, privacy and network preferences.' }
};

function showSection(name) {
  const key = sections[name] ? name : 'personal';
  const workspaceIds = ['regimentsWorkspace', 'wallsWorkspace', 'leaderboardsWorkspace', 'settingsWorkspace'];
  const matching = { regiments: 'regimentsWorkspace', walls: 'wallsWorkspace', leaderboards: 'leaderboardsWorkspace', settings: 'settingsWorkspace' };
  workspaceIds.forEach(id => $(id)?.classList.toggle('hidden', matching[key] !== id));
  document.querySelector('#otherSection .section-placeholder')?.classList.toggle('hidden', Boolean(matching[key]));
  $('personal')?.classList.toggle('hidden', key !== 'personal');
  $('otherSection')?.classList.toggle('hidden', key === 'personal');
  document.querySelectorAll('.menu-item[data-section]').forEach(item => item.classList.toggle('active', item.dataset.section === key));
  setText('sectionEyebrow', 'PARADIS PERSONNEL NETWORK');
  setText('sectionTitle', sections[key].title);
  setText('sectionDescription', sections[key].description);
  const codes = { personal: '01', marketplace: '02', cards: '03', regiments: '04', leaderboards: '05', walls: '06', settings: '07' };
  setText('sectionCode', `DEPARTMENT / ${codes[key]}`);
  setText('sectionStatus', ['marketplace', 'cards'].includes(key) ? 'DEPARTMENT COMING SOON' : 'SYSTEM ONLINE');
  const art = { personal: '[ PERSONNEL FILE ART SLOT ]', marketplace: '[ MARKETPLACE ART SLOT ]', cards: '[ CHRONICLE CARD ART SLOT ]', regiments: '[ REGIMENT INSIGNIA SLOT ]', leaderboards: '[ RANKING ART SLOT ]', walls: '[ WALLS MAP IMAGE SLOT ]', settings: '[ SETTINGS ART SLOT ]' };
  setText('sectionArt', art[key]);
  if (key === 'walls') {
    setText('wallsCurrentWall', $('wall')?.textContent || '—');
    setText('wallsCurrentDistrict', `DISTRICT: ${$('district')?.textContent || '—'}`);
  }
  if (key === 'regiments') {
    setText('regimentCurrent', $('recordRegiment')?.textContent || 'CIVILIAN / UNASSIGNED');
    setText('regimentCurrentRank', $('recordRank')?.textContent || 'CIVILIAN');
    setText('regimentPersonnelId', $('pid')?.textContent || '—');
  }
  closeMenu();
  if (key === 'leaderboards') loadLeaderboards();
  if (key === 'settings') loadSettings();
}

function setupMenu() {
  $('openMenu')?.addEventListener('click', openMenu);
  $('closeMenu')?.addEventListener('click', closeMenu);
  $('menuOverlay')?.addEventListener('click', closeMenu);
  document.querySelectorAll('[data-section], [data-menu]').forEach(item => item.addEventListener('click', () => showSection(item.dataset.section || item.dataset.menu)));
  document.querySelectorAll('[data-settings-go]').forEach(item => item.addEventListener('click', () => showSection(item.dataset.settingsGo)));
  $('settingsLogout')?.addEventListener('click', logout);
}

function renderProfileImages(player) {
  const avatarPath = player.avatar || player.avatarPath;
  const coverPath = player.cover || player.coverPath;
  const avatarUrl = imageUrl(avatarPath);
  const coverUrl = imageUrl(coverPath);
  const avatar = document.querySelector('.profile-avatar');
  const avatarPreview = $('avatarPreview');
  const menuAvatar = document.querySelector('.menu-avatar');
  [avatar, avatarPreview, menuAvatar].forEach((container) => {
    if (!container) return;
    let img = container.querySelector('img.saved-profile-image');
    if (avatarUrl) {
      container.querySelector('span')?.style.setProperty('display', 'none');
      if (!img) { img = document.createElement('img'); img.className = 'saved-profile-image'; img.alt = 'Personnel profile'; container.prepend(img); }
      img.src = avatarUrl;
    } else { if (img) img.remove(); const placeholder = container.querySelector('span'); if (placeholder) placeholder.style.display = ''; }
  });
  const cover = document.querySelector('.cover-placeholder');
  const coverPreview = $('coverPreview');
  [cover, coverPreview].forEach(container => {
    if (!container) return;
    container.style.backgroundImage = coverUrl ? `linear-gradient(90deg,#10150d88,transparent),url("${coverUrl}")` : '';
    container.style.backgroundSize = coverUrl ? 'cover' : '';
    container.style.backgroundPosition = coverUrl ? 'center' : '';
    const label = container.querySelector('.slot-label');
    if (label) label.style.display = coverUrl ? 'none' : '';
  });
}

function renderTransactions(rows) {
  const host = $('transactionList');
  if (!host) return;
  host.replaceChildren();
  if (!rows?.length) {
    const empty = document.createElement('div'); empty.className = 'empty-ledger';
    const title = document.createElement('strong'); title.textContent = 'NO TRANSACTIONS RECORDED';
    const note = document.createElement('p'); note.textContent = 'Your deposits, withdrawals, earnings and territory payments will appear here.';
    empty.append(title, note); host.append(empty); return;
  }
  rows.forEach(row => {
    const item = document.createElement('div'); item.className = 'transaction-row';
    const details = document.createElement('div');
    const title = document.createElement('strong'); title.textContent = String(row.kind || 'Transaction').replaceAll('_', ' ').toUpperCase();
    const note = document.createElement('small'); note.textContent = row.note || new Date(row.createdAt).toLocaleString();
    details.append(title, note);
    const amount = document.createElement('strong'); amount.className = Number(row.amount) < 0 ? 'transaction-negative' : 'transaction-positive';
    amount.textContent = `${Number(row.amount) > 0 ? '+' : ''}${money(row.amount)} G`;
    item.append(details, amount); host.append(item);
  });
}

function renderInventory(items) {
  const host = $('inventoryGrid');
  if (!host) return;
  host.replaceChildren();
  if (!items?.length) {
    const empty = document.createElement('div'); empty.className = 'inventory-empty-slot';
    const label = document.createElement('span'); label.textContent = '[ ITEM IMAGE SLOT ]';
    const title = document.createElement('strong'); title.textContent = 'NO ITEMS REGISTERED';
    const note = document.createElement('small'); note.textContent = 'ITEMS WILL APPEAR WHEN ACQUIRED';
    empty.append(label, title, note); host.append(empty); return;
  }
  items.forEach(item => {
    const card = document.createElement('article'); card.className = 'inventory-empty-slot';
    const image = document.createElement('span'); image.textContent = item.image ? '[ ITEM IMAGE ]' : '[ IMAGE SLOT ]';
    const title = document.createElement('strong'); title.textContent = item.name;
    const note = document.createElement('small'); note.textContent = `${item.category} · QTY ${item.quantity}`;
    card.append(image, title, note); host.append(card);
  });
}

async function loadDashboard() {
  try {
    const data = await api('/api/world');
    const player = data.player || data;
    const displayName = player.displayName || player.name || player.display_name || 'Survivor';
    const personnelId = player.personnelId || player.id || player.personnel_id || '—';
    setText('welcome', `Welcome, ${displayName}.`);
    setText('pid', personnelId);
    setText('menuPlayerName', displayName.toUpperCase());
    setText('menuPlayerId', `ID: ${personnelId}`);
    setText('gold', player.isOwner ? '∞' : money(player.gold)); setText('bank', player.isOwner ? '∞' : money(player.bank));
    setText('level', player.level); setText('survival', player.survival); setText('rep', player.reputation);
    setText('district', player.district); setText('wall', player.wall); setText('titanKills', player.titanKills ?? 0);
    setText('hudClass', player.playerClass || (player.isOwner ? 'FOUNDING' : (player.regiment || 'CIVILIAN')));
    setText('hudRank', player.regimentRank || 'UNASSIGNED PERSONNEL');
    setText('hudLevel', player.level ?? '—');
    setText('hudTerritory', player.wall || '—');
    setText('hudDistrict', player.district || 'REGISTERED DISTRICT');
    setText('hudGold', player.isOwner ? '∞' : `${money(player.gold)} G`);
    if ($('editDisplayName')) $('editDisplayName').value = displayName;
    setValue('editPersonnelId', personnelId);
    setText('recordWall', player.wall); setText('recordDistrict', player.district);
    setText('recordRegiment', player.regiment || 'CIVILIAN / UNASSIGNED');
    setText('recordRank', player.isOwner ? 'FOUNDING' : (player.regimentRank || 'CIVILIAN'));
    setText('fileGold', player.isOwner ? '∞' : money(player.gold)); setText('fileBank', player.isOwner ? '∞' : money(player.bank)); setText('fileDebt', money(player.debt));
    setText('servicePersonnelId', personnelId); setText('serviceLevel', player.level);
    setText('serviceKills', player.titanKills ?? 0); setText('serviceRep', player.reputation);
    setText('serviceCreatedAt', player.createdAt ? new Date(player.createdAt).toLocaleDateString() : 'NOT AVAILABLE');
    setText('privatePhone', 'PRIVATE RECORD');
    renderProfileImages(player);
    const migrateButton = $('migrate');
    const nextWall = data.nextWall;
    if (nextWall && migrateButton) {
      migrateButton.classList.remove('hidden');
      migrateButton.disabled = !(data.migrationAvailable);
      setText('migrationInfo', `Next territory: ${nextWall}. Migration cost: ${money(data.migrationCost)} Gold.`);
    } else {
      migrateButton?.classList.add('hidden');
      setText('migrationInfo', 'You are currently unable to migrate to another territory.');
    }
    const [transactions, inventory] = await Promise.all([api('/api/transactions'), api('/api/inventory')]);
    renderTransactions(transactions.transactions);
    renderInventory(inventory.items);
  } catch (error) {
    console.error('Dashboard error:', error);
    if (error.message.toLowerCase().includes('log in') || error.message.toLowerCase().includes('session')) { window.location.href = '/'; return; }
    showMessage('migrationMsg', error.message, true);
  }
}

async function migrate() {
  const button = $('migrate'); if (button) button.disabled = true;
  showMessage('migrationMsg', 'Submitting migration request...');
  try { const result = await api('/api/migrate', { method: 'POST', body: JSON.stringify({}) }); showMessage('migrationMsg', result.message || 'Migration completed.'); await loadDashboard(); }
  catch (error) { showMessage('migrationMsg', error.message, true); }
  finally { if (button) button.disabled = false; }
}

async function saveProfile() {
  const button = $('previewProfile'); const name = $('editDisplayName')?.value.trim();
  if (button) button.disabled = true;
  showMessage('profileEditorMessage', 'Saving personnel record...');
  try {
    const result = await api('/api/profile', { method: 'PUT', body: JSON.stringify({ displayName: name }) });
    const player = result.player;
    setText('welcome', `Welcome, ${player.displayName}.`); setText('menuPlayerName', player.displayName.toUpperCase());
    showMessage('profileEditorMessage', result.message || 'Profile saved successfully.');
    await loadDashboard();
  } catch (error) { showMessage('profileEditorMessage', error.message, true); }
  finally { if (button) button.disabled = false; }
}

const previewUrls = new Map();
async function uploadProfileImage(inputId, previewId, endpoint, targetSelector) {
  const input = $(inputId); const file = input?.files?.[0]; if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
    showMessage('profileEditorMessage', 'Choose a JPG, PNG or WEBP image up to 5 MB.', true); input.value = ''; return;
  }
  const oldUrl = previewUrls.get(inputId); if (oldUrl) URL.revokeObjectURL(oldUrl);
  const previewUrl = URL.createObjectURL(file); previewUrls.set(inputId, previewUrl);
  const preview = $(previewId);
  if (preview) { const img = document.createElement('img'); img.src = previewUrl; img.alt = 'Selected image preview'; preview.replaceChildren(img); }
  const target = document.querySelector(targetSelector);
  if (target && inputId === 'coverUpload') target.style.backgroundImage = `linear-gradient(90deg,#10150d88,transparent),url("${previewUrl}")`;
  showMessage('profileEditorMessage', 'Uploading image to personnel storage...');
  const body = new FormData(); body.append('image', file);
  try {
    await api(endpoint, { method: 'POST', body });
    showMessage('profileEditorMessage', 'Image uploaded and saved to your personnel file.');
    URL.revokeObjectURL(previewUrl); previewUrls.delete(inputId);
    await loadDashboard();
  } catch (error) { showMessage('profileEditorMessage', error.message, true); }
  finally { input.value = ''; }
}

async function loadLeaderboards() {
  try {
    const data = await api('/api/leaderboards');
    const renderBoard = (key, rows, formatter = value => money(value)) => {
      const host = document.querySelector(`[data-board="${key}"]`); if (!host) return;
      host.replaceChildren();
      if (!rows?.length) { const empty = document.createElement('strong'); empty.textContent = 'NO QUALIFYING RECORDS'; host.append(empty); return; }
      rows.forEach((row, index) => {
        const line = document.createElement('div'); line.className = 'leaderboard-entry';
        const rank = document.createElement('span'); rank.textContent = `#${index + 1}`;
        const name = document.createElement('strong'); name.textContent = row.displayName || row.name || row.personnelId || row.name;
        const score = document.createElement('b'); score.textContent = formatter(row.score);
        line.append(rank, name, score); host.append(line);
      });
    };
    renderBoard('wealth', data.wealth, value => `${money(value)} G`);
    renderBoard('titanKills', data.titanKills, value => `${money(value)} KILLS`);
    renderBoard('survival', data.survival, value => `${money(value)} PTS`);
    renderBoard('regiments', (data.regiments || []).map(row => ({ displayName: row.name, score: row.members })), value => `${money(value)} MEMBERS`);
  } catch (error) {
    document.querySelectorAll('[data-board]').forEach(host => { host.textContent = error.message; });
  }
}

async function loadSettings() {
  try {
    const data = await api('/api/settings'); const settings = data.settings || {};
    const form = $('preferencesForm');
    if (form) { form.elements.notificationsEnabled.checked = Boolean(settings.notificationsEnabled); form.elements.profileVisibility.value = settings.profileVisibility || 'public'; }
  } catch (error) { showMessage('preferencesMessage', error.message, true); }
}

async function saveSettings(event) {
  event.preventDefault(); const form = event.currentTarget;
  try {
    const result = await api('/api/settings', { method: 'PUT', body: JSON.stringify({ notificationsEnabled: form.elements.notificationsEnabled.checked, profileVisibility: form.elements.profileVisibility.value }) });
    showMessage('preferencesMessage', 'Preferences saved to your account.');
  } catch (error) { showMessage('preferencesMessage', error.message, true); }
}

async function changePassword(event) {
  event.preventDefault(); const form = event.currentTarget;
  const currentPassword = form.elements.currentPassword.value; const newPassword = form.elements.newPassword.value;
  try {
    const result = await api('/api/change-password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) });
    form.reset(); showMessage('passwordMessage', result.message || 'Password changed.');
  } catch (error) { showMessage('passwordMessage', error.message, true); }
}

async function logout() {
  try { await api('/api/logout', { method: 'POST' }); } catch (error) { console.error('Logout error:', error); }
  window.location.href = '/';
}

function setupFileTabs() {
  document.querySelectorAll('[data-file-tab]').forEach(tab => tab.addEventListener('click', () => {
    const target = tab.dataset.fileTab;
    document.querySelectorAll('[data-file-tab]').forEach(item => item.classList.toggle('active', item === tab));
    document.querySelectorAll('[data-file-pane]').forEach(pane => { const active = pane.dataset.filePane === target; pane.hidden = !active; pane.classList.toggle('active', active); });
  }));
}

function setupForms() {
  $('previewProfile')?.addEventListener('click', saveProfile);
  $('avatarUpload')?.addEventListener('change', () => uploadProfileImage('avatarUpload', 'avatarPreview', '/api/profile/avatar', '.profile-avatar'));
  $('coverUpload')?.addEventListener('change', () => uploadProfileImage('coverUpload', 'coverPreview', '/api/profile/cover', '.cover-placeholder'));
  $('preferencesForm')?.addEventListener('submit', saveSettings);
  $('passwordForm')?.addEventListener('submit', changePassword);
  $('migrate')?.addEventListener('click', migrate);
  $('logout')?.addEventListener('click', logout);
  $('menuLogout')?.addEventListener('click', logout);
}

function setupDashboard() {
  setupMenu(); setupFileTabs(); setupForms(); showSection('personal'); loadDashboard();
}
document.addEventListener('DOMContentLoaded', setupDashboard);
