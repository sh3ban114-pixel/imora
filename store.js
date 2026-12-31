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
  const expired=()=>Object.assign(Error('رمز GitHub لم يعد صالحًا. أنشئ رمزًا جديدًا واربطه.'),{expired:true});
  async function load(name){
    const res=await fetch(api(name)+'?ref='+BRANCH,{headers:headers(),cache:'no-store'});
    if(res.status===401)throw expired();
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
        if(res.status===401)throw expired();
        if(res.status===403||res.status===404)throw Error('الرمز لا يملك صلاحية الكتابة (Contents: Read and write) على المستودع.');
        throw Error('تعذّر حفظ التعديل في GitHub.');
      }
      throw Error('تعارض في الحفظ. أعد المحاولة.');
    };
    const result=queue.then(run);queue=result.catch(()=>{});return result;
  }
  // يتأكد من صلاحية الكتابة دون تغيير أي ملف: البصمة الوهمية تجعل GitHub يرفض الحفظ دائمًا.
  async function canWrite(){
    const res=await fetch(api('catalog'),{method:'PUT',headers:headers(),body:JSON.stringify({message:'check',sha:'0'.repeat(40),branch:BRANCH,content:'e30='})});
    if(res.status===401)throw expired();
    if(res.status===403||res.status===404)throw Error('الرمز صحيح لكنه لا يملك صلاحية الحفظ. أنشئه من جديد مع اختيار مستودع imora وصلاحية Contents: Read and write.');
  }
  // النشر دون رمز: صفحة GitHub جاهزة يرسلها صاحب المستودع، ثم يطبقها publish-prices.yml.
  function requestUrl(ops,title){
    return 'https://github.com/'+REPO+'/issues/new?title='+encodeURIComponent(title)+'&body='+encodeURIComponent('اضغط الزر الأخضر Create لإرسال التحديث. لا تغيّر النص التالي.\n\n```imora\n'+encode(JSON.stringify(ops))+'\n```');
  }
  // حفظ بيانات مشفّرة: النص الطويل يُنسخ بدل وضعه في الرابط.
  const dataBody=blob=>'اضغط الزر الأخضر Create للحفظ. النص التالي مشفّر، لا تغيّره.\n\n```imora-data\n'+blob+'\n```';
  function dataUrl(blob,title){
    const start='https://github.com/'+REPO+'/issues/new?title='+encodeURIComponent(title)+'&body=',full=start+encodeURIComponent(dataBody(blob));
    return full.length<=7500?{url:full}:{url:start,paste:dataBody(blob)};
  }
  async function readBlob(name){
    const res=await fetch(new URL('data/'+name+'?t='+Date.now(),base),{cache:'no-store'});
    if(res.status===404)return null;if(!res.ok)throw Error('تعذّر الوصول إلى النسخة المحفوظة.');return (await res.text()).trim();
  }
  window.ImoraStore={dataUrl,readBlob,requestUrl,canWrite,REPO,TOKEN_KEY,token,read,readPublic,update,load};
})();
