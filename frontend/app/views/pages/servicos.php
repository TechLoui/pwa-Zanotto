<?php $suitePricingFamilies = ['standard_gold' => 'Suítes Standard e Gold', 'gold_master' => 'Suítes Gold Master', 'presidencial' => 'Suíte Presidencial', 'bangalo_colonial' => 'Bangalô Colonial']; ?>
<section class="casa-page services-page suite-pricing-page">
    <h1 class="sr-only">Catálogo de serviços</h1>
    <div class="page-actions"><button type="button" class="btn btn-primary" id="novo-servico" aria-haspopup="dialog" aria-controls="editor-servico">Novo serviço</button></div>
    <div class="section-links"><a href="/configuracoes">Configurações</a><a href="/servicos">Operação dos serviços</a></div>
    <dialog class="dialog registration-dialog wizard-dialog casa-page" id="editor-servico" aria-labelledby="titulo-editor-servico">
        <div class="dialog-heading"><h2 id="titulo-editor-servico">Cadastrar serviço</h2><button type="button" class="btn btn-link" id="fechar-servico">Fechar</button></div>
        <form id="form-servico" method="post" class="settings-form service-form">
            <input type="hidden" name="id">
            <ol class="wizard-steps" aria-label="Etapas do cadastro"><li data-wizard-label>Dados</li><li data-wizard-label>Atendimento</li><li data-wizard-label>Valores</li><li data-wizard-label>Revisão</li></ol>
            <p data-wizard-progress role="status"></p>
            <section data-wizard-step aria-label="Dados do serviço">
            <label>Nome do serviço<input name="nome" maxlength="100" placeholder="Ex.: Arrumação" required></label>
            <label>Descrição<textarea name="descricao" rows="3" maxlength="500" placeholder="O que está incluído neste cuidado"></textarea></label>
            </section>
            <section data-wizard-step aria-label="Atendimento do serviço" hidden>
            <label>Tempo mínimo para concluir (minutos)<input type="number" name="tempoMinimoMin" min="0" max="1440" step="1" value="5" required aria-describedby="servico-tempo-ajuda"></label>
            <p class="muted" id="servico-tempo-ajuda">Contado a partir de Iniciar serviço, mesmo com o app fechado. Zero desativa o mínimo. Alterações valem para os próximos inícios.</p>
            <label class="checkbox-label"><input type="checkbox" name="ativo" checked>Disponível para novas solicitações</label>
            <label class="checkbox-label"><input type="checkbox" name="liberadoHospede">Disponível para hóspedes?</label>
            <p class="muted">O hóspede poderá solicitar este serviço após confirmar a hospedagem. Serviços não liberados ficam restritos à equipe.</p>
            </section>
            <section data-wizard-step aria-label="Remuneração do serviço" hidden>
            <fieldset class="service-pricing"><legend>Remuneração por serviço</legend>
                <p class="service-productivity-intro">Valor da produtividade para quem realiza cada serviço concluído.</p>
                <input type="hidden" name="precificacao" value="padrao">
                <div class="service-pricing-modes" role="group" aria-label="Como calcular a produtividade"><button type="button" data-pricing-mode="tipo_suite" aria-pressed="false"><?= icon('rooms') ?><strong>Por tipo de suíte</strong><small>Tarifa por família de acomodação.</small></button><button type="button" data-pricing-mode="padrao" aria-pressed="true"><?= icon('finance') ?><strong>Valor padrão</strong><small>Valor base e categorias opcionais.</small></button></div>
                <div id="servico-valores-suite" class="service-suite-prices" hidden>
                    <p class="muted">O tipo da acomodação define o valor. Casal, triplo e quádruplo seguem a mesma tarifa da família.</p>
                    <?php foreach ($suitePricingFamilies as $key => $label): ?><label class="service-suite-price-row"><span><?= e($label) ?></span><span class="service-suite-money"><span aria-hidden="true">R$</span><input type="number" name="suite_<?= e($key) ?>" data-suite-value="<?= e($key) ?>" aria-label="Valor para <?= e($label) ?>" min="0" max="10000000" step="0.01" required disabled></span></label><?php endforeach; ?>
                    <p class="service-suite-notice">Acomodação com tipo não reconhecido precisa de conferência antes de abrir o serviço.</p>
                </div>
                <div id="servico-valores-padrao">
                <label>Valor padrão (R$)<input type="number" name="valorPadrao" min="0" max="10000000" step="0.01" required></label>
                <details class="service-category-prices"><summary>Valores por categoria de quarto</summary><p class="muted">Opcional. O valor da categoria substitui o padrão somente neste serviço.</p><div id="servico-categorias"></div><button type="button" class="btn btn-link" id="adicionar-categoria">Adicionar categoria</button></details>
                </div>
                <p class="muted">Os valores valem para novas solicitações. Serviços já registrados mantêm sua remuneração.</p>
            </fieldset>
            </section>
            <section data-wizard-step aria-label="Revisar serviço" hidden>
                <h3>Confira o serviço</h3>
                <dl class="wizard-review">
                    <div><dt>Serviço</dt><dd id="revisao-servico-nome"></dd></div>
                    <div><dt>Disponibilidade</dt><dd id="revisao-servico-ativo"></dd></div>
                    <div><dt>Hóspedes</dt><dd id="revisao-servico-hospedes"></dd></div>
                    <div><dt>Descrição</dt><dd id="revisao-servico-descricao"></dd></div>
                    <div><dt>Tempo mínimo</dt><dd id="revisao-servico-tempo"></dd></div>
                    <div><dt>Cálculo da produtividade</dt><dd id="revisao-servico-precificacao"></dd></div>
                    <div id="revisao-servico-padrao"><dt>Valor padrão</dt><dd id="revisao-servico-valor"></dd></div>
                    <div><dt id="revisao-servico-categorias-label">Valores por categoria</dt><dd><ul id="revisao-servico-categorias"></ul></dd></div>
                </dl>
                <p class="muted">As alterações valem para novas solicitações. Os registros anteriores preservam a remuneração aplicada.</p>
            </section>
            <footer class="form-actions wizard-actions"><button type="button" class="btn btn-secundario" data-wizard-back hidden>Voltar</button><button type="button" class="btn btn-primary" data-wizard-next>Continuar</button><button type="submit" class="btn btn-primary" id="salvar-servico" data-wizard-submit hidden>Salvar serviço</button><button type="button" class="btn btn-secundario" data-wizard-cancel id="cancelar-servico">Cancelar</button><span id="servico-status" class="muted" role="status"></span></footer>
        </form>
    </dialog>
    <p class="list-caption" id="servicos-resumo" role="status">Carregando serviços…</p>
    <div id="lista-servicos" class="service-catalog" aria-label="Catálogo de serviços"></div>
</section>
<script type="module">
    import { api } from '<?= asset('js/api.js') ?>';
    import { onReady, toast, esc, moeda } from '<?= asset('js/app.js') ?>';
    import { createWizard } from '<?= asset('js/wizard.js') ?>';
    const form = document.getElementById('form-servico'), editor = document.getElementById('editor-servico');
    const lista = document.getElementById('lista-servicos'), categorias = document.getElementById('servico-categorias');
    const novo = document.getElementById('novo-servico'), fecharButton = document.getElementById('fechar-servico');
    const suiteFamilies = <?= json_encode($suitePricingFamilies, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG) ?>;
    const suiteValues = document.getElementById('servico-valores-suite'), standardValues = document.getElementById('servico-valores-padrao');
    let servicos = [], salvando = false, returnFocus = novo, legacyPricing = { valorPadrao: 0, valoresPorTipo: {} }, savedSuiteValues = null;
    const suiteMode = () => form.elements.precificacao.value === 'tipo_suite';
    function sincronizarPrecificacao(mode = form.elements.precificacao.value) {
        form.elements.precificacao.value = mode === 'tipo_suite' ? 'tipo_suite' : 'padrao';
        suiteValues.hidden = !suiteMode(); standardValues.hidden = suiteMode();
        suiteValues.querySelectorAll('input').forEach(input => input.disabled = salvando || !suiteMode());
        standardValues.querySelectorAll('input,button').forEach(input => input.disabled = salvando || suiteMode());
        form.querySelectorAll('[data-pricing-mode]').forEach(button => { button.disabled = salvando; button.setAttribute('aria-pressed', String(button.dataset.pricingMode === form.elements.precificacao.value)); });
    }
    function lerValoresSuite() {
        return Object.fromEntries(Object.keys(suiteFamilies).map(key => [key, Number(form.elements.namedItem('suite_' + key).value)]));
    }
    function validarCategorias() {
        const vistos = new Set();
        for (const row of categorias.querySelectorAll('.linha-tipo')) {
            const tipo = row.querySelector('[data-categoria]').value.trim(), input = row.querySelector('[data-valor]'), valor = input.value;
            if (!tipo || valor === '') return 'Preencha a categoria e o valor ou remova a linha vazia.';
            if (['__proto__', 'constructor', 'prototype'].includes(tipo)) return 'Use outro nome para a categoria.';
            if (vistos.has(tipo)) return 'Cada categoria pode aparecer uma única vez.';
            if (!input.checkValidity() || !Number.isFinite(Number(valor))) return 'Informe um valor válido para cada categoria.';
            vistos.add(tipo);
        }
        return true;
    }
    function revisar() {
        document.getElementById('revisao-servico-nome').textContent = form.elements.nome.value.trim();
        document.getElementById('revisao-servico-ativo').textContent = form.elements.ativo.checked ? 'Disponível para novas solicitações' : 'Indisponível para novas solicitações';
        document.getElementById('revisao-servico-hospedes').textContent = form.elements.liberadoHospede.checked ? 'Liberado' : 'Reservado à equipe';
        document.getElementById('revisao-servico-descricao').textContent = form.elements.descricao.value.trim() || 'Sem descrição';
        document.getElementById('revisao-servico-tempo').textContent = Number(form.elements.tempoMinimoMin.value) ? `${Number(form.elements.tempoMinimoMin.value)} minuto(s) após iniciar` : 'Sem tempo mínimo';
        document.getElementById('revisao-servico-precificacao').textContent = suiteMode() ? 'Por tipo de suíte' : 'Valor padrão e categorias';
        document.getElementById('revisao-servico-padrao').hidden = suiteMode();
        document.getElementById('revisao-servico-valor').textContent = moeda(Number(form.elements.valorPadrao.value));
        document.getElementById('revisao-servico-categorias-label').textContent = suiteMode() ? 'Remuneração por suíte' : 'Valores por categoria';
        const list = document.getElementById('revisao-servico-categorias'); list.replaceChildren();
        if (suiteMode()) {
            for (const [key, label] of Object.entries(suiteFamilies)) { const item = document.createElement('li'); item.textContent = `${label}: ${moeda(lerValoresSuite()[key])}`; list.appendChild(item); }
            return;
        }
        for (const row of categorias.querySelectorAll('.linha-tipo')) {
            const item = document.createElement('li'); item.textContent = `${row.querySelector('[data-categoria]').value.trim()}: ${moeda(Number(row.querySelector('[data-valor]').value))}`; list.appendChild(item);
        }
        if (!list.children.length) { const item = document.createElement('li'); item.textContent = 'Mesmo valor padrão para todas as categorias'; list.appendChild(item); }
    }
    const wizard = createWizard(form, {
        dialog: editor, errorElement: document.getElementById('servico-status'),
        validateStep(index) {
            if (index === 0 && !form.elements.nome.value.trim()) return 'Informe o nome do serviço.';
            return index === 2 && !suiteMode() ? validarCategorias() : true;
        },
        onReview: revisar,
    });
    function linhaCategoria(tipo = '', valor = '') {
        const row = document.createElement('div'); row.className = 'form-inline linha-tipo';
        row.innerHTML = `<label>Categoria do quarto<input data-categoria maxlength="100" value="${esc(tipo)}" placeholder="Ex.: Suíte"></label><label>Valor (R$)<input data-valor type="number" min="0" max="10000000" step="0.01" value="${esc(valor)}"></label><button type="button" class="btn btn-link" data-remover-categoria>Remover</button>`;
        categorias.appendChild(row);
    }
    function editar(servico = null, trigger = novo) {
        if (salvando || editor.open) return;
        form.reset(); form.elements.id.value = servico?.id || ''; form.elements.nome.value = servico?.nome || '';
        form.elements.descricao.value = servico?.descricao || ''; form.elements.valorPadrao.value = servico?.valorPadrao ?? '';
        form.elements.tempoMinimoMin.value = servico ? servico.tempoMinimoMin ?? 0 : 5;
        form.elements.ativo.checked = servico?.ativo !== false;
        form.elements.liberadoHospede.checked = servico?.liberadoHospede === true;
        legacyPricing = { valorPadrao: servico?.valorPadrao ?? 0, valoresPorTipo: { ...(servico?.valoresPorTipo || {}) } };
        savedSuiteValues = servico?.valoresPorSuite ? { ...servico.valoresPorSuite } : null;
        for (const key of Object.keys(suiteFamilies)) form.elements.namedItem('suite_' + key).value = savedSuiteValues?.[key] ?? '';
        categorias.innerHTML = ''; Object.entries(servico?.valoresPorTipo || {}).forEach(([tipo, valor]) => linhaCategoria(tipo, valor));
        sincronizarPrecificacao(servico?.precificacao);
        document.getElementById('titulo-editor-servico').textContent = servico ? 'Configurar serviço' : 'Cadastrar serviço';
        document.getElementById('servico-status').textContent = ''; returnFocus = trigger;
        editor.querySelector('.service-category-prices').open = Object.keys(servico?.valoresPorTipo || {}).length > 0;
        wizard.reset();
        editor.showModal(); form.elements.nome.focus();
    }
    async function carregar() {
        servicos = await api.get('/servicos');
        document.getElementById('servicos-resumo').textContent = `${servicos.length} serviço(s) · ${servicos.filter(s => s.ativo).length} disponível(is)`;
        lista.innerHTML = servicos.length ? servicos.map(s => `<article class="service-card ${s.ativo ? '' : 'is-inactive'}" data-service-card="${esc(s.id)}"><div class="service-card-heading"><div class="service-card-identity"><img class="context-service-art" src="/assets/img/icons-modern/${s.id === 'limpeza' ? 'housekeeping' : s.id === 'arrumacao' ? 'arrumacao' : 'services'}.webp" width="48" height="48" alt="" aria-hidden="true"><h2>${esc(s.nome)}</h2></div><span class="badge ${s.ativo ? 'st-limpo' : 'st-neutro'}">${s.ativo ? 'Ativo' : 'Inativo'}</span></div><p class="muted">${esc(s.descricao || (s.id === 'limpeza' ? 'Limpeza no check-out.' : s.id === 'arrumacao' ? 'Arrumação durante a estadia.' : 'Produtividade para quem realiza o cuidado.'))}</p><p class="service-minimum-note">${Number(s.tempoMinimoMin) ? `Tempo mínimo: ${esc(String(s.tempoMinimoMin))} minuto(s)` : 'Sem tempo mínimo configurado'}</p>${s.precificacao === 'tipo_suite' ? `<div class="service-suite-card-caption"><?= icon('finance') ?><span>Produtividade por tipo de suíte</span></div><dl class="service-suite-rate-list">${Object.entries(suiteFamilies).map(([key,label]) => `<div data-suite-rate="${esc(key)}"><dt>${esc(label)}</dt><dd>${s.valoresPorSuite?.[key] != null ? moeda(s.valoresPorSuite[key]) : 'Não configurado'}</dd></div>`).join('')}</dl>` : `<div class="service-price"><strong>${moeda(s.valorPadrao)}</strong><span>produtividade padrão</span></div>${Object.keys(s.valoresPorTipo || {}).length ? `<dl class="service-price-list">${Object.entries(s.valoresPorTipo).map(([tipo, valor]) => `<div><dt>${esc(tipo)}</dt><dd>${moeda(valor)}</dd></div>`).join('')}</dl>` : '<p class="muted service-price-note">Mesmo valor para todas as categorias de quarto.</p>'}`}<div class="form-actions"><button type="button" class="btn btn-secundario" data-editar-servico="${esc(s.id)}">Configurar serviço</button><button type="button" class="btn btn-link" data-ativar-servico="${esc(s.id)}">${s.ativo ? 'Desativar' : 'Ativar'}</button></div></article>`).join('') : '<div class="empty-state"><strong>Nenhum serviço cadastrado</strong><p>Cadastre o primeiro serviço para disponibilizá-lo à equipe e aos hóspedes.</p></div>';
    }
    function fechar() { if (!salvando) editor.close(); }
    function focarOrigem() {
        const replacement = [...lista.querySelectorAll('[data-editar-servico]')].find(button => button.dataset.editarServico === returnFocus.dataset.editarServico);
        (returnFocus.isConnected ? returnFocus : replacement || novo).focus();
    }
    novo.addEventListener('click', () => editar());
    document.getElementById('cancelar-servico').addEventListener('click', fechar);
    fecharButton.addEventListener('click', fechar);
    editor.addEventListener('cancel', event => { if (salvando) event.preventDefault(); });
    editor.addEventListener('close', focarOrigem);
    document.getElementById('adicionar-categoria').addEventListener('click', () => categorias.children.length < 100 ? linhaCategoria() : toast('Cada serviço pode ter até 100 categorias.', true));
    form.querySelectorAll('[data-pricing-mode]').forEach(button => button.addEventListener('click', () => { if (!salvando) sincronizarPrecificacao(button.dataset.pricingMode); }));
    categorias.addEventListener('click', ev => ev.target.closest('[data-remover-categoria]')?.closest('.linha-tipo').remove());
    form.addEventListener('submit', async ev => {
        ev.preventDefault(); if (salvando) return;
        const valoresPorTipo = Object.create(null);
        for (const row of suiteMode() ? [] : categorias.querySelectorAll('.linha-tipo')) {
            const tipo = row.querySelector('[data-categoria]').value.trim(), valor = row.querySelector('[data-valor]').value;
            if (!tipo || valor === '') return toast('Preencha a categoria e o valor ou remova a linha vazia.', true);
            if (['__proto__', 'constructor', 'prototype'].includes(tipo)) return toast('Use outro nome para a categoria.', true);
            if (Object.hasOwn(valoresPorTipo, tipo)) return toast('Cada categoria pode aparecer uma única vez.', true);
            valoresPorTipo[tipo] = Number(valor);
        }
        const body = { nome: form.elements.nome.value.trim(), descricao: form.elements.descricao.value.trim(), tempoMinimoMin: Number(form.elements.tempoMinimoMin.value), precificacao: form.elements.precificacao.value, valorPadrao: suiteMode() ? legacyPricing.valorPadrao : Number(form.elements.valorPadrao.value), valoresPorTipo: suiteMode() ? legacyPricing.valoresPorTipo : valoresPorTipo, ativo: form.elements.ativo.checked, liberadoHospede: form.elements.liberadoHospede.checked };
        if (suiteMode()) body.valoresPorSuite = lerValoresSuite(); else if (savedSuiteValues) body.valoresPorSuite = savedSuiteValues;
        salvando = true; wizard.setBusy(true); form.setAttribute('aria-busy', 'true'); document.getElementById('servico-status').textContent = 'Salvando serviço…';
        form.querySelectorAll('input,textarea,button').forEach(el => el.disabled = true); novo.disabled = fecharButton.disabled = true;
        try {
            const id = form.elements.id.value;
            if (id) await api.patch(`/servicos/${encodeURIComponent(id)}`, body); else await api.post('/servicos', body);
            editor.close(); toast('Serviço salvo');
            await carregar().catch(e => { document.getElementById('servicos-resumo').textContent = 'Serviço salvo. Não foi possível atualizar a lista; recarregue a página.'; toast(e.message, true); });
        } catch (e) { document.getElementById('servico-status').textContent = e.message; toast(e.message, true); }
        finally { salvando = false; form.setAttribute('aria-busy', 'false'); form.querySelectorAll('input,textarea,button').forEach(el => el.disabled = false); sincronizarPrecificacao(); wizard.setBusy(false); novo.disabled = fecharButton.disabled = false; if (!editor.open) focarOrigem(); }
    });
    lista.addEventListener('click', async ev => {
        const button = ev.target.closest('[data-editar-servico], [data-ativar-servico]'); if (!button || salvando) return;
        const servico = servicos.find(s => s.id === (button.dataset.editarServico || button.dataset.ativarServico)); if (!servico) return;
        if (button.dataset.editarServico) return editar(servico, button);
        if (servico.ativo && !confirm(`Desativar ${servico.nome} para novas solicitações?`)) return;
        button.disabled = true;
        try { await api.patch(`/servicos/${encodeURIComponent(servico.id)}`, { ativo: !servico.ativo }); await carregar(); toast('Disponibilidade atualizada'); }
        catch (e) { toast(e.message, true); button.disabled = false; }
    });
    onReady(() => carregar().catch(e => { document.getElementById('servicos-resumo').textContent = 'Não foi possível carregar os serviços.'; toast(e.message, true); }));
</script>
