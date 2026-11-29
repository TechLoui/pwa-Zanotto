<section class="casa-page room-service-page" id="room-service-management" hidden>
    <div class="page-heading"><div><span class="eyebrow">CUIDADOS DURANTE A ESTADIA</span><h1>Serviço de quarto</h1><p class="muted">Pedidos dos hóspedes, horários e QR Codes da propriedade.</p></div><button type="button" class="btn btn-secundario" id="room-service-refresh" disabled>Atualizar pedidos</button></div>
    <div class="room-service-tabs" id="room-service-tabs" role="tablist" aria-label="Serviço de quarto"><button type="button" role="tab" id="room-service-tab-requests" data-room-service-tab="requests" aria-controls="room-service-panel-requests" aria-selected="true">Pedidos</button><button type="button" role="tab" id="room-service-tab-qrs" data-room-service-tab="qrs" aria-controls="room-service-panel-qrs" aria-selected="false" tabindex="-1">QR dos quartos</button><button type="button" role="tab" id="room-service-tab-settings" data-room-service-tab="settings" aria-controls="room-service-panel-settings" aria-selected="false" tabindex="-1">Configuração</button></div>
    <p class="room-service-notice" id="room-service-notice" role="status" hidden></p>
    <section id="room-service-panel-requests" role="tabpanel" aria-labelledby="room-service-tab-requests">
        <form id="room-service-period" class="room-service-filters" method="get"><label>Agendados de<input type="date" name="de" required></label><label>Até<input type="date" name="ate" required></label><button type="submit" class="btn btn-primary">Aplicar período</button><input type="hidden" id="room-service-status-filter" value=""></form>
        <div class="room-service-summary" role="group" aria-label="Filtrar pedidos por situação"><button type="button" data-room-service-status="" aria-pressed="true"><span>Todos</span><strong id="room-service-count-total">—</strong></button><button type="button" data-room-service-status="aguardando_aceite" aria-pressed="false"><span>Aguardando aceite</span><strong id="room-service-count-waiting">—</strong></button><button type="button" data-room-service-status="ativos" aria-pressed="false"><span>Aceitos / em atendimento</span><strong id="room-service-count-active">—</strong></button><button type="button" data-room-service-status="concluido" aria-pressed="false"><span>Concluídos</span><strong id="room-service-count-done">—</strong></button></div>
        <div class="room-service-status-segments" role="group" aria-label="Outras situações"><button type="button" data-room-service-status="cancelado" aria-pressed="false">Cancelados <span id="room-service-count-cancelled">—</span></button><button type="button" data-room-service-status="expirado" aria-pressed="false">Expirados <span id="room-service-count-expired">—</span></button></div>
        <p class="list-caption" id="room-service-requests-caption" role="status">Carregando pedidos…</p><div id="room-service-requests" class="room-service-request-list"></div>
    </section>
    <section id="room-service-panel-qrs" role="tabpanel" aria-labelledby="room-service-tab-qrs" hidden>
        <div class="room-service-section-heading"><div><h2>QR Code de cada quarto</h2><p class="muted">Use o mesmo QR já vinculado à acomodação. Abra para visualizar ou imprimir a identificação do quarto.</p></div></div>
        <label class="room-service-search"><span>Buscar quarto ou categoria</span><input type="search" id="room-service-room-search" placeholder="Nome, número ou categoria" autocomplete="off"></label>
        <p class="list-caption" id="room-service-qrs-caption" role="status">Os quartos serão carregados ao abrir esta seção.</p><div id="room-service-qrs" class="room-service-qr-grid"></div>
    </section>
    <section id="room-service-panel-settings" role="tabpanel" aria-labelledby="room-service-tab-settings" hidden>
        <div class="room-service-settings-layout"><section class="room-service-panel"><h2>Como os hóspedes podem solicitar</h2><p class="muted">A hospedagem é validada antes de exibir os serviços liberados no catálogo.</p>
            <form id="room-service-settings" method="post"><fieldset id="room-service-settings-fields" disabled>
                <label class="room-service-check"><input type="checkbox" name="habilitado">Habilitar pedidos pelo QR do quarto</label>
                <div class="room-service-form-grid"><label>Confirmar a hospedagem por<select name="identificacaoModo"><option value="telefone">Telefone da reserva</option><option value="email">E-mail da reserva</option></select></label><p class="muted">A confirmação utiliza os dados do responsável pela hospedagem atual do quarto.</p></div>
                <h3>Horários de atendimento</h3><p class="muted">Horários de Brasília, todos os dias.</p>
                <div class="room-service-form-grid"><label>A partir de<input type="time" name="inicio" required></label><label>Até<input type="time" name="fim" required></label><label>Intervalo entre horários (min)<input type="number" name="intervaloMin" min="5" max="120" step="1" required></label><label>Antecedência mínima (min)<input type="number" name="antecedenciaMin" min="0" max="1440" step="1" required></label><label>Dias de antecedência permitidos<input type="number" name="diasAntecedenciaMax" min="0" max="30" step="1" required></label><label>Liberar aceite antes do horário (min)<input type="number" name="aceiteAntecedenciaMin" min="1" max="120" step="1" required></label><label>Lembrete antes do horário (min)<input type="number" name="lembreteAntecedenciaMin" min="1" max="120" step="1" required></label></div>
            </fieldset><p id="room-service-settings-status" class="room-service-save-status" role="status">Carregando configuração…</p><div class="form-actions"><button type="submit" class="btn btn-primary" id="room-service-save-settings" disabled>Salvar configuração</button><button type="button" class="btn btn-secundario" id="room-service-retry-settings" hidden>Tentar novamente</button></div></form>
        </section><aside class="room-service-panel room-service-settings-note"><h2>Serviços disponíveis</h2><p>Somente serviços ativos e liberados para hóspedes aparecem após a validação da hospedagem.</p><a class="btn btn-secundario" href="/configuracoes/servicos">Abrir catálogo de serviços</a><h3>Atendimento pela equipe</h3><p>O pedido fica disponível para aceite perto do horário, conforme a antecedência configurada. A primeira camareira que aceitar será responsável pelo atendimento.</p><p class="muted">O lembrete segue a configuração da propriedade e a disponibilidade do WhatsApp.</p></aside></div>
    </section>
</section>
<section class="casa-page room-service-page" id="room-service-staff" hidden><div class="page-heading"><div><span class="eyebrow">ATENDIMENTO AOS HÓSPEDES</span><h1>Serviço de quarto</h1><p class="muted">Aceite um pedido e acompanhe os horários dos seus atendimentos.</p></div></div><div id="staff-room-service-root"></div></section>
<dialog id="dlg-room-service-qr" class="dialog room-service-qr-dialog" aria-labelledby="room-service-qr-title"><div class="qr-print"><img src="/assets/img/logo-horizontal.png" data-brand-logo alt="Logo da propriedade" class="room-service-print-logo"><h2 id="room-service-qr-title">Quarto <span id="room-service-qr-room"></span></h2><p>Deseja solicitar um cuidado para seu quarto?</p><p id="room-service-qr-status" class="muted" role="status">Carregando QR Code…</p><img id="room-service-qr-image" width="260" height="260" alt="QR Code para solicitar serviço de quarto" hidden><p>Leia o QR Code, confirme sua hospedagem e escolha um horário.</p><small id="room-service-qr-url"></small></div><div class="dialog-acoes"><button type="button" class="btn btn-primary" id="room-service-print-qr" disabled>Imprimir QR</button><button type="button" class="btn btn-secundario" id="room-service-close-qr">Fechar</button></div></dialog>
<script type="module">
    import { api } from '<?= asset('js/api.js') ?>';
    import { onReady, toast, esc, hojeISO, animateNumber } from '<?= asset('js/app.js') ?>';
    import { createRoomServiceManagement } from '<?= asset('js/room-service.js') ?>';
    import { createStaffRoomService } from '<?= asset('js/staff-room-service.js') ?>';
    onReady(({ usuario }) => {
        if (usuario.role === 'camareira') {
            document.getElementById('room-service-staff').hidden = false;
            const staff = createStaffRoomService({ root: document.getElementById('staff-room-service-root'), usuarioId: usuario.uid, api, toast, esc });
            staff.refresh();
            setInterval(() => { if (!document.hidden) staff.refresh(); }, 60_000);
            return;
        }
        if (!['gestor', 'super_admin'].includes(usuario.role)) { location.replace('/'); return; }
        document.getElementById('room-service-management').hidden = false;
        createRoomServiceManagement({ api, toast, esc, hojeISO, animateNumber });
    });
</script>
