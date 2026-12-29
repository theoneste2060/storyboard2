export function initializePasswordReset() {
    const button = document.getElementById('resetPasswordBtn');
    const status = document.getElementById('loginError');
    async function sendResetLink() {
        button.disabled = true;
        status.className = 'err';
        status.textContent = 'Sending reset link…';
        try {
            const response = await fetch('/api/auth/reset-request', { method: 'POST', credentials: 'include' });
            const result = await response.json();
            status.className = response.ok ? 'err info' : 'err';
            status.textContent = result.message || result.error || 'Could not send the reset link. Try again.';
        } catch {
            status.textContent = 'Could not reach the server. Please try again.';
        } finally {
            button.disabled = false;
        }
    }
    button.addEventListener('click', function () {
        sendResetLink().catch(function () {
            status.textContent = 'Could not send the reset link. Please try again.';
            button.disabled = false;
        });
    });
}