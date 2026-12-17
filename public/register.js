
const $ = id => document.getElementById(id);

const token = new URLSearchParams(location.search).get('token');

let verified = false;
let currentPhone = '';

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

function showAccountForm(phone) {
  verified = true;
  currentPhone = phone;

  $('verifiedPhone').value = phone;
  $('phoneSection').classList.add('hidden');
  $('otpSection').classList.add('hidden');
  $('registerForm').classList.remove('hidden');

  showMessage('WhatsApp verified. Complete your personnel file.');
}

function showPhoneForm() {
  verified = false;
  currentPhone = '';

  $('phoneSection').classList.remove('hidden');
  $('otpSection').classList.add('hidden');
  $('registerForm').classList.add('hidden');

  $('otp').value = '';

  showMessage('Enter your WhatsApp number to begin enlistment.');
}

function validPhone(phone) {
  return /^\d{8,15}$/.test(phone);
}

// CHECK FOR PRIVATE BOT INVITATION
async function checkInvitation() {
  if (!token) {
    showPhoneForm();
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

    $('phone').value = data.phone;
    $('phone').readOnly = true;

    showAccountForm(data.phone);

  } catch (error) {
    $('phoneSection').classList.add('hidden');
    $('otpSection').classList.add('hidden');
    $('registerForm').classList.add('hidden');

    showMessage(error.message);
  }
}

// SEND OTP
async function sendOtp() {
  const phone = $('phone').value.trim().replace(/\D/g, '');

  if (!validPhone(phone)) {
    showMessage('Enter a valid WhatsApp number with country code.');
    return;
  }

  const button = $('sendOtpBtn');
  button.disabled = true;

  showMessage('Sending your verification code...');

  try {
    const data = await post('/api/send-registration-otp', {
      phone
    });

    currentPhone = phone;

    $('phoneSection').classList.add('hidden');
    $('otpSection').classList.remove('hidden');

    showMessage(
      data.message || 'Verification code sent to your WhatsApp.'
    );

  } catch (error) {
    showMessage(error.message);
  } finally {
    button.disabled = false;
  }
}

// VERIFY OTP
async function verifyOtp() {
  const phone = currentPhone;
  const otp = $('otp').value.trim();

  if (!/^\d{6}$/.test(otp)) {
    showMessage('Enter your 6-digit verification code.');
    return;
  }

  const button = $('verifyOtpBtn');
  button.disabled = true;

  showMessage('Verifying your WhatsApp number...');

  try {
    await post('/api/verify-registration-otp', {
      phone,
      otp
    });

    showAccountForm(phone);

  } catch (error) {
    showMessage(error.message);
  } finally {
    button.disabled = false;
  }
}

// CHANGE NUMBER
function changeNumber() {
  if (token) return;

  showPhoneForm();
}

// CREATE ACCOUNT
async function createAccount(event) {
  event.preventDefault();

  if (!token && (!verified || !currentPhone)) {
    showMessage('Verify your WhatsApp number first.');
    return;
  }

  const form = new FormData(event.target);

  const displayName = String(form.get('displayName') || '').trim();
  const password = String(form.get('password') || '');
  const confirmPassword = String(form.get('confirmPassword') || '');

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
      phone: token
        ? form.get('phone')
        : currentPhone,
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
$('sendOtpBtn').addEventListener('click', sendOtp);
$('verifyOtpBtn').addEventListener('click', verifyOtp);
$('registerForm').addEventListener('submit', createAccount);

if ($('changeNumberBtn')) {
  $('changeNumberBtn').addEventListener('click', changeNumber);
}

if ($('resendOtpBtn')) {
  $('resendOtpBtn').addEventListener('click', sendOtp);
}

// START
checkInvitation();
