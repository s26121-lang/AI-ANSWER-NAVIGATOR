const $ = (id) => document.getElementById(id);
let currentTabId = null;

async function activeTab() {
  const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
  if (!tab?.id) throw new Error("現在のタブを取得できません。");
  currentTabId = tab.id;
  return tab;
}
function setStatus(message) { $("status").textContent = message; }

$("scan").addEventListener("click", async () => {
  try {
    const tab = await activeTab();
    setStatus("ページを読み取り中…");
    const response = await chrome.tabs.sendMessage(tab.id, {type: "GET_PAGE_TEXT"});
    if (!response?.text) throw new Error("このページから文章を取得できませんでした。");
    await chrome.storage.local.set({lastPageText: response.text, lastPageTitle: response.title});
    setStatus(`読み取り完了：${response.text.length.toLocaleString()}文字`);
    $("results").innerHTML = `<p class="empty">「${escapeHtml(response.title || "ページ")}」を読み取ったよ。調べたい問題を入力して検索してね。</p>`;
  } catch (e) {
    setStatus(e.message + " ページを再読み込みして試してね。");
  }
});

$("find").addEventListener("click", async () => {
  const question = $("question").value.trim();
  if (!question) { setStatus("問題やキーワードを入力してね。"); return; }
  try {
    const tab = await activeTab();
    const stored = await chrome.storage.local.get(["lastPageText"]);
    let pageText = stored.lastPageText;
    if (!pageText) {
      const response = await chrome.tabs.sendMessage(tab.id, {type: "GET_PAGE_TEXT"});
      pageText = response?.text || "";
    }
    const terms = question.toLowerCase().split(/[\\s、。！？?!,.「」『』（）()]+/).filter(x => x.length >= 2);
    const blocks = pageText.split(/\\n+/).map(x => x.trim()).filter(x => x.length > 12);
    const scored = blocks.map((text, index) => ({
      text, index,
      score: terms.reduce((n, term) => n + (text.toLowerCase().includes(term) ? 1 : 0), 0)
    })).filter(x => x.score > 0).sort((a,b) => b.score-a.score).slice(0,5);
    $("count").textContent = `${scored.length}件`;
    if (!scored.length) {
      $("results").innerHTML = '<p class="empty">一致する文章が見つからなかったよ。短いキーワードに変えてみてね。</p>';
      return;
    }
    $("results").innerHTML = scored.map((x,i) => `<article class="hit"><strong>候補 ${i+1}</strong><div>${escapeHtml(x.text.slice(0,420))}${x.text.length>420?"…":""}</div><button data-index="${x.index}">ページ上の場所を確認</button></article>`).join("");
    $("results").querySelectorAll("button").forEach(btn => btn.addEventListener("click", async () => {
      await chrome.tabs.sendMessage(tab.id, {type:"HIGHLIGHT_TEXT", text: scored[Number(btn.dataset.index)].text});
      setStatus("関連箇所をページ上で強調したよ。");
    }));
    setStatus("関連しそうな文章を見つけたよ。内容を確認してね。");
  } catch (e) { setStatus(e.message); }
});
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }