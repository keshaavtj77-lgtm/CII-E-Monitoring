import './style.css';
import {openStore,saveFile,isShared,setLogin} from './store.js';
import {loginScreen,accountDialog,passwordDialog,loginDialog} from './login.js';
import {initPWA} from './pwa.js';
import {openExportDialog} from './export.js';
initPWA();

const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const today=()=>iso(new Date());
const parse=s=>{const[a,b,c]=s.split('-').map(Number);return new Date(a,b-1,c||1)};
const add=(s,n)=>{const d=parse(s);d.setDate(d.getDate()+n);return iso(d)};
const isDate=s=>/^\d{4}-\d\d-\d\d$/.test(s||'');
const show=s=>isDate(s)?parse(s).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}):'';
const money=n=>n==null||n===''?'':'₹'+Number(n).toLocaleString('en-IN');
const count=(n,w,p)=>n+' '+(n===1?w:p||w+'s');
const OFFICE='Office staff',CELLS=[['champions','IIC Champions'],['ecell','E-Cell'],['epc','Export Promotion Cell'],['ipr','IPR Cell']];
const cellOf=p=>CELLS.some(c=>c[1]===p.cell)?p.cell:OFFICE,inOffice=p=>cellOf(p)===OFFICE;
const group=()=>S.tab==='staff'?OFFICE:CELLS.find(c=>c[0]===S.tab)?.[1]; // the people list on screen, if any
const cell=()=>group()&&group()!==OFFICE?group():''; // the open cell; its Duties and Attendance show only its members
const scr=()=>cell()&&S.part!=='members'?S.part:S.tab;
const TABS=[['home','Home'],['daily','Duties'],['staff','Staff'],['items','Items'],['incubatees','Incubatees'],['attendance','Attendance']];
const ONE={incubatees:'incubatee',reviews:'review',staff:'staff member',tasks:'responsibility',items:'item'};
const MARKS=['Present','On duty','Leave','Absent'];
// key, label, type, options/required
const F={
items:[['name','Item','text',{req:1,w:1}],['person','Taken by','ref',{c:'people',req:1}],['kind','Category','select',{o:['Laptop or computer','Equipment','Stationery','Furniture','Books or files','Other']}],['qty','Quantity','number',{req:1,min:1,d:1}],['taken','Taken on','date',{req:1,now:1}],['use','To be returned?','select',{req:1,o:['Yes, to be returned','No, used up'],d:'Yes, to be returned'}],['due','Return by','date'],['code','Asset or serial number','text'],['returned','Returned on','date'],['remarks','Condition or remarks','area']],
incubatees:[['name','Startup name','text',{req:1}],['founder','Founder','text'],['status','Status','select',{o:['Active','On hold','Graduated','Exited'],d:'Active'}],['joined','Joined on','date'],['mentor','Mentor','text'],['stage','Stage','select',{o:['Idea','Prototype','MVP','Early revenue','Scaling']}],['sector','Sector','text'],['founderType','Founder type','select',{o:['Student','Alumni','Faculty','External']}],['department','Department','text'],['registration','Registration details','text'],['phone','Phone','tel'],['email','Email','email'],['agreementEnds','Agreement ends on','date'],['funding','Funding received (₹)','number'],['jobs','Jobs created','number'],['remarks','Remarks','area']],
reviews:[['incubatee','Startup','ref',{c:'incubatees',req:1}],['date','Review date','date',{req:1,now:1}],['progress','Progress (0 to 100%)','number',{req:1,max:100}],['revenue','Revenue this month (₹)','number'],['reviewedBy','Reviewed by','text'],['milestone','Milestone achieved','area'],['issues','Issues or support needed','area'],['action','Action agreed','area'],['actionOwner','Action owner','text'],['actionDue','Action due on','date'],['actionStatus','Action status','select',{o:['Open','Completed'],d:'Open'}]],
staff:[['name','Name','text',{req:1}],['cell','Group','select',{req:1,o:[OFFICE,...CELLS.map(c=>c[1])]}],['role','Role or position','text',{l:['Faculty Coordinator','Chair','Vice President','Secretary','Joint Secretary','Treasurer','Branding & Marketing Head','Technical Team','Member']}],['department','Department or class','text'],['phone','Phone','tel'],['email','Email','email']],
tasks:[['title','Responsibility','text',{req:1,w:1}],['staff','Person responsible','ref',{c:'people',req:1}],['due','Due on','date'],['status','Status','select',{o:['Not started','In progress','Blocked','Completed'],d:'Not started'}],['priority','Priority','select',{o:['High','Medium','Low'],d:'Medium'}],['assigned','Assigned on','date',{now:1}],['completed','Completed on','date'],['remarks','Remarks','area']]};
const data={incubatees:[],reviews:[],staff:[],tasks:[],items:[],attendance:[],settings:[],work:[],reports:[]},ready={};
const S={tab:'home',month:today().slice(0,7),q:'',filter:'',detail:null,day:today(),dd:today(),me:'',group:'staff',part:'members'};
let db=null,downloads=null,canWrite=true,boss=false,me=null,members=[],problem='',late=false,tt;

const by=(c,id)=>data[c].find(x=>x.id===id);
const byRank=(a,b)=>(Number(a.order)||999)-(Number(b.order)||999)||a.name.localeCompare(b.name);
const pool=c=>c==='people'?[...data.staff.map(p=>({...p,g:inOffice(p)?'Staff':cellOf(p)})),...data.incubatees.map(p=>({...p,g:'Incubatee'}))]:data[c];
const nameOf=(c,id)=>id?(pool(c).find(x=>x.id===id)?.name||'Removed'):'';
const every=()=>Number(by('settings','main')?.reviewDays)||30;
const inMonth=d=>(d||'').startsWith(S.month);
const over=t=>t.status!=='Completed'&&isDate(t.due)&&t.due<today();
const openAct=r=>r.action&&r.actionStatus!=='Completed';
const actOver=r=>openAct(r)&&isDate(r.actionDue)&&r.actionDue<today();
function track(i){
  const rs=data.reviews.filter(r=>r.incubatee===i.id&&isDate(r.date)).sort((a,b)=>b.date.localeCompare(a.date));
  const last=rs[0],base=last?.date||(isDate(i.joined)?i.joined:''),next=base&&i.status==='Active'?add(base,every()):'';
  const alert=i.status!=='Active'?'':!next?'No review yet':next<today()?'Overdue':next<=add(today(),7)?'Due soon':'On track';
  return{rs,last,next,alert,progress:last?.progress??null};
}
const tag=a=>a?`<span class="tag ${a==='Overdue'||a==='Blocked'?'late':a==='Due soon'||a==='No review yet'||a==='High'?'soon':''}">${esc(a)}</span>`:'';
const hours=a=>{if(!a?.in||!a?.out)return null;const m=t=>{const[h,n]=t.split(':');return h*60+ +n};return(m(a.out)-m(a.in))/60};
function sums(id){
  const a=data.attendance.filter(x=>x.person===id&&inMonth(x.date)),n=k=>a.filter(x=>x.status===k).length;
  return{p:n('Present'),d:n('On duty'),l:n('Leave'),a:n('Absent'),h:a.reduce((t,x)=>t+Math.max(0,hours(x)||0),0)};
}
const btn=(act,label,cls='',extra='')=>canWrite?`<button type="button" data-act="${act}" class="${cls}" ${extra}>${label}</button>`:'';
const one=c=>c==='staff'&&group()&&group()!==OFFICE?'member':ONE[c];
const addBtn=(c,cls='go')=>btn('add','Add '+one(c),cls,`data-c="${c}"`);
const editBtn=(c,id)=>btn('edit','Edit','sm',`data-c="${c}" data-id="${esc(id)}"`);
const ICON={user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.500 3.500-7 8-7s8 2.500 8 7"/>',menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',champions:'<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 20h8"/>',ecell:'<path d="M9 18h6M10 21h4M8 15a6 6 0 1 1 8 0v0H8z"/>',epc:'<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c5 5 5 12 0 17M12 3.500c-5 5-5 12 0 17"/>',ipr:'<path d="M12 3l7.500 3v5.500c0 4.500-3 7.800-7.500 9.500-4.500-1.700-7.500-5-7.500-9.500V6zM9 12l2 2 4-4"/>',chat:'<path d="M4 20l1.300-4A8 8 0 1 1 8.500 19z"/><path d="M9 10h6M9 13h4"/>',items:'<path d="M5 5h14v10H5zM2 19h20M9 19l.500-1.500h5L15 19"/>',home:'<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',daily:'<path d="M4 6l1.5 1.5L8 5M4 13l1.5 1.5L8 12M4 20l1.5 1.5L8 19M12 6h8M12 13h8M12 20h8"/>',staff:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-4 3-6 6.5-6s6.500 2 6.500 6M16 4.800a3.500 3.500 0 010 6.400M18 14.500c2.200.8 3.500 2.700 3.500 5.500"/>',incubatees:'<path d="M12 21V11M12 13C12 8 8 6 4 6c0 5 3 7 8 7zM12 11c0-4 3-7 8-7 0 5-3 7-8 7z"/>',attendance:'<path d="M4 6h16v15H4zM4 10h16M8 3v5M16 3v5M9 15l2 2 4-4"/>',add:'<path d="M12 5v14M5 12h14"/>',back:'<path d="M15 5l-7 7 7 7"/>',next:'<path d="M9 5l7 7-7 7"/>',save:'<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',check:'<path d="M5 12.500l4.500 4.500L19 7"/>'};
const icon=n=>`<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
const round=(act,ic,label,extra='')=>`<button type="button" class="round" data-act="${act}" aria-label="${label}" ${extra}>${icon(ic)}</button>`;
const month=()=>`<div class="row month">${round('month','back','Previous month','data-n="-1"')}<b>${parse(S.month+'-01').toLocaleDateString('en-IN',{month:'long',year:'numeric'})}</b>${round('month','next','Next month','data-n="1"')}</div>`;
const tap=(act,c,id,html)=>canWrite||act==='open'?`<button type="button" class="tap" data-act="${act}" data-c="${c}" data-id="${esc(id)}">${html}</button>`:`<div>${html}</div>`;
const tick=(c,x,on)=>canWrite?`<button type="button" class="tick ${on?'on':''}" data-act="${on?'undone':'done'}" data-c="${c}" data-id="${esc(x.id)}" aria-label="${c==='items'?on?'Not returned':'Mark returned':on?'Reopen':'Mark completed'}: ${esc(x.title||x.action||x.name)}"><i>${icon('check')}</i></button>`:`<span class="tick ${on?'on':''}"><i>${icon('check')}</i></span>`;
const seg=(act,now,opts,cls='',extra='')=>`<div class="seg ${cls}" role="group">${opts.map(o=>`<button type="button" data-act="${act}" data-n="${o[0]}" aria-pressed="${now===o[0]}" ${extra}>${o[1]}</button>`).join('')}</div>`;
const pct=v=>Math.min(100,Math.max(0,Number(v)||0));
const usedUp=x=>x.use==='No, used up',back=x=>isDate(x.returned);
const itemState=x=>usedUp(x)?'Used up':back(x)?'Returned':isDate(x.due)&&x.due<today()?'Overdue':'In use';
const inHand=x=>!usedUp(x)&&!back(x);
const itemName=x=>(Number(x.qty)>1?Number(x.qty)+' × ':'')+x.name;
const itemRow=x=>{const st=itemState(x);return`<div class="item ${st==='Returned'?'done':''}">${usedUp(x)?'':tick('items',x,back(x))}${tap('edit','items',x.id,`<b>${esc(itemName(x))}</b><small>${esc([nameOf('people',x.person)||'No person',x.kind,x.code].filter(Boolean).join(' · '))}</small><small>${esc(['Taken '+show(x.taken),back(x)?'returned '+show(x.returned):inHand(x)&&isDate(x.due)?'return by '+show(x.due):''].filter(Boolean).join(' · '))}</small>`)}${tag(st)}</div>`};
const isDone=t=>t.status==='Completed';
const duty=(x,named)=>`<div class="item ${isDone(x)?'done':''}">${tick('tasks',x,isDone(x))}${tap('edit','tasks',x.id,`<b>${esc(x.title)}</b><small>${named?esc(nameOf('people',x.staff)||'No person')+' · ':''}${isDone(x)?'Completed '+show(x.completed):[esc(x.status),isDate(x.assigned)?'from '+show(x.assigned):'',isDate(x.due)?'due '+show(x.due):isDate(x.assigned)?'':'no due date'].filter(Boolean).join(' · ')}</small>`)}${over(x)?tag('Overdue'):!isDone(x)&&x.priority==='High'?tag('High'):''}</div>`;
const progress=x=>`<div class="item ${x.alert==='Overdue'?'late':''}">${tap('open','incubatees',x.i.id,`<span class="row sp"><b>${esc(x.i.name)}</b><small>${x.progress==null?'Not reviewed':esc(x.progress)+'%'}</small></span><span class="bar" style="display:block"><i style="width:${pct(x.progress)}%"></i></span>`)}</div>`;

function home(){
  const act=data.incubatees.filter(i=>i.status==='Active').map(i=>({i,...track(i)}));
  const late=act.filter(x=>x.alert==='Overdue'),acts=data.reviews.filter(actOver);
  const soon=[...act.filter(x=>x.alert==='Due soon'||x.alert==='No review yet').map(x=>[x.i.name,x.next?'Review due '+show(x.next):'No joined date or review recorded']),
    ...data.incubatees.filter(i=>i.status==='Active'&&isDate(i.agreementEnds)&&i.agreementEnds<=add(today(),30)).map(i=>[i.name,'Agreement '+(i.agreementEnds<today()?'ended ':'ends ')+show(i.agreementEnds)])];
  const t=sum(data.work.filter(w=>w.date===today())),p=t.all?t.fin/t.all:0,C=2*Math.PI*44;
  const staff=data.staff.filter(inOffice),marked=staff.filter(s=>data.attendance.some(a=>a.person===s.id&&a.date===today()&&a.status)).length;
  return`<section class="hero"><svg viewBox="0 0 108 108" role="img" aria-label="${Math.round(p*100)} percent completed"><circle cx="54" cy="54" r="44" fill="none" stroke="#3a352f" stroke-width="11"/>${p?`<circle cx="54" cy="54" r="44" fill="none" stroke="#ff7f63" stroke-width="11" stroke-linecap="round" stroke-dasharray="${C*p} ${C}" transform="rotate(-90 54 54)"/>`:''}<text x="54" y="62" text-anchor="middle" fill="#fff" font-size="23" font-weight="700">${Math.round(p*100)}%</text></svg><div><h2>${t.all?`${t.fin} of ${count(t.all,'task')} finished today`:'No tasks given for today'}</h2><p>${t.all?t.wait?t.wait+' still to report':'Everyone has reported':boss?'Press + to give the first one.':'Your manager has not given tasks yet.'}</p></div></section>
  <div class="figs"><div><strong>${t.all}</strong><span>Given</span></div><div><strong>${t.fin}</strong><span>Finished</span></div><div class="${t.not?'hot':''}"><strong>${t.not}</strong><span>Not finished</span></div><div><strong>${t.wait}</strong><span>To report</span></div></div>
  ${people()}
  ${late.length||acts.length?`<div class="sec"><h2>Incubatee reviews overdue</h2></div><section class="card">${late.map(x=>`<div class="item"><div><b>${esc(x.i.name)}</b><small>Review was due ${show(x.next)}</small></div>${btn('add','Review','sm',`data-c="reviews" data-ref="${esc(x.i.id)}"`)}</div>`).join('')}${acts.map(r=>`<div class="item">${tick('reviews',r,false)}${tap('edit','reviews',r.id,`<b>${esc(r.action)}</b><small>${esc([nameOf('incubatees',r.incubatee),r.actionOwner,'due '+show(r.actionDue)].filter(Boolean).join(' · '))}</small>`)}</div>`).join('')}</section>`:''}
  ${soon.length?`<div class="sec"><h2>Coming up</h2></div><section class="card">${soon.map(x=>`<div class="item"><div><b>${esc(x[0])}</b><small>${esc(x[1])}</small></div></div>`).join('')}</section>`:''}
  ${act.length?`<div class="sec"><h2>Incubatee progress</h2></div><section class="card">${act.sort((a,b)=>(b.progress??-1)-(a.progress??-1)).map(progress).join('')}</section>`:''}
  ${data.incubatees.length?`<div class="figs"><div><strong>${act.length}</strong><span>Active incubatees</span></div><div><strong>${data.reviews.filter(r=>(r.date||'').startsWith(today().slice(0,7))).length}</strong><span>Reviews this month</span></div><div><strong>${data.incubatees.reduce((t,i)=>t+(Number(i.jobs)||0),0)}</strong><span>Jobs created</span></div><div><strong style="font-size:17px;line-height:30px">${money(data.incubatees.reduce((t,i)=>t+(Number(i.funding)||0),0))}</strong><span>Funding received</span></div></div>`:''}
  ${staff.length?`<div class="sec"><h2>Attendance today</h2></div><section class="card"><div class="item"><div><b>${marked} of ${staff.length} staff marked</b><small>${show(today())}</small></div>${btn('goto',marked===staff.length?'View':'Mark','sm','data-n="attendance"')}</div></section>`:''}
  <div class="sec"><h2>Backup &amp; reports</h2></div><section class="card"><p class="soft">${isShared()?'Download attendance and task status reports for staff and office bearers in Excel or PDF, or save a full JSON backup. Logins and passwords are not included.':'Trial mode: records are saved only in this browser and there are no logins. Connect Firebase to start.'}</p><div class="row" style="margin-top:12px"><button type="button" class="sm go" data-act="export-xlsx">Excel (.xlsx)</button><button type="button" class="sm go" data-act="export-pdf">PDF (.pdf)</button><button type="button" class="sm" data-act="backup">JSON backup</button><button type="button" class="sm" data-act="restore">Restore JSON</button></div></section>`;
}
const order=(a,b)=>(a.due||'9').localeCompare(b.due||'9');
const okPhoto=v=>typeof v==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(v);
const inner=p=>okPhoto(p.photo)?`<img src="${p.photo}" alt="">`:esc((p.name||'?').split(/\s+/).filter(w=>w.length>1&&!/\.$/.test(w)).slice(0,2).map(w=>w[0]).join('').toUpperCase()||'?');
const face=(p,small)=>small||!canWrite?`<span class="face ${small?'s':''}" aria-hidden="true">${inner(p)}</span>`:`<button type="button" class="face" data-act="photo" data-id="${esc(p.id)}" title="${okPhoto(p.photo)?'Change':'Add'} photo" aria-label="${okPhoto(p.photo)?'Change':'Add'} photo of ${esc(p.name)}">${inner(p)}</button>`;
function pick(cb){
  const f=$('#file');f.value='';
  f.onchange=()=>{const x=f.files[0];if(!x)return;const rd=new FileReader(),bad=()=>toast('This picture could not be read. Use a JPG or PNG photo.');
    rd.onerror=bad;rd.onload=()=>{const im=new Image();im.onerror=bad;im.onload=()=>{
      const n=Math.min(im.naturalWidth,im.naturalHeight),c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');
      g.fillStyle='#fff';g.fillRect(0,0,256,256);g.drawImage(im,(im.naturalWidth-n)/2,(im.naturalHeight-n)*.2,n,n,0,0,256,256);
      const u=c.toDataURL('image/jpeg',.85);okPhoto(u)?cb(u):bad()};im.src=rd.result};rd.readAsDataURL(x)};
  f.click();
}
function duties(id){
  const t=data.tasks.filter(x=>x.staff===id),wait=t.filter(x=>!isDone(x)).sort(order),done=t.filter(isDone).sort((a,b)=>(b.completed||'').localeCompare(a.completed||''));
  return{t,wait,done,html:`${wait.length?`<h3>Pending (${wait.length})</h3>`+wait.map(x=>duty(x)).join(''):''}${done.length?`<h3>Completed (${done.length})</h3>`+done.slice(0,5).map(x=>duty(x)).join('')+(done.length>5?`<small>${done.length-5} more under Duties.</small>`:''):''}`};
}
function people(){ // home: each person with today's tasks and the office items they hold
  if(!data.staff.length)return`<section class="card empty" style="margin-top:14px"><p class="soft">Add your staff first, then give them tasks.</p><div class="row">${addBtn('staff')}</div></section>`;
  return`<div class="sec"><h2>Tasks for today</h2>${btn('goto','Open daily tasks','sm','data-n="daily"')}</div><div class="grid">${data.staff.filter(p=>inOffice(p)||workOf(p.id,today()).length).map(p=>{const l=workOf(p.id,today()),x=sum(l),has=data.items.filter(y=>y.person===p.id&&inHand(y));return`<section class="card"><div class="who">${face(p)}<div><h2>${esc(p.name)}</h2><small>${esc([p.role||(inOffice(p)?'Staff':'Member'),inOffice(p)?'':cellOf(p)].filter(Boolean).join(' · '))}</small></div>${x.all?`<b>${x.fin}/${x.all}</b>`:''}${boss&&l.length?round('wa','chat','Send tasks to '+esc(p.name)+' on WhatsApp',`data-id="${esc(p.id)}" data-n="${today()}"`):''}${boss&&!isMgr(p)?round('give','add','Give tasks to '+esc(p.name),`data-id="${esc(p.id)}"`):''}</div>
  ${x.all?`<div class="bar" style="margin-bottom:12px"><i style="width:${x.fin/x.all*100}%"></i></div>${l.map(w=>{const y=rep(w);return`<div class="item"><div><b>${esc(w.title)}</b>${y.note?`<small>${esc(y.note)}</small>`:''}</div>${y.status==='Not finished'?'<span class="tag late">Not finished</span>':y.status?tag('Finished'):'<span class="tag soon">To report</span>'}</div>`}).join('')}`:isMgr(p)?'':'<p style="margin-top:10px"><small>No tasks given for today.</small></p>'}${has.length?`<h3>Office items in use (${has.length})</h3>${esc(has.map(itemName).join(', '))}${has.some(y=>itemState(y)==='Overdue')?' '+tag('Overdue'):''}`:''}</section>`}).join('')}</div>`;
}
const staffRow=s=>{const t=data.tasks.filter(x=>x.staff===s.id),o=t.filter(over).length,d=t.filter(isDone).length;return`<section class="card"><div class="who">${face(s)}${tap('edit','staff',s.id,`<b>${esc(s.name)}</b><br><small>${esc(s.role||'Staff')}</small><br><small>${t.length-d} pending · ${d} completed</small>`)}${o?tag('Overdue'):''}${canWrite?round('edit','next','Edit '+esc(s.name),`data-c="staff" data-id="${esc(s.id)}"`):''}</div>${loginRow(s)}${s.phone||s.email?`<p style="margin-top:10px;overflow-wrap:anywhere"><small>${esc([s.phone,s.email].filter(Boolean).join(' · '))}</small></p>`:''}</section>`};
const memberRow=s=>{const x=sum(workOf(s.id,today()));return`<section class="card"><div class="who">${face(s)}${tap('edit','staff',s.id,`<b>${esc(s.name)}</b><br><small>${esc([s.role||'Member',s.department].filter(Boolean).join(' · '))}</small>${x.all?`<br><small>${x.fin} of ${count(x.all,'task')} finished today</small>`:''}`)}${boss?round('give','add','Give tasks to '+esc(s.name),`data-id="${esc(s.id)}"`):''}</div>${loginRow(s)}${s.phone||s.email?`<p style="margin-top:10px;overflow-wrap:anywhere"><small>${esc([s.phone,s.email].filter(Boolean).join(' · '))}</small></p>`:''}</section>`};
const loginRow=s=>{if(!isShared()||!boss)return'';const m=members.find(x=>x.staff===s.id);
  return`<div class="item" style="margin-top:12px"><div><b>${m?m.active?'Login on':'Login turned off':'No login yet'}</b>${m?`<small style="overflow-wrap:anywhere">${esc(m.email)}</small>`:''}</div>${m?.role==='manager'?tag('Manager'):btn('login',m?'Manage':'Create login','sm',`data-id="${esc(s.id)}"`)}</div>`};
const LIST={
items:{h:'Office items',f:['In use','Overdue','Returned','Used up'],k:x=>[itemState(x),inHand(x)&&'In use'],sort:(a,b)=>inHand(b)-inHand(a)||(b.taken||'').localeCompare(a.taken||''),row:x=>`<section class="card">${itemRow(x)}${x.remarks?`<p style="margin-top:8px"><small>${esc(x.remarks)}</small></p>`:''}</section>`,
 top:()=>{const n=k=>data.items.filter(x=>itemState(x)===k).length,o=n('Overdue');return`<div class="figs" style="margin-bottom:14px"><div><strong>${n('In use')+o}</strong><span>In use</span></div><div class="${o?'hot':''}"><strong>${o}</strong><span>Overdue</span></div><div><strong>${n('Returned')}</strong><span>Returned</span></div><div><strong>${n('Used up')}</strong><span>Used up</span></div></div>`},
 none:'Record each thing taken from the office, such as a laptop or stationery, with the person who took it and the date.'},
incubatees:{h:'Incubatees',f:['Active','On hold','Graduated','Exited'],k:i=>i.status,sort:byRank,
 row:i=>{const t=track(i);return`<section class="card ${t.alert==='Overdue'?'late':''}">${tap('open','incubatees',i.id,`<span class="row sp"><b>${esc(i.name)}</b>${tag(t.alert||i.status)}</span><small>${esc([i.founder,i.stage,t.next&&'next review '+show(t.next)].filter(Boolean).join(' · '))}</small><span class="bar" style="display:block"><i style="width:${pct(t.progress)}%"></i></span><small>${t.progress==null?'Not reviewed yet':esc(t.progress)+'% progress'}</small>`)}</section>`},
 none:'Add each startup you support, with its founder, mentor and joining date.'},
reviews:{h:'Reviews',f:['Open actions','Overdue actions'],k:r=>actOver(r)?['Open actions','Overdue actions']:openAct(r)?['Open actions']:[],sort:(a,b)=>(b.date||'').localeCompare(a.date||''),
 row:r=>review(r,nameOf('incubatees',r.incubatee)),
 none:'Record a review after each meeting: progress, milestone, issues and the action agreed.'},
staff:{h:'Staff',f:[],k:()=>'',sort:byRank,
 row:s=>inOffice(s)?staffRow(s):memberRow(s),
 none:'Add each person first, then give them tasks.'},
tasks:{h:'Responsibilities',f:['Pending','Not started','In progress','Blocked','Overdue','Completed'],k:t=>[t.status,!isDone(t)&&'Pending',over(t)&&'Overdue'],sort:(a,b)=>isDone(a)-isDone(b)||order(a,b),
 row:t=>`<section class="card">${duty(t,1)}${t.remarks?`<p style="margin-top:8px"><small>${esc(t.remarks)}</small></p>`:''}</section>`,
 none:'Enter each responsibility with the person who holds it and a due date. Mark it completed when it is finished.'}};
function review(r,name){
  return`<section class="card">${tap('edit','reviews',r.id,`<span class="row sp"><b>${name?esc(name):show(r.date)}</b><b>${esc(r.progress)}%</b></span>${name?`<small>${show(r.date)}</small>`:''}<span class="bar" style="display:block"><i style="width:${pct(r.progress)}%"></i></span>${[['Milestone',r.milestone],['Needs',r.issues]].filter(x=>x[1]).map(x=>`<p style="margin-top:8px"><small>${x[0]}</small><br>${esc(x[1])}</p>`).join('').replace(/<(\/?)p/g,'<$1span').replace(/<span style="margin-top:8px">/g,'<span style="display:block;margin-top:8px">')}`)}${r.action?`<div class="item ${openAct(r)?'':'done'}" style="margin-top:12px;padding-bottom:0">${tick('reviews',r,!openAct(r))}<div><b>${esc(r.action)}</b><small>${esc([r.actionOwner,isDate(r.actionDue)&&'due '+show(r.actionDue)].filter(Boolean).join(' · '))}</small></div>${actOver(r)?tag('Overdue'):''}</div>`:''}</section>`;
}
const cellHas=id=>data.staff.some(p=>p.id===id&&cellOf(p)===cell());
function rowsOf(c){
  const L=LIST[c],q=S.q.toLowerCase();
  const g=c==='staff'&&group();
  return data[c].filter(x=>(c!=='tasks'||!cell()||cellHas(x.staff))&&(!g||cellOf(x)===g)&&(!S.filter||[].concat(L.k(x)).includes(S.filter))&&(!q||[...F[c].map(f=>f[2]==='ref'?nameOf(f[3].c,x[f[0]]):x[f[0]])].join(' ').toLowerCase().includes(q))).sort(L.sort);
}
const cellTabs=()=>cell()?groupBar()+seg('part',S.part==='tasks'?'daily':S.part,[['members','Members'],['daily','Duties'],['attendance','Attendance']]):'';
const dutyTabs=()=>cell()?cellTabs()+seg('part',S.part,[['daily','Daily tasks'],['tasks','Responsibilities']],'sub'):seg('goto',S.tab,[['daily','Daily tasks'],['tasks','Responsibilities']]);
const noMembers=()=>`<div class="card empty"><h2>No one added to ${cell()} yet</h2><p class="soft">Add its members first. You can then give them duties and mark their attendance.</p><div class="row">${addBtn('staff')}</div></div>`;
const groupBar=()=>`<div class="chips cells">${[['staff',OFFICE],...CELLS].map(o=>`<button type="button" class="sm ${o[0]===S.tab?'go':''}" aria-pressed="${o[0]===S.tab}" data-act="goto" data-n="${o[0]}">${o[1]} ${data.staff.filter(p=>cellOf(p)===o[1]).length}</button>`).join('')}</div>`;
function list(c){
  const g=c==='staff'?group():'',h=g&&g!==OFFICE?g:LIST[c].h,L={...LIST[c],h},two=g?cell()?cellTabs():groupBar():c==='tasks'?dutyTabs():c==='incubatees'||c==='reviews'?seg('goto',c,[['incubatees','Incubatees'],['reviews','Reviews']]):'';
  const any=x=>c!=='tasks'||!cell()||cellHas(x.staff);
  if(c==='tasks'&&cell()&&!data.staff.some(p=>cellOf(p)===cell()))return two+noMembers();
  if(g?!data.staff.some(p=>cellOf(p)===g):!data[c].some(any))return two+`<div class="card empty"><h2>${g&&g!==OFFICE?'No one added to '+g+' yet':'No '+L.h.toLowerCase()+' yet'}</h2><p class="soft">${g&&g!==OFFICE?'Add the coordinators and office bearers of this cell. You can then give them tasks.':L.none}</p><div class="row">${c==='reviews'&&!data.incubatees.length?addBtn('incubatees'):addBtn(c)}</div></div>`;
  const rows=rowsOf(c);
  return two+(L.top?L.top():'')+`<input id="q" type="search" placeholder="Search ${g&&g!==OFFICE?L.h:L.h.toLowerCase()}" aria-label="Search" value="${esc(S.q)}" style="border-radius:24px;padding-inline:18px">
  <div class="chips">${L.f.length?['',...L.f].map(o=>`<button type="button" class="sm ${o===S.filter?'go':''}" aria-pressed="${o===S.filter}" data-act="filter" data-n="${o}">${o||'All'}</button>`).join(''):''}</div>
  ${rows.length?`<div class="grid">${rows.map(L.row).join('')}</div>`:'<p class="soft" style="text-align:center;padding:24px">No records match.</p>'}
  ${c==='incubatees'&&canWrite?`<div class="card row sp"><label for="every">Days allowed between reviews</label><input id="every" type="number" min="1" max="365" value="${every()}" style="width:84px;flex:none"></div>`:''}`;
}
function detail(){
  const i=by('incubatees',S.detail),t=track(i),val=f=>f[2]==='date'?show(i[f[0]]):f[0]==='funding'?money(i.funding):i[f[0]];
  return`<section class="card"><div class="row sp"><span class="row">${tag(i.status)}${tag(t.alert)}</span>${editBtn('incubatees',i.id)}</div>${t.next?`<p class="soft">Next review ${show(t.next)}</p>`:''}<dl style="margin-top:14px">${F.incubatees.slice(1).filter(f=>f[0]!=='status'&&val(f)!=null&&val(f)!=='').map(f=>`<div><dt>${f[1].replace(' (₹)','')}</dt><dd>${esc(val(f))}</dd></div>`).join('')||'<p class="soft">No other details recorded.</p>'}</dl></section>
  <div class="sec"><h2>Responsibilities</h2>${canWrite?round('add','add','Add responsibility',`data-c="tasks" data-ref="${esc(i.id)}"`):''}</div><section class="card">${duties(i.id).html||'<p class="soft">No responsibility entered.</p>'}</section>
  <div class="sec"><h2>${count(t.rs.length,'review')}</h2>${btn('add','Add review','sm go',`data-c="reviews" data-ref="${esc(i.id)}"`)}</div>${t.rs.map(r=>review(r)).join('')||'<section class="card"><p class="soft">No reviews recorded yet.</p></section>'}`;
}
// Daily tasks: the manager writes work/<id>, staff answer in reports/<same id>. The access rules keep it that way.
const held2={};
function need(m){ // load one month of tasks and reports, once
  if(!db||held2[m])return;const h=held2[m]={work:null,reports:null,attendance:boss?null:[]};
  for(const c of boss?['work','reports','attendance']:['work','reports'])(q=>boss?q:q.where('person','==',me.staff))(db.collection(c).where('month','==',m)).limit(1000).onSnapshot(q=>{h[c]=q.docs.map(x=>({...x.data(),id:x.id}));data[c]=Object.values(held2).flatMap(y=>y[c]||[]);refresh()},()=>{problem='The connection to the records was lost. Reload the page to try again.';render()});
}
const loaded=m=>held2[m]?.work&&held2[m]?.reports&&held2[m]?.attendance;
const rep=w=>data.reports.find(x=>x.id===w.id)||{};
const workOf=(p,d)=>data.work.filter(w=>w.person===p&&w.date===d).sort((a,b)=>(a.at||'').localeCompare(b.at||'')||a.id.localeCompare(b.id));
const sum=l=>{const n=k=>l.filter(w=>(rep(w).status||'')===k).length;return{all:l.length,fin:n('Finished'),not:n('Not finished'),wait:n('')}};
const isMgr=p=>inOffice(p)&&/manager/i.test(p.role||'');
const team=()=>data.staff.filter(p=>!isMgr(p));
function workRow(w){
  const x=rep(w),late=!x.status&&w.date<today(),head=`<b>${esc(w.title)}</b>${w.details?`<small>${esc(w.details)}</small>`:''}`;
  return`<div class="dly"><div class="row sp" style="align-items:start">${boss?`<button type="button" class="tap" style="flex:1" data-act="work" data-id="${esc(w.id)}" aria-label="Edit task ${esc(w.title)}">${head}</button>`:`<div style="flex:1">${head}</div>`}${x.status==='Not finished'?tag('Not finished').replace('tag ','tag late '):x.status?tag('Finished'):late?tag('No report').replace('tag ','tag soon '):''}</div>
  ${x.note?`<p style="margin-top:4px"><small>Report: ${esc(x.note)}</small></p>`:''}
  ${w.date>today()?'':seg('report',x.status||'',[['Finished','Finished'],['Not finished','Not finished']],'mark',`data-id="${esc(w.id)}" ${canWrite?'':'disabled'}`)}
  <div class="row" style="gap:4px 18px">${x.status&&canWrite?btn('rnote',x.note?'Edit report note':'Add report note','link',`data-id="${esc(w.id)}"`):''}${boss&&x.status!=='Finished'&&w.date<=today()?btn('carry','Give again '+(add(w.date,1)<today()?'today':add(w.date,1)===today()?'today':'tomorrow'),'link',`data-id="${esc(w.id)}"`):''}</div></div>`;
}
function daily(){
  const d=S.dd,m=d.slice(0,7);need(m);need(S.month);
  const two=boss?dutyTabs():'',in_=cell()?data.staff.filter(p=>cellOf(p)===cell()):null;
  if(in_&&!in_.length)return two+noMembers();
  if(!data.staff.length)return two+`<div class="card empty"><h2>No staff yet</h2><p class="soft">${LIST.staff.none}</p><div class="row">${addBtn('staff')}</div></div>`;
  const pick=in_||data.staff.filter(p=>inOffice(p)&&!isMgr(p)||data.work.some(w=>w.person===p.id&&(w.date===d||!isMgr(p)&&inMonth(w.date)))),me=pick.some(p=>p.id===S.me)?S.me:'',ps=pick.filter(p=>!me||p.id===me),t=sum(ps.flatMap(p=>workOf(p.id,d)));
  return two+`<div class="row month">${round('dday','back','Previous day','data-n="-1"')}<input id="dday" type="date" aria-label="Date" value="${d}" max="${add(today(),31)}">${d<add(today(),31)?round('dday','next','Next day','data-n="1"'):''}</div>
  <div class="chips">${pick.length<2?'':[['','Everyone'],...pick.map(p=>[p.id,p.name])].map(o=>`<button type="button" class="sm ${o[0]===me?'go':''}" aria-pressed="${o[0]===me}" data-act="me" data-id="${esc(o[0])}">${esc(o[1])}</button>`).join('')}</div>
  ${!loaded(m)?'<p class="soft">Loading tasks…</p>':`<section class="card"><div class="row sp"><h2>${t.all?d>today()?count(t.all,'task')+' given':`${t.fin} of ${count(t.all,'task')} finished`:'No tasks given'}</h2>${d===today()?'<small>Today</small>':`<button type="button" class="sm" data-act="dday" data-n="0">Go to today</button>`}</div>${t.all&&d<=today()?`<div class="bar"><i style="width:${t.fin/t.all*100}%"></i></div>`:''}<p style="margin-top:10px"><small>${t.all&&d<=today()?`${t.not} not finished · ${t.wait} ${d<today()?'with no report':'still to report'}. `:''}${boss?'Press + on a person to give tasks for this day.':'Your manager gives the tasks. Report each one as Finished or Not finished.'}</small></p></section>
  <div class="grid">${ps.map(p=>{const l=workOf(p.id,d),x=sum(l);return`<section class="card"><div class="who">${face(p,1)}<div><h2>${esc(p.name)}</h2><small>${l.length?d>today()?count(x.all,'task')+' given':`${x.fin} of ${x.all} finished`:'No tasks given'}</small></div>${boss&&l.length?round('wa','chat','Send tasks to '+esc(p.name)+' on WhatsApp',`data-id="${esc(p.id)}" data-n="${d}"`):''}${boss?round('give','add','Give tasks to '+esc(p.name),`data-id="${esc(p.id)}"`):''}</div>${l.length?'<div style="height:12px"></div>':''}${l.map(workRow).join('')}</section>`}).join('')}</div>`}
  <div class="sec"><h2>Progress for the month</h2>${boss?'<button type="button" class="sm" data-act="export-xlsx">Excel / PDF</button>':''}</div>${month()}${!loaded(S.month)?'<p class="soft">Loading tasks…</p>':`<div class="grid">${ps.map(p=>{const x=sum(data.work.filter(w=>w.person===p.id&&inMonth(w.date)&&w.date<=today())),q=x.all?Math.round(x.fin/x.all*100):0;
    return`<section class="card"><div class="row sp"><b>${esc(p.name)}</b><b>${x.all?q+'%':''}</b></div>${x.all?`<div class="bar"><i style="width:${q}%"></i></div><p style="margin-top:8px"><small>${x.fin} of ${x.all} finished · ${x.not} not finished · ${x.wait} not reported</small></p>`:'<p><small>No tasks given in this month.</small></p>'}</section>`}).join('')}</div>`}`;
}
function workForm(id,person){ // manager only: one task per line when new
  const w=id?data.work.find(x=>x.id===id):null,d=$('#dlg');if(id&&!w)return;
  const people=cell()&&!w?data.staff.filter(p=>cellOf(p)===cell()):[...team(),...data.staff.filter(p=>isMgr(p)&&w?.person===p.id)];
  if(!people.length){toast('Add a member first.');return}
  d.innerHTML=`<form novalidate><h2>${w?'Edit task':'Give tasks'}</h2><div class="f"><label>Person *<select id="w-p" required>${[OFFICE,...CELLS.map(c=>c[1])].map(g=>[g,people.filter(p=>cellOf(p)===g)]).filter(g=>g[1].length).map(g=>`<optgroup label="${g[0]}">${g[1].map(p=>`<option value="${esc(p.id)}" ${p.id===(w?.person||person)?'selected':''}>${esc(p.name)}</option>`).join('')}</optgroup>`).join('')}</select></label><label>Date *<input id="w-d" type="date" required value="${w?w.date:S.dd<today()?today():S.dd}" max="${add(today(),31)}"></label>
    ${w?`<label class="w">Task *<input id="w-t" type="text" required value="${esc(w.title)}"></label><label class="w">Details<textarea id="w-n">${esc(w.details)}</textarea></label>`:`<label class="w">Tasks, one on each line *<textarea id="w-t" required rows="5" placeholder="Book the hall for Monday&#10;Collect the feedback forms"></textarea></label>`}</div>
    <div class="row end"><button class="go">${w?'Save':'Give'}</button><button type="button" data-x>Cancel</button>${w?'<button type="button" data-del style="color:var(--brick)">Delete</button>':''}</div></form>`;
  const f=d.querySelector('form');f.querySelector('[data-x]').onclick=()=>d.close();
  if(w)f.querySelector('[data-del]').onclick=async()=>{d.close();const old=body(w);if(await save('work',id,null))toast('Deleted '+w.title+'.',()=>save('work',id,old))};
  f.onsubmit=async e=>{e.preventDefault();const lines=$('#w-t').value.split('\n').map(x=>x.trim()).filter(Boolean);if(!lines.length)$('#w-t').value='';if(!f.checkValidity()){f.reportValidity();return}
    const go=f.querySelector('.go'),p=$('#w-p').value,day=$('#w-d').value,at=new Date().toISOString();go.disabled=true;
    if(w){if(await save('work',id,{...body(w),person:p,date:day,title:lines.join(' '),details:$('#w-n').value.trim()})){
        const x=data.reports.find(y=>y.id===id);if(x&&x.date!==day)await save('reports',id,{...body(x),date:day});d.close();toast('Saved.')}else go.disabled=false;return}
    let left=[...lines];for(const t of lines){if(!await save('work',newId()+left.length,{date:day,person:p,title:t,details:'',at:at+String(lines.length-left.length).padStart(3,'0')}))break;left.shift()}
    if(left.length){$('#w-t').value=left.join('\n');go.disabled=false}else{toast(count(lines.length,'task')+' given to '+nameOf('staff',p)+'.');waForm(p,lines,day)}};
  d.showModal();
}
// WhatsApp: opens a chat with the message ready. The manager presses Send there.
const APP_LINK=isShared()?location.origin:'';
const waNumber=v=>{let n=String(v||'').replace(/\D/g,'').replace(/^0+/,'');if(n.length===10)n='91'+n;return n.length>=11&&n.length<=15?n:''};
const waText=(p,list,day)=>`Dear ${p.name},\n\nYour ${list.length===1?'task':'tasks'} for ${show(day)}:\n${list.map((t,i)=>`${i+1}. ${t}`).join('\n')}\n\n${APP_LINK?'Please report each one as Finished or Not finished in the app:\n'+APP_LINK:'Please reply whether each one is finished or not finished.'}\n\n${data.staff.find(isMgr)?.name||'Incubation Manager'}\nCII&E, PSG College of Arts & Science`;
function waForm(id,list,day){
  const p=by('staff',id),d=$('#dlg');if(!p||!list.length)return;
  d.innerHTML=`<form novalidate><h2>Tell ${esc(p.name)} on WhatsApp</h2><div class="f"><label class="w">WhatsApp number<input id="a-n" type="tel" inputmode="tel" value="${esc(p.phone)}" placeholder="10-digit mobile number"></label><label class="w">Message<textarea id="a-t" rows="10">${esc(waText(p,list,day))}</textarea></label></div><p class="soft"><small>WhatsApp opens with this message. Press Send there.</small></p><p id="a-e" role="alert" style="color:var(--brick);font-weight:700"></p><div class="row end"><a id="a-go" class="gobtn" target="_blank" rel="noopener" href="#">Open WhatsApp</a><button type="button">Close</button></div></form>`;
  const f=d.querySelector('form'),n=$('#a-n'),t=$('#a-t'),go=$('#a-go'),fit=()=>{const x=waNumber(n.value);go.href=x?`https://wa.me/${x}?text=${encodeURIComponent(t.value)}`:'#';$('#a-e').textContent=''};
  fit();n.oninput=t.oninput=fit;f.onsubmit=e=>e.preventDefault();f.querySelector('button').onclick=()=>d.close();
  go.onclick=e=>{if(!waNumber(n.value)){e.preventDefault();$('#a-e').textContent='Enter a valid mobile number.';n.focus();return}
    const now=by('staff',id);if(now&&n.value.trim()!==(now.phone||''))save('staff',id,{...body(now),phone:n.value.trim()})};
  if(!d.open)d.showModal();
}
const report=(w,status,note)=>save('reports',w.id,status?{date:w.date,person:w.person,status,note:note||'',at:new Date().toISOString(),by:boss?'manager':'staff'}:null);
function reportForm(w,status){
  const d=$('#dlg'),x=rep(w),bad=status==='Not finished';
  d.innerHTML=`<form novalidate><h2>${esc(w.title)}</h2><p><small>${esc([nameOf('staff',w.person),show(w.date),status].join(' · '))}</small></p><div class="f"><label class="w">${bad?'Why is it not finished? *':'Note'}<textarea id="r-n" ${bad?'required':''} placeholder="${bad?'What is pending, and what is needed':'What was done'}">${esc(x.note)}</textarea></label></div><div class="row end"><button class="go">Send report</button><button type="button">Cancel</button></div></form>`;
  const f=d.querySelector('form');f.querySelector('[type=button]').onclick=()=>d.close();
  f.onsubmit=async e=>{e.preventDefault();const n=$('#r-n');n.value=n.value.trim();if(!f.checkValidity()){f.reportValidity();return}const go=f.querySelector('.go');go.disabled=true;if(await report(w,status,n.value)){d.close();toast('Report saved.')}else go.disabled=false};
  d.showModal();
}
function attendance(){
  need(S.day.slice(0,7));need(S.month);const wait='<p class="soft">Loading attendance…</p>';
  const people=cell()?data.staff.filter(p=>cellOf(p)===cell()):S.group==='staff'?data.staff.filter(inOffice):data.incubatees.filter(i=>i.status==='Active'),dis=canWrite?'':'disabled';
  if(cell()&&!people.length)return cellTabs()+noMembers();
  return`${cell()?cellTabs():seg('group',S.group,[['staff','Staff'],['incubatees','Incubatees']])}
  <div class="row month">${round('day','back','Previous day','data-n="-1"')}<input id="day" type="date" aria-label="Date" value="${S.day}" max="${today()}">${S.day<today()?round('day','next','Next day','data-n="1"'):''}</div>
  ${cell()&&canWrite&&loaded(S.day.slice(0,7))?(n=>n?`<p style="margin-bottom:12px"><button type="button" class="sm" data-act="allhere">Mark ${n===people.length?'everyone':'the other '+n} present</button></p>`:'')(people.filter(p=>!data.attendance.some(a=>a.person===p.id&&a.date===S.day&&a.status)).length):''}
  <div class="grid">${!loaded(S.day.slice(0,7))?wait:people.map(p=>{const a=data.attendance.find(x=>x.person===p.id&&x.date===S.day)||{},h=hours(a),k=(n,l)=>`data-att="${esc(p.id)}" data-k="${n}" ${dis} aria-label="${l} for ${esc(p.name)}"`;
    return`<section class="card" data-p="${esc(p.id)}"><div class="who">${face(p,1)}<div><b>${esc(p.name)}</b><br><small>${esc(a.status||'Not marked')}</small></div>${h==null?'':h<0?tag('Check times'):`<b>${h.toFixed(1)} h</b>`}</div>${seg('mark',a.status||'',MARKS.map(m=>[m,m]),'mark',`data-id="${esc(p.id)}" ${dis}`)}
    ${a.status==='Present'||a.status==='On duty'||a.work||a.in||a.out?`<div class="time"><label>In<input type="time" ${k('in','In time')} value="${esc(a.in)}"></label><label>Out<input type="time" ${k('out','Out time')} value="${esc(a.out)}"></label><label class="w">Work done<input type="text" ${k('work','Work done')} value="${esc(a.work)}"></label></div>`:''}</section>`}).join('')||`<section class="card empty"><p class="soft">No ${S.group==='staff'?'staff':'active incubatees'} recorded yet.</p><div class="row">${addBtn(S.group)}</div></section>`}</div>
  ${people.length?`<div class="sec"><h2>Monthly register</h2>${boss?'<button type="button" class="sm" data-act="export-xlsx">Excel / PDF</button>':''}</div>${month()}<section class="card">${!loaded(S.month)?wait:people.map(p=>{const s=sums(p.id);return`<div class="item"><div><b>${esc(p.name)}</b><small>${s.p} present · ${s.d} on duty · ${s.l} leave · ${s.a} absent</small></div><b>${s.h.toFixed(1)} h</b></div>`}).join('')}</section>`:''}`;
}
const accountBtn=()=>isShared()?`<button type="button" data-act="account" class="acct" aria-label="My account">${icon('user')}</button>`:'';
const menuBtn=()=>!boss?accountBtn():`<button type="button" data-act="menu" aria-label="Main menu">${icon('menu')}</button>`;
function menu(){
  const d=$('#dlg'),row=t=>`<button type="button" data-n="${t[0]}" ${t[0]===S.tab?'aria-current="page"':''}>${icon(t[0])}<span>${t[1]}</span></button>`;
  d.innerHTML=`<form class="menu"><h2>Main menu</h2>${TABS.map(row).join('')}<h3>Cells</h3>${CELLS.map(row).join('')}${isShared()?'<h3>Login</h3><button type="button" data-n="" data-acct>'+icon('user')+'<span>My account</span></button>':''}<div class="row end"><button type="button" data-x>Close</button></div></form>`;
  d.querySelectorAll('[data-n]').forEach(b=>b.onclick=()=>{d.close();if('acct' in b.dataset)accountDialog(d,toast);else location.hash=b.dataset.n});d.querySelector('[data-x]').onclick=()=>d.close();
  d.showModal();
}
function render(){
  late=false;
  const cur=S.tab==='reviews'?'incubatees':S.tab==='tasks'?'daily':S.tab;
  const link=(t,on)=>`<a href="#${t[0]}" ${on?'aria-current="page"':''}><span>${icon(t[0])}</span>${t[1]}</a>`,onCell=CELLS.some(t=>t[0]===cur);
  document.body.classList.toggle('solo',!boss);
  $('#nav').innerHTML=TABS.map(t=>link(t,t[0]===cur)).join('')+`<b class="only">Cells</b>`+CELLS.map(t=>link(t,t[0]===cur).replace('<a ','<a class="only" ')).join('')+(isShared()?`<b class="only">Login</b><button type="button" class="only navbtn" data-act="account"><span>${icon('user')}</span>My account</button>`:'');
  const up=['incubatees','reviews','staff','tasks','items','settings'].every(c=>ready[c]),fab=$('#fab');
  if(S.detail&&!by('incubatees',S.detail))S.detail=null;
  const v=scr(),c=v==='home'?'daily':v===S.tab&&group()?'staff':v,det=S.detail&&S.tab==='incubatees';
  $('#head').className=S.tab==='home'?'home':'';
  $('#head').innerHTML=(det?`<button type="button" data-act="back" aria-label="Back to incubatees">${icon('back')}</button>`:menuBtn())+`<h1>${det?esc(by('incubatees',S.detail).name):S.tab==='home'?'CII&amp;E Monitoring':S.tab==='attendance'?'Attendance':S.tab==='daily'?boss?'Daily tasks':'My tasks':cell()?cell():LIST[c].h}</h1>`+(S.tab==='home'?`<span>${parse(today()).toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short'})}</span>`:downloads&&!det&&up&&!problem?`<button type="button" data-act="csv" data-c="${c}" aria-label="Export as CSV">${icon('save')}</button>`:'');
  fab.hidden=!up||!!problem||!canWrite||v==='attendance'||!!det||(c==='daily'?!boss||!(cell()?data.staff.filter(p=>cellOf(p)===cell()):team()).length:!(c==='staff'?data.staff.filter(p=>cellOf(p)===group()):c==='tasks'&&cell()?data.tasks.filter(t=>cellHas(t.staff)):data[c]).length);
  fab.innerHTML=icon('add');fab.dataset.act=c==='daily'?'give':'add';fab.dataset.id=v==='daily'?S.me:'';fab.dataset.c=c;fab.setAttribute('aria-label','Add '+(c==='daily'?'daily tasks':one(c)||''));
  if(problem){$('#view').innerHTML=`<div class="card empty"><h2>Records are not available</h2><p class="soft">${esc(problem)}</p></div>`;return}
  if(!up)return;
  const a=document.activeElement,id=a?.id,pos=id==='q'?a.selectionStart:null,sx=$('.chips')?.scrollLeft||0;
  $('#view').innerHTML=S.tab==='home'?home():v==='attendance'?attendance():v==='daily'?daily():det?detail():list(c);
  if($('.chips'))$('.chips').scrollLeft=sx;
  if(id&&$('#view').querySelector('#'+CSS.escape(id))){const e=$('#'+CSS.escape(id));e.focus();if(pos!=null)e.setSelectionRange(pos,pos)}
}
let held=false; // no redraw while a finger is down, or its tap would be lost
const busy=()=>held||document.activeElement?.matches?.('[data-att],#every');
const refresh=()=>{if(busy())late=true;else render()};
addEventListener('pointerdown',()=>held=true,true);
for(const n of['pointerup','pointercancel'])addEventListener(n,()=>setTimeout(()=>{held=false;if(late&&!busy())render()},60),true);
document.addEventListener('focusout',()=>setTimeout(()=>{if(late&&!busy())render()},400));

function toast(msg,undo){
  clearTimeout(tt);const t=$('#toast');t.innerHTML=`<span>${esc(msg)}</span>${undo?'<button type="button">Undo</button>':''}`;t.hidden=false;
  if(undo)t.querySelector('button').onclick=()=>{t.hidden=true;undo()};
  tt=setTimeout(()=>t.hidden=true,undo?9000:4500);
}
const chain={};
function save(c,id,body){ // body null deletes; writes to one record run in order
  if(body&&['work','reports','attendance'].includes(c))body={...body,month:body.date.slice(0,7)};
  const k=c+'/'+id,run=async()=>{const r=db.doc(k);return body?r.set(body):r.delete()};
  return chain[k]=(chain[k]||Promise.resolve()).catch(()=>{}).then(run).then(()=>true,e=>{
    toast(e?.code==='invalid_argument'?'Not saved. You may have view-only access.':e?.code==='quota_exceeded'?'Not saved. Storage is full.':'Not saved. Check your connection and try again.');refresh();return false});
}
const body=x=>{const{id,...b}=x;return b};
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);

function form(c,id,ref){
  const x=id?by(c,id):{},d=$('#dlg');if(!x)return;
  if((c==='tasks'||c==='items')&&!pool('people').length){toast('Add a staff member or incubatee first.');return}
  if(c==='reviews'&&!data.incubatees.length){toast('Add an incubatee first.');return}
  d.innerHTML=`<form novalidate><h2>${id?'Edit':'Add'} ${c==='staff'?id?inOffice(x)?ONE.staff:'member':one(c):ONE[c]}</h2>${c==='staff'?'<div class="row" style="margin-top:16px"><span class="face" id="pv"></span><button type="button" id="pb">Choose photo</button><button type="button" id="px">Remove photo</button></div>':''}<div class="f">${F[c].map(([k,l,t,o={}])=>{
    const v=c==='staff'&&k==='cell'?id?cellOf(x):group()||OFFICE:x[k]??(id?'':(k==='incubatee'||k==='staff'||k==='person')&&ref?ref:o.now?today():o.d??''),at=`id="f-${k}" name="${k}" ${o.req?'required':''}`;
    const opts=t==='ref'?pool(o.c).filter(p=>o.c!=='people'||!cell()||p.g===cell()||p.id===v).sort((a,b)=>(b.g||'').localeCompare(a.g||'')||byRank(a,b)).map(p=>[p.id,p.g?p.name+' ('+(p.g==='Staff'||p.g==='Incubatee'?p.g.toLowerCase():p.g)+')':p.name]):(o.o||[]).map(p=>[p,p]);
    if(t==='ref'&&v&&!opts.some(p=>p[0]===v))opts.push([v,'Removed']);
    return`<label class="${t==='area'||o.w?'w':''}">${l}${o.req?' *':''}${t==='area'?`<textarea ${at}>${esc(v)}</textarea>`:t==='select'||t==='ref'?`<select ${at}><option value="">Choose</option>${opts.map(p=>`<option value="${esc(p[0])}" ${p[0]===v?'selected':''}>${esc(p[1])}</option>`).join('')}</select>`:`${o.l?`<datalist id="l-${k}">${o.l.map(y=>`<option value="${esc(y)}">`).join('')}</datalist>`:''}<input ${at} ${o.l?`list="l-${k}"`:''} type="${t}" value="${esc(v)}" ${t==='number'?`min="${o.min??0}" step="any" ${o.max?`max="${o.max}"`:''}`:''}>`}</label>`}).join('')}</div>
    <div class="row end"><button class="go">Save</button><button type="button" data-x>Cancel</button>${id?'<button type="button" data-del style="color:var(--brick)">Delete</button>':''}</div></form>`;
  const f=d.querySelector('form');let photo=x.photo||'';
  if(c==='staff'){const pv=()=>{$('#pv').innerHTML=inner({name:f.elements.name.value,photo});$('#px').hidden=!photo};pv();$('#pb').onclick=()=>pick(u=>{photo=u;pv()});$('#px').onclick=()=>{photo='';pv()}}
  if(c==='items'&&!id)f.elements.kind.onchange=()=>f.elements.use.value=f.elements.kind.value==='Stationery'?'No, used up':'Yes, to be returned';
  d.querySelector('[data-x]').onclick=()=>d.close();
  if(id)d.querySelector('[data-del]').onclick=async()=>{d.close();const old=body(x);if(S.detail===id)S.detail=null;const lm=c==='staff'&&members.find(m=>m.staff===id);if(lm?.role==='manager'){toast('The manager record cannot be deleted.');return}if(await save(c,id,null)){if(lm)await setLogin(lm.id,false).catch(()=>toast('Deleted, but the login could not be turned off.'));toast('Deleted '+(x.name||x.title||'review')+'.',()=>save(c,id,old))}};
  f.onsubmit=async e=>{e.preventDefault();if(!f.checkValidity()){f.reportValidity();return}
    const b=id?body(x):{};for(const[k,,t]of F[c]){const v=f.elements[k].value.trim();b[k]=t==='number'?(v===''?null:Number(v)):v}
    if(c==='staff')b.photo=photo;
    if(c==='items'&&usedUp(b))b.due=b.returned='';
    if(c==='tasks'){if(b.status==='Completed'&&!b.completed)b.completed=today();if(b.status!=='Completed')b.completed=''}
    if(c==='incubatees'||c==='staff'){if(data[c].some(p=>p.id!==id&&p.name.toLowerCase()===b.name.toLowerCase()&&(c!=='staff'||cellOf(p)===cellOf(b)))){f.elements.name.setCustomValidity('This name is already recorded.');f.reportValidity();f.elements.name.oninput=()=>f.elements.name.setCustomValidity('');return}}
    const go=f.querySelector('.go');go.disabled=true;go.textContent='Saving';
    if(await save(c,id||newId(),b)){d.close();toast('Saved.')}else{go.disabled=false;go.textContent='Save'}};
  d.showModal();
}
async function csv(c){
  let heads,rows;
  if(c==='attendance'){heads=['Date','Name','Group','Attendance','In','Out','Hours','Work done'];rows=data.attendance.filter(a=>inMonth(a.date)&&a.group===grpKey()&&(grpKey()!=='staff'||cellOf(by('staff',a.person)||{})===(cell()||OFFICE))).sort((a,b)=>a.date.localeCompare(b.date)).map(a=>[a.date,nameOf(a.group,a.person),a.group==='staff'?cell()||'Staff':'Incubatee',a.status,a.in,a.out,hours(a)?.toFixed(1)??'',a.work])}
  else if(c==='daily'){heads=['Date','Name','Task','Details','Report','Note'];rows=data.work.filter(w=>inMonth(w.date)&&(!cell()||cellHas(w.person))).sort((a,b)=>a.date.localeCompare(b.date)||nameOf('staff',a.person).localeCompare(nameOf('staff',b.person))).map(w=>[w.date,nameOf('staff',w.person),w.title,w.details,rep(w).status||'Not reported',rep(w).note])}
  else{heads=F[c].map(f=>f[1]);rows=rowsOf(c).map(x=>F[c].map(f=>f[2]==='ref'?nameOf(f[3].c,x[f[0]]):x[f[0]]))}
  if(!rows.length){toast('There is nothing to export yet.');return}
  const quoted=v=>{v=String(v??'');if(/^[=+\-@]/.test(v))v="'"+v;return'"'+v.replace(/"/g,'""')+'"'};
  try{await downloads.save({filename:`CIIE ${cell()?cell()+(c==='staff'?'':' '):''}${c==='daily'?'daily tasks':c==='staff'?cell()?'':OFFICE:c==='tasks'?'responsibilities':c} ${c==='attendance'||c==='daily'?S.month:today()}.csv`,data:'\ufeff'+[heads,...rows].map(r=>r.map(quoted).join(',')).join('\r\n')})}catch(e){if(e?.code!=='declined'&&e?.code!=='dismissed')toast('The file was not saved.')}
}
const grpKey=()=>cell()?'staff':S.group;
function attend(p,mark){ // mark: a status button, pressed again to clear it
  const a=data.attendance.find(x=>x.person===p&&x.date===S.day)||{},box=[...document.querySelectorAll('[data-p]')].find(x=>x.dataset.p===p),g=k=>box?.querySelector(`[data-k=${k}]`)?.value.trim()??a[k]??'';
  const b={date:S.day,person:p,group:grpKey(),status:mark?(a.status===mark?'':mark):a.status||'',in:g('in'),out:g('out'),work:g('work')};
  if(mark&&(!b.status||mark==='Leave'||mark==='Absent'))b.in=b.out='';
  if(!mark&&!b.status&&(b.in||b.out))b.status='Present';
  return save('attendance',S.day+'_'+p,b.status||b.work?b:null);
}

// ---- backup ----
async function backup(){
  try{
    const out={app:'CII&E Monitoring',saved:new Date().toISOString(),data:{}};
    for(const c of Object.keys(data))out.data[c]=Object.fromEntries((await db.collection(c).getAll()).map(x=>[x.id,x.data()]));
    saveFile({filename:`CIIE Monitoring backup ${today()}.json`,data:JSON.stringify(out,null,1)});
  }catch{toast('The backup could not be made. Check your connection and try again.')}
}
$('#restore').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  let list;
  try{const j=JSON.parse(await file.text());list=Object.keys(data).flatMap(c=>Object.entries(j.data[c]||{}).filter(([id,b])=>/^[\w.~:@+-]+$/.test(id)&&b&&typeof b==='object'&&(!['work','reports','attendance'].includes(c)||isDate(b.date))).map(([id,b])=>[c,id,b]))}
  catch{toast('This is not a CII&E Monitoring backup file.');return}
  const d=$('#dlg');
  d.innerHTML=`<form><h2>Restore ${count(list.length,'record')}?</h2><p class="soft" style="margin:10px 0 18px">Records with the same identity are replaced. Other records stay as they are.</p><div class="row end"><button class="go">Restore</button><button type="button">Cancel</button></div></form>`;
  d.querySelector('[type=button]').onclick=()=>d.close();
  d.querySelector('form').onsubmit=async ev=>{ev.preventDefault();d.querySelector('.go').disabled=true;let ok=0;for(const[c,id,b]of list)if(await save(c,id,b))ok++;d.close();toast(`${ok} of ${count(list.length,'record')} restored.`)};
  d.showModal();
};
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');if(!b)return;const{act,c,id,ref,n}=b.dataset;
  if(act==='account')accountDialog($('#dlg'),toast);
  if(act==='login'){const s=by('staff',id);loginDialog($('#dlg'),{id,name:s.name,email:s.email||''},members.find(x=>x.staff===id),toast)}
  if(act==='export-xlsx'||act==='export-pdf')openExportDialog($('#dlg'),{db,defaultMonth:S.month,defaultScope:cell()||'all',defaultFormat:act==='export-pdf'?'pdf':'xlsx',officeLabel:OFFICE,cellNames:CELLS.map(x=>x[1]),saveFile,toast});
  if(act==='backup')backup();
  if(act==='restore')$('#restore').click();
  if(act==='add')form(c,null,ref);
  if(act==='edit')form(c,id);
  if(act==='open'){S.detail=id;S.tab='incubatees';if(location.hash!=='#incubatees')history.replaceState(null,'','#incubatees');render();scrollTo(0,0)}
  if(act==='photo')pick(u=>{const x=by('staff',id);if(!x)return;const old=body(x);save('staff',id,{...old,photo:u}).then(ok=>ok&&toast('Photo saved.',()=>save('staff',id,old)))});
  if(act==='filter'){S.filter=n;render()}
  if(act==='group'){S.group=n;render()}
  if(act==='goto')location.hash=n;
  if(act==='day'){const d=add(S.day,Number(n));if(d<=today()){S.day=d;S.month=d.slice(0,7);render()}}
  if(act==='mark')attend(id,n);
  if(act==='dday'){const d=n==='0'?today():add(S.dd,Number(n));if(d<=add(today(),31)){S.dd=d;S.month=d.slice(0,7);render()}}
  if(act==='me'){S.me=id;render()}
  if(act==='give'){if(scr()!=='daily')S.dd=today();workForm('',id)}
  if(act==='menu')menu();
  if(act==='part'){S.part=n;S.q=S.filter='';render()}
  if(act==='allhere'){const l=data.staff.filter(p=>cellOf(p)===cell()&&!data.attendance.some(a=>a.person===p.id&&a.date===S.day&&a.status));Promise.all(l.map(p=>attend(p.id,'Present'))).then(x=>toast(x.every(Boolean)?count(l.length,'member')+' marked present.':'Some entries were not saved. Try again.'))}
  if(act==='wa')waForm(id,workOf(id,n).map(w=>w.title+(w.details?' ('+w.details+')':'')),n);
  if(act==='work')workForm(id);
  if(act==='report'||act==='rnote'||act==='carry'){
    const w=data.work.find(x=>x.id===id);if(!w)return;const x=rep(w);
    if(act==='rnote')reportForm(w,x.status);
    else if(act==='carry'){const d=add(w.date,1)<today()?today():add(w.date,1),{id:_,...o}=w;if(data.work.some(y=>y.from===id&&y.date===d)){toast('Already given again for '+show(d)+'.');return}const k=newId();save('work',k,{...o,date:d,from:id,at:new Date().toISOString()}).then(ok=>ok&&toast('Given again for '+show(d)+'.',()=>save('work',k,null)))}
    else if(x.status===n){const old=body(x);save('reports',id,null).then(ok=>ok&&toast('Report cleared.',()=>save('reports',id,old)))}
    else if(n==='Not finished')reportForm(w,n);
    else report(w,n,x.status===n?x.note:'').then(ok=>ok&&toast('Reported as finished.'));
  }
  if(act==='back'){S.detail=null;render()}
  if(act==='month'){const d=parse(S.month+'-01');d.setMonth(d.getMonth()+Number(n));S.month=iso(d).slice(0,7);render()}
  if(act==='csv')csv(c);
  if(c==='items'&&(act==='done'||act==='undone')){const x=by(c,id);if(!x)return;const old=body(x),on=act==='done';save(c,id,{...old,returned:on?today():''}).then(ok=>ok&&toast(on?'Marked returned.':'Marked as in use.',()=>save(c,id,old)));return}
  if(act==='undone'){const x=by(c,id);if(!x)return;const old=body(x);save(c,id,c==='tasks'?{...old,status:'In progress',completed:''}:{...old,actionStatus:'Open'}).then(ok=>ok&&toast('Reopened.',()=>save(c,id,old)))}
  if(act==='done'){const x=by(c,id);if(!x)return;const old=body(x);save(c,id,c==='tasks'?{...old,status:'Completed',completed:today()}:{...old,actionStatus:'Completed'}).then(ok=>ok&&toast('Marked completed.',()=>save(c,id,old)))}
});
document.addEventListener('input',e=>{if(e.target.id==='q'){S.q=e.target.value;render()}});
document.addEventListener('change',e=>{
  const t=e.target;
  if(t.id==='day'&&isDate(t.value)){if(t.value>today()){t.value=S.day;return}S.day=t.value;S.month=t.value.slice(0,7);render()}
  if(t.id==='dday'&&isDate(t.value)){if(t.value>add(today(),31)){t.value=S.dd;return}S.dd=t.value;S.month=t.value.slice(0,7);render()}
  if(t.id==='every'){const v=Math.round(Number(t.value));if(v>=1&&v<=365)save('settings','main',{reviewDays:v});else t.value=every()}
  if(t.dataset.att)attend(t.dataset.att);
});
const route=()=>{const h=location.hash.slice(1);const t=h==='reviews'||h==='tasks'||[...TABS,...CELLS].some(x=>x[0]===h)?h:'home';if(t!==S.tab||S.detail){S.q='';S.filter='';S.detail=null}if(t!==S.tab)S.part='members';S.tab=boss||!isShared()?t:'daily';render()};
addEventListener('hashchange',()=>{route();scrollTo(0,0)});
(async()=>{
  
  route();
  downloads={save:saveFile};
  let st;try{st=await openStore()}catch(e){console.error(e);problem='The database could not be opened. '+(e?.message||'');render();return}
  if(st.state==='signin'||st.state==='blocked'){loginScreen(st);return}
  db=st.db;me=st.member;boss=!me||me.role==='manager';canWrite=true;
  if(!boss){S.tab='daily';S.me=me.staff}
  route();
  if(me?.temp)passwordDialog($('#dlg'),true,toast);
  if(!boss){ // staff may read only their own card and tasks
    for(const c of Object.keys(data))ready[c]=true;ready.staff=false;
    need(today().slice(0,7));
    db.doc('staff/'+me.staff).onSnapshot(x=>{data.staff=x.exists?[{...x.data(),id:x.id}]:[];ready.staff=true;refresh()},()=>{problem='Your login is not linked to a staff record. Ask your manager.';render()});
    return;
  }
  if(me)db.collection('members').limit(1000).onSnapshot(q=>{members=q.docs.map(x=>({...x.data(),id:x.id}));refresh()},()=>{});
  need(today().slice(0,7));
  for(const c of Object.keys(data).filter(c=>!['work','reports','attendance'].includes(c))){
    db.collection(c).limit(1000).onSnapshot(s=>{data[c]=s.docs.map(x=>({...x.data(),id:x.id}));if(c==='staff')data[c].sort(byRank);ready[c]=true;refresh()},()=>{problem='The connection to the records was lost. Reload the page to try again.';render()});
  }
})();
