import { canChangeTeamPassword, createTeamPassword } from './team-password.js';

export function createEmployeeTeam({ usuario, api, toast, esc, createWizard, createManualRefresh, EMPLOYEE_MANAGEMENT_TABS, employeeManagementTabs, employeePermissions }) {
  const $ = id => document.getElementById(id), root = $('employee-team-page');
  const form = $('form-usuario'), dialog = $('dialog-cadastro-camareira'), error = $('erro-cadastro-camareira');
  const personForm = $('team-person-form'), personDialog = $('team-person-dialog');
  const typeForm = $('team-type-form'), typeDialog = $('team-type-dialog'), confirmDialog = $('team-confirm-dialog');
  let people = [], types = [], busy = false, verified = true, loaded = false, generation = 0, loading = null, loadingGeneration = null, tab = 'people';
  let editingPerson = null, editingType = null, confirmation = null, returnFocus = null;
  const fullManager = ['gestor', 'super_admin'].includes(usuario.role);
  const passwordEditor = fullManager ? createTeamPassword({ usuario, api, toast }) : null;
  const tabDefinitions = Array.isArray(EMPLOYEE_MANAGEMENT_TABS) ? EMPLOYEE_MANAGEMENT_TABS : [];
  const ownTabs = new Set(employeeManagementTabs(usuario));
  const typeId = person => person.tipoFuncionarioId || 'camareira';
  const typeName = person => person.tipoFuncionarioNome || types.find(item => item.id === typeId(person))?.nome || 'Camareira';
  const typeFunction = type => type?.funcaoOperacional || (type?.id === 'camareira' ? 'camareira' : 'geral');
  const managementTabs = type => type?.gestao?.ativa === true && Array.isArray(type.gestao.abas) ? tabDefinitions.filter(tab => type.gestao.abas.includes(tab.id)) : [];
  const canUseType = type => fullManager || Boolean(type) && (typeFunction(type) !== 'camareira' || employeePermissions(usuario).quartos) && managementTabs(type).every(tab => ownTabs.has(tab.id));
  const canManagePerson = person => fullManager || person.role === 'camareira' && canUseType(types.find(type => type.id === typeId(person)));
  const art = name => `<img src="/assets/img/icons-modern/${esc(name || 'settings')}.webp" width="28" height="28" alt="" aria-hidden="true">`;
  const feedback = message => { $('team-feedback').textContent = message; $('team-feedback').hidden = !message; };
  function showError(id, value) { $(id).textContent = value; $(id).hidden = !value; }
  const refresh = createManualRefresh($('team-refresh'), () => load(), { label: 'Atualizar' });
  function typeOptions(select, current = '') {
    const currentType = types.find(item => item.id === current);
    const choices = types.filter(item => (item.ativo || item.id === current) && canUseType(item));
    select.innerHTML = '<option value="">Escolha o tipo</option>' + choices.map(item => `<option value="${esc(item.id)}">${esc(item.nome)}${item.ativo ? '' : ' (inativo)'}</option>`).join('');
    if (fullManager && current && !currentType) select.insertAdjacentHTML('beforeend', `<option value="${esc(current)}">Tipo anterior</option>`);
    select.value = current;
  }
  function userTypeControls() {
    const employee = form.role.value === 'camareira';
    form.querySelector('[data-team-type-field]').hidden = !employee;
    form.tipoFuncionarioId.required = employee; form.tipoFuncionarioId.disabled = busy || !employee;
    form.querySelector('[data-team-type-review]').hidden = !employee;
    $('titulo-cadastro-camareira').textContent = employee ? 'Cadastrar funcionário' : 'Cadastrar gestor';
    $('salvar-usuario').textContent = busy ? 'Cadastrando…' : employee ? 'Cadastrar funcionário' : 'Cadastrar gestor';
    renderInheritedAccess(form, employee ? form.tipoFuncionarioId.value : null);
  }
  function renderInheritedAccess(target, id) {
    const block = target.querySelector('[data-team-type-summary]'), type = types.find(item => item.id === id);
    block.hidden = !type;
    if (!type) { block.replaceChildren(); return; }
    const tabs = managementTabs(type);
    const summary = tabs.slice(0, 3).map(tab => tab.label).join(' · ') + (tabs.length > 3 ? ` · +${tabs.length - 3}` : '');
    block.innerHTML = `${art(tabs.length ? 'settings' : typeFunction(type) === 'camareira' ? 'housekeeping' : 'demands')}<div><strong>${tabs.length ? `Gestão · ${tabs.length} aba${tabs.length === 1 ? '' : 's'}` : 'Acesso operacional'}</strong><span>${tabs.length ? esc(summary) : typeFunction(type) === 'camareira' ? 'Quartos e pedidos dos hóspedes' : 'Demandas da sua equipe'}</span><small>Definido pelo tipo ${esc(type.nome)}.</small></div>`;
  }
  function selectedTypeTabs() {
    return typeForm.gestaoAtiva.checked ? [...typeForm.querySelectorAll('[name=gestaoAbas]:checked')].map(input => input.value) : [];
  }
  function typeAccessControls() {
    const enabled = typeForm.gestaoAtiva.checked;
    $('team-type-tab-fieldset').hidden = !enabled;
    typeForm.querySelectorAll('[name=gestaoAbas]').forEach(input => input.disabled = busy || !verified || !enabled);
    const count = selectedTypeTabs().length;
    $('team-type-tabs-count').textContent = `${count} selecionada${count === 1 ? '' : 's'}`;
    if (editingType?.sistema) {
      typeForm.nome.disabled = true; typeForm.ativo.disabled = true;
      typeForm.querySelectorAll('[name=funcaoOperacional]').forEach(input => input.disabled = true);
    }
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
    renderInheritedAccess(personForm, editingPerson?.role === 'camareira' ? personForm.tipoFuncionarioId.value : null);
    typeAccessControls();
  }
  function renderPeople() {
    const search = $('team-search').value.trim().toLocaleLowerCase('pt-BR'), filter = $('team-type-filter').value;
    const rows = people.filter(person => canManagePerson(person) && (!search || `${person.nome || ''} ${person.email || ''}`.toLocaleLowerCase('pt-BR').includes(search)) && (!filter || person.role === 'camareira' && typeId(person) === filter));
    $('team-caption').textContent = `${rows.length} de ${people.length} pessoa(s)`;
    $('lista-usuarios').innerHTML = rows.length ? rows.map(person => `<tr><td class="cell-title" data-label="Pessoa"><strong class="employee-team-person-name">${esc(person.nome)}</strong><small class="employee-team-person-email">${esc(person.email || '')}</small><span class="employee-team-person-type">${esc(person.role === 'camareira' ? typeName(person) : person.role === 'gestor' ? 'Gestor' : 'Administrador do grupo')}</span></td><td data-label="WhatsApp">${esc(person.telefone || 'Não informado')}</td><td data-label="Acesso">${person.role === 'camareira' ? 'Funcionário' : 'Gestão'}</td><td data-label="Status"><span class="badge ${person.ativo ? 'st-limpo' : 'st-neutro'}">${person.ativo ? 'Ativo' : 'Inativo'}</span></td><td class="cell-actions"><button type="button" class="btn btn-secundario" data-team-edit-person="${esc(person.uid)}">Editar dados</button>${canChangeTeamPassword(usuario, person) ? `<button type="button" class="btn btn-secundario" data-team-password="${esc(person.uid)}">Alterar senha</button>` : ''}${person.role !== 'super_admin' ? `<button type="button" class="btn btn-link" data-team-toggle-person="${esc(person.uid)}">${person.ativo ? 'Desativar acesso' : 'Reativar acesso'}</button>` : ''}</td></tr>`).join('') : '<tr><td colspan="5">Nenhuma pessoa para este filtro.</td></tr>';
    controls();
  }
  function renderTypes() {
    if (!fullManager) { $('team-types-list').replaceChildren(); return; }
    $('team-types-list').innerHTML = types.map(item => {
      const count = people.filter(person => person.role === 'camareira' && typeId(person) === item.id).length;
      const tabs = managementTabs(item), housekeeping = typeFunction(item) === 'camareira';
      return `<article class="employee-type-card ${item.ativo ? '' : 'is-inactive'}"><div class="employee-type-heading"><span class="employee-type-avatar" aria-hidden="true">${art(housekeeping ? 'housekeeping' : 'demands')}</span><div><h2>${esc(item.nome)}</h2><span class="badge ${item.ativo ? 'st-limpo' : 'st-neutro'}">${item.ativo ? 'Ativo' : 'Inativo'}</span></div></div><p class="employee-type-count">${count} pessoa(s) cadastrada(s)</p><p class="employee-type-scope">${housekeeping ? 'Quartos e pedidos dos hóspedes' : 'Demandas da sua equipe'}</p><div class="employee-type-management-summary"><strong>${tabs.length ? `Gestão · ${tabs.length} aba${tabs.length === 1 ? '' : 's'}` : 'Gestão desativada'}</strong>${tabs.length ? `<span>${esc(tabs.map(tab => tab.label).join(' · '))}</span>` : ''}</div>${item.sistema ? '<span class="badge st-neutro">Tipo padrão da propriedade</span>' : ''}<div class="form-actions"><button type="button" class="btn btn-secundario" data-team-edit-type="${esc(item.id)}">Editar tipo</button>${item.sistema ? '' : `<button type="button" class="btn btn-link" data-team-toggle-type="${esc(item.id)}">${item.ativo ? 'Desativar' : 'Reativar'}</button>`}</div></article>`;
    }).join('');
  }
  function updateOptions() {
    const current = $('team-type-filter').value;
    $('team-type-filter').innerHTML = '<option value="">Todos os tipos</option>' + types.filter(canUseType).map(item => `<option value="${esc(item.id)}">${esc(item.nome)}${item.ativo ? '' : ' (inativo)'}</option>`).join('');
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
      const value = name === 'role' ? form.role.value === 'gestor' ? 'Gestor' : 'Funcionário' : name === 'tipoFuncionarioId' ? types.find(item => item.id === form.tipoFuncionarioId.value)?.nome : form.elements.namedItem(name).value.trim();
      form.querySelector(`[data-user-review="${name}"]`).textContent = value || (name === 'telefone' ? 'Não informado' : '-');
    }
  }});
  $('team-type-tabs').innerHTML = tabDefinitions.map(tab => `<label class="employee-type-tab-choice"><input type="checkbox" name="gestaoAbas" value="${esc(tab.id)}"><span>${art(tab.icon)}<strong>${esc(tab.label)}</strong></span></label>`).join('');
  const typeWizard = createWizard(typeForm, { dialog:typeDialog, errorElement:$('team-type-error'), validateStep(index) {
    if (index === 0 && !typeForm.nome.value.trim()) return 'Informe o nome do tipo de funcionário.';
    if (index === 1 && typeForm.gestaoAtiva.checked && !selectedTypeTabs().length) return 'Selecione ao menos uma aba para ativar a gestão.';
    return true;
  }, onReview() {
    const tabs = selectedTypeTabs();
    typeForm.querySelector('[data-team-type-review-value="nome"]').textContent = typeForm.nome.value.trim();
    typeForm.querySelector('[data-team-type-review-value="funcaoOperacional"]').textContent = typeForm.funcaoOperacional.value === 'camareira' ? 'Camareira' : 'Outras funções';
    typeForm.querySelector('[data-team-type-review-value="ativo"]').textContent = typeForm.ativo.checked ? 'Disponível para novos cadastros' : 'Inativo';
    typeForm.querySelector('[data-team-type-review-value="gestao"]').textContent = tabs.length ? `${tabs.length} aba${tabs.length === 1 ? '' : 's'} autorizada${tabs.length === 1 ? '' : 's'}` : 'Desativada';
    const block = typeForm.querySelector('[data-team-type-review-tabs]'); block.hidden = !tabs.length;
    block.innerHTML = tabs.length ? `<strong>Abas autorizadas</strong><div>${tabDefinitions.filter(tab => tabs.includes(tab.id)).map(tab => `<span>${art(tab.icon)}${esc(tab.label)}</span>`).join('')}</div>` : '';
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
    if (next === 'types' && !fullManager) return;
    tab = next;
    root.querySelectorAll('[data-team-tab]').forEach(button => { const current = button.dataset.teamTab === tab; button.setAttribute('aria-selected',String(current)); button.tabIndex = current ? 0 : -1; });
    $('team-panel-people').hidden = tab !== 'people'; $('team-panel-types').hidden = tab !== 'types';
    $('abrir-cadastro-camareira').hidden = tab !== 'people'; $('team-new-type').hidden = tab !== 'types';
  }
  root.querySelectorAll('[data-team-tab]').forEach((button,index,tabs) => {
    button.addEventListener('click',()=>selectTab(button.dataset.teamTab));
    button.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const visible=[...tabs].filter(tab=>!tab.hidden),current=visible.indexOf(button),target=event.key==='Home'?0:event.key==='End'?visible.length-1:(current+(event.key==='ArrowRight'?1:-1)+visible.length)%visible.length;selectTab(visible[target].dataset.teamTab);visible[target].focus();});
  });
  $('team-search').addEventListener('input',renderPeople); $('team-type-filter').addEventListener('change',renderPeople); form.role.addEventListener('change',userTypeControls);
  form.tipoFuncionarioId.addEventListener('change', userTypeControls);
  personForm.tipoFuncionarioId.addEventListener('change', () => renderInheritedAccess(personForm, personForm.tipoFuncionarioId.value));
  function typeAccessChanged() {
    typeAccessControls();
    if ((!typeForm.gestaoAtiva.checked || selectedTypeTabs().length) && $('team-type-error').textContent === 'Selecione ao menos uma aba para ativar a gestão.') showError('team-type-error', '');
  }
  typeForm.gestaoAtiva.addEventListener('change', typeAccessChanged);
  $('team-type-tabs').addEventListener('change', typeAccessChanged);
  $('abrir-cadastro-camareira').addEventListener('click',event=>{if(busy||!verified||!loaded)return;returnFocus=event.currentTarget;form.reset();typeOptions(form.tipoFuncionarioId);showError(error.id,'');wizard.reset();userTypeControls();dialog.showModal();form.nome.focus();});
  function openType(item, trigger) {
    if (busy || !verified || !loaded || !fullManager) return;
    editingType = item; returnFocus = trigger; typeForm.reset();
    typeForm.nome.value = item?.nome || ''; typeForm.ativo.checked = item?.ativo !== false;
    typeForm.funcaoOperacional.value = typeFunction(item);
    typeForm.gestaoAtiva.checked = item?.gestao?.ativa === true;
    typeForm.querySelectorAll('[name=gestaoAbas]').forEach(input => input.checked = Array.isArray(item?.gestao?.abas) && item.gestao.abas.includes(input.value));
    const count = item ? people.filter(person => person.role === 'camareira' && typeId(person) === item.id).length : 0;
    $('team-type-impact').textContent = count ? `As alterações serão aplicadas às ${count} pessoa${count === 1 ? '' : 's'} deste tipo.` : 'O acesso será herdado por quem receber este tipo.';
    $('team-type-title').textContent = item ? 'Editar tipo de funcionário' : 'Cadastrar tipo de funcionário';
    showError('team-type-error', ''); controls(); typeWizard.reset(); typeDialog.showModal();
    if (item?.sistema) typeForm.gestaoAtiva.focus(); else typeForm.nome.focus();
  }
  $('team-new-type').addEventListener('click',event=>openType(null,event.currentTarget));
  function close(id) { if(!busy)$(id).close(); }
  $('fechar-cadastro-camareira').addEventListener('click',()=>close(dialog.id));$('cancelar-cadastro-camareira').addEventListener('click',()=>close(dialog.id));
  document.querySelectorAll('[data-team-close]').forEach(button=>button.addEventListener('click',()=>close(button.dataset.teamClose)));
  for(const modal of [dialog,personDialog,typeDialog,confirmDialog]) {modal.addEventListener('cancel',event=>{if(busy)event.preventDefault();});modal.addEventListener('close',()=>{if(returnFocus?.isConnected&&!busy&&verified)returnFocus.focus({preventScroll:true});});}
  form.addEventListener('submit', event => {
    event.preventDefault(); if (!wizard.isLast() || !form.checkValidity()) return;
    const body = Object.fromEntries(new FormData(form));
    if (!fullManager) body.role = 'camareira';
    if (body.role !== 'camareira') delete body.tipoFuncionarioId;
    else if (!types.some(type => type.id === body.tipoFuncionarioId && type.ativo && canUseType(type))) return;
    void save(() => api.post('/usuarios', body), { modal: dialog, errorId: error.id, message: body.role === 'gestor' ? 'Gestor cadastrado' : 'Funcionário cadastrado', reset: () => form.reset() });
  });
  personForm.addEventListener('submit', event => {
    event.preventDefault(); if (!editingPerson || !canManagePerson(editingPerson) || !personForm.checkValidity()) return;
    const body = { telefone: personForm.telefone.value.trim() };
    if (editingPerson.role === 'camareira' && personForm.tipoFuncionarioId.value !== typeId(editingPerson)) {
      if (!types.some(type => type.id === personForm.tipoFuncionarioId.value && type.ativo && canUseType(type))) return;
      body.tipoFuncionarioId = personForm.tipoFuncionarioId.value;
    }
    void save(() => api.patch(`/usuarios/${encodeURIComponent(editingPerson.uid)}`, body), { modal: personDialog, errorId: 'team-person-error', message: 'Dados atualizados' });
  });
  typeForm.addEventListener('submit', event => {
    event.preventDefault(); if (!fullManager || !typeWizard.isLast() || !typeForm.checkValidity()) return;
    const body = { gestao: { ativa: typeForm.gestaoAtiva.checked, abas: selectedTypeTabs() } };
    if (!editingType?.sistema) Object.assign(body, { nome: typeForm.nome.value.trim(), ativo: typeForm.ativo.checked, funcaoOperacional: typeForm.funcaoOperacional.value });
    void save(() => editingType ? api.patch(`/tipos-funcionario/${encodeURIComponent(editingType.id)}`, body) : api.post('/tipos-funcionario', body), { modal: typeDialog, errorId: 'team-type-error', message: 'Tipo de funcionário salvo' });
  });
  root.addEventListener('click',event=>{
    const password=event.target.closest('[data-team-password]');if(password&&!busy&&verified&&loaded){const person=people.find(item=>item.uid===password.dataset.teamPassword);if(person&&canChangeTeamPassword(usuario,person))passwordEditor?.open(person,password);return;}
    const edit=event.target.closest('[data-team-edit-person]');if(edit&&!busy&&verified){editingPerson=people.find(item=>item.uid===edit.dataset.teamEditPerson);if(!editingPerson||!canManagePerson(editingPerson))return;returnFocus=edit;$('team-person-name').textContent=editingPerson.nome;personForm.telefone.value=editingPerson.telefone||'';typeOptions(personForm.tipoFuncionarioId,typeId(editingPerson));personForm.querySelector('[data-team-person-type]').hidden=editingPerson.role!=='camareira';personForm.tipoFuncionarioId.required=editingPerson.role==='camareira';showError('team-person-error','');controls();personDialog.showModal();return;}
    const typeEdit=event.target.closest('[data-team-edit-type]');if(typeEdit){openType(types.find(item=>item.id===typeEdit.dataset.teamEditType),typeEdit);return;}
    const toggle=event.target.closest('[data-team-toggle-person],[data-team-toggle-type]');if(!toggle||busy||!verified)return;
    const isPerson=Boolean(toggle.dataset.teamTogglePerson),item=isPerson?people.find(item=>item.uid===toggle.dataset.teamTogglePerson):types.find(item=>item.id===toggle.dataset.teamToggleType);if(!item||item.sistema||isPerson&&!canManagePerson(item)||!isPerson&&!fullManager)return;
    confirmation={path:isPerson?`/usuarios/${encodeURIComponent(item.uid)}`:`/tipos-funcionario/${encodeURIComponent(item.id)}`,ativo:!item.ativo};returnFocus=toggle;
    $('team-confirm-title').textContent=item.ativo?isPerson?'Desativar acesso?':'Desativar tipo?':isPerson?'Reativar acesso?':'Reativar tipo?';
    $('team-confirm-description').textContent=isPerson?`${item.nome}: ${item.ativo?'a pessoa deixará de acessar o sistema. Os registros anteriores serão preservados.':'o acesso será liberado novamente.'}`:`${item.nome}: ${item.ativo?'não ficará disponível para novos cadastros. As pessoas e registros existentes serão preservados.':'voltará a ficar disponível para novos cadastros.'}`;showError('team-confirm-error','');confirmDialog.showModal();
  });
  $('team-confirm-submit').addEventListener('click',()=>{if(confirmation)void save(()=>api.patch(confirmation.path,{ativo:confirmation.ativo}),{modal:confirmDialog,errorId:'team-confirm-error',message:'Disponibilidade atualizada'});});
  window.addEventListener('zanotto:suspend',()=>{generation++;verified=false;for(const modal of [dialog,personDialog,typeDialog,confirmDialog])if(modal.open)modal.close();controls();});
  window.addEventListener('zanotto:resume',event=>{verified=true;controls();if(!event.detail?.initial&&!busy)void load();});
  $('team-tab-types').hidden = !fullManager;
  const managerOption = form.role.querySelector('[value=gestor]'); managerOption.hidden = managerOption.disabled = !fullManager;
  form.querySelector('[data-team-role-field]').hidden = !fullManager;
  selectTab(tab); void load();
}
