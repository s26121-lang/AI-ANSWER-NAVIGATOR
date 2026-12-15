chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "GET_PAGE_TEXT") {
    const text = collectPageText();
    sendResponse({text, title: document.title, images: collectImageDescriptions()});
    return true;
  }
  if (message.type === "HIGHLIGHT_TEXT") {
    highlightText(message.text);
    sendResponse({ok: true});
    return true;
  }
});

function collectPageText() {
  const parts = [];
  const add = value => {
    const clean = (value || "").replace(/\\s+/g, " ").trim();
    if (clean && !parts.includes(clean)) parts.push(clean);
  };
  // Usually more useful than innerText alone: tables, labels, form hints and accessibility text.
  document.querySelectorAll("h1,h2,h3,h4,p,li,td,th,caption,figcaption,label,button,[role='heading'],[aria-label],input,textarea,select").forEach(el => {
    if (el.matches("input,textarea,select")) {
      add(el.getAttribute("aria-label"));
      add(el.getAttribute("placeholder"));
      add(el.labels ? Array.from(el.labels).map(x => x.innerText).join(" ") : "");
      if (el.value) add(el.value);
    } else {
      add(el.innerText || el.getAttribute("aria-label"));
    }
  });
  add(document.body?.innerText || "");
  document.querySelectorAll("img").forEach(img => {
    add(img.alt);
    add(img.getAttribute("aria-label"));
    add(img.title);
  });
  document.querySelectorAll("svg title,canvas[aria-label]").forEach(el => add(el.textContent || el.getAttribute("aria-label")));
  return parts.join("\\n").slice(0, 100000);
}

function collectImageDescriptions() {
  return Array.from(document.images).filter(img => img.getBoundingClientRect().width > 40 && img.getBoundingClientRect().height > 25)
    .slice(0, 30).map(img => ({alt: img.alt || "", title: img.title || "", width: Math.round(img.naturalWidth), height: Math.round(img.naturalHeight)}));
}

function highlightText(target) {
  if (!target) return;
  clearHighlight();
  const needle = target.slice(0, Math.min(45, target.length));
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|INPUT)$/i.test(parent.tagName)) return NodeFilter.FILTER_REJECT;
      return node.nodeValue.includes(needle) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    }
  });
  const node = walker.nextNode();
  if (!node) return;
  const start = node.nodeValue.indexOf(needle);
  const mark = document.createElement("mark");
  mark.dataset.answerNavigator = "true";
  mark.style.cssText = "background:#7df4ff!important;color:#061522!important;outline:3px solid #24cde8!important;border-radius:3px!important;padding:2px!important";
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, Math.min(node.nodeValue.length, start + needle.length));
  try { range.surroundContents(mark); mark.scrollIntoView({behavior:"smooth", block:"center"}); } catch {}
}
function clearHighlight() {
  document.querySelectorAll('mark[data-answer-navigator="true"]').forEach(mark => {
    const parent = mark.parentNode;
    if (!parent) return;
    parent.replaceChild(document.createTextNode(mark.textContent), mark);
    parent.normalize();
  });
}