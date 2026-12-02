/** Management-only inbox; records and decisions always come from the scoped API. */
export function createCancellationNotices({ api, toast = () => {}, documentRef = document, windowRef = window }) {
  const doc=documentRef,win=windowRef;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const button=doc.createElement('button');button.type='button';button.className='cancellation-inbox-trigger';button.hidden=true;
  button.setAttribute('aria-haspopup','dialog');button.innerHTML='<img src="/assets/img/icons-modern/notifications.webp" width="27" height="27" alt=""><span>Serviços cancelados</span><b>0</b>';
  const dialog=doc.createElement('dialog');dialog.className='dialog cancellation-inbox';dialog.setAttribute('aria-labelledby','cancellation-inbox-title');
  dialog.innerHTML='<header><div><small>PARA A GESTÃO</small><h2 id="cancellation-inbox-title" tabindex="-1">Serviços cancelados</h2></div><button type="button" class="cancellation-inbox-close" data-cancel-inbox-close aria-label="Fechar avisos">×</button></header><div class="cancellation-inbox-body" data-cancel-inbox-body></div><p class="cancellation-inbox-feedback" role="status" hidden></p><footer data-cancel-inbox-footer></footer>';
  doc.body.append(button,dialog);
  let verified=!doc.hidden&&!doc.querySelector('.app-workspace[inert]'),generation=0,pending=null,queued=false,busy=false,items=[],view='list',selected=null,people=[],target='',destroyed=false;
  const body=dialog.querySelector('[data-cancel-inbox-body]'),footer=dialog.querySelector('[data-cancel-inbox-footer]'),feedback=dialog.querySelector('.cancellation-inbox-feedback');
  const allowed=()=>!destroyed&&verified&&!doc.hidden&&!doc.body.classList.contains('has-active-work');
  let previouslyAllowed=allowed();
  function message(text=''){feedback.textContent=text;feedback.hidden=!text;}
  function controls(){button.hidden=!allowed()||!items.length;button.querySelector('b').textContent=items.length;button.disabled=busy;dialog.querySelectorAll('button,input').forEach(input=>input.disabled=busy||!allowed());const submit=dialog.querySelector('[data-cancel-redirect-confirm]');if(submit)submit.disabled||=!target;dialog.setAttribute('aria-busy',String(busy));}
  function render(){
    message('');
    if(view==='list'){
      body.innerHTML=items.length?items.map(item=>`<article class="cancellation-inbox-card"><div class="cancellation-inbox-service"><img src="/assets/img/icons-modern/${item.tipo==='limpeza'?'housekeeping':'demands'}.webp" width="38" height="38" alt=""><div><h3>${esc(item.servicoNome)}</h3><span>${esc(item.localNome)}</span></div></div><p><strong>${esc(item.camareiraNome)}</strong> cancelou este atendimento direcionado.</p><blockquote>${esc(item.motivo)}</blockquote><div class="cancellation-inbox-actions"><button type="button" class="btn btn-primary" data-cancel-inbox-redirect="${esc(item.id)}">Redirecionar</button><button type="button" class="btn btn-secundario" data-cancel-inbox-end="${esc(item.id)}">Cancelar solicitação</button></div></article>`).join(''):'<div class="cancellation-inbox-empty"><img src="/assets/img/icons-modern/clean.webp" width="55" height="55" alt=""><h3>Tudo conferido</h3><p>Nenhum cancelamento aguardando sua decisão.</p></div>';
      footer.replaceChildren();
    }else if(view==='redirect'){
      body.innerHTML=`<div class="cancellation-inbox-selected"><strong>${esc(selected.servicoNome)}</strong><span>${esc(selected.localNome)}</span></div><h3>Quem vai receber?</h3><div class="cancellation-inbox-people">${people.map(person=>`<label><input type="radio" name="cancellation-assignee" value="${esc(person.uid)}"${target===person.uid?' checked':''}><span><strong>${esc(person.nome)}</strong><small>${esc(person.tipoFuncionarioNome||'Equipe')}</small><em class="${person.status==='em_atendimento'?'is-busy':''}">${person.status==='em_atendimento'?'<img src="/assets/img/icons-modern/progress.webp" width="21" height="21" alt="">Em atendimento · entra na fila':person.status==='livre'?'✓ Livre':'Disponibilidade não confirmada'}</em>${person.pendentes?`<small>${esc(person.pendentes)} na fila</small>`:''}</span></label>`).join('')}</div>${!people.length?'<p>Nenhum funcionário disponível para este serviço.</p>':''}`;
      footer.innerHTML='<button type="button" class="btn btn-secundario" data-cancel-inbox-back>Voltar</button><button type="button" class="btn btn-primary" data-cancel-redirect-confirm>Confirmar redirecionamento</button>';
    }else{
      body.innerHTML=`<div class="cancellation-inbox-selected"><strong>${esc(selected.servicoNome)}</strong><span>${esc(selected.localNome)}</span></div><h3>Cancelar esta solicitação?</h3><p>Ela será encerrada sem gerar outro atendimento. O serviço cancelado e a justificativa continuam no histórico.</p>`;
      footer.innerHTML='<button type="button" class="btn btn-secundario" data-cancel-inbox-back>Voltar</button><button type="button" class="btn cancellation-inbox-end-confirm" data-cancel-end-confirm>Cancelar solicitação</button>';
    }
    controls();
  }
  async function refresh(){
    if(!allowed())return;if(pending){queued=true;return pending.promise;}
    const entry={ticket:generation,promise:null};pending=entry;
    entry.promise=(async()=>{try{const response=await api.get('/operacao/cancelamentos');if(entry.ticket!==generation||!allowed())return;if(!Array.isArray(response?.itens))throw Error('Não foi possível consultar os avisos.');items=response.itens;controls();if(dialog.open&&view==='list')render();}catch(error){if(entry.ticket===generation&&allowed()&&error.code!=='SESSION_READ_ABORTED'){if(error.status===403){items=[];controls();}else if(dialog.open)message(error.message||'Não foi possível consultar os avisos.');}}finally{if(pending===entry)pending=null;if(queued&&allowed()){queued=false;void refresh();}}})();
    return entry.promise;
  }
  async function choose(id){
    const item=items.find(value=>value.id===id);if(!item||busy||!allowed())return;selected=item;target='';busy=true;controls();const ticket=generation;
    try{const response=await api.get(`/operacao/cancelamentos/${encodeURIComponent(id)}/responsaveis`);if(ticket!==generation||!allowed())return;people=Array.isArray(response?.itens)?response.itens:[];view='redirect';render();}catch(error){if(ticket===generation&&allowed())message(error.message);}finally{busy=false;controls();}
  }
  async function decide(action){
    if(!selected||busy||!allowed()||action==='redirecionar'&&!people.some(person=>person.uid===target))return;
    const id=selected.id,ticket=generation;busy=true;controls();message('');
    try{await api.post(`/operacao/cancelamentos/${encodeURIComponent(id)}/${action}`,action==='redirecionar'?{camareiraId:target}:{});if(ticket!==generation||!allowed())return;items=items.filter(item=>item.id!==id);view='list';selected=null;render();toast(action==='redirecionar'?'Serviço redirecionado para a fila da pessoa escolhida.':'Solicitação cancelada. Histórico preservado.');await refresh();}
    catch(error){if(ticket===generation&&allowed())message(error.message||'Não foi possível concluir. Atualize os avisos e tente novamente.');}
    finally{busy=false;controls();}
  }
  button.addEventListener('click',()=>{if(!allowed()||busy)return;view='list';selected=null;render();dialog.showModal();dialog.querySelector('h2').focus({preventScroll:true});void refresh();});
  dialog.addEventListener('click',event=>{
    if(busy||!allowed())return;const e=event.target;
    if(e.closest('[data-cancel-inbox-close]'))dialog.close();
    const redirect=e.closest('[data-cancel-inbox-redirect]');if(redirect)void choose(redirect.dataset.cancelInboxRedirect);
    const end=e.closest('[data-cancel-inbox-end]');if(end){selected=items.find(item=>item.id===end.dataset.cancelInboxEnd);if(selected){view='end';render();}}
    if(e.closest('[data-cancel-inbox-back]')){view='list';selected=null;render();}
    if(e.closest('[data-cancel-redirect-confirm]'))void decide('redirecionar');
    if(e.closest('[data-cancel-end-confirm]'))void decide('encerrar');
  });
  dialog.addEventListener('change',event=>{if(event.target.name==='cancellation-assignee'){target=event.target.value;controls();}});
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  win.addEventListener('zanotto:suspend',()=>{verified=false;generation++;queued=false;previouslyAllowed=false;if(dialog.open)dialog.close();controls();});
  win.addEventListener('zanotto:resume',()=>{verified=true;previouslyAllowed=allowed();controls();void refresh();});
  win.addEventListener('zanotto:operation-change',event=>{if(event.detail?.collections?.some(name=>['limpezas','demandas'].includes(name)))void refresh();});
  const observer=typeof MutationObserver==='function'?new MutationObserver(()=>{const available=allowed(),reopened=available&&!previouslyAllowed;previouslyAllowed=available;controls();if(reopened)void refresh();}):null;observer?.observe(doc.body,{attributes:true,attributeFilter:['class']});
  controls();void refresh();return{refresh,destroy(){destroyed=true;verified=false;generation++;observer?.disconnect();button.remove();dialog.remove();}};
}
