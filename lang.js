// ============================================================
//  lang.js —— 中英文切换，主屏和手机页共用。文案本身在 config.js 的 TEXT
// ============================================================

let lang = initialLanguage();   // "zh" 或 "en"

// 优先级：网址 ?lang= → 上次的选择 → config 里的默认值
function initialLanguage() {
  let saved = null;
  try { saved = localStorage.getItem("lang"); } catch { /* 浏览器禁用了存储，忽略 */ }
  const wanted = [new URLSearchParams(location.search).get("lang"), saved, CONFIG.DEFAULT_LANG];
  return wanted.find((l) => l === "zh" || l === "en") || "zh";
}

// 取当前语言的文案，并把 {user} 这类占位符换成实际内容
function textOf(key, values = {}) {
  return CONFIG.TEXT[lang][key].replace(/\{(\w+)\}/g, (_, name) => values[name]);
}

// 把页面上所有带 data-text 的元素换成当前语言
function applyPageText() {
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  document.title = textOf("TITLE").replace("\n", " ");
  for (const el of document.querySelectorAll("[data-text]")) el.textContent = textOf(el.dataset.text);
}

function toggleLang() {
  lang = lang === "zh" ? "en" : "zh";
  try { localStorage.setItem("lang", lang); } catch { /* 忽略 */ }
}
