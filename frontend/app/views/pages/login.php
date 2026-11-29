<section class="login-layout" aria-label="Acesso ao sistema">
    <div class="login-story">
        <img class="login-photo" src="/assets/img/casa-zanotto.webp" alt="Jardim e varanda da Pousada Casa Zanotto" width="1536" height="1024">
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
        </div>
    </div>
</section>
<script>
    document.getElementById('form-login').addEventListener('submit', ev => ev.preventDefault());
</script>
<script type="module">
    import { login } from '<?= asset('js/auth.js') ?>';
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
        toggle.querySelector('span').textContent = visible ? 'Ocultar' : 'Mostrar';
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
    submit.disabled = false;
    form.removeAttribute('aria-busy');
</script>
