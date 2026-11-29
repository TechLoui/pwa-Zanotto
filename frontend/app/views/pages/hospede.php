<?php /** @var string $qrToken */ ?>
<section class="login-box hospede">
    <img data-brand-logo src="/assets/img/logo-horizontal.png" alt="Casa Zanotto" width="210" height="72" style="max-width:100%;object-fit:contain">
    <p class="muted" data-h="empresa"></p>
    <h1>Quarto <span data-h="numero">…</span></h1>

    <div id="h-form" hidden>
        <p>Deseja solicitar a limpeza do seu quarto?</p>
        <form id="form-hospede" class="card">
            <label>Observação (opcional)
                <input name="observacao" maxlength="300" placeholder="Ex.: trocar toalhas">
            </label>
            <button class="btn btn-primary btn-grande">Solicitar limpeza</button>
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
        if (info.limpezaSolicitada) mostrar('A limpeza deste quarto já foi solicitada. Nossa equipe está a caminho.');
        else formBox.hidden = false;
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
                body: JSON.stringify({ observacao: ev.target.observacao.value }),
            });
            mostrar(r.mensagem);
        } catch (e) { mostrar(e.message); }
    });
</script>
