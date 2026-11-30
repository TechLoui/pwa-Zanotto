export function createEmployeeTeam({ api, toast, esc, createWizard, createManualRefresh }) {
  const $ = id => document.getElementById(id), root = $('employee-team-page');
  const form = $('form-usuario'), dialog = $('dialog-cadastro-camareira'), error = $('erro-cadastro-camareira');
  const personForm = $('team-person-form'), personDialog = $('team-person-dialog');
  const typeForm = $('team-type-form'), typeDialog = $('team-type-dialog'), confirmDialog = $('team-confirm-dialog');
  let people = [], types = [], busy = false, verified = true, loaded = false, generation = 0, loading = null, loadingGeneration = null, tab = 'people';
  let editingPerson = null, editingType = null, confirmation = null, returnFocus = null;
  const typeId = person => person.tipoFuncionarioId || 'camareira';
  const typeName = person => person.camareiraAdmin === true ? 'Camareira Adm' : person.tipoFuncionarioNome || types.find(item => item.id === typeId(person))?.nome || 'Camareira';
  const feedback = message => { $('team-feedback').textContent = message; $('team-feedback').hidden = !message; };
  function showError(id, value) { $(id).textContent = value; $(id).hidden = !value; }
  const refresh = createManualRefresh($('team-refresh'), () => load(), { label: 'Atualizar' });
  function typeOptions(select, current = '') {
    const currentType = types.find(item => item.id === current);
    const choices = types.filter(item => item.ativo || item.id === current);
    select.innerHTML = '<option value="">Escolha o tipo</option>' + choices.map(item => `<option value="${esc(item.id)}">${esc(item.nome)}${item.ativo ? '' : ' (inativo)'}</option>`).join('');
    if (current && !currentType) select.insertAdjacentHTML('beforeend', `<option value="${esc(current)}">Tipo anterior</option>`);
    select.value = current;
  }
  function userTypeControls() {
    const employee = form.role.value === 'camareira';
    form.querySelector('[data-team-type-field]').hidden = !employee;
    form.tipoFuncionarioId.required = employee; form.tipoFuncionarioId.disabled = busy || !employee;
    form.querySelector('[data-team-type-review]').hidden = !employee;
    $('titulo-cadastro-camareira').textContent = employee ? 'Cadastrar funcionário' : 'Cadastrar gestor';
    $('salvar-usuario').textContent = busy ? 'Cadastrando…' : employee ? 'Cadastrar funcionário' : 'Cadastrar gestor';
    adminField(form, employee && form.tipoFuncionarioId.value === 'camareira');
  }
  function adminField(target, eligible) {
    const input = target.elements.namedItem('camareiraAdmin');
    target.querySelector('[data-team-admin-field]').hidden = !eligible;
    input.disabled = busy || !verified || !eligible;
    if (!eligible) input.checked = false;
  }
  function controls() {
    const locked = busy || !verified || !loaded || Boolean(loading);
    root.setAttribute('aria-busy', String(busy || Boolean(loading))); refresh.setBusy(locked);
    root.querySelectorAll('button,input,select').forEach(element => { if (element.id !== 'team-refresh') element.disabled = locked; });
    root.querySelectorAll('[data-team-tab]').forEach(element => element.disabled = busy || !verified);
    for (const modal of [dialog, personDialog, typeDialog, confirmDialog]) modal.querySelectorAll('input,select,textarea,button').forEach(element => element.disabled = busy || !verified);
    wizard.setBusy(busy || !verified); typeWizard.setBusy(busy || !verified);
    userTypeControls();
    if (editingPerson) personForm.tipoFuncionarioId.disabled = busy || !verified || editingPerson.role !== 'camareira';
    adminField(personForm, editingPerson?.ativo === true && editingPerson.role === 'camareira' && personForm.tipoFuncionarioId.value === 'camareira');
    if (editingType?.sistema) { typeForm.nome.disabled = true; typeForm.ativo.disabled = true; }
  }
  function renderPeople() {
    const search = $('team-search').value.trim().toLocaleLowerCase('pt-BR'), filter = $('team-type-filter').value;
    const rows = people.filter(person => (!search || `${person.nome || ''} ${person.email || ''}`.toLocaleLowerCase('pt-BR').includes(search)) && (!filter || person.role === 'camareira' && typeId(person) === filter));
    $('team-caption').textContent = `${rows.length} de ${people.length} pessoa(s)`;
    $('lista-usuarios').innerHTML = rows.length ? rows.map(person => `<tr><td class="cell-title" data-label="Pessoa"><strong class="employee-team-person-name">${esc(person.nome)}</strong><small class="employee-team-person-email">${esc(person.email || '')}</small><span class="employee-team-person-type">${esc(person.role === 'camareira' ? typeName(person) : person.role === 'gestor' ? 'Gestor' : 'Administrador do grupo')}</span></td><td data-label="WhatsApp">${esc(person.telefone || 'Não informado')}</td><td data-label="Acesso">${person.role === 'camareira' ? 'Funcionário' : 'Gestão'}</td><td data-label="Status"><span class="badge ${person.ativo ? 'st-limpo' : 'st-neutro'}">${person.ativo ? 'Ativo' : 'Inativo'}</span></td><td class="cell-actions"><button type="button" class="btn btn-secundario" data-team-edit-person="${esc(person.uid)}">Editar dados</button>${person.role !== 'super_admin' ? `<button type="button" class="btn btn-link" data-team-toggle-person="${esc(person.uid)}">${person.ativo ? 'Desativar acesso' : 'Reativar acesso'}</button>` : ''}</td></tr>`).join('') : '<tr><td colspan="5">Nenhuma pessoa para este filtro.</td></tr>';
    controls();
  }
  function renderTypes() {
    $('team-types-list').innerHTML = types.map(item => {
      const count = people.filter(person => person.role === 'camareira' && typeId(person) === item.id).length;
      const scope = [item.permissoes?.quartos ? 'Quartos' : '', item.permissoes?.servicoQuarto ? 'Pedidos dos hóspedes' : ''].filter(Boolean);
      return `<article class="employee-type-card ${item.ativo ? '' : 'is-inactive'}"><div class="employee-type-heading"><span class="employee-type-avatar" aria-hidden="true">${esc(item.nome.slice(0,1).toLocaleUpperCase('pt-BR'))}</span><div><h2>${esc(item.nome)}</h2><span class="badge ${item.ativo ? 'st-limpo' : 'st-neutro'}">${item.ativo ? 'Ativo' : 'Inativo'}</span></div></div><p class="employee-type-count">${count} pessoa(s) cadastrada(s)</p><p class="employee-type-scope">${scope.length ? esc(scope.join(' · ')) : 'Demandas atribuídas à equipe'}</p>${item.sistema ? '<span class="badge st-neutro">Tipo padrão da propriedade</span>' : `<div class="form-actions"><button type="button" class="btn btn-secundario" data-team-edit-type="${esc(item.id)}">Editar tipo</button><button type="button" class="btn btn-link" data-team-toggle-type="${esc(item.id)}">${item.ativo ? 'Desativar' : 'Reativar'}</button></div>`}</article>`;
    }).join('');
  }
  function updateOptions() {
    const current = $('team-type-filter').value;
    $('team-type-filter').innerHTML = '<option value="">Todos os tipos</option>' + types.map(item => `<option value="${esc(item.id)}">${esc(item.nome)}${item.ativo ? '' : ' (inativo)'}</option>`).join('');
    $('team-type-filter').value = types.some(item => item.id === current) ? current : '';
  }
  async function load() {
    if (!verified || document.hidden) return;
    if (loading) return loadingGeneration === generation ? loading : loading.then(() => verified && !document.hidden ? load() : undefined);
    const version = generation; feedback('');
    loadingGeneration = version;
    loading = (async () => {
      const [users, catalog] = await Promise.all([api.get('/usuarios'), api.get('/tipos-funcionario')]);
      if (!verified || version !== generation || document.hidden) return;
      if (!Array.isArray(users) || !Array.isArray(catalog)) throw Error('Não foi possível interpretar a equipe.');
      people = users; types = catalog; loaded = true; updateOptions(); renderPeople(); renderTypes();
    })().catch(err => { if (verified && version === generation) feedback(`Não foi possível atualizar a equipe. ${err.message}`); }).finally(() => { loading = null; controls(); });
    controls(); return loading;
  }
  const wizard = createWizard(form, { dialog, errorElement:error, validateStep(index) { if (index === 1 && form.role.value === 'camareira' && !types.some(item => item.ativo && item.id === form.tipoFuncionarioId.value)) return 'Escolha um tipo de funcionário ativo.'; return true; }, onReview() {
    for (const name of ['nome','email','telefone','role','tipoFuncionarioId']) {
      const value = name === 'role' ? form.role.value === 'gestor' ? 'Gestor' : form.camareiraAdmin.checked ? 'Camareira Adm' : 'Funcionário' : name === 'tipoFuncionarioId' ? types.find(item => item.id === form.tipoFuncionarioId.value)?.nome : form.elements.namedItem(name).value.trim();
      form.querySelector(`[data-user-review="${name}"]`).textContent = value || (name === 'telefone' ? 'Não informado' : '-');
    }
  }});
  const typeWizard = createWizard(typeForm, { dialog:typeDialog, errorElement:$('team-type-error'), validateStep() { return typeForm.nome.value.trim() ? true : 'Informe o nome do tipo de funcionário.'; }, onReview() {
    typeForm.querySelector('[data-team-type-review-value="nome"]').textContent = typeForm.nome.value.trim();
    typeForm.querySelector('[data-team-type-review-value="ativo"]').textContent = typeForm.ativo.checked ? 'Disponível para novos cadastros' : 'Inativo';
  }});
  async function save(action, { modal, errorId, message, reset } = {}) {
    if (busy || !verified || !loaded) return;
    const version = generation; busy = true; controls(); if (errorId) showError(errorId,'');
    try {
      await action();
      if (!verified || version !== generation) return;
      modal?.close(); reset?.(); toast(message); await load();
    } catch (err) { if (verified && version === generation) errorId ? showError(errorId,err.message) : feedback(err.message); }
    finally { busy = false; controls(); if (verified && version !== generation) void load(); }
  }
  function selectTab(next) {
    tab = next;
    root.querySelectorAll('[data-team-tab]').forEach(button => { const current = button.dataset.teamTab === tab; button.setAttribute('aria-selected',String(current)); button.tabIndex = current ? 0 : -1; });
    $('team-panel-people').hidden = tab !== 'people'; $('team-panel-types').hidden = tab !== 'types';
    $('abrir-cadastro-camareira').hidden = tab !== 'people'; $('team-new-type').hidden = tab !== 'types';
  }
  root.querySelectorAll('[data-team-tab]').forEach((button,index,tabs) => {
    button.addEventListener('click',()=>selectTab(button.dataset.teamTab));
    button.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const target=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;selectTab(tabs[target].dataset.teamTab);tabs[target].focus();});
  });
  $('team-search').addEventListener('input',renderPeople); $('team-type-filter').addEventListener('change',renderPeople); form.role.addEventListener('change',userTypeControls);
  form.tipoFuncionarioId.addEventListener('change', userTypeControls);
  personForm.tipoFuncionarioId.addEventListener('change', () => adminField(personForm, editingPerson?.ativo === true && editingPerson.role === 'camareira' && personForm.tipoFuncionarioId.value === 'camareira'));
  $('abrir-cadastro-camareira').addEventListener('click',event=>{if(busy||!verified||!loaded)return;returnFocus=event.currentTarget;form.reset();typeOptions(form.tipoFuncionarioId);showError(error.id,'');wizard.reset();userTypeControls();dialog.showModal();form.nome.focus();});
  function openType(item,trigger) { if(busy||!verified||!loaded||item?.sistema)return;editingType=item;returnFocus=trigger;typeForm.reset();typeForm.nome.value=item?.nome||'';typeForm.ativo.checked=item?.ativo!==false;$('team-type-title').textContent=item?'Editar tipo de funcionário':'Cadastrar tipo de funcionário';showError('team-type-error','');typeWizard.reset();typeDialog.showModal();typeForm.nome.focus(); }
  $('team-new-type').addEventListener('click',event=>openType(null,event.currentTarget));
  function close(id) { if(!busy)$(id).close(); }
  $('fechar-cadastro-camareira').addEventListener('click',()=>close(dialog.id));$('cancelar-cadastro-camareira').addEventListener('click',()=>close(dialog.id));
  document.querySelectorAll('[data-team-close]').forEach(button=>button.addEventListener('click',()=>close(button.dataset.teamClose)));
  for(const modal of [dialog,personDialog,typeDialog,confirmDialog]) {modal.addEventListener('cancel',event=>{if(busy)event.preventDefault();});modal.addEventListener('close',()=>{if(returnFocus?.isConnected&&!busy&&verified)returnFocus.focus({preventScroll:true});});}
  form.addEventListener('submit',event=>{event.preventDefault();if(!wizard.isLast()||!form.checkValidity())return;const body=Object.fromEntries(new FormData(form));body.camareiraAdmin=!form.camareiraAdmin.disabled&&form.camareiraAdmin.checked;if(body.role!=='camareira')delete body.tipoFuncionarioId;void save(()=>api.post('/usuarios',body),{modal:dialog,errorId:error.id,message:body.role==='gestor'?'Gestor cadastrado':'Funcionário cadastrado',reset:()=>form.reset()});});
  personForm.addEventListener('submit',event=>{event.preventDefault();if(!editingPerson||!personForm.checkValidity())return;const body={telefone:personForm.telefone.value.trim(),camareiraAdmin:!personForm.camareiraAdmin.disabled&&personForm.camareiraAdmin.checked};if(editingPerson.role==='camareira'&&personForm.tipoFuncionarioId.value!==typeId(editingPerson))body.tipoFuncionarioId=personForm.tipoFuncionarioId.value;void save(()=>api.patch(`/usuarios/${encodeURIComponent(editingPerson.uid)}`,body),{modal:personDialog,errorId:'team-person-error',message:'Dados atualizados'});});
  typeForm.addEventListener('submit',event=>{event.preventDefault();if(!typeWizard.isLast()||!typeForm.checkValidity())return;const body={nome:typeForm.nome.value.trim(),ativo:typeForm.ativo.checked};void save(()=>editingType?api.patch(`/tipos-funcionario/${encodeURIComponent(editingType.id)}`,body):api.post('/tipos-funcionario',body),{modal:typeDialog,errorId:'team-type-error',message:'Tipo de funcionário salvo'});});
  root.addEventListener('click',event=>{
    const edit=event.target.closest('[data-team-edit-person]');if(edit&&!busy&&verified){editingPerson=people.find(item=>item.uid===edit.dataset.teamEditPerson);if(!editingPerson)return;returnFocus=edit;$('team-person-name').textContent=editingPerson.nome;personForm.telefone.value=editingPerson.telefone||'';typeOptions(personForm.tipoFuncionarioId,typeId(editingPerson));personForm.camareiraAdmin.checked=editingPerson.camareiraAdmin===true;personForm.querySelector('[data-team-person-type]').hidden=editingPerson.role!=='camareira';personForm.tipoFuncionarioId.required=editingPerson.role==='camareira';showError('team-person-error','');controls();personDialog.showModal();return;}
    const typeEdit=event.target.closest('[data-team-edit-type]');if(typeEdit){openType(types.find(item=>item.id===typeEdit.dataset.teamEditType),typeEdit);return;}
    const toggle=event.target.closest('[data-team-toggle-person],[data-team-toggle-type]');if(!toggle||busy||!verified)return;
    const isPerson=Boolean(toggle.dataset.teamTogglePerson),item=isPerson?people.find(item=>item.uid===toggle.dataset.teamTogglePerson):types.find(item=>item.id===toggle.dataset.teamToggleType);if(!item||item.sistema)return;
    confirmation={path:isPerson?`/usuarios/${encodeURIComponent(item.uid)}`:`/tipos-funcionario/${encodeURIComponent(item.id)}`,ativo:!item.ativo};returnFocus=toggle;
    $('team-confirm-title').textContent=item.ativo?isPerson?'Desativar acesso?':'Desativar tipo?':isPerson?'Reativar acesso?':'Reativar tipo?';
    $('team-confirm-description').textContent=isPerson?`${item.nome}: ${item.ativo?'a pessoa deixará de acessar o sistema. Os registros anteriores serão preservados.':'o acesso será liberado novamente.'}`:`${item.nome}: ${item.ativo?'não ficará disponível para novos cadastros. As pessoas e registros existentes serão preservados.':'voltará a ficar disponível para novos cadastros.'}`;showError('team-confirm-error','');confirmDialog.showModal();
  });
  $('team-confirm-submit').addEventListener('click',()=>{if(confirmation)void save(()=>api.patch(confirmation.path,{ativo:confirmation.ativo}),{modal:confirmDialog,errorId:'team-confirm-error',message:'Disponibilidade atualizada'});});
  window.addEventListener('zanotto:suspend',()=>{generation++;verified=false;for(const modal of [dialog,personDialog,typeDialog,confirmDialog])if(modal.open)modal.close();controls();});
  window.addEventListener('zanotto:resume',event=>{verified=true;controls();if(!event.detail?.initial&&!busy)void load();});
  selectTab(tab); void load();
}
