<section class="login-layout" aria-label="Acesso ao sistema">
    <div class="login-story">
        <picture>
            <source media="(min-width: 701px)" srcset="/assets/img/casa-zanotto.webp">
            <img class="login-photo" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="Jardim e varanda da Pousada Casa Zanotto" width="1536" height="1024">
        </picture>
        <div class="login-story-content">
            <img class="login-story-logo" src="/assets/img/logo-horizontal.webp" alt="Pousada Casa Zanotto" width="250" height="84">
            <div class="login-message">
                <span class="eyebrow">NOSSA CASA, NOSSO CUIDADO</span>
                <h1>A hospitalidade começa<br>nos detalhes.</h1>
                <p>Uma equipe conectada. Cada quarto preparado.<br>Uma experiência especial para quem chega.</p>
            </div>
            <span class="login-story-footer">POUSADA CASA ZANOTTO <span aria-hidden="true">·</span> PIRENÓPOLIS, GO</span>
        </div>
    </div>
    <div class="login-panel">
        <div class="login-box">
            <img class="login-logo" src="/assets/img/logo-horizontal.webp" data-brand-logo alt="Casa Zanotto" width="210" height="70">
            <form id="form-login" method="post" action="/login" autocomplete="on" aria-busy="true">
                <label for="login-email">E-mail</label>
                <input id="login-email" type="email" name="email" required autocomplete="username" placeholder="seuemail@exemplo.com" inputmode="email" autocapitalize="none" spellcheck="false">
                <label for="login-senha">Senha</label>
                <div class="password-field">
                    <input id="login-senha" type="password" name="senha" required autocomplete="current-password" placeholder="Digite sua senha">
                    <button type="button" class="password-toggle" aria-label="Mostrar senha" aria-pressed="false" title="Mostrar senha">
                        <span>Mostrar</span>
                    </button>
                </div>
                <button type="submit" class="btn btn-primary login-submit" disabled><span>Entrar na minha área</span></button>
                <p class="erro login-error" data-bind="erro" role="alert" hidden></p>
            </form>
            <button type="button" class="pwa-install-button pwa-install-login" data-pwa-install><img src="/assets/img/pwa/zanotto-hub-192.png" alt="" width="28" height="28"><span>Instalar aplicativo</span></button>
        </div>
    </div>
</section>
<dialog id="login-session-choice" class="login-session-choice" aria-labelledby="login-session-title" aria-describedby="login-session-description" closedby="none">
    <div class="login-session-content">
        <span class="eyebrow">ACESSO CONFIRMADO</span>
        <h2 id="login-session-title" tabindex="-1">Manter conectado neste dispositivo?</h2>
        <p id="login-session-description">Escolha “Sim” para continuar conectado mesmo depois de fechar o navegador.</p>
        <div class="login-session-actions">
            <button type="button" class="btn btn-primary" data-keep-connected="true">Sim, manter conectado</button>
            <button type="button" class="btn btn-secundario" data-keep-connected="false">Não, só nesta sessão</button>
        </div>
        <p class="login-session-help">Se escolher não, você precisará entrar novamente ao encerrar esta sessão do navegador.</p>
        <p class="erro login-session-error" data-session-error role="alert" hidden></p>
    </div>
</dialog>
<script>
    document.getElementById('form-login').addEventListener('submit', ev => ev.preventDefault());
</script>
<script type="module">
    import { login, confirmStayConnected, resumePendingLogin } from '<?= asset('js/auth.js') ?>';
    import { createLoginAutofill } from '<?= asset('js/login-autofill.js') ?>';
    const form = document.getElementById('form-login');
    const erro = form.querySelector('[data-bind=erro]');
    const submit = form.querySelector('[type=submit]');
    const toggle = form.querySelector('.password-toggle');
    const sessionChoice = document.getElementById('login-session-choice');
    const choiceButtons = [...sessionChoice.querySelectorAll('[data-keep-connected]')];
    const choiceError = sessionChoice.querySelector('[data-session-error]');
    let rememberedStorage;
    try { rememberedStorage = localStorage; } catch { /* Native autocomplete still works without app storage. */ }
    const autofill = createLoginAutofill({ form, storage: rememberedStorage, credentials: navigator.credentials, PasswordCredential: window.PasswordCredential, secure: window.isSecureContext, origin: location.origin });
    void autofill.restore();
    let submitting = false, savingChoice = false, resolveChoice;
    sessionChoice.addEventListener('cancel', ev => ev.preventDefault());
    function askStayConnected() {
        choiceError.hidden = true;
        sessionChoice.showModal();
        sessionChoice.querySelector('h2').focus();
        return new Promise(resolve => { resolveChoice = resolve; });
    }
    choiceButtons.forEach(button => button.addEventListener('click', async () => {
        if (savingChoice || !resolveChoice) return;
        savingChoice = true;
        choiceError.hidden = true;
        choiceButtons.forEach(choice => { choice.disabled = true; });
        sessionChoice.setAttribute('aria-busy', 'true');
        try {
            const keep = button.dataset.keepConnected === 'true';
            await confirmStayConnected(keep);
            await autofill.confirm(keep);
            const resolve = resolveChoice;
            resolveChoice = null;
            sessionChoice.close();
            resolve();
        } catch (e) {
            choiceError.textContent = e.message || 'Não foi possível aplicar sua escolha. Tente novamente.';
            choiceError.hidden = false;
        } finally {
            savingChoice = false;
            choiceButtons.forEach(choice => { choice.disabled = false; });
            sessionChoice.removeAttribute('aria-busy');
            if (sessionChoice.open) button.focus();
        }
    }));
    toggle.addEventListener('click', () => {
        const visible = form.senha.type === 'password';
        form.senha.type = visible ? 'text' : 'password';
        toggle.setAttribute('aria-label', visible ? 'Ocultar senha' : 'Mostrar senha');
        toggle.setAttribute('aria-pressed', String(visible));
        toggle.title = visible ? 'Ocultar senha' : 'Mostrar senha';
        toggle.querySelector('span').textContent = visible ? 'Ocultar' : 'Mostrar';
    });
    form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        if (submitting) return;
        submitting = true;
        erro.hidden = true;
        submit.disabled = true;
        submit.querySelector('span').textContent = 'Entrando…';
        form.setAttribute('aria-busy', 'true');
        try {
            const { destination } = await login(form.email.value.trim(), form.senha.value);
            autofill.capture(form.email.value.trim(), form.senha.value);
            // Keep the successful values in this masked form until navigation so
            // Safari's native password manager can recognize the completed login.
            // No password is written to the application's storage.
            await askStayConnected();
            location.replace(destination);
        } catch (e) {
            autofill.clearMemory();
            erro.textContent = e.message || 'Não foi possível entrar. Tente novamente.';
            erro.hidden = false;
        } finally {
            submitting = false;
            submit.disabled = false;
            submit.querySelector('span').textContent = 'Entrar na minha área';
            form.removeAttribute('aria-busy');
        }
    });
    try {
        const restored = await resumePendingLogin();
        if (restored) {
            autofill.capture(restored.user?.email || form.email.value, '');
            submitting = true;
            await askStayConnected();
            location.replace(restored.destination);
        }
    } catch (e) {
        erro.textContent = e.message || 'Não foi possível retomar seu acesso. Tente novamente.';
        erro.hidden = false;
    } finally {
        submitting = false;
        submit.disabled = false;
        form.removeAttribute('aria-busy');
    }
</script>
