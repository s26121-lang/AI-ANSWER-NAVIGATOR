const $ = id => document.getElementById(id);
let cachedPage = null;
function setStatus(message){ $("status").textContent = message; }
function esc(value){ return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
async function getActiveTab(){
  const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
  if(!tab?.id) throw new Error("現在のタブを取得できません。");
  if(!/^https?:/.test(tab.url || "")) throw new Error("このページは読み取れません。通常のWebページを開いてください。");
  return tab;
}
async function scanTab(tab){
  setStatus("ページ・フレーム・画像情報を調査中…");
  let frameResults=[];
  try{
    frameResults=await chrome.scripting.executeScript({target:{tabId:tab.id,allFrames:true},func:()=>{
      const clean=s=>(s||"").replace(/\s+/g," ").trim(),parts=[];
      const add=s=>{const v=clean(s);if(v&&!parts.includes(v))parts.push(v);};
      add(document.title);
      document.querySelectorAll("h1,h2,h3,h4,h5,p,li,td,th,caption,figcaption,label,button,[role='heading'],[aria-label],input,textarea,select").forEach(el=>{
        if(el.matches("input,textarea,select")){
          add(el.getAttribute("aria-label"));add(el.getAttribute("placeholder"));
          if(el.labels)Array.from(el.labels).forEach(label=>add(label.innerText));
          if(el.value)add(el.value);
        }else add(el.innerText||el.getAttribute("aria-label"));
      });
      add(document.body?.innerText||"");
      const images=Array.from(document.images).filter(img=>{const r=img.getBoundingClientRect();return r.width>45&&r.height>30;}).slice(0,80).map((img,i)=>{
        const r=img.getBoundingClientRect();
        return {index:i+1,alt:clean(img.alt),title:clean(img.title),width:img.naturalWidth||Math.round(r.width),height:img.naturalHeight||Math.round(r.height),src:img.currentSrc||img.src||"",visible:r.width>0&&r.height>0};
      });
      const canvases=Array.from(document.querySelectorAll("canvas")).map((c,i)=>({index:i+1,width:c.width,height:c.height}));
      const pdf=document.querySelectorAll("embed[type='application/pdf'],object[type='application/pdf'],iframe[src*='.pdf']").length;
      return {title:document.title,url:location.href,text:parts.join("\n"),images,canvases,pdf};
    }});
  }catch(err){throw new Error("ページへのアクセスに失敗しました。拡張機能を再読み込みし、ページも再読み込みしてください。詳細: "+err.message);}
  const frames=frameResults.map(x=>x.result).filter(Boolean);
  if(!frames.length)throw new Error("読み取れる領域がありません。Chromeの設定ページや保護されたページでは使えません。");
  const text=frames.map((f,i)=>"【領域 "+(i+1)+"】"+f.title+"\n"+f.text).join("\n\n").slice(0,180000);
  const images=frames.flatMap(f=>f.images||[]),canvases=frames.flatMap(f=>f.canvases||[]);
  cachedPage={text,title:tab.title,url:tab.url,images,canvases,pdf:frames.some(f=>f.pdf>0),frames:frames.length};
  await chrome.storage.local.set({lastPageText:text,lastPageTitle:tab.title,lastScanAt:Date.now()});
  return cachedPage;
}
$("scan").addEventListener("click",async()=>{
  try{
    const tab=await getActiveTab(),page=await scanTab(tab);
    $("result-title").textContent="SCAN REPORT";$("count").textContent=page.text.length.toLocaleString()+"文字";
    const imageNote=page.images.length?page.images.length+"枚の画像を検出":"画像なし";
    const canvasNote=page.canvases.length?"／"+page.canvases.length+"個のCanvasを検出":"";
    $("results").innerHTML='<article class="hit"><strong>読み取りレポート</strong><div>ページ文字数：'+page.text.length.toLocaleString()+'<br>読み取り領域：'+page.frames+'<br>'+imageNote+canvasNote+'</div><small>画像が検出されても、画像内の文字を認識したわけではありません。</small></article>'+
      (page.images.length?'<article class="hit"><strong>検出した画像（最大12枚）</strong>'+page.images.slice(0,12).map(im=>'<div class="image-row">'+im.index+'. '+esc(im.alt||im.title||"説明なしの画像")+' <small>'+im.width+'×'+im.height+'</small></div>').join("")+'</article>':"");
    setStatus("読み取り完了。"+imageNote+canvasNote);
  }catch(e){setStatus(e.message);}
});
$("find").addEventListener("click",async()=>{
  const query=$("question").value.trim();if(!query){setStatus("問題文かキーワードを入力してね。");return;}
  try{
    if(!cachedPage){const stored=await chrome.storage.local.get(["lastPageText","lastPageTitle"]);if(stored.lastPageText)cachedPage={text:stored.lastPageText,title:stored.lastPageTitle};}
    if(!cachedPage){const tab=await getActiveTab();await scanTab(tab);}
    if(/答え|空欄|穴埋め|埋めて/.test(query)){showBlankCandidates(cachedPage.text);return;}
    const terms=query.toLowerCase().split(/[\s、。！？?!,.「」『』（）()]+/).filter(t=>t.length>=1);
    const blocks=cachedPage.text.split(/\n+/).map(s=>s.trim()).filter(s=>s.length>3);
    const scored=blocks.map((line,index)=>({line,index,score:terms.reduce((n,t)=>n+(line.toLowerCase().includes(t)?(t.length>2?2:1):0),0)}))
      .filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.index-b.index).slice(0,12);
    showEvidence(scored);
  }catch(e){setStatus(e.message);}
});
function showBlankCandidates(text){
  $("result-title").textContent="BLANK & QUESTION FINDER";
  const lines=text.split(/\n+/).map(s=>s.trim()).filter(Boolean);
  const rules=[/[□■▢▭＿_]{1,}/g,/（\s*）|\(\s*\)|【\s*】|\[\s*\]/g,/(?:空欄|穴埋め|次の\s*問い|問いに答え|理由を答え|説明しなさい|書きなさい|まとめなさい)/g,/(?:\d+[.)．、]\s*$|[:：]\s*$)/g];
  const results=[];
  lines.forEach((line,i)=>{if(rules.some(re=>{re.lastIndex=0;return re.test(line);})){const context=[lines[i-1],line,lines[i+1]].filter(Boolean).join(" ");if(context&&!results.includes(context))results.push(context);}});
  $("count").textContent=results.length+"候補";
  if(!results.length){$("results").innerHTML='<p class="empty">文字データから空欄らしい場所を見つけられなかったよ。画像やPDFの中の空欄はOCRが必要です。画像を検出できていても、まだ中身は読めていません。</p>';setStatus("文字データ内に空欄候補はありません。画像プリントはOCR未対応です。");return;}
  $("results").innerHTML=results.slice(0,15).map((s,i)=>'<article class="hit"><strong>候補 '+(i+1)+'</strong><div>'+esc(s)+'</div><small>前後の文章から問題を確認してね。答えの自動生成はまだ接続されていません。</small></article>').join("");
  setStatus(results.length+"件の空欄・設問候補を見つけたよ。");
}
function showEvidence(items){
  $("result-title").textContent="RELATED EVIDENCE";$("count").textContent=items.length+"件";
  if(!items.length){$("results").innerHTML='<p class="empty">一致する文章が見つからなかったよ。問題文の中から短いキーワードを試してね。</p>';setStatus("関連する文章が見つかりませんでした。");return;}
  $("results").innerHTML=items.map((x,i)=>'<article class="hit"><strong>根拠候補 '+(i+1)+' ・一致度 '+x.score+'</strong><div>'+esc(x.line.slice(0,700))+'</div></article>').join("");
  setStatus("関連する文章を見つけたよ。候補を読んで根拠を確認してね。");
}
