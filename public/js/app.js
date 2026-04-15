// ===== STATE =====
let conversationHistory = [];
let chatSessions = JSON.parse(localStorage.getItem("omnex_history") || "[]");
let sidebarOpen = true;
let pendingOptimized = ""; // stores optimized prompt waiting for accept/discard

// ===== SIDEBAR =====
function toggleSidebar() {
  sidebarOpen = !sidebarOpen;
  document.getElementById("sidebar").classList.toggle("hidden", !sidebarOpen);
}

// ===== HISTORY =====
function toggleHistory() {
  document.getElementById("historyPanel").classList.toggle("show");
  renderHistory();
}

function renderHistory() {
  const list = document.getElementById("historyList");
  list.innerHTML = "";

  if (!chatSessions.length) {
    list.innerHTML = '<li style="color:var(--text-muted);font-size:12px;padding-left:8px;">No history yet</li>';
    return;
  }

  [...chatSessions].reverse().forEach((session, reversedIndex) => {
    const realIndex = chatSessions.length - 1 - reversedIndex;

    const li = document.createElement("li");
    li.className = "history-item";

    // Chat title (clickable)
    const titleSpan = document.createElement("span");
    titleSpan.className = "history-title-text";
    titleSpan.textContent = session.title || `Chat ${realIndex + 1}`;
    titleSpan.title = titleSpan.textContent;
    titleSpan.onclick = () => loadSession(realIndex);

    // Delete button
    const deleteBtn = document.createElement("button");
    deleteBtn.className = "history-delete-btn";
    deleteBtn.title = "Delete this chat";
    deleteBtn.innerHTML = `<span class="material-icons" style="font-size:14px;">close</span>`;
    deleteBtn.onclick = (e) => {
      e.stopPropagation(); // don't trigger loadSession
      deleteSession(realIndex);
    };

    li.appendChild(titleSpan);
    li.appendChild(deleteBtn);
    list.appendChild(li);
  });
}

function deleteSession(index) {
  chatSessions.splice(index, 1);
  localStorage.setItem("omnex_history", JSON.stringify(chatSessions));
  renderHistory();
}

function saveCurrentSession() {
  if (!conversationHistory.length) return;
  const first = conversationHistory.find(m => m.role === "user");
  const title = first ? first.text.slice(0, 50) : "Untitled Chat";
  chatSessions.push({ title, history: [...conversationHistory] });
  localStorage.setItem("omnex_history", JSON.stringify(chatSessions));
}

function loadSession(index) {
  const session = chatSessions[index];
  if (!session) return;
  newChat(false);
  conversationHistory = [...session.history];
  session.history.forEach(msg => appendBubble(msg.role === "user" ? "user" : "ai", msg.text, false));
  document.getElementById("welcomeScreen").classList.add("hidden");
  const chatArea = document.getElementById("chatArea");
  chatArea.style.display = "flex";
  chatArea.scrollTop = chatArea.scrollHeight;
}

// ===== NEW CHAT =====
function newChat(save = true) {
  if (save && conversationHistory.length) saveCurrentSession();
  conversationHistory = [];
  const chatArea = document.getElementById("chatArea");
  chatArea.innerHTML = "";
  chatArea.style.display = "none";
  document.getElementById("welcomeScreen").classList.remove("hidden");
  document.getElementById("userInput").value = "";
  hideOptimizePreview();
}

// ===== INPUT HELPERS =====
function autoResize(el) {
  el.style.height = "auto";
  el.style.height = Math.min(el.scrollHeight, 160) + "px";
}

function handleKey(e) {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
}

// ===== SEND MESSAGE =====
async function sendMessage() {
  const input   = document.getElementById("userInput");
  const sendBtn = document.getElementById("sendBtn");
  const text    = input.value.trim();
  if (!text || sendBtn.disabled) return;

  hideOptimizePreview();

  document.getElementById("welcomeScreen").classList.add("hidden");
  const chatArea = document.getElementById("chatArea");
  chatArea.style.display = "flex";

  appendBubble("user", text);

  input.value = "";
  input.style.height = "auto";

  conversationHistory.push({ role: "user", text });

  sendBtn.disabled = true;
  const typingEl = showTyping();

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: text,
        history: conversationHistory.slice(0, -1),
      }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Server error ${res.status}`);

    conversationHistory.push({ role: "model", text: data.reply });
    typingEl.remove();
    appendBubble("ai", data.reply);

  } catch (err) {
    typingEl.remove();
    appendBubble("ai", `⚠️ ${err.message}`);
  } finally {
    sendBtn.disabled = false;
  }
}

// ===== BUBBLE HELPERS =====
function appendBubble(role, text, scroll = true) {
  const chatArea = document.getElementById("chatArea");
  const msgEl    = document.createElement("div");
  msgEl.className = `msg ${role}`;

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.innerHTML = formatText(text);

  msgEl.appendChild(bubble);
  chatArea.appendChild(msgEl);
  if (scroll) chatArea.scrollTop = chatArea.scrollHeight;
}

function showTyping() {
  const chatArea = document.getElementById("chatArea");
  const msgEl    = document.createElement("div");
  msgEl.className = "msg ai";
  msgEl.innerHTML = `<div class="typing-dot"><span></span><span></span><span></span></div>`;
  chatArea.appendChild(msgEl);
  chatArea.scrollTop = chatArea.scrollHeight;
  return msgEl;
}

// ===== FORMAT TEXT (markdown) =====
function formatText(text) {
  marked.setOptions({ breaks: true, gfm: true });
  const rawHtml = marked.parse(text);
  return DOMPurify.sanitize(rawHtml);
}

// ===== OPTIMIZE PROMPT =====
async function optimizePrompt() {
  const input       = document.getElementById("userInput");
  const optimizeBtn = document.getElementById("optimizeBtn");
  const prompt      = input.value.trim();

  if (!prompt) {
    showToast("Type a prompt first!", "error");
    return;
  }

  optimizeBtn.disabled = true;
  optimizeBtn.classList.add("spinning");
  showToast("Optimizing your prompt...", "loading");
  hideOptimizePreview();

  try {
    const res = await fetch("/api/optimize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Server error ${res.status}`);

    // Strip markdown symbols (**bold**, ## headings, * bullets) for clean plain text
    const cleaned = data.optimized
      .replace(/\*\*(.*?)\*\*/g, '$1')   // **bold** → bold
      .replace(/\*(.*?)\*/g, '$1')        // *italic* → italic
      .replace(/^#{1,6}\s+/gm, '')        // ## Heading → Heading
      .replace(/^[\*\-]\s+/gm, '• ')      // * item → • item
      .trim();
    pendingOptimized = cleaned;
    showOptimizePreview(cleaned);
    showToast("Prompt optimized! ✨", "success");

  } catch (err) {
    showToast(`Error: ${err.message}`, "error");
  } finally {
    optimizeBtn.disabled = false;
    optimizeBtn.classList.remove("spinning");
  }
}

// Accept the optimized prompt → put it in textarea
function acceptOptimized() {
  if (!pendingOptimized) return;
  const input = document.getElementById("userInput");
  input.value = pendingOptimized;
  autoResize(input);
  input.focus();
  input.selectionStart = input.selectionEnd = input.value.length;
  pendingOptimized = "";
  hideOptimizePreview();
}

// Discard the optimized prompt
function discardOptimized() {
  pendingOptimized = "";
  hideOptimizePreview();
}

function showOptimizePreview(text) {
  const preview = document.getElementById("optimizePreview");
  const previewText = document.getElementById("optimizePreviewText");
  previewText.textContent = text;
  preview.classList.add("show");
}

function hideOptimizePreview() {
  document.getElementById("optimizePreview").classList.remove("show");
}

// ===== TOAST =====
function showToast(message, type = "loading") {
  const toast    = document.getElementById("optimizeToast");
  const toastMsg = document.getElementById("toastMsg");
  toastMsg.textContent = message;
  toast.className = `optimize-toast show ${type}`;
  if (type !== "loading") {
    setTimeout(() => toast.classList.remove("show"), 3000);
  }
}

// ===== INIT =====
document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("userInput").focus();
});
