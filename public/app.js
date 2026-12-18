
// FOUNDING TITAN — LOGIN & PASSWORD RECOVERY

// Replace this with your actual Render backend URL before deploying.
const API_BASE = ''; // Netlify proxies /api and /uploads to Render.

const $ = id => document.getElementById(id);

async function post(endpoint, body) {
  const response = await fetch(`${API_BASE}${endpoint}`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || 'Request failed.');
  }

  return data;
}

// LOGIN
$('loginForm').addEventListener('submit', async event => {
  event.preventDefault();

  const button = event.target.querySelector('button');
  const form = new FormData(event.target);

  $('loginMsg').textContent = 'Authenticating personnel...';
  button.disabled = true;

  try {
    await post('/api/login', {
      phone: form.get('phone'),
      password: form.get('password')
    });

    $('loginMsg').textContent = 'Access granted. Entering the Walls...';

    location.href = '/dashboard';

  } catch (error) {
    $('loginMsg').textContent = error.message;
    button.disabled = false;
  }
});

// SHOW PASSWORD RECOVERY
$('showForgot').addEventListener('click', () => {
  $('forgotPanel').classList.toggle('hidden');
});

// REQUEST PASSWORD RESET CODE
$('otpForm').addEventListener('submit', async event => {
  event.preventDefault();

  const form = new FormData(event.target);
  const phone = String(form.get('phone') || '').trim();

  $('forgotMsg').textContent = 'Requesting recovery code...';

  try {
    const data = await post('/api/forgot-password', { phone });

    $('forgotMsg').textContent = data.message;

    $('resetForm').dataset.phone = phone;
    $('resetForm').classList.remove('hidden');

  } catch (error) {
    $('forgotMsg').textContent = error.message;
  }
});

// RESET PASSWORD
$('resetForm').addEventListener('submit', async event => {
  event.preventDefault();

  const form = new FormData(event.target);
  const button = event.target.querySelector('button');

  button.disabled = true;
  $('forgotMsg').textContent = 'Updating your password...';

  try {
    const data = await post('/api/reset-password', {
      phone: event.target.dataset.phone,
      otp: form.get('otp'),
      newPassword: form.get('newPassword')
    });

    $('forgotMsg').textContent = data.message;
    event.target.classList.add('hidden');

  } catch (error) {
    $('forgotMsg').textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
