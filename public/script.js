const form = document.getElementById('imageForm');
const urlInput = document.getElementById('imageUrl');
const sendBtn = document.getElementById('sendBtn');
const loader = document.getElementById('loader');
const messageArea = document.getElementById('messageArea');

function showMessage(text, isSuccess) {
  messageArea.textContent = text;
  messageArea.classList.remove('hidden', 'success', 'error');
  messageArea.classList.add(isSuccess ? 'success' : 'error');
}

function setLoading(isLoading) {
  sendBtn.disabled = isLoading;
  loader.classList.toggle('hidden', !isLoading);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  const imageUrl = urlInput.value.trim();
  messageArea.classList.add('hidden');

  if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) {
    showMessage('נא להזין קישור תקין המתחיל ב-http:// או https://', false);
    return;
  }

  setLoading(true);

  try {
    const response = await fetch('/send-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageUrl }),
    });

    const data = await response.json();
    showMessage(data.message, Boolean(data.success));

    if (data.success) {
      form.reset();
    }
  } catch (err) {
    showMessage('אירעה שגיאה בתקשורת עם השרת, נסה שוב', false);
  } finally {
    setLoading(false);
  }
});
