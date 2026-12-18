
// FOUNDING TITAN — PERSONNEL ENLISTMENT

// Replace with your actual Render backend URL before deployment.
const API_BASE = ''; // Netlify proxies /api and /uploads to Render.

const $ = id => document.getElementById(id);
const token = new URLSearchParams(location.search).get('token');

async function request(endpoint, options = {}) {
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

function showMessage(message) {
  $('registerMsg').textContent = message;
}

function validPhone(phone) {
  return /^\d{8,15}$/.test(phone);
}

// CHECK PRIVATE BOT INVITATION
async function checkInvitation() {
  if (!token) {
    showMessage('Complete your personnel file to enlist.');
    return;
  }

  try {
    showMessage('Verifying your personnel invitation...');

    const data = await request(
      `/api/registration/${encodeURIComponent(token)}`,
      { method: 'GET' }
    );

    $('phone').value = data.phone;
    $('phone').readOnly = true;

    showMessage('Invitation verified. Complete your personnel file.');

  } catch (error) {
    $('registerForm').classList.add('hidden');
    showMessage(error.message);
  }
}

// CREATE ACCOUNT
async function createAccount(event) {
  event.preventDefault();

  const form = new FormData(event.target);

  const phone = String(form.get('phone') || '')
    .trim()
    .replace(/\D/g, '');

  const displayName = String(form.get('displayName') || '').trim();
  const password = String(form.get('password') || '');
  const confirmPassword = String(form.get('confirmPassword') || '');

  if (!validPhone(phone)) {
    showMessage('Enter a valid WhatsApp number with country code.');
    return;
  }

  if (displayName.length < 2 || displayName.length > 24) {
    showMessage('Name must contain between 2 and 24 characters.');
    return;
  }

  if (password.length < 8) {
    showMessage('Password must contain at least 8 characters.');
    return;
  }

  if (password !== confirmPassword) {
    showMessage('Passwords do not match.');
    return;
  }

  const button = event.target.querySelector('button');
  button.disabled = true;

  showMessage('Creating your personnel file...');

  try {
    await request('/api/register', {
      method: 'POST',
      body: JSON.stringify({
        token: token || undefined,
        phone,
        displayName,
        password
      })
    });

    showMessage('Enlistment successful. Welcome to PARADIS.');

    location.href = '/dashboard';

  } catch (error) {
    showMessage(error.message);
    button.disabled = false;
  }
}

// EVENTS
$('registerForm').addEventListener('submit', createAccount);

// START
checkInvitation();
