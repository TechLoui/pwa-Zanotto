<section id="operational-admin" class="operational-admin" hidden>
    <div class="operational-admin-heading"><?= icon('settings') ?><h1>Admin</h1></div>
    <div class="operational-admin-grid" id="operational-admin-links"></div>
</section>
<script type="module">
    import { onReady, esc, employeeIsAdmin, employeeManagementTabs, EMPLOYEE_MANAGEMENT_TABS } from '<?= asset('js/app.js') ?>';
    onReady(({ usuario }) => {
        if (!employeeIsAdmin(usuario)) return;
        const allowed = new Set(employeeManagementTabs(usuario));
        document.getElementById('operational-admin-links').innerHTML = EMPLOYEE_MANAGEMENT_TABS.filter(tab => allowed.has(tab.id)).map(tab => `<a class="operational-admin-link" href="${esc(tab.href)}"><img src="/assets/img/icons-modern/${esc(tab.icon)}.webp" width="48" height="48" alt=""><span>${esc(tab.label)}</span><span class="operational-admin-arrow" aria-hidden="true">›</span></a>`).join('');
        document.getElementById('operational-admin').hidden = false;
    });
</script>
