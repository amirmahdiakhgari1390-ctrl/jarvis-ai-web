// ================== Config ==================
const GATEWAY_URL = "https://wolf-ai.amirmahdi-akhgari1390.workers.dev"; // آدرس Worker خودت را اینجا بگذار

// ================== State ==================
let messages = [];
let currentTool = null; // code | image | search
let attachedImage = null;
let chatHistory = JSON.parse(localStorage.getItem("vexa_web_chats") || "[]");
let currentChatId = null;

// ================== UI Helpers ==================
function toggleSidebar() {
  document.getElementById("sidebar").classList.toggle("open");
}

function toggleToolsMenu() {
  document.getElementById("toolsMenu").classList.toggle("show");
}

function hideToolsMenu() {
  document.getElementById("toolsMenu").classList.remove("show");
}

function setTool(tool) {
  currentTool = tool;
  const badge = document.getElementById("toolBadge");
  const label = document.getElementById("toolLabel");
  const map = {
    code: "💻 حالت کدنویسی حرفه‌ای فعال است",
    image: "🎨 حالت ساخت عکس فعال است",
    search: "🌐 حالت جستجوی زنده فعال است"
  };
  label.textContent = map[tool] || "";
  badge.style.display = "flex";
  hideToolsMenu();
  document.getElementById("input").focus();
}

function clearTool() {
  currentTool = null;
  document.getElementById("toolBadge").style.display = "none";
}

function handleKey(e) {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
}

// Auto-resize textarea
const textarea = document.getElementById("input");
textarea.addEventListener("input", () => {
  textarea.style.height = "auto";
  textarea.style.height = Math.min(textarea.scrollHeight, 150) + "px";
});

// ================== Image Handling ==================
function handleImageSelect(input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    attachedImage = e.target.result;
    document.getElementById("previewImg").src = attachedImage;
    document.getElementById("imagePreview").style.display = "flex";
  };
  reader.readAsDataURL(file);
  input.value = "";
  hideToolsMenu();
}

function removeImage() {
  attachedImage = null;
  document.getElementById("imagePreview").style.display = "none";
}

// ================== Message Rendering ==================
function addMessage(role, content, extra = null) {
  messages.push({ role, content, extra });
  renderMessages();
  saveCurrentChat();
}

function renderMessages() {
  const container = document.getElementById("messages");
  const empty = document.getElementById("emptyState");

  if (messages.length === 0) {
    container.innerHTML = "";
    container.appendChild(empty);
    empty.style.display = "flex";
    return;
  }

  empty.style.display = "none";
  container.innerHTML = "";

  messages.forEach(msg => {
    const div = document.createElement("div");
    div.className = `message ${msg.role}`;

    const avatar = document.createElement("div");
    avatar.className = "avatar";
    avatar.textContent = msg.role === "user" ? "شما" : "V";

    const bubble = document.createElement("div");
    bubble.className = "bubble";

    // Simple markdown-like rendering
    let html = msg.content
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/```([\s\S]*?)```/g, (match, code) => {
        return "<pre>" + code.trim() + "</pre>";
      })
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\n/g, "<br>");

    bubble.innerHTML = html;

    if (msg.extra && msg.extra.imageUrl) {
      const img = document.createElement("img");
      img.src = msg.extra.imageUrl;
      img.alt = "Generated image";
      bubble.appendChild(img);
    }

    div.appendChild(avatar);
    div.appendChild(bubble);
    container.appendChild(div);
  });

  container.scrollTop = container.scrollHeight;
}

// ================== Core Send Logic ==================
async function sendMessage() {
  const input = document.getElementById("input");
  const text = input.value.trim();
  if (!text && !attachedImage) return;

  const userText = text || "این تصویر را تحلیل کن و توضیح بده";
  addMessage("user", userText, attachedImage ? { imageUrl: attachedImage } : null);

  input.value = "";
  input.style.height = "auto";
  const imageToSend = attachedImage;
  const activeTool = currentTool;
  removeImage();
  clearTool();

  document.getElementById("loading").classList.add("show");
  document.getElementById("loadingText").textContent =
    activeTool === "image" ? "در حال ساخت تصویر..." :
    activeTool === "code" ? "در حال نوشتن کد حرفه‌ای..." :
    "در حال فکر کردن...";
  document.getElementById("sendBtn").disabled = true;

  try {
    if (activeTool === "image" || (!imageToSend && /(?:عکس|تصویر|بکش|بساز|generate\s+image|draw)/i.test(userText))) {
      // ===== Image Generation =====
      const prompt = encodeURIComponent(userText);
      const res = await fetch(`${GATEWAY_URL}/image?prompt=${prompt}&seed=${Date.now() % 100000}`);
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        addMessage("assistant", "🎨 تصویر با موفقیت ساخته شد:", { imageUrl: url });
      } else {
        addMessage("assistant", "متأسفانه ساخت تصویر با مشکل مواجه شد. لطفاً دوباره تلاش کنید.");
      }
    } else {
      // ===== Normal Chat + Vision + Coding =====
      const bodyMessages = [];

      // System-like context for coding
      if (activeTool === "code" || /(?:کد|code|برنامه|function|python|javascript|kotlin)/i.test(userText)) {
        bodyMessages.push({
          role: "system",
          content: "تو یک برنامه‌نویس فوق‌حرفه‌ای هستی. کد کامل، تمیز، بهینه و آماده اجرا بنویس. اول کد را بده بعد توضیح کوتاه."
        });
      }

      // Previous messages (simplified)
      messages.slice(0, -1).forEach(m => {
        if (m.role === "user" || m.role === "assistant") {
          bodyMessages.push({
            role: m.role,
            content: m.content
          });
        }
      });

      // Current message
      if (imageToSend) {
        bodyMessages.push({
          role: "user",
          content: [
            { type: "text", text: userText },
            { type: "image_url", image_url: { url: imageToSend } }
          ]
        });
      } else {
        bodyMessages.push({ role: "user", content: userText });
      }

      const res = await fetch(GATEWAY_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "vexa",
          temperature: activeTool === "code" ? 0.15 : 0.35,
          messages: bodyMessages
        })
      });

      if (res.ok) {
        const data = await res.json();
        const reply = data.choices?.[0]?.message?.content || "پاسخی دریافت نشد.";
        addMessage("assistant", reply);
      } else {
        addMessage("assistant", "خطا در ارتباط با سرور. اتصال اینترنت و آدرس Worker را بررسی کنید.");
      }
    }
  } catch (err) {
    console.error(err);
    addMessage("assistant", "خطا در برقراری ارتباط. لطفاً اینترنت خود را بررسی کنید.");
  }

  document.getElementById("loading").classList.remove("show");
  document.getElementById("sendBtn").disabled = false;
  document.getElementById("input").focus();
}

// ================== History ==================
function newChat() {
  messages = [];
  currentChatId = null;
  clearTool();
  removeImage();
  renderMessages();
  renderHistory();
  document.getElementById("sidebar").classList.remove("open");
}

function saveCurrentChat() {
  if (messages.length === 0) return;

  const firstUser = messages.find(m => m.role === "user");
  const title = (firstUser?.content || "گفتگوی جدید").replace(/\n/g, " ").slice(0, 42);

  if (!currentChatId) {
    currentChatId = Date.now().toString();
    chatHistory.unshift({
      id: currentChatId,
      title,
      messages: JSON.parse(JSON.stringify(messages))
    });
  } else {
    const chat = chatHistory.find(c => c.id === currentChatId);
    if (chat) {
      chat.title = title;
      chat.messages = JSON.parse(JSON.stringify(messages));
    }
  }

  chatHistory = chatHistory.slice(0, 40);
  localStorage.setItem("vexa_web_chats", JSON.stringify(chatHistory));
  renderHistory();
}

function loadChat(id) {
  const chat = chatHistory.find(c => c.id === id);
  if (!chat) return;
  currentChatId = id;
  messages = JSON.parse(JSON.stringify(chat.messages));
  renderMessages();
  renderHistory();
  document.getElementById("sidebar").classList.remove("open");
}

function renderHistory() {
  const list = document.getElementById("historyList");
  list.innerHTML = "";
  chatHistory.forEach(chat => {
    const item = document.createElement("div");
    item.className = "history-item" + (chat.id === currentChatId ? " active" : "");
    item.textContent = chat.title;
    item.onclick = () => loadChat(chat.id);
    list.appendChild(item);
  });
}

// ================== Init ==================
renderHistory();
renderMessages();

// Close tools menu when clicking outside
document.addEventListener("click", (e) => {
  const menu = document.getElementById("toolsMenu");
  const plusBtn = document.querySelector(".plus-btn");
  if (!menu.contains(e.target) && e.target !== plusBtn) {
    menu.classList.remove("show");
  }
});
