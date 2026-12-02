// ================= Config & State =================
let GATEWAY_URL = localStorage.getItem("vexa_gateway") || "https://wolf-ai.amirmahdi-akhgari1390.workers.dev";
let messages = [];
let currentTool = null;
let attachedImage = null;
let chatHistory = JSON.parse(localStorage.getItem("vexa_web_chats") || "[]");
let currentChatId = null;

// ================= Init =================
document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("gatewayInput").value = GATEWAY_URL;
  renderHistory();
  renderMessages();
  testConnection();
});

// ================= Connection =================
async function testConnection() {
  const el = document.getElementById("connStatus");
  el.textContent = "● در حال بررسی...";
  el.className = "connection-status";
  try {
    const res = await fetch(GATEWAY_URL, { method: "GET", signal: AbortSignal.timeout(6000) });
    if (res.ok) {
      el.textContent = "● متصل به کلودفلر";
      el.className = "connection-status online";
      return true;
    }
  } catch (e) {}
  el.textContent = "● قطع - تنظیمات را بررسی کنید";
  el.className = "connection-status offline";
  return false;
}

function openSettings() {
  document.getElementById("gatewayInput").value = GATEWAY_URL;
  document.getElementById("settingsModal").classList.add("show");
  document.getElementById("testResult").textContent = "";
}
function closeSettings() {
  document.getElementById("settingsModal").classList.remove("show");
}
async function saveGateway() {
  const url = document.getElementById("gatewayInput").value.trim().replace(/\/$/, "");
  if (!url.startsWith("http")) {
    document.getElementById("testResult").textContent = "آدرس معتبر نیست";
    return;
  }
  GATEWAY_URL = url;
  localStorage.setItem("vexa_gateway", url);
  document.getElementById("testResult").textContent = "در حال تست...";
  const ok = await testConnection();
  document.getElementById("testResult").textContent = ok ? "✅ اتصال برقرار شد" : "❌ اتصال برقرار نشد";
  if (ok) setTimeout(closeSettings, 800);
}

// ================= UI Helpers =================
function toggleSidebar() { document.getElementById("sidebar").classList.toggle("open"); }
function toggleTools() { document.getElementById("toolsMenu").classList.toggle("show"); }
function hideTools() { document.getElementById("toolsMenu").classList.remove("show"); }

function setTool(tool) {
  currentTool = tool;
  const map = {
    code: "💻 حالت کدنویسی حرفه‌ای",
    image: "🎨 حالت ساخت عکس",
    file: "📁 حالت ساخت فایل"
  };
  document.getElementById("toolLabel").textContent = map[tool] || "";
  document.getElementById("toolBadge").style.display = "flex";
  hideTools();
  document.getElementById("input").focus();
}
function clearTool() {
  currentTool = null;
  document.getElementById("toolBadge").style.display = "none";
}

function handleKey(e) {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
}
const ta = document.getElementById("input");
ta.addEventListener("input", () => {
  ta.style.height = "auto";
  ta.style.height = Math.min(ta.scrollHeight, 140) + "px";
});

// ================= Image =================
function handleImage(input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    attachedImage = e.target.result;
    document.getElementById("previewImg").src = attachedImage;
    document.getElementById("imagePreview").style.display = "flex";
  };
  reader.readAsDataURL(file);
  input.value = "";
  hideTools();
}
function removeImage() {
  attachedImage = null;
  document.getElementById("imagePreview").style.display = "none";
}

// ================= Messages =================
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

    let html = (msg.content || "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/```([\s\S]*?)```/g, (_, code) => "<pre>" + code.trim() + "</pre>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\n/g, "<br>");
    bubble.innerHTML = html;

    if (msg.extra?.imageUrl) {
      const img = document.createElement("img");
      img.src = msg.extra.imageUrl;
      bubble.appendChild(img);
    }
    if (msg.extra?.downloadUrl) {
      const a = document.createElement("a");
      a.className = "file-download";
      a.href = msg.extra.downloadUrl;
      a.download = msg.extra.fileName || "vexa-file";
      a.textContent = "⬇️ دانلود فایل: " + (msg.extra.fileName || "file");
      bubble.appendChild(a);
    }
    div.appendChild(avatar);
    div.appendChild(bubble);
    container.appendChild(div);
  });
  container.scrollTop = container.scrollHeight;
}

// ================= Core Send =================
async function sendMessage() {
  const input = document.getElementById("input");
  const text = input.value.trim();
  if (!text && !attachedImage) return;

  const userText = text || "این تصویر را تحلیل کن";
  addMessage("user", userText, attachedImage ? { imageUrl: attachedImage } : null);

  input.value = "";
  input.style.height = "auto";
  const imgToSend = attachedImage;
  const tool = currentTool;
  removeImage();
  clearTool();

  // Show animated thinking
  const thinking = document.getElementById("thinking");
  const label = document.getElementById("thinkingLabel");
  thinking.classList.add("show");
  label.textContent = tool === "image" ? "در حال ساخت تصویر" :
                      tool === "file" ? "در حال ساخت فایل" :
                      tool === "code" ? "در حال نوشتن کد حرفه‌ای" : "در حال فکر کردن";
  document.getElementById("sendBtn").disabled = true;

  try {
    if (tool === "image" || (!imgToSend && /(?:عکس|تصویر|بکش|بساز|generate image)/i.test(userText))) {
      const res = await fetch(`${GATEWAY_URL}/image?prompt=${encodeURIComponent(userText)}&seed=${Date.now()%99999}`);
      if (res.ok) {
        const blob = await res.blob();
        addMessage("assistant", "🎨 تصویر ساخته شد:", { imageUrl: URL.createObjectURL(blob) });
      } else {
        addMessage("assistant", "ساخت تصویر ناموفق بود. اتصال به Worker را بررسی کنید.");
      }
    } else if (tool === "file" || /(?:فایل|zip|ساخت پروژه|generate file|create zip)/i.test(userText)) {
      await handleFileCreation(userText);
    } else {
      // Normal / Coding / Vision chat
      const bodyMessages = [];
      if (tool === "code" || /(?:کد|code|برنامه|function|python|javascript|kotlin|java)/i.test(userText)) {
        bodyMessages.push({
          role: "system",
          content: "تو یک برنامه‌نویس فوق‌حرفه‌ای هستی. همیشه کد کامل، تمیز، بهینه و آماده اجرا بنویس. اول کد را کامل بده، بعد توضیح کوتاه."
        });
      }
      messages.slice(0, -1).forEach(m => {
        if (m.role === "user" || m.role === "assistant") {
          bodyMessages.push({ role: m.role, content: m.content });
        }
      });
      if (imgToSend) {
        bodyMessages.push({
          role: "user",
          content: [
            { type: "text", text: userText },
            { type: "image_url", image_url: { url: imgToSend } }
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
          temperature: (tool === "code") ? 0.15 : 0.35,
          messages: bodyMessages
        })
      });

      if (res.ok) {
        const data = await res.json();
        const reply = data.choices?.[0]?.message?.content || "پاسخی دریافت نشد.";
        addMessage("assistant", reply);
      } else {
        addMessage("assistant", "❌ خطا در ارتباط با سرور.\nاز منوی تنظیمات، آدرس Cloudflare Worker را درست وارد کنید.");
      }
    }
  } catch (err) {
    console.error(err);
    addMessage("assistant", "❌ ارتباط برقرار نشد.\nلطفاً آدرس Worker را در تنظیمات بررسی کنید و دوباره تلاش کنید.");
  }

  thinking.classList.remove("show");
  document.getElementById("sendBtn").disabled = false;
  document.getElementById("input").focus();
}

// ================= File Creation =================
async function handleFileCreation(userRequest) {
  // Ask AI for structured files
  const prompt = `کاربر می‌خواهد فایل بسازد. درخواست: ${userRequest}

خروجی را فقط به این فرمت JSON بده (بدون متن اضافه):
{
  "files": [
    {"name": "example.py", "content": "کد کامل اینجا"},
    {"name": "readme.md", "content": "..."}
  ],
  "zipName": "project-name"
}
اگر فقط یک فایل است هم در آرایه files بگذار.`;

  try {
    const res = await fetch(GATEWAY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "vexa",
        temperature: 0.2,
        messages: [
          { role: "system", content: "فقط JSON خالص برگردان. هیچ توضیح اضافه‌ای ننویس." },
          { role: "user", content: prompt }
        ]
      })
    });

    if (!res.ok) throw new Error("API error");
    const data = await res.json();
    let raw = data.choices?.[0]?.message?.content || "";
    raw = raw.replace(/```json|```/g, "").trim();
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) {
      addMessage("assistant", "نتوانستم ساختار فایل را بسازم. دوباره با جزئیات بیشتر بگو.");
      return;
    }
    const structure = JSON.parse(match[0]);
    const files = structure.files || [];
    if (files.length === 0) {
      addMessage("assistant", "فایلی برای ساخت پیدا نشد.");
      return;
    }

    // Create ZIP with JSZip
    const zip = new JSZip();
    files.forEach(f => {
      zip.file(f.name, f.content || "");
    });
    const blob = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(blob);
    const zipName = (structure.zipName || "vexa-files") + ".zip";

    addMessage("assistant", `✅ فایل‌ها آماده شدند (${files.length} فایل)\nبرای دانلود روی دکمه زیر کلیک کنید.`, {
      downloadUrl: url,
      fileName: zipName
    });
  } catch (e) {
    console.error(e);
    addMessage("assistant", "خطا در ساخت فایل. اتصال به Worker را بررسی کنید.");
  }
}

// ================= History =================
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
  const title = (messages.find(m => m.role === "user")?.content || "گفتگو").slice(0, 40);
  if (!currentChatId) {
    currentChatId = Date.now().toString();
    chatHistory.unshift({ id: currentChatId, title, messages: JSON.parse(JSON.stringify(messages)) });
  } else {
    const c = chatHistory.find(c => c.id === currentChatId);
    if (c) { c.title = title; c.messages = JSON.parse(JSON.stringify(messages)); }
  }
  chatHistory = chatHistory.slice(0, 40);
  localStorage.setItem("vexa_web_chats", JSON.stringify(chatHistory));
  renderHistory();
}
function loadChat(id) {
  const c = chatHistory.find(c => c.id === id);
  if (!c) return;
  currentChatId = id;
  messages = JSON.parse(JSON.stringify(c.messages));
  renderMessages();
  renderHistory();
  document.getElementById("sidebar").classList.remove("open");
}
function renderHistory() {
  const list = document.getElementById("historyList");
  list.innerHTML = "";
  chatHistory.forEach(c => {
    const item = document.createElement("div");
    item.className = "history-item" + (c.id === currentChatId ? " active" : "");
    item.textContent = c.title;
    item.onclick = () => loadChat(c.id);
    list.appendChild(item);
  });
}

// Close menus on outside click
document.addEventListener("click", e => {
  if (!e.target.closest(".tools-menu") && !e.target.closest(".plus-btn")) {
    hideTools();
  }
});
