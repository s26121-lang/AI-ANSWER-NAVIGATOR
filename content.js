chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "GET_PAGE_TEXT") {
    const text = (document.body?.innerText || "").slice(0, 60000);
    sendResponse({text, title: document.title});
    return true;
  }
  if (message.type === "HIGHLIGHT_TEXT") {
    highlightText(message.text);
    sendResponse({ok: true});
    return true;
  }
});

function highlightText(target) {
  if (!target) return;
  clearHighlight();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|INPUT)$/i.test(parent.tagName)) return NodeFilter.FILTER_REJECT;
      return node.nodeValue.includes(target.slice(0, Math.min(45, target.length))) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    }
  });
  const node = walker.nextNode();
  if (!node) return;
  const mark = document.createElement("mark");
  mark.dataset.answerNavigator = "true";
  mark.style.cssText = "background:#7df4ff!important;color:#061522!important;outline:3px solid #24cde8!important;border-radius:3px!important;padding:2px!important";
  const range = document.createRange();
  const needle = target.slice(0, Math.min(45, target.length));
  const start = node.nodeValue.indexOf(needle);
  if (start < 0) return;
  range.setStart(node, start);
  range.setEnd(node, Math.min(node.nodeValue.length, start + needle.length));
  try {
    range.surroundContents(mark);
    mark.scrollIntoView({behavior:"smooth", block:"center"});
  } catch {}
}
function clearHighlight() {
  document.querySelectorAll('mark[data-answer-navigator="true"]').forEach(mark => {
    const parent = mark.parentNode;
    if (!parent) return;
    parent.replaceChild(document.createTextNode(mark.textContent), mark);
    parent.normalize();
  });
}