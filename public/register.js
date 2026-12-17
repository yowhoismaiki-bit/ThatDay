
const $ = id => document.getElementById(id);

const token = new URLSearchParams(location.search).get('token');

async function post(url, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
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

// SHOW ACCOUNT FORM
function showAccountForm(phone = '') {
  $('phone').value = phone;
  $('phoneSection').classList.remove('hidden');
  $('otpSection').classList.add('hidden');
  $('registerForm').classList.remove('hidden');

  if (token) {
    $('phone').readOnly = true;
  }

  showMessage('Complete your personnel file to enlist.');
}

// CHECK PRIVATE BOT INVITATION
async function checkInvitation() {
  if (!token) {
    showAccountForm();
    return;
  }

  try {
    showMessage('Verifying your personnel invitation...');

    const response = await fetch(
      `/api/registration/${encodeURIComponent(token)}`
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Invalid invitation.');
    }

    showAccountForm(data.phone);

  } catch (error) {
    $('phoneSection').classList.add('hidden');
    $('otpSection').classList.add('hidden');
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
    await post('/api/register', {
      token: token || undefined,
      phone,
      displayName,
      password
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
