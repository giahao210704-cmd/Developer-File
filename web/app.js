const el = id => document.getElementById(id);
const store = 'forma-hcm-apps-v1';
const apps = JSON.parse(localStorage.getItem(store) || '{}');
let active = localStorage.getItem('forma-last');
let group = 'Tất cả';
let ai = false;
const legacy = JSON.parse(localStorage.getItem('forma-workspace-v1') || 'null');
if (legacy && !apps.operations) {
  apps.operations = {name:legacy.title, brief:legacy.brief, live:legacy.live, sections:legacy.sections, result:legacy.report};
  active = 'operations';
}
function save() {
  localStorage.setItem(store, JSON.stringify(apps));
  localStorage.setItem('forma-last',active);
}
function button(text, action) {
  const item = document.createElement('button');
  item.textContent = text;
  item.onclick = action;
  return item;
}
function library() {
  el('landing').hidden = false;
  el('editor').hidden = true;
  el('resume').hidden = !apps[active];
  el('catalog').replaceChildren();
  for (const spec of catalog.filter(s => (group==='Tất cả' || group===s.group) && (s.title+' '+s.desc).toLowerCase().includes(el('search').value.trim().toLowerCase()))) {
    const card = button('',()=>openApp(spec.id));
    card.className = 'card '+spec.color;
    card.innerHTML = '<div class="cardTop"><i>'+spec.glyph+'</i><small>'+spec.group+'</small></div><h3>'+spec.title+'</h3><p>'+spec.desc+'</p><strong>Mở Builder ↗</strong>';
    el('catalog').append(card);
  }
  if (!el('catalog').children.length) el('catalog').textContent = 'Không tìm thấy ứng dụng.';
}
function openApp(id) {
  active = id;
  const spec = catalog.find(s=>s.id===id);
  const app = apps[id] ||= {name:spec.title,brief:spec.instruction,sections:[],live:false};
  save();
  el('landing').hidden = true;
  el('editor').hidden = false;
  el('mode').textContent = app.live?'ĐÃ XUẤT BẢN CỤC BỘ':'BUILDER / BẢN NHÁP';
  el('title').textContent = app.name;
  for (const field of ['name','brief']) {
    el(field).value = app[field];
    el(field).readOnly = app.live;
    el(field).oninput = ()=>{app[field]=el(field).value; el('title').textContent=app.name; save();};
  }
  el('add').hidden = app.live;
  el('publish').textContent = app.live?'Chỉnh sửa':'Xuất bản cục bộ';
  el('sections').replaceChildren();
  for (const section of app.sections) {
    const label = document.createElement('label');
    label.textContent = section.name;
    const area = document.createElement('textarea');
    area.value = section.content;
    area.readOnly = app.live;
    area.oninput = ()=>{section.content=area.value;save();};
    label.append(area); el('sections').append(label);
  }
  el('fields').replaceChildren();
  spec.fields.forEach((name,index)=>{
    const label = document.createElement('label');
    label.textContent = name;
    const input = document.createElement(spec.numbers?.includes(index)?'input':'textarea');
    if (input.tagName==='INPUT') {
      input.type='number'; input.min=index===(id==='goals'?1:0)?1:0; input.max=1000000;
    }
    input.required=true; input.maxLength=2000;
    input.value=(app.values || spec.sample)[index];
    input.oninput=()=>{app.values=values();save();};
    label.append(input);el('fields').append(label);
  });
  el('result').textContent=app.result || '';
  el('run').disabled=!!app.pending;
  window.scrollTo(0,0);
}
function values(){return [...el('fields').querySelectorAll('textarea,input')].map(input=>input.type==='number'?input.valueAsNumber:input.value.trim());}
el('runner').onsubmit=async event=>{
  event.preventDefault();
  const id=active, app=apps[id], spec=catalog.find(s=>s.id===id), data=values();
  if(data.some(v=>v==='') || (id==='operations' && data[1]>data[0])) {
    el('result').textContent='Kiểm tra dữ liệu. Ca đã có người phải nằm trong tổng số ca cần phủ.'; return;
  }
  const draft=spec.draft(data);
  app.pending=true; el('run').disabled=true;
  try {
    let result=draft;
    if(ai){
      el('result').textContent='Đang tạo nội dung…';
      const response=await fetch('/api/run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({task:spec.title,instruction:app.brief,inputs:Object.fromEntries(spec.fields.map((name,i)=>[name,data[i]])),reference:draft})});
      if(!response.ok) throw Error('Không thể gọi OCI Generative AI. Hãy kiểm tra cấu hình máy chủ.');
      result=(await response.json()).result;
    }
    app.result=result;
    if(active===id)el('result').textContent=result;
  }catch(error){if(active===id)el('result').textContent=error.message;}
  finally{delete app.pending;save();if(active===id)el('run').disabled=false;}
};
for(const app of Object.values(apps)) delete app.pending;
el('library').onclick=el('back').onclick=library;
el('resume').onclick=()=>openApp(active);
el('search').oninput=library;
el('add').onclick=()=>{const name=prompt('Tên phần mới')?.trim();if(name){apps[active].sections.push({name,content:''});openApp(active);}};
el('publish').onclick=()=>{if(!apps[active].name.trim()){el('name').focus();return;}apps[active].live=!apps[active].live;openApp(active);};
for(const category of ['Tất cả',...new Set(catalog.map(s=>s.group))]){
  const tab=button(category,()=>{group=category;for(const t of el('filters').children)t.setAttribute('aria-pressed',String(t===tab));library();});
  tab.setAttribute('aria-pressed',String(group===category));el('filters').append(tab);
}
el('engine').textContent='CHẾ ĐỘ MẪU · DỮ LIỆU MINH HỌA';
fetch('/api/status').then(r=>r.json()).then(status=>{ai=status.ai;if(ai)el('engine').textContent='OCI GENERATIVE AI';}).catch(()=>{});
library();
