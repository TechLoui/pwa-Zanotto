<section class="login-layout" aria-label="Acesso ao sistema">
    <div class="login-story">
        <img class="login-photo" src="/assets/img/casa-zanotto.webp" alt="Jardim e varanda da Pousada Casa Zanotto" width="1536" height="1024">
        <div class="login-story-content">
            <img class="login-story-logo" src="/assets/img/logo-horizontal.png" alt="Pousada Casa Zanotto" width="250" height="84">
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
            <img class="login-logo" src="/assets/img/logo-horizontal.png" data-brand-logo alt="Casa Zanotto" width="210" height="70">
            <span class="eyebrow">BEM-VINDO À SUA ÁREA</span>
            <h2>Bom ter você aqui.</h2>
            <p class="login-intro">Entre com sua conta para acompanhar a operação e cuidar da nossa casa.</p>
            <form id="form-login" autocomplete="on">
                <label for="login-email">E-mail</label>
                <input id="login-email" type="email" name="email" required autocomplete="username" placeholder="seuemail@exemplo.com" inputmode="email" autocapitalize="none" spellcheck="false">
                <label for="login-senha">Senha</label>
                <div class="password-field">
                    <input id="login-senha" type="password" name="senha" required autocomplete="current-password" placeholder="Digite sua senha">
                    <button type="button" class="password-toggle" aria-label="Mostrar senha" aria-pressed="false" title="Mostrar senha">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>
                    </button>
                </div>
                <button type="submit" class="btn btn-primary login-submit"><span>Entrar na minha área</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6"/></svg></button>
                <p class="erro login-error" data-bind="erro" role="alert" hidden></p>
            </form>
            <p class="login-access-note"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/></svg>Seu acesso abre automaticamente o painel do seu perfil.</p>
            <div class="login-help">Precisa de acesso? <span>Fale com o administrador da propriedade.</span></div>
        </div>
        <span class="login-panel-footer">Gestão simples. Cuidado presente.</span>
    </div>
</section>
<script type="module">
    import { login } from '/assets/js/auth.js';
    const form = document.getElementById('form-login');
    const erro = form.querySelector('[data-bind=erro]');
    const submit = form.querySelector('[type=submit]');
    const toggle = form.querySelector('.password-toggle');
    toggle.addEventListener('click', () => {
        const visible = form.senha.type === 'password';
        form.senha.type = visible ? 'text' : 'password';
        toggle.setAttribute('aria-label', visible ? 'Ocultar senha' : 'Mostrar senha');
        toggle.setAttribute('aria-pressed', String(visible));
        toggle.title = visible ? 'Ocultar senha' : 'Mostrar senha';
    });
    form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        erro.hidden = true;
        submit.disabled = true;
        submit.querySelector('span').textContent = 'Entrando…';
        form.setAttribute('aria-busy', 'true');
        try {
            const { destination } = await login(form.email.value.trim(), form.senha.value);
            location.replace(destination);
        } catch (e) {
            erro.textContent = e.message || 'Não foi possível entrar. Tente novamente.';
            erro.hidden = false;
        } finally {
            submit.disabled = false;
            submit.querySelector('span').textContent = 'Entrar na minha área';
            form.removeAttribute('aria-busy');
        }
    });
</script>
