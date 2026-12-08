window.addEventListener('ss:ready',()=>{
  const user=Auth.guard('adopter');if(!user)return;
  $('#adopterApp').innerHTML=`<div class="page-heading"><div><h1>My adoption journey</h1><p class="muted" id="who"></p></div><a class="btn ghost" href="index.html#pets">Browse public listings</a></div>
    <div class="tabs"><button class="on" data-t="find">Find a pet</button><button data-t="applications">My applications</button><button data-t="notifications">Notifications</button><button data-t="updates">Adoption updates</button></div>
    <section class="pane" id="find"><div id="petSearch"></div></section>
    <section class="pane" id="applications" hidden><div id="applicationsList"></div></section>
    <section class="pane" id="notifications" hidden><div id="notificationsList"></div></section>
    <section class="pane" id="updates" hidden><div id="adoptionUpdates"></div></section>`;
  $('#who').textContent=`Signed in as ${user.name}. Only you can see your applications.`;
  tabs();petGrid($('#petSearch'),{available:true});
  const petNameFor=id=>(Pets.get(id)||{name:'Animal record'}).name;
  const commit=async(result,message,render)=>{
    if(fail(result))return false;
    try{await DB.flush();if(render)render();if(message)toast(message);return true}
    catch(error){toast(error.message||'Could not save changes.');return false}
  };
  function renderApplications(){
    const rows=Apps.all().filter(app=>app.userId===user.id).slice().sort((a,b)=>b.date.localeCompare(a.date));
    $('#applicationsList').innerHTML=rows.length?`<div class="case-list">${rows.map(app=>`<article class="case-card"><div class="row"><div><h3>${esc(petNameFor(app.petId))}</h3><span class="muted">Applied ${esc(app.date||'')}</span></div>${badge(app.status)}</div>
      ${app.decisionReason?`<p class="decision-note"><b>From the shelter:</b> ${esc(app.decisionReason)}</p>`:''}
      ${app.appointment?`<div class="appointment-note"><b>Meet-and-greet</b><br>${esc(app.appointment.date)} at ${esc(app.appointment.time)} · ${esc(app.appointment.staffName||'Shelter staff')} · ${badge(app.appointment.status)}${app.appointment.publicNote?`<p class="muted">${esc(app.appointment.publicNote)}</p>`:''}</div>`:'<p class="muted">The shelter will contact you if it needs more information or to arrange a visit.</p>'}
      <div class="row action-row"><button class="btn ghost sm" type="button" data-detail="${esc(app.petId)}">Animal details</button>${app.status==='needs_info'?`<button class="btn sm" type="button" data-update="${esc(app.id)}">Send requested information</button>`:''}</div></article>`).join('')}</div>`:
      '<div class="empty-panel"><h3>No applications yet</h3><p class="muted">When you find a good fit, apply from a pet’s profile. The shelter will keep your application status here.</p><button class="btn" type="button" data-open-tab="find">Browse available pets</button></div>';
    document.querySelectorAll('#applicationsList [data-detail]').forEach(button=>button.addEventListener('click',()=>showPet(button.dataset.detail)));
    document.querySelectorAll('#applicationsList [data-update]').forEach(button=>button.addEventListener('click',()=>editApplication(button.dataset.update)));
    document.querySelectorAll('#applicationsList [data-open-tab]').forEach(button=>button.addEventListener('click',()=>document.querySelector('[data-t="find"]').click()));
  }
  function applicationForm(app){
    const pet=Pets.get(app.petId);if(!pet||pet.status!=='available'){toast('This animal is no longer available for applications.');return}
    const editing=!!app.id;
    openModal(editing?'Send the requested information':`Apply to meet ${esc(pet.name)}`,`<p class="muted">The shelter uses this information to review your application and arrange a visit.</p><form id="applicationForm" class="form">
      <div class="two"><label>Mobile number<input name="contact" required value="${esc(app.contact||user.phone||'')}" autocomplete="tel"></label><label>Home address or city<input name="address" required value="${esc(app.address||'')}" autocomplete="address-level2"></label></div>
      <div class="two"><label>Home type<select name="housing"><option value="">Choose one</option>${['House','Apartment','Condo','Farm','Other'].map(v=>`<option ${app.housing===v?'selected':''}>${v}</option>`).join('')}</select></label><label>Other pets in your home<input name="otherPets" value="${esc(app.otherPets||'')}" placeholder="None, or tell us a little"></label></div>
      <label>Preferred visit date<input type="date" name="visit" min="${today()}" value="${esc(app.preferredVisit||'')}" required></label>
      <label>Why do you think this is a good match?<textarea name="reason" rows="4" required maxlength="1500">${esc(app.reason||'')}</textarea></label>
      <p class="muted">Submitting an application does not reserve or release the animal. Shelter staff will review it and contact you.</p><p class="err" id="applicationError" role="alert"></p>
      <button class="btn" type="submit">${editing?'Send information':'Submit application'}</button></form>`);
    $('#applicationForm').addEventListener('submit',async event=>{
      event.preventDefault();const form=event.currentTarget,button=form.querySelector('button[type="submit"]'),fields=Object.fromEntries(new FormData(form));
      button.disabled=true;button.textContent='Sending…';
      const result=editing?updateMyApplication(app.id,fields):submitApplication(pet.id,fields);
      const ok=await commit(result,editing?'Information sent to the shelter.':'Application sent to the shelter.',renderApplications);
      if(ok){closeModal();document.querySelector('[data-t="applications"]').click();}
      else{button.disabled=false;button.textContent=editing?'Send information':'Submit application';}
    });
  }
  function editApplication(id){const row=Apps.get(id);if(row)applicationForm(row)}
  function renderUpdates(){
    const records=Adoptions.all().filter(record=>record.userId===user.id);
    $('#adoptionUpdates').innerHTML=records.length?records.map(record=>`<article class="case-card"><div class="row"><div><h3>${esc(record.adopterName||user.name)} · ${esc(petNameFor(record.petId))}</h3><span class="muted">Released ${esc(record.releaseDate)}</span></div><span class="badge adopted">Adopted</span></div>
      <div class="case-meta">Agreement reference: <b>${esc(record.agreementRef||'Not recorded')}</b></div>
      <p class="muted">This reference matches the shelter’s adoption agreement. Keep it with your paperwork.</p>
      <form class="form update-form" data-adoption="${esc(record.id)}"><label>Private update for the shelter<textarea name="text" rows="3" maxlength="1200" placeholder="How is your pet settling in?" required></textarea></label><button class="btn sm" type="submit">Send update</button></form>
      ${(record.feedback||[]).length?`<details><summary>Earlier updates (${record.feedback.length})</summary><ul class="rec">${record.feedback.map(note=>`<li>${esc(note.text)}<br><span class="muted">${esc(when(note.at))}</span></li>`).join('')}</ul></details>`:''}</article>`).join(''):
      '<div class="empty-panel"><h3>No finalized adoptions linked to this account yet</h3><p class="muted">Once a shelter finalizes an adoption for your account, you can send private follow-up updates here.</p></div>';
    document.querySelectorAll('.update-form').forEach(form=>form.addEventListener('submit',async event=>{
      event.preventDefault();const id=form.dataset.adoption,textValue=new FormData(form).get('text'),result=addFeedback(id,textValue);
      if(await commit(result,'Update sent to the shelter.',renderUpdates))form.reset();
    }));
  }
  function renderNotifications(){
    const rows=Notifications.all().filter(note=>note.userId===user.id).slice().sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
    const unread=rows.filter(note=>!note.readAt).length,tab=document.querySelector('[data-t="notifications"]');
    if(tab)tab.innerHTML=`Notifications${unread?` <span class="tab-count">${unread}</span>`:''}`;
    $('#notificationsList').innerHTML=rows.length?`<div class="section-head"><div><h2>Shelter messages</h2><p class="muted">Updates about your applications, visits and completed adoptions.</p></div>${unread?`<button class="btn ghost sm" type="button" id="readAll">Mark all read</button>`:''}</div><div class="case-list">${rows.map(note=>`<article class="case-card notice-card ${note.readAt?'read':''}"><div class="row"><div><p>${esc(note.message)}</p><time class="muted">${esc(when(note.createdAt))}</time></div>${note.readAt?'<span class="badge completed">Read</span>':'<span class="badge scheduled">New</span>'}</div>${!note.readAt?`<button class="btn ghost sm" type="button" data-read-note="${esc(note.id)}">Mark read</button>`:''}</article>`).join('')}</div>`:'<div class="empty-panel"><h3>No shelter messages yet</h3><p class="muted">Application decisions, visit changes and adoption confirmations will appear here.</p></div>';
    const markRead=async ids=>{
      const list=Notifications.all();list.forEach(note=>{if(ids.includes(note.id)&&!note.readAt)note.readAt=stamp()});Notifications.save(list);
      try{await DB.flush();renderNotifications()}catch(error){toast(error.message||'Could not update messages.')}
    };
    document.querySelectorAll('[data-read-note]').forEach(button=>button.onclick=()=>markRead([button.dataset.readNote]));
    $('#readAll')?.addEventListener('click',()=>markRead(rows.filter(note=>!note.readAt).map(note=>note.id)));
  }
  document.addEventListener('click',event=>{
    const link=event.target.closest('a[href^="adopter.html?apply="]');
    if(!link)return;event.preventDefault();const id=new URL(link.href).searchParams.get('apply');const existing=Apps.all().find(a=>a.petId===id&&a.userId===user.id&&['pending','needs_info','approved'].includes(a.status));
    if(existing){document.querySelector('[data-t="applications"]').click();toast('You already have an open application for this animal.');return}
    applicationForm({petId:id});
  });
  const refresh=()=>{petGrid($('#petSearch'),{available:true});renderApplications();renderNotifications();renderUpdates()};
  window.addEventListener('ss:reloaded',refresh);
  renderApplications();renderNotifications();renderUpdates();
  const apply=new URLSearchParams(location.search).get('apply');
  if(apply)applicationForm({petId:apply});
});
