<section class="login-box">
    <h1><?= e($config['app_name']) ?></h1>
    <form id="form-login" class="card" autocomplete="on">
        <label>E-mail
            <input type="email" name="email" required autocomplete="username">
        </label>
        <label>Senha
            <input type="password" name="senha" required autocomplete="current-password">
        </label>
        <button type="submit" class="btn btn-primary">Entrar</button>
        <p class="erro" data-bind="erro" hidden></p>
    </form>
</section>
<script type="module">
    import { login } from '/assets/js/auth.js';
    const form = document.getElementById('form-login');
    const erro = form.querySelector('[data-bind=erro]');
    form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        erro.hidden = true;
        const btn = form.querySelector('button');
        btn.disabled = true;
        try {
            await login(form.email.value, form.senha.value);
            location.href = '/';
        } catch (e) {
            erro.textContent = e.message || 'Falha no login';
            erro.hidden = false;
        } finally {
            btn.disabled = false;
        }
    });
</script>
