<section class="casa-page services-page">
    <div class="page-heading"><div><span class="eyebrow">CONFIGURAÇÕES DA CASA</span><h1>Catálogo de serviços</h1><p class="muted">Configure cada serviço: descrição, disponibilidade e preços por categoria.</p></div><button type="button" class="btn btn-primary" id="novo-servico" aria-haspopup="dialog" aria-controls="editor-servico">Novo serviço</button></div>
    <div class="section-links"><a href="/configuracoes">Configurações</a><a href="/servicos">Operação dos serviços</a></div>
    <dialog class="dialog registration-dialog casa-page" id="editor-servico" aria-labelledby="titulo-editor-servico">
        <div class="dialog-heading"><h2 id="titulo-editor-servico">Cadastrar serviço</h2><button type="button" class="btn btn-link" id="fechar-servico">Fechar</button></div>
        <form id="form-servico" method="post" class="settings-form service-form">
            <input type="hidden" name="id">
            <label>Nome do serviço<input name="nome" maxlength="100" placeholder="Ex.: Arrumação" required></label>
            <label>Descrição<textarea name="descricao" rows="3" maxlength="500" placeholder="O que está incluído neste cuidado"></textarea></label>
            <label class="checkbox-label"><input type="checkbox" name="ativo" checked>Disponível para novas solicitações</label>
            <fieldset class="service-pricing"><legend>Valores do serviço</legend>
                <label>Valor padrão (R$)<input type="number" name="valorPadrao" min="0" max="10000000" step="0.01" required></label>
                <details class="service-category-prices"><summary>Valores por categoria de quarto</summary><p class="muted">Opcional. O valor da categoria substitui o padrão somente neste serviço.</p><div id="servico-categorias"></div><button type="button" class="btn btn-link" id="adicionar-categoria">Adicionar categoria</button></details>
                <p class="muted">Os preços são aplicados às novas solicitações. Cada registro anterior mantém o valor contratado.</p>
            </fieldset>
            <div class="form-actions"><button type="submit" class="btn btn-primary" id="salvar-servico">Salvar serviço</button><button type="button" class="btn btn-secundario" id="cancelar-servico">Cancelar</button><span id="servico-status" class="muted" role="status"></span></div>
        </form>
    </dialog>
    <p class="list-caption" id="servicos-resumo" role="status">Carregando serviços…</p>
    <div id="lista-servicos" class="service-catalog" aria-label="Catálogo de serviços"></div>
</section>
<script type="module">
    import { api } from '/assets/js/api.js';
    import { onReady, toast, esc, moeda } from '<?= asset('js/app.js') ?>';
    const form = document.getElementById('form-servico'), editor = document.getElementById('editor-servico');
    const lista = document.getElementById('lista-servicos'), categorias = document.getElementById('servico-categorias');
    const novo = document.getElementById('novo-servico'), fecharButton = document.getElementById('fechar-servico');
    let servicos = [], salvando = false, returnFocus = novo;
    function linhaCategoria(tipo = '', valor = '') {
        const row = document.createElement('div'); row.className = 'form-inline linha-tipo';
        row.innerHTML = `<label>Categoria do quarto<input data-categoria maxlength="100" value="${esc(tipo)}" placeholder="Ex.: Suíte"></label><label>Valor (R$)<input data-valor type="number" min="0" max="10000000" step="0.01" value="${esc(valor)}"></label><button type="button" class="btn btn-link" data-remover-categoria>Remover</button>`;
        categorias.appendChild(row);
    }
    function editar(servico = null, trigger = novo) {
        if (salvando || editor.open) return;
        form.reset(); form.elements.id.value = servico?.id || ''; form.elements.nome.value = servico?.nome || '';
        form.elements.descricao.value = servico?.descricao || ''; form.elements.valorPadrao.value = servico?.valorPadrao ?? '';
        form.elements.ativo.checked = servico?.ativo !== false;
        categorias.innerHTML = ''; Object.entries(servico?.valoresPorTipo || {}).forEach(([tipo, valor]) => linhaCategoria(tipo, valor));
        document.getElementById('titulo-editor-servico').textContent = servico ? 'Configurar serviço' : 'Cadastrar serviço';
        document.getElementById('servico-status').textContent = ''; returnFocus = trigger;
        editor.querySelector('.service-category-prices').open = Object.keys(servico?.valoresPorTipo || {}).length > 0;
        editor.showModal(); form.elements.nome.focus();
    }
    async function carregar() {
        servicos = await api.get('/servicos');
        document.getElementById('servicos-resumo').textContent = `${servicos.length} serviço(s) · ${servicos.filter(s => s.ativo).length} disponível(is)`;
        lista.innerHTML = servicos.length ? servicos.map(s => `<article class="service-card ${s.ativo ? '' : 'is-inactive'}"><div class="service-card-heading"><h2>${esc(s.nome)}</h2><span class="badge ${s.ativo ? 'st-limpo' : 'st-neutro'}">${s.ativo ? 'Ativo' : 'Inativo'}</span></div><p class="muted">${esc(s.descricao || 'Sem descrição cadastrada.')}</p><div class="service-price"><strong>${moeda(s.valorPadrao)}</strong><span>valor padrão</span></div>${Object.keys(s.valoresPorTipo || {}).length ? `<dl class="service-price-list">${Object.entries(s.valoresPorTipo).map(([tipo, valor]) => `<div><dt>${esc(tipo)}</dt><dd>${moeda(valor)}</dd></div>`).join('')}</dl>` : '<p class="muted service-price-note">Mesmo valor para todas as categorias de quarto.</p>'}<div class="form-actions"><button type="button" class="btn btn-secundario" data-editar-servico="${esc(s.id)}">Configurar serviço</button><button type="button" class="btn btn-link" data-ativar-servico="${esc(s.id)}">${s.ativo ? 'Desativar' : 'Ativar'}</button></div></article>`).join('') : '<div class="empty-state"><strong>Nenhum serviço cadastrado</strong><p>Cadastre o primeiro serviço para disponibilizá-lo à equipe e aos hóspedes.</p></div>';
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
    categorias.addEventListener('click', ev => ev.target.closest('[data-remover-categoria]')?.closest('.linha-tipo').remove());
    form.addEventListener('submit', async ev => {
        ev.preventDefault(); if (salvando || !form.reportValidity()) return;
        const valoresPorTipo = Object.create(null);
        for (const row of categorias.querySelectorAll('.linha-tipo')) {
            const tipo = row.querySelector('[data-categoria]').value.trim(), valor = row.querySelector('[data-valor]').value;
            if (!tipo || valor === '') return toast('Preencha a categoria e o valor ou remova a linha vazia.', true);
            if (['__proto__', 'constructor', 'prototype'].includes(tipo)) return toast('Use outro nome para a categoria.', true);
            if (Object.hasOwn(valoresPorTipo, tipo)) return toast('Cada categoria pode aparecer uma única vez.', true);
            valoresPorTipo[tipo] = Number(valor);
        }
        const body = { nome: form.elements.nome.value.trim(), descricao: form.elements.descricao.value.trim(), valorPadrao: Number(form.elements.valorPadrao.value), valoresPorTipo, ativo: form.elements.ativo.checked };
        salvando = true; form.setAttribute('aria-busy', 'true'); document.getElementById('servico-status').textContent = 'Salvando serviço…';
        form.querySelectorAll('input,textarea,button').forEach(el => el.disabled = true); novo.disabled = fecharButton.disabled = true;
        try {
            const id = form.elements.id.value;
            if (id) await api.patch(`/servicos/${encodeURIComponent(id)}`, body); else await api.post('/servicos', body);
            editor.close(); toast('Serviço salvo');
            await carregar().catch(e => { document.getElementById('servicos-resumo').textContent = 'Serviço salvo. Não foi possível atualizar a lista; recarregue a página.'; toast(e.message, true); });
        } catch (e) { document.getElementById('servico-status').textContent = e.message; toast(e.message, true); }
        finally { salvando = false; form.setAttribute('aria-busy', 'false'); form.querySelectorAll('input,textarea,button').forEach(el => el.disabled = false); novo.disabled = fecharButton.disabled = false; if (!editor.open) focarOrigem(); }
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
