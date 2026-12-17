const $ = id => document.getElementById(id);

const token = new URLSearchParams(location.search).get('token');

let verified = false;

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

// SHOW ACCOUNT CREATION
function showAccountForm(phone) {
  verified = true;

  $('verifiedPhone').value = phone;

  $('phoneSection').classList.add('hidden');
  $('otpSection').classList.add('hidden');
  $('registerForm').classList.remove('hidden');

  showMessage('WhatsApp verified. Complete your personnel file.');
}

// CHECK FOR BOT INVITATION OR PUBLIC REGISTRATION
(async () => {
  if (token) {
    try {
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
      showMessage(error.message);
      $('phoneSection').classList.add('hidden');
      $('otpSection').classList.add('hidden');
      $('registerForm').classList.add('hidden');
    }
  }
})();

// SEND WHATSAPP VERIFICATION CODE
$('sendOtpBtn').addEventListener('click', async () => {
  const phone = $('phone').value.trim();

  if (!phone) {
    showMessage('Enter your WhatsApp number with country code.');
    return;
  }

  $('sendOtpBtn').disabled = true;
  showMessage('Sending verification code...');

  try {
    const data = await post('/api/send-registration-otp', {
      phone
    });

    $('phoneSection').classList.add('hidden');
    $('otpSection').classList.remove('hidden');

    showMessage(data.message);

  } catch (error) {
    showMessage(error.message);
  } finally {
    $('sendOtpBtn').disabled = false;
  }
});

// VERIFY WHATSAPP CODE
$('verifyOtpBtn').addEventListener('click', async () => {
  const phone = $('phone').value.trim();
  const otp = $('otp').value.trim();

  if (!/^\d{6}$/.test(otp)) {
    showMessage('Enter your 6-digit verification code.');
    return;
  }

  $('verifyOtpBtn').disabled = true;
  showMessage('Verifying your number...');

  try {
    const data = await post('/api/verify-registration-otp', {
      phone,
      otp
    });

    showAccountForm(phone);

  } catch (error) {
    showMessage(error.message);
  } finally {
    $('verifyOtpBtn').disabled = false;
  }
});

// CREATE PERSONNEL ACCOUNT
$('registerForm').addEventListener('submit', async event => {
  event.preventDefault();

  if (!token && !verified) {
    showMessage('Verify your WhatsApp number first.');
    return;
  }

  const form = new FormData(event.target);

  const password = form.get('password');
  const confirmPassword = form.get('confirmPassword');

  if (password !== confirmPassword) {
    showMessage('Passwords do not match.');
    return;
  }

  if (password.length < 8) {
    showMessage('Password must contain at least 8 characters.');
    return;
  }

  showMessage('Creating personnel file...');

  const submitButton = event.target.querySelector('button');
  submitButton.disabled = true;

  try {
    await post('/api/register', {
      token: token || undefined,
      phone: form.get('phone'),
      displayName: form.get('displayName'),
      password
    });

    showMessage('Enlistment successful. Welcome to PARADIS.');

    location.href = '/dashboard';

  } catch (error) {
    showMessage(error.message);
    submitButton.disabled = false;
  }
});
