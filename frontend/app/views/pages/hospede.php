<?php /** @var string $qrToken */ ?>
<section class="guest-room-service" id="guest-room-service">
    <img class="guest-logo" data-brand-logo src="/assets/img/logo-horizontal.png" alt="Casa Zanotto" width="210" height="72">
    <p class="guest-property" id="guest-property"></p>
    <h1>Um cuidado para o seu quarto</h1><p class="guest-room-name" id="guest-room-name">Carregando a acomodação…</p>
    <ol class="guest-progress" aria-label="Etapas da solicitação"><li data-guest-step="1" aria-current="step">Confirme a hospedagem</li><li data-guest-step="2">Escolha o cuidado</li><li data-guest-step="3">Acompanhe o pedido</li></ol>
    <p class="guest-feedback" id="guest-message" role="status" hidden></p>
    <div class="guest-card" id="guest-loading" role="status"><p>Preparando o atendimento do seu quarto…</p></div>
    <div class="guest-card" id="guest-unavailable" hidden><h2>Atendimento indisponível</h2><p id="guest-unavailable-message"></p><button type="button" class="btn btn-secundario" id="guest-retry-info" hidden>Tentar novamente</button></div>
    <form class="guest-card" id="guest-verification" method="post" hidden>
        <h2>Confirme sua hospedagem</h2><p>Use os dados do responsável pela reserva deste quarto para continuar.</p>
        <label><span id="guest-identity-label">Telefone da reserva</span><input name="identificador" type="tel" inputmode="tel" maxlength="120" autocomplete="off" required aria-describedby="guest-verification-help"></label>
        <p class="guest-small" id="guest-verification-help">Informe o dado utilizado na sua reserva.</p><button type="submit" class="btn btn-primary" id="guest-verify-button">Confirmar hospedagem</button>
    </form>
    <div class="guest-card" id="guest-no-services" hidden><h2>Atendimento da casa</h2><p>Não há serviços liberados para solicitação neste momento. Entre em contato com a recepção.</p></div>
    <form class="guest-card" id="guest-service-form" method="post" hidden>
        <h2>Escolha seu cuidado</h2><p class="guest-small" id="guest-session-note"></p>
        <fieldset class="service-picker" id="guest-service-picker" disabled><legend>Serviço</legend><div data-service-options></div><p data-service-empty role="status" hidden></p></fieldset><p class="guest-small" id="guest-service-description"></p>
        <div class="guest-date-grid"><label>Data<input type="date" name="dia" required></label><label>Horário<select name="horario" required><option value="">Escolha um horário</option></select></label></div>
        <p class="guest-small" id="guest-schedule-note"></p>
        <label>Observação (opcional)<textarea name="observacao" maxlength="300" rows="3" placeholder="Ex.: trocar toalhas"></textarea></label>
        <button type="submit" class="btn btn-primary" id="guest-submit-request">Solicitar serviço</button>
    </form>
    <section class="guest-card" id="guest-request-result" aria-labelledby="guest-result-title" hidden><h2 id="guest-result-title">Pedido registrado</h2><p>A equipe acompanhará sua solicitação para o horário escolhido.</p><dl class="guest-summary"><dt>Serviço</dt><dd id="guest-confirmed-service"></dd><dt>Horário solicitado</dt><dd id="guest-confirmed-time"></dd><dt>Situação</dt><dd id="guest-confirmed-status"></dd></dl><div class="guest-inline-actions"><button type="button" class="btn btn-secundario" id="guest-new-request">Fazer outro pedido</button></div></section>
    <section id="guest-requests-section" hidden><div class="staff-room-service-heading"><h2>Seus pedidos</h2><button type="button" class="btn btn-secundario" id="guest-refresh-requests">Atualizar</button></div><p class="guest-small" id="guest-requests-caption" role="status"></p><div class="guest-request-list" id="guest-requests"></div></section>
</section>
<script type="module">
    import { applyBrand } from '<?= asset('js/brand.js') ?>';
    import { createGuestRoomService } from '<?= asset('js/guest-room-service.js') ?>';
    createGuestRoomService({ apiUrl: window.APP_CONFIG.apiUrl, qrToken: <?= json_encode($qrToken, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>, applyBrand });
</script>
