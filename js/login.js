window.addEventListener('ss:ready',()=>{
  const q=new URLSearchParams(location.search);
  const u=Auth.user();
  const go=user=>location.href=user.role==='adopter'&&q.get('apply')?`adopter.html?apply=${encodeURIComponent(q.get('apply'))}`:Auth.home(user.role);
  if(u){go(u);return}
  if(q.get('need'))$('#err1').textContent=`Sign in with a ${q.get('need')} account to open that page.`;
  if(q.get('apply'))$('#toUp').href='register.html?apply='+encodeURIComponent(q.get('apply'));
  document.querySelectorAll('.eye').forEach(button=>button.addEventListener('click',()=>{
    const input=$('#'+button.dataset.for),visible=input.type==='password';
    input.type=visible?'text':'password';button.textContent=visible?'Hide':'Show';
    button.setAttribute('aria-label',visible?'Hide password':'Show password');
  }));
  $('#fIn').addEventListener('submit',async event=>{
    event.preventDefault();const button=event.currentTarget.querySelector('button[type="submit"],button:not([type])');
    const error=$('#err1');error.textContent='';button.disabled=true;button.textContent='Signing in…';
    try{await Auth.login($('#e1').value,$('#p1').value);await DB.flush();go(Auth.user());}
    catch(problem){error.textContent=problem.message||'Email or password is incorrect.';button.disabled=false;button.textContent='Sign in';}
  });
});
