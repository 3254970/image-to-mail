// זמני: onrender.com חסום ברשת המקומית, אז מפנים ל-endpoint המקביל שהוקם בפרויקט הבית החכם (Cloud Run).
const API_ENDPOINT = 'https://smarthome-184056069586.europe-west1.run.app/send-image';
const API_KEY_STORAGE_KEY = 'imageToEmailApiKey';

const form = document.getElementById('imageForm');
const urlInput = document.getElementById('imageUrl');
const apiKeyInput = document.getElementById('apiKey');
const sendBtn = document.getElementById('sendBtn');
const loader = document.getElementById('loader');
const messageArea = document.getElementById('messageArea');

apiKeyInput.value = localStorage.getItem(API_KEY_STORAGE_KEY) || '';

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
  const apiKey = apiKeyInput.value.trim();
  const recipient = form.elements.recipient.value;
  messageArea.classList.add('hidden');

  if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) {
    showMessage('נא להזין קישור תקין המתחיל ב-http:// או https://', false);
    return;
  }
  if (!apiKey) {
    showMessage('נא להזין מפתח API', false);
    return;
  }

  localStorage.setItem(API_KEY_STORAGE_KEY, apiKey);
  setLoading(true);

  try {
    const response = await fetch(API_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey },
      body: JSON.stringify({ imageUrl, recipient }),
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
