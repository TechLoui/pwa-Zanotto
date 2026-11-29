<?php /** @var string $qrToken */ ?>
<section class="login-box hospede">
    <img data-brand-logo src="/assets/img/logo-horizontal.png" alt="Casa Zanotto" width="210" height="72" style="max-width:100%;object-fit:contain">
    <p class="muted" data-h="empresa"></p>
    <h1>Quarto <span data-h="numero">…</span></h1>

    <div id="h-form" hidden>
        <p>Que cuidado você gostaria de solicitar para o seu quarto?</p>
        <form id="form-hospede" class="card">
            <label>Serviço<select name="servicoId" required><option value="">Escolha o serviço</option></select></label>
            <p class="muted" id="h-servico-descricao"></p>
            <label>Observação (opcional)
                <input name="observacao" maxlength="300" placeholder="Ex.: trocar toalhas">
            </label>
            <button class="btn btn-primary btn-grande">Solicitar serviço</button>
        </form>
    </div>

    <div id="h-msg" class="card" hidden></div>
</section>
<script type="module">
    import { applyBrand } from '<?= asset('js/brand.js') ?>';
    const API = window.APP_CONFIG.apiUrl;
    const token = <?= json_encode($qrToken) ?>;
    const msg = document.getElementById('h-msg');
    const formBox = document.getElementById('h-form');
    const form = document.getElementById('form-hospede');
    let servicos = [];
    form.servicoId.addEventListener('change', () => { document.getElementById('h-servico-descricao').textContent = servicos.find(s => s.id === form.servicoId.value)?.descricao || ''; });

    function mostrar(texto) { msg.textContent = texto; msg.hidden = false; formBox.hidden = true; }

    async function chamar(path, opts) {
        const res = await fetch(API + path, { headers: { 'Content-Type': 'application/json' }, ...opts });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Não foi possível concluir');
        return data;
    }

    try {
        const info = await chamar(`/publico/quarto/${encodeURIComponent(token)}`);
        applyBrand({ nome: info.empresa, branding: info.branding });
        document.querySelector('[data-h=empresa]').textContent = info.empresa;
        document.querySelector('[data-h=numero]').textContent = info.quarto.numero;
        if (info.limpezaSolicitada) mostrar('Já existe um serviço solicitado para este quarto. Nossa equipe está a caminho.');
        else {
            servicos = info.servicos || [];
            if (!servicos.length) mostrar('Não há serviços disponíveis para solicitação neste momento. Entre em contato com a recepção.');
            else {
                form.servicoId.innerHTML = '<option value="">Escolha o serviço</option>' + servicos.map(s => { const option = document.createElement('option'); option.value = s.id; option.textContent = s.nome; return option.outerHTML; }).join('');
                form.servicoId.value = servicos.some(s => s.id === 'limpeza') ? 'limpeza' : '';
                document.getElementById('h-servico-descricao').textContent = servicos.find(s => s.id === form.servicoId.value)?.descricao || '';
                formBox.hidden = false;
            }
        }
    } catch (e) {
        document.querySelector('[data-h=numero]').textContent = '';
        mostrar(e.message);
    }

    document.getElementById('form-hospede').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const btn = ev.target.querySelector('button');
        btn.disabled = true;
        try {
            const r = await chamar(`/publico/quarto/${encodeURIComponent(token)}/solicitar-limpeza`, {
                method: 'POST',
                body: JSON.stringify({ observacao: ev.target.observacao.value, servicoId: ev.target.servicoId.value }),
            });
            mostrar(r.mensagem);
        } catch (e) { mostrar(e.message); }
    });
</script>
