// يحل محل خادم الأسعار السابق: القراءة من ملفات data/ والكتابة إليها عبر GitHub API.
(() => {
  const REPO='sh3ban114-pixel/imora', BRANCH='main', TOKEN_KEY='imora-github-token';
  const base=new URL(window.IMORA_BASE||new URL('.',document.currentScript.src),location.href);
  const api=name=>'https://api.github.com/repos/'+REPO+'/contents/data/'+name+'.json';
  const token=()=>{try{return localStorage.getItem(TOKEN_KEY)||''}catch{return ''}};
  const headers=()=>({Accept:'application/vnd.github+json',Authorization:'Bearer '+token()});
  const decode=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0)));
  const encode=s=>{let out='';for(const b of new TextEncoder().encode(s))out+=String.fromCharCode(b);return btoa(out)};
  // الصفحات التي تحمّل admin.js فقط (لوحة التشغيل) تقرأ مباشرة من GitHub لترى آخر حفظ فورًا.
  const direct=()=>window.IMORA_ADMIN&&token();
  async function load(name){
    const res=await fetch(api(name)+'?ref='+BRANCH,{headers:headers(),cache:'no-store'});
    if(res.status===401)throw Error('رمز GitHub غير صالح أو منتهٍ. أعد الربط.');
    if(!res.ok)throw Error('تعذّر الوصول إلى مستودع الأسعار في GitHub.');
    const file=await res.json();
    return {sha:file.sha,value:JSON.parse(decode(file.content))};
  }
  async function readPublic(name,stamp=Date.now()){
    const res=await fetch(new URL('data/'+name+'.json?t='+stamp,base),{cache:'no-store'});
    if(!res.ok)throw Error('تعذّر تحميل الأسعار.');
    return res.json();
  }
  async function read(name){
    return direct()?(await load(name)).value:readPublic(name,Math.floor(Date.now()/60000));
  }
  let queue=Promise.resolve();
  function update(name,message,change){
    const run=async()=>{
      if(!token())throw Error('اربط GitHub أولًا من زر «البيانات والربط» لنشر التعديل.');
      for(let attempt=0;attempt<4;attempt++){
        const {sha,value}=await load(name);
        const before=JSON.stringify(value);
        change(value);
        if(JSON.stringify(value)===before)return;
        const res=await fetch(api(name),{method:'PUT',headers:headers(),body:JSON.stringify({message,sha,branch:BRANCH,content:encode(JSON.stringify(value,null,2)+'\n')})});
        if(res.ok)return;
        if(res.status===409){await new Promise(r=>setTimeout(r,600*(attempt+1)));continue}
        if(res.status===403||res.status===404)throw Error('الرمز لا يملك صلاحية الكتابة (Contents: Read and write) على المستودع.');
        throw Error('تعذّر حفظ التعديل في GitHub.');
      }
      throw Error('تعارض في الحفظ. أعد المحاولة.');
    };
    const result=queue.then(run);queue=result.catch(()=>{});return result;
  }
  window.ImoraStore={REPO,TOKEN_KEY,token,read,readPublic,update,load};
})();
