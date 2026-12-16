const CATEGORY_ICONS = {
  "Breakfast & South Indian": "◉",
  "Snacks & Quick Bites": "✳",
  "Vegetarian Lunch": "◌",
  "Non-Vegetarian Specialities": "✦",
  "Alfahm & Grilled Chicken": "♨",
  "Biriyani & Rice": "◒",
  "Roti & Indian Breads": "◍",
  "Pasta & Continental": "⌁",
  Desserts: "❋",
  "Coffee & Beverages": "◔",
};

const CATEGORY_EMOJIS = {
  "Breakfast & South Indian": "🥞",
  "Snacks & Quick Bites": "🥟",
  "Vegetarian Lunch": "🥗",
  "Non-Vegetarian Specialities": "🍗",
  "Alfahm & Grilled Chicken": "🍢",
  "Biriyani & Rice": "🍚",
  "Roti & Indian Breads": "🫓",
  "Pasta & Continental": "🍝",
  Desserts: "🍰",
  "Coffee & Beverages": "☕",
};

const HISTORY_KEY = "asiet-canteen-conversations-v1";
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

let menuItems = [];
let categories = [];
let selectedCategory = "All items";
let activeView = "chat";
let busy = false;
let toastTimer;
let conversations = loadConversations();
let activeConversationId = null;
if (conversations[0]) activeConversationId = conversations[0].id;
else createConversation();

function loadConversations() {
  try {
    const stored = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(stored)
      ? stored.filter((entry) => entry && typeof entry.id === "string" && Array.isArray(entry.messages))
      : [];
  } catch {
    return [];
  }
}

function createConversation() {
  const conversation = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title: "New conversation",
    messages: [],
    updatedAt: Date.now(),
  };
  conversations.unshift(conversation);
  activeConversationId = conversation.id;
  persistConversations();
  return conversation;
}

function currentConversation() {
  return conversations.find((entry) => entry.id === activeConversationId);
}

function persistConversations() {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(conversations.slice(0, 20)));
  } catch {
    showToast("Chat history could not be saved in this browser.");
  }
  renderHistory();
}

function renderHistory() {
  const list = $("#history-list");
  list.replaceChildren();
  const recent = conversations.filter((conversation) => conversation.messages.length).slice(0, 6);
  if (!recent.length) {
    const empty = document.createElement("p");
    empty.className = "history-empty";
    empty.textContent = "Your conversations will appear here.";
    list.append(empty);
    return;
  }
  recent.forEach((conversation) => {
    const button = document.createElement("button");
    button.className = `history-item${conversation.id === activeConversationId ? " selected" : ""}`;
    button.type = "button";
    button.textContent = conversation.title;
    button.title = conversation.title;
    button.addEventListener("click", () => {
      activeConversationId = conversation.id;
      renderConversation();
      setView("chat");
      persistConversations();
    });
    list.append(button);
  });
}

function setView(view, category = "All items") {
  activeView = view;
  $$(".view-panel").forEach((panel) => panel.classList.remove("active"));
  const panel = $(`#${view}-view`);
  if (panel) panel.classList.add("active");

  const headings = { chat: "AI ASSISTANT", menu: "MENU EXPLORER", about: "THE CANTEEN" };
  $("#view-heading").textContent = headings[view] || "AI ASSISTANT";
  $$(".nav-link[data-view]").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === view && !button.dataset.category);
  });
  if (view === "menu") {
    selectedCategory = category;
    renderMenu();
    $$(".category-nav button").forEach((button) => {
      button.classList.toggle("active", button.dataset.category === category);
    });
  }
  closeMobileNav();
}

function renderConversation() {
  const list = $("#message-list");
  list.replaceChildren();
  const conversation = currentConversation();
  (conversation?.messages || []).forEach((message) => appendMessage(message, false));
  $("#welcome-content").hidden = Boolean(conversation?.messages.length);
  scrollToLatest();
  renderHistory();
}

function appendMessage(message, animate = true) {
  const row = document.createElement("article");
  row.className = `message-row ${message.role === "user" ? "user-row" : "assistant-row"}${animate ? " message-enter" : ""}`;

  if (message.role !== "user") {
    const avatar = document.createElement("span");
    avatar.className = "assistant-avatar";
    const image = document.createElement("img");
    image.src = "/static/images/asiet-mark.svg";
    image.alt = "";
    avatar.append(image);
    row.append(avatar);
  }

  const content = document.createElement("div");
  content.className = "message-content";
  const label = document.createElement("div");
  label.className = "message-label";
  const name = document.createElement("strong");
  name.textContent = message.role === "user" ? "YOU" : "ASIET CANTEEN AI";
  const time = document.createElement("time");
  time.textContent = message.time || formatTime(Date.now());
  label.append(name, time);
  const bubble = document.createElement("div");
  bubble.className = "message-bubble";
  bubble.textContent = message.content;
  content.append(label, bubble);
  row.append(content);
  $("#message-list").append(row);
  if (animate) scrollToLatest();
}

function showTyping() {
  const row = document.createElement("article");
  row.className = "message-row assistant-row typing-row";
  row.id = "typing-indicator";
  row.innerHTML = '<span class="assistant-avatar"><img src="/static/images/asiet-mark.svg" alt=""></span><div class="message-content"><div class="message-label"><strong>ASIET CANTEEN AI</strong><span>thinking</span></div><div class="typing-bubble"><i></i><i></i><i></i></div></div>';
  $("#message-list").append(row);
  scrollToLatest();
}

function formatTime(timestamp) {
  return new Intl.DateTimeFormat([], { hour: "numeric", minute: "2-digit" }).format(timestamp);
}

function scrollToLatest() {
  requestAnimationFrame(() => {
    const scroller = $("#chat-scroll");
    scroller.scrollTo({ top: scroller.scrollHeight, behavior: "smooth" });
  });
}

function setBusy(value) {
  busy = value;
  $("#send-button").disabled = value || !$("#question-input").value.trim();
  $("#question-input").disabled = value;
  $("#composer").classList.toggle("is-busy", value);
}

async function sendQuestion(question = $("#question-input").value) {
  const text = question.trim();
  if (!text || busy) return;

  const conversation = currentConversation() || createConversation();
  const conversationId = conversation.id;
  const userMessage = { role: "user", content: text, time: formatTime(Date.now()) };
  conversation.messages.push(userMessage);
  if (conversation.messages.filter((message) => message.role === "user").length === 1) {
    conversation.title = text.length > 32 ? `${text.slice(0, 32).trim()}…` : text;
  }
  conversation.updatedAt = Date.now();
  $("#question-input").value = "";
  resizeInput();
  $("#welcome-content").hidden = true;
  appendMessage(userMessage);
  persistConversations();
  setBusy(true);
  showTyping();

  const history = conversation.messages.slice(0, -1).map(({ role, content }) => ({ role, content }));
  try {
    const response = await fetch("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: text, history }),
    });
    const data = await response.json();
    $("#typing-indicator")?.remove();
    if (!response.ok) throw new Error(data.error || "Something went wrong. Please try again.");
    const assistantMessage = { role: "assistant", content: data.answer, time: formatTime(Date.now()) };
    conversation.messages.push(assistantMessage);
    conversation.updatedAt = Date.now();
    if (activeConversationId === conversationId) appendMessage(assistantMessage);
    persistConversations();
  } catch (error) {
    $("#typing-indicator")?.remove();
    const assistantMessage = {
      role: "assistant",
      content: error.message || "I couldn't reach the canteen assistant. Please try again.",
      time: formatTime(Date.now()),
      error: true,
    };
    conversation.messages.push(assistantMessage);
    if (activeConversationId === conversationId) appendMessage(assistantMessage);
    persistConversations();
  } finally {
    setBusy(false);
    $("#question-input").focus();
  }
}

function resizeInput() {
  const input = $("#question-input");
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 140)}px`;
  $("#send-button").disabled = busy || !input.value.trim();
}

function renderCategoryNav() {
  const nav = $("#category-nav");
  nav.replaceChildren();
  categories.forEach((category) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.category = category;
    button.innerHTML = `<span class="nav-icon">${CATEGORY_ICONS[category] || "◌"}</span>`;
    const label = document.createElement("span");
    label.textContent = category;
    button.append(label);
    button.addEventListener("click", () => setView("menu", category));
    nav.append(button);
  });
}

function renderFilters() {
  const filters = $("#menu-filters");
  filters.replaceChildren();
  ["All items", ...categories].forEach((category) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `filter-chip${category === selectedCategory ? " selected" : ""}`;
    button.textContent = category;
    button.addEventListener("click", () => {
      selectedCategory = category;
      renderMenu();
    });
    filters.append(button);
  });
}

function foodPhoto(item) {
  const name = item.name.toLowerCase();
  if (item.category === "Breakfast & South Indian") {
    return /idli|vada/.test(name) ? "south-indian.jpg" : "dosa.jpg";
  }
  if (item.category === "Snacks & Quick Bites") return "samosa.jpg";
  if (item.category === "Vegetarian Lunch") {
    return /fried rice|noodles|ghee rice/.test(name) ? "thali.jpg" : "paneer-curry.jpg";
  }
  if (item.category === "Non-Vegetarian Specialities") return "chicken-curry.jpg";
  if (item.category === "Alfahm & Grilled Chicken") return "grilled.jpg";
  if (item.category === "Biriyani & Rice") return "biryani.jpg";
  if (item.category === "Roti & Indian Breads") return "roti.jpg";
  if (item.category === "Pasta & Continental") return "pasta.jpg";
  if (item.category === "Desserts") {
    return /ice cream|milkshake|shake/.test(name) ? "ice-cream.jpg" : "coffee-cake.jpg";
  }
  if (item.category === "Coffee & Beverages") {
    return /juice|lime|mango|watermelon|pineapple|shake|water/.test(name)
      ? "juice.jpg"
      : "latte.jpg";
  }
  return "thali.jpg";
}

function makeMenuCard(item, index) {
  const card = document.createElement("article");
  card.className = "food-card";
  card.style.setProperty("--card-delay", `${Math.min(index, 12) * 35}ms`);

  const art = document.createElement("div");
  art.className = "food-art";
  const photo = document.createElement("img");
  photo.className = "food-photo";
  photo.src = `/static/images/food/${foodPhoto(item)}`;
  photo.alt = "";
  photo.loading = "lazy";
  photo.decoding = "async";
  const photoShade = document.createElement("span");
  photoShade.className = "food-photo-shade";
  const photoCategory = document.createElement("span");
  photoCategory.className = "food-photo-category";
  photoCategory.textContent = item.category;
  art.append(photo, photoShade, photoCategory);

  const details = document.createElement("div");
  details.className = "food-details";
  const diet = document.createElement("span");
  diet.className = `diet-badge ${item.dietary}`;
  diet.innerHTML = `<i></i>${item.dietary === "veg" ? "VEG" : item.dietary === "non-veg" ? "NON-VEG" : "MENU ITEM"}`;
  const name = document.createElement("h3");
  name.textContent = item.name;
  const category = document.createElement("p");
  category.textContent = item.category;
  const footer = document.createElement("div");
  footer.className = "food-card-footer";
  const price = document.createElement("strong");
  price.innerHTML = `<small>Rs.</small> ${item.price}`;
  const ask = document.createElement("button");
  ask.type = "button";
  ask.className = "ask-price";
  ask.textContent = "Ask AI ↗";
  ask.setAttribute("aria-label", `Ask the assistant about ${item.name}`);
  ask.addEventListener("click", () => {
    setView("chat");
    sendQuestion(`What is the price of ${item.name}?`);
  });
  footer.append(price, ask);
  details.append(diet, name, category, footer);
  card.append(art, details);
  return card;
}

function renderMenu() {
  renderFilters();
  const search = $("#menu-search").value.trim().toLowerCase();
  const filtered = menuItems.filter((item) => {
    const matchesCategory = selectedCategory === "All items" || item.category === selectedCategory;
    const matchesSearch = `${item.name} ${item.category}`.toLowerCase().includes(search);
    return matchesCategory && matchesSearch;
  });
  const results = $("#menu-results");
  $("#menu-total").textContent = menuItems.length;
  results.replaceChildren();
  $("#item-count").textContent = `${filtered.length} ${filtered.length === 1 ? "dish" : "dishes"}`;
  $("#menu-empty").hidden = filtered.length !== 0;

  const grouped = categories
    .map((category) => ({
      category,
      items: filtered.filter((item) => item.category === category),
    }))
    .filter((group) => group.items.length);
  let itemIndex = 0;
  grouped.forEach(({ category, items }) => {
    const section = document.createElement("section");
    section.className = "menu-category-section";
    const heading = document.createElement("div");
    heading.className = "menu-category-heading";
    const icon = document.createElement("span");
    icon.textContent = CATEGORY_EMOJIS[category] || "🍽️";
    const label = document.createElement("div");
    const title = document.createElement("h2");
    title.textContent = category;
    const count = document.createElement("span");
    count.textContent = `${items.length} ${items.length === 1 ? "item" : "items"}`;
    label.append(title, count);
    heading.append(icon, label);
    const grid = document.createElement("div");
    grid.className = "food-grid";
    items.forEach((item) => grid.append(makeMenuCard(item, itemIndex++)));
    section.append(heading, grid);
    results.append(section);
  });
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 3000);
}

function closeMobileNav() {
  $("#sidebar").classList.remove("open");
  $("#mobile-scrim").classList.remove("visible");
}

function clearCurrentChat() {
  const conversation = currentConversation();
  if (!conversation?.messages.length) {
    showToast("This conversation is already clear.");
    return;
  }
  conversation.messages = [];
  conversation.title = "New conversation";
  $("#welcome-content").hidden = false;
  $("#message-list").replaceChildren();
  persistConversations();
}

async function loadMenu() {
  try {
    const response = await fetch("/api/menu");
    if (!response.ok) throw new Error("Menu could not be loaded.");
    const data = await response.json();
    menuItems = data.items;
    categories = [...new Set(menuItems.map((item) => item.category))];
    renderCategoryNav();
    renderMenu();
  } catch {
    showToast("The menu could not be loaded. Please refresh the page.");
  }
}

$("#send-button").addEventListener("click", () => sendQuestion());
$("#question-input").addEventListener("input", resizeInput);
$("#question-input").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendQuestion();
  }
});
$$(".suggestion-card").forEach((card) => {
  card.addEventListener("click", () => sendQuestion(card.dataset.question));
});
$$(".nav-link[data-view]").forEach((button) => {
  button.addEventListener("click", () => setView(button.dataset.view));
});
$("#new-chat").addEventListener("click", () => {
  createConversation();
  renderConversation();
  setView("chat");
  $("#question-input").focus();
});
$("#clear-chat").addEventListener("click", clearCurrentChat);
$("#clear-history").addEventListener("click", () => {
  conversations = [];
  const conversation = createConversation();
  activeConversationId = conversation.id;
  renderConversation();
  showToast("Your chat history has been cleared.");
});
$("#menu-search").addEventListener("input", renderMenu);
$("#about-chat-cta").addEventListener("click", () => setView("chat"));
$("#feedback-button").addEventListener("click", () => {
  showToast("Share feedback with the ASIET canteen management.");
});
$("#mobile-menu").addEventListener("click", () => {
  $("#sidebar").classList.add("open");
  $("#mobile-scrim").classList.add("visible");
});
$("#mobile-scrim").addEventListener("click", closeMobileNav);
document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    createConversation();
    renderConversation();
    setView("chat");
    $("#question-input").focus();
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "f" && activeView === "menu") {
    event.preventDefault();
    $("#menu-search").focus();
  }
  if (event.key === "Escape") closeMobileNav();
});

renderHistory();
renderConversation();
loadMenu();
