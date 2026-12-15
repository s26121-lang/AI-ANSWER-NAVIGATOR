const $ = id => document.getElementById(id);
let currentTabId = null;
async function activeTab() {
  const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
  if (!tab?.id) throw new Error("現在のタブを取得できません。");
  currentTabId=tab.id; return tab;
}
function setStatus(s){$("status").textContent=s;}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}

// Read each accessible frame separately. Some worksheet viewers place the document in an iframe.
async function readPage(tab){
  const frames=await chrome.scripting.executeScript({
    target:{tabId:tab.id,allFrames:true},
    func:()=>{
      const parts=[];
      const add=v=>{const s=(v||"").replace(/\\s+/g," ").trim();if(s&&!parts.includes(s))parts.push(s);};
      add(document.title);
      document.querySelectorAll("h1,h2,h3,h4,p,li,td,th,caption,figcaption,label,button,[role='heading'],[aria-label],input,textarea,select").forEach(el=>{
        if(el.matches("input,textarea,select")){
          add(el.getAttribute("aria-label"));add(el.getAttribute("placeholder"));
          if(el.labels)add(Array.from(el.labels).map(x=>x.innerText).join(" "));
          if(el.value)add(el.value);
        }else add(el.innerText||el.getAttribute("aria-label"));
      });
      add(document.body?.innerText||"");
      document.querySelectorAll("img").forEach(img=>{add(img.alt);add(img.title);});
      return {title:document.title,text:parts.join("\\n"),url:location.href};
    }
  });
  const valid=frames.map(x=>x.result).filter(x=>x?.text);
  const combined=valid.map((x,i)=>`[フレーム${i+1}] ${x.title}\\n${x.text}`).join("\\n\\n").slice(0,120000);
  if(!combined.trim())throw new Error("ページ内の文章を取得できませんでした。画像・PDF・キャンバス表示はOCRが必要な場合があります。");
  await chrome.storage.local.set({lastPageText:combined,lastPageTitle:tab.title});
  return {text:combined,title:tab.title,frameCount:valid.length};
}
$("scan").addEventListener("click",async()=>{
  try{
    const tab=await activeTab();setStatus("ページと埋め込みフレームを読み取り中…");
    const r=await readPage(tab);
    setStatus(`読み取り完了：${r.text.length.toLocaleString()}文字／${r.frameCount}領域`);
    $("results").innerHTML=`<p class="empty">ページと読み取り可能なフレームから文章を集めたよ。画像として表示された文字はまだOCR未対応だよ。</p>`;
  }catch(e){setStatus(e.message);}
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
    const terms=q.toLowerCase().split(/[\\s、。！？?!,.「」『』（）()]+/).filter(x=>x.length>=2);
    const blocks=pageText.split(/\\n+/).map(x=>x.trim()).filter(x=>x.length>8);
    const scored=blocks.map((text,index)=>({text,index,score:terms.reduce((n,t)=>n+(text.toLowerCase().includes(t)?1:0),0)}))
      .filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,8);
    renderMatches(scored,tab);
  }catch(e){setStatus(e.message);}
});
function showBlanks(text){
  $("result-title").textContent="BLANK DETECTION";
  const lines=text.split(/\\n+/).map(x=>x.trim()).filter(Boolean);
  const patterns=[/□{1,}|■{1,}|＿{1,}|_{2,}/g,/（\\s*）|\\(\\s*\\)/g,/空欄|[？?]{2,}/g];
  const found=[];
  lines.forEach((line,i)=>{if(patterns.some(re=>re.test(line))){const context=[lines[i-1],line,lines[i+1]].filter(Boolean).join(" ");if(!found.includes(context))found.push(context);}});
  $("count").textContent=found.length+"か所";
  if(!found.length){$("results").innerHTML='<p class="empty">空欄記号は見つからなかったよ。画像・PDFのプリントはOCRが必要だよ。</p>';setStatus("空欄らしい記号は見つからなかったよ。");return;}
  $("results").innerHTML=found.slice(0,10).map((s,i)=>`<article class="hit"><strong>空欄候補 ${i+1}</strong><div>${escapeHtml(s)}</div><small>前後の文章を手がかりとして確認してね。</small></article>`).join("")+'<p class="notice">ここでは空欄候補を探しているよ。AIが正解を生成する機能はまだ未実装だよ。</p>';
  setStatus("空欄候補と前後の文章を表示したよ。");
}
function renderMatches(items,tab){
  $("result-title").textContent="FOUND EVIDENCE";$("count").textContent=items.length+"件";
  if(!items.length){$("results").innerHTML='<p class="empty">関連する文章が見つからなかったよ。短いキーワードに変えてみてね。</p>';return;}
  $("results").innerHTML=items.map((x,i)=>`<article class="hit"><strong>候補 ${i+1}</strong><div>${escapeHtml(x.text.slice(0,420))}${x.text.length>420?"…":""}</div></article>`).join("");
  setStatus("関連しそうな文章を見つけたよ。");
}