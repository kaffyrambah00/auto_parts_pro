// ===== NAVBAR SCROLL =====
const navbar = document.getElementById('navbar');
window.addEventListener('scroll', () => {
  navbar.classList.toggle('scrolled', window.scrollY > 50);
});

// ===== HAMBURGER MENU =====
const hamburger = document.getElementById('hamburger');
const navLinks = document.getElementById('navLinks');
hamburger.addEventListener('click', () => {
  navLinks.classList.toggle('open');
});
navLinks.querySelectorAll('a').forEach(link => {
  link.addEventListener('click', () => navLinks.classList.remove('open'));
});

// ===== CONTACT FORM → WHATSAPP =====
document.getElementById('contactForm').addEventListener('submit', function (e) {
  e.preventDefault();
  const name    = document.getElementById('name').value.trim();
  const phone   = document.getElementById('phone').value.trim();
  const car     = document.getElementById('car').value.trim();
  const message = document.getElementById('message').value.trim();

  const text = `Halo AutoParts Pro! 👋\n\nNama: ${name}\nNo. HP: ${phone}\nKendaraan: ${car || '-'}\n\nPesan:\n${message || '-'}`;
  window.open(`https://wa.me/6281234567890?text=${encodeURIComponent(text)}`, '_blank');
});

// ===== CHATBOT TOGGLE =====
const chatToggle = document.getElementById('chatToggle');
const chatbot    = document.getElementById('chatbot');
const chatClose  = document.getElementById('chatClose');
const chatBadge  = document.getElementById('chatBadge');
const chatIcon   = document.getElementById('chatIcon');

chatToggle.addEventListener('click', () => {
  const isOpen = chatbot.classList.toggle('open');
  chatIcon.className = isOpen ? 'fas fa-times' : 'fas fa-comment-dots';
  if (isOpen) {
    chatBadge.style.display = 'none';
    document.getElementById('chatInput').focus();
  }
});

chatClose.addEventListener('click', () => {
  chatbot.classList.remove('open');
  chatIcon.className = 'fas fa-comment-dots';
});

// ===== CHATBOT AI (Langflow) =====
// Ganti API key di bawah dengan key yang dibuat dari UI Langflow
// Buka http://localhost:7860 → Login → Profile → API Keys → Create New Key
const LANGFLOW_API_KEY = 'sk-EhLEoFCoqEGZEiwQMObx4sQQ3ZgoZI4cYljytm45snY';
const LANGFLOW_URL     = 'http://localhost:7860/api/v1/run/559df762-0d42-4f19-941f-f71bb23f74d4';

// Session ID unik per kunjungan — menggunakan UUID sederhana tanpa Node.js crypto
function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}
const SESSION_ID = generateUUID();

const chatMessages = document.getElementById('chatMessages');
const chatInput    = document.getElementById('chatInput');
const chatSend     = document.getElementById('chatSend');

function getTime() {
  return new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

function appendMessage(role, text) {
  const msgDiv = document.createElement('div');
  msgDiv.className = `chat-msg ${role}`;

  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';
  bubble.innerHTML = text.replace(/\n/g, '<br/>');

  const time = document.createElement('span');
  time.className = 'msg-time';
  time.textContent = getTime();

  msgDiv.appendChild(bubble);
  msgDiv.appendChild(time);
  chatMessages.appendChild(msgDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function showTyping() {
  const typingDiv = document.createElement('div');
  typingDiv.className = 'chat-msg bot';
  typingDiv.id = 'typing-indicator';

  const bubble = document.createElement('div');
  bubble.className = 'typing-indicator';
  bubble.innerHTML = `
    <div class="typing-dot"></div>
    <div class="typing-dot"></div>
    <div class="typing-dot"></div>
  `;
  typingDiv.appendChild(bubble);
  chatMessages.appendChild(typingDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function removeTyping() {
  const typing = document.getElementById('typing-indicator');
  if (typing) typing.remove();
}

/**
 * Ekstrak teks balasan dari respons Langflow.
 * Langflow mengembalikan struktur:
 * { outputs: [{ outputs: [{ results: { message: { text: "..." } } }] }] }
 */
function extractLangflowReply(data) {
  try {
    // Path utama Langflow v1
    const text = data?.outputs?.[0]?.outputs?.[0]?.results?.message?.text;
    if (text) return text.trim();

    // Fallback: coba path alternatif
    const alt = data?.outputs?.[0]?.outputs?.[0]?.messages?.[0]?.message;
    if (alt) return alt.trim();

    // Fallback terakhir: stringify partial
    return JSON.stringify(data).slice(0, 300);
  } catch {
    return 'Maaf, respons tidak dapat dibaca.';
  }
}

async function sendMessage(userText) {
  if (!userText.trim()) return;

  // Sembunyikan suggestion setelah pertama kali mengirim
  const suggestions = document.getElementById('chatSuggestions');
  if (suggestions) suggestions.style.display = 'none';

  appendMessage('user', userText);
  chatInput.value = '';
  chatSend.disabled = true;

  showTyping();

  const payload = {
    output_type: 'chat',
    input_type: 'chat',
    input_value: userText,
    session_id: SESSION_ID
  };

  // Bangun headers — sertakan x-api-key hanya jika sudah diisi
  const reqHeaders = { 'Content-Type': 'application/json' };
  if (LANGFLOW_API_KEY) reqHeaders['x-api-key'] = LANGFLOW_API_KEY;

  try {
    const response = await fetch(LANGFLOW_URL, {
      method: 'POST',
      headers: reqHeaders,
      body: JSON.stringify(payload)
    });

    removeTyping();

    if (!response.ok) {
      let errMsg = `HTTP ${response.status}`;
      try { const e = await response.json(); errMsg = e?.detail || e?.message || errMsg; } catch {}
      throw new Error(errMsg);
    }

    const data = await response.json();
    const reply = extractLangflowReply(data);
    appendMessage('bot', reply);

  } catch (error) {
    removeTyping();
    console.error('Langflow error:', error);

    // Pesan error yang informatif sesuai kondisi
    const isNetworkErr = error.message.includes('Failed to fetch') || error.message.includes('NetworkError');
    const errHtml = isNetworkErr
      ? `Koneksi ke server AI gagal. Pastikan Langflow sudah berjalan di <code>localhost:7860</code>. 😔<br/>Atau hubungi kami via <a href="https://wa.me/6281234567890" target="_blank" style="color:var(--primary);font-weight:600;">WhatsApp</a>.`
      : `Maaf, terjadi gangguan teknis: <em>${error.message}</em> 😔<br/>Silakan coba lagi atau hubungi kami via <a href="https://wa.me/6281234567890" target="_blank" style="color:var(--primary);font-weight:600;">WhatsApp</a>.`;

    appendMessage('bot', errHtml);
  } finally {
    chatSend.disabled = false;
    chatInput.focus();
  }
}

// Send via button
chatSend.addEventListener('click', () => sendMessage(chatInput.value));

// Send via Enter key
chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage(chatInput.value);
  }
});

// Suggestion buttons
function sendSuggestion(text) {
  chatInput.value = text;
  sendMessage(text);
}

// ===== SCROLL ANIMATION =====
const observer = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.style.opacity = '1';
      entry.target.style.transform = 'translateY(0)';
    }
  });
}, { threshold: 0.1 });

document.querySelectorAll('.product-card, .feature-card, .testimonial-card').forEach(el => {
  el.style.opacity = '0';
  el.style.transform = 'translateY(30px)';
  el.style.transition = 'opacity 0.5s ease, transform 0.5s ease';
  observer.observe(el);
});
