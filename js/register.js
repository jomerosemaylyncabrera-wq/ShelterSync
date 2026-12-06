window.addEventListener('ss:ready',()=>{
  const q=new URLSearchParams(location.search);
  const go=user=>location.href=user.role==='adopter'&&q.get('apply')?`adopter.html?apply=${encodeURIComponent(q.get('apply'))}`:Auth.home(user.role);
  if(Auth.user()){go(Auth.user());return}
  if(q.get('apply'))$('#toIn').href='login.html?apply='+encodeURIComponent(q.get('apply'));
  document.querySelectorAll('.eye').forEach(button=>button.addEventListener('click',()=>{
    const input=$('#'+button.dataset.for),visible=input.type==='password';
    input.type=visible?'text':'password';button.textContent=visible?'Hide':'Show';
    button.setAttribute('aria-label',visible?'Hide password':'Show password');
  }));
  $('#p2').addEventListener('input',event=>{
    const value=event.target.value,score=value?[value.length>=8,/[A-Z]/.test(value),/[0-9]/.test(value),/[^A-Za-z0-9]/.test(value)].filter(Boolean).length:0;
    $('#mbar').style.width=score*25+'%';$('#mbar').style.background=['','#c23a4b','#f2a007','#1d7a8a','#17835a'][score];
    $('#mtxt').textContent=value?['','Add a few characters','Fair start','Good password','Strong password'][score]:'Use 8+ characters with a capital letter and a number.';
  });
  $('#fUp').addEventListener('submit',async event=>{
    event.preventDefault();const error=$('#err2'),button=event.currentTarget.querySelector('button[type="submit"],button:not([type])');
    const phone=$('#ph2').value.replace(/[\s-]/g,'');error.textContent='';
    if(!/^(09|\+639)\d{9}$/.test(phone)){error.textContent='Enter a Philippine mobile number, for example 0917-123-4567.';return}
    if($('#p2').value!==$('#p3').value){error.textContent='The passwords do not match.';return}
    if($('#p2').value.length<8||!/[A-Z]/.test($('#p2').value)||!/[0-9]/.test($('#p2').value)){error.textContent='Use at least 8 characters, one capital letter, and one number.';return}
    button.disabled=true;button.textContent='Creating account…';
    try{const user=await Auth.register($('#n2').value.trim(),$('#e2').value,$('#p2').value,phone);go(user);}
    catch(problem){error.textContent=problem.message||'Could not create the account.';button.disabled=false;button.textContent='Create account';}
  });
});
