const $ = id => document.getElementById(id);
let currentTabId = null;
async function activeTab() {
  const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
  if (!tab?.id) throw new Error("現在のタブを取得できません。");
  currentTabId=tab.id; return tab;
}
function setStatus(s){$("status").textContent=s;}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
async function readPage(tab){
  const response=await chrome.tabs.sendMessage(tab.id,{type:"GET_PAGE_TEXT"});
  if(!response?.text) throw new Error("ページの文章を取得できませんでした。");
  await chrome.storage.local.set({lastPageText:response.text,lastPageTitle:response.title});
  return response;
}
$("scan").addEventListener("click",async()=>{
  try{
    const tab=await activeTab();setStatus("ページ内の文章・表・入力欄を確認中…");
    const r=await readPage(tab);
    const imgCount=r.images?.length||0;
    setStatus(`読み取り完了：${r.text.length.toLocaleString()}文字／画像${imgCount}枚を確認`);
    $("results").innerHTML=`<p class="empty">「${escapeHtml(r.title||"ページ")}」から文章を集めたよ。画像そのものの文字はまだOCR未対応だよ。</p>`;
  }catch(e){setStatus(e.message+" ページを再読み込みして試してね。");}
});
$("find").addEventListener("click",async()=>{
  const q=$("question").value.trim();
  if(!q){setStatus("問題や「答え」と入力してね。");return;}
  try{
    const tab=await activeTab();
    let data=await chrome.storage.local.get(["lastPageText"]);
    let pageText=data.lastPageText;
    if(!pageText){const r=await readPage(tab);pageText=r.text;}
    if(/答え|空欄|穴埋め/.test(q)){showBlanks(pageText);return;}
    const terms=q.toLowerCase().split(/[\s、。！？?!,.「」『』（）()]+/).filter(x=>x.length>=2);
    const blocks=pageText.split(/\n+/).map(x=>x.trim()).filter(x=>x.length>8);
    const scored=blocks.map((text,index)=>({text,index,score:terms.reduce((n,t)=>n+(text.toLowerCase().includes(t)?1:0),0)}))
      .filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,8);
    renderMatches(scored,tab);
  }catch(e){setStatus(e.message);}
});
function showBlanks(text){
  $("result-title").textContent="BLANK DETECTION";
  const lines=text.split(/\n+/).map(x=>x.trim()).filter(Boolean);
  const patterns=[/□{1,}|■{1,}|＿{1,}|_{2,}/g,/（\s*）|\(\s*\)/g,/空欄|[？?]{2,}/g];
  const found=[];
  lines.forEach((line,i)=>{
    if(patterns.some(re=>re.test(line))){
      const context=[lines[i-1],line,lines[i+1]].filter(Boolean).join(" ");
      if(!found.includes(context))found.push(context);
    }
  });
  $("count").textContent=found.length+"か所";
  if(!found.length){
    $("results").innerHTML='<p class="empty">読み取れた文章の中に空欄記号が見つからなかったよ。画像プリントの場合はOCRが必要なので、今の版では検出できないことがあるよ。</p>';
    setStatus("空欄らしい記号は見つからなかったよ。");
    return;
  }
  $("results").innerHTML=found.slice(0,10).map((s,i)=>`<article class="hit"><strong>空欄候補 ${i+1}</strong><div>${escapeHtml(s)}</div><small>前後の文章を手がかりとして確認してね。</small></article>`).join("")+
    '<p class="notice">今の版は空欄の場所と周辺の手がかりを探す段階だよ。正確な答えを自動生成するには、画像OCRとAI接続が必要だよ。</p>';
  setStatus("空欄候補と前後の文章を表示したよ。");
}
function renderMatches(items,tab){
  $("result-title").textContent="FOUND EVIDENCE";$("count").textContent=items.length+"件";
  if(!items.length){$("results").innerHTML='<p class="empty">関連する文章が見つからなかったよ。短いキーワードに変えてみてね。</p>';return;}
  $("results").innerHTML=items.map((x,i)=>`<article class="hit"><strong>候補 ${i+1}</strong><div>${escapeHtml(x.text.slice(0,420))}${x.text.length>420?"…":""}</div><button data-index="${i}">ページ上の場所を確認</button></article>`).join("");
  $("results").querySelectorAll("button").forEach(btn=>btn.addEventListener("click",async()=>{
    await chrome.tabs.sendMessage(tab.id,{type:"HIGHLIGHT_TEXT",text:items[Number(btn.dataset.index)].text});
    setStatus("関連箇所をページ上で強調したよ。");
  }));
  setStatus("関連しそうな文章を見つけたよ。内容を確認してね。");
}