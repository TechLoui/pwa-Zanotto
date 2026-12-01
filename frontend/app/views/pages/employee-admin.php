<section id="operational-admin" class="operational-admin" hidden>
    <div class="operational-admin-heading"><?= icon('settings') ?><h1>Admin</h1></div>
    <div class="operational-admin-grid" id="operational-admin-links"></div>
</section>
<section id="operational-room-admin" hidden></section>
<script type="module">
    import { onReady, esc, toast, employeeIsAdmin, employeeManagementTabs, EMPLOYEE_MANAGEMENT_TABS } from '<?= asset('js/app.js') ?>';
    import { api } from '<?= asset('js/api.js') ?>';
    import { createManualRefresh } from '<?= asset('js/refresh-cooldown.js') ?>';
    import { createOperationRefresh } from '<?= asset('js/operation-live.js') ?>';
    onReady(async ({ usuario }) => {
        if (!employeeIsAdmin(usuario)) return;
        const allowed = new Set(employeeManagementTabs(usuario));
        const otherTabs = EMPLOYEE_MANAGEMENT_TABS.filter(tab => allowed.has(tab.id) && tab.id !== 'solicitacoes');
        document.getElementById('operational-admin-links').innerHTML = otherTabs.map(tab => `<a class="operational-admin-link" href="${esc(tab.href)}"><img src="/assets/img/icons-modern/${esc(tab.icon)}.webp" width="48" height="48" alt=""><span>${esc(tab.label)}</span><span class="operational-admin-arrow" aria-hidden="true">›</span></a>`).join('');
        document.getElementById('operational-admin').hidden = !otherTabs.length;
        if (allowed.has('solicitacoes')) {
            const root = document.getElementById('operational-room-admin');
            root.hidden = false;
            try {
                const { createOperationalRoomAdmin } = await import('<?= asset('js/operational-room-admin.js') ?>');
                const panel = createOperationalRoomAdmin({ root, usuario, api, toast, esc, createManualRefresh });
                createOperationRefresh({ reload: () => panel.refresh(), blocked: () => panel.busy, collections: ['quartos', 'limpezas', 'proximos_checkins'] });
                return panel.refresh();
            } catch (error) {
                root.textContent = 'Não foi possível abrir os quartos. Atualize a página para tentar novamente.';
                toast(error.message, true);
            }
        }
    });
</script>
