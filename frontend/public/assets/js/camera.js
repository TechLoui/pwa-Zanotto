/**
 * Câmera dentro do app (PWA). A foto é tirada AO VIVO — não existe opção de
 * escolher da galeria. Cada foto recebe uma marca d'água com hotel, quarto e
 * data/hora da captura, como comprovante.
 *
 * Exige HTTPS (ou localhost) e permissão de câmera no navegador.
 *
 *   const blob = await tirarFoto({ legenda: 'Hotel X · Quarto 101' });  // null se cancelar
 */

const MAX_LADO = 1600;
const QUALIDADE = 0.75;

export const cameraDisponivel = () => typeof navigator.mediaDevices?.getUserMedia === 'function' && window.isSecureContext;

function mensagemCamera(error) {
  if (['NotAllowedError', 'PermissionDeniedError', 'SecurityError'].includes(error?.name)) return 'Permita o acesso à câmera nas configurações deste site no navegador e tente novamente.';
  if (['NotFoundError', 'DevicesNotFoundError'].includes(error?.name)) return 'Nenhuma câmera foi encontrada. Confira se a câmera do aparelho está disponível e tente novamente.';
  if (['NotReadableError', 'TrackStartError'].includes(error?.name)) return 'Não foi possível usar a câmera. Feche outros aplicativos que estejam usando a câmera e tente novamente.';
  return 'Não foi possível abrir a câmera. Confira a permissão de câmera deste site e tente novamente.';
}

function carimbar(ctx, w, h, legenda) {
  const agora = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' });
  const texto = `${legenda} · ${agora}`;
  const tam = Math.max(16, Math.round(w / 45));
  ctx.font = `600 ${tam}px system-ui, sans-serif`;
  const pad = Math.round(tam * 0.6);
  const altura = tam + pad * 2;
  ctx.fillStyle = 'rgba(0,0,0,.55)';
  ctx.fillRect(0, h - altura, w, altura);
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  ctx.fillText(texto, pad, h - altura / 2, w - pad * 2);
}

function montarTela() {
  const el = document.createElement('div');
  el.className = 'camera';
  el.innerHTML = `
    <video playsinline autoplay muted></video>
    <img alt="Prévia da foto" hidden>
    <p class="camera-erro" hidden></p>
    <div class="camera-barra">
      <button type="button" class="btn btn-link camera-cancelar">Cancelar</button>
      <button type="button" class="camera-disparo" aria-label="Tirar foto"></button>
      <button type="button" class="btn btn-link camera-virar" aria-label="Trocar câmera">Virar</button>
    </div>
    <div class="camera-barra camera-confirmar" hidden>
      <button type="button" class="btn btn-link camera-refazer">Tirar outra</button>
      <button type="button" class="btn btn-sucesso camera-usar">Usar esta foto</button>
    </div>`;
  document.body.appendChild(el);
  return el;
}

export function tirarFoto({ legenda = '', initialPhoto = null, onCapture = null, onRetake = null } = {}) {
  return new Promise((resolve) => {
    if (!cameraDisponivel() && !(initialPhoto instanceof Blob)) {
      alert('A câmera não está disponível. Abra o app pelo link seguro (https) e permita o acesso à câmera.');
      return resolve(null);
    }

    const tela = montarTela();
    const video = tela.querySelector('video');
    const preview = tela.querySelector('img');
    const erro = tela.querySelector('.camera-erro');
    const barra = tela.querySelector('.camera-barra');
    const confirmar = tela.querySelector('.camera-confirmar');
    let stream = null;
    let facing = 'environment';
    let blobAtual = null;
    let urlPreview = null;
    let fechada = false;
    let geracaoCamera = 0;
    let geracaoCaptura = 0;
    let abrindo = 0, suspensa = false;
    const aoSair = event => event?.persisted ? suspenderCamera() : fechar(null);
    const aoVisibilidade = () => { if (document.hidden) suspenderCamera(); else retomarCamera(); };
    const suspenderCamera = () => { suspensa = true; if (!abrindo || stream) parar(); };
    const retomarCamera = () => { if (!fechada && !document.hidden && !blobAtual && !stream && !abrindo) void ligar(); };

    const parar = () => {
      geracaoCamera++;
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      video.srcObject = null;
    };
    const fechar = (resultado) => {
      if (fechada) return;
      fechada = true;
      parar();
      if (urlPreview) URL.revokeObjectURL(urlPreview);
      window.removeEventListener('pagehide', aoSair);
      document.removeEventListener('visibilitychange', aoVisibilidade);
      window.removeEventListener('pageshow', retomarCamera);
      tela.remove();
      resolve(resultado);
    };

    async function ligar() {
      if (fechada || abrindo || document.hidden || blobAtual) return;
      parar();
      suspensa = false;
      const geracao = geracaoCamera;
      abrindo = geracao;
      try {
        const novoStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });
        if (fechada || geracao !== geracaoCamera || document.hidden) {
          novoStream.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = novoStream;
        video.srcObject = stream;
        await video.play();
        erro.hidden = true;
      } catch (e) {
        if (fechada || geracao !== geracaoCamera) return;
        erro.textContent = mensagemCamera(e);
        erro.hidden = false;
      } finally {
        if (abrindo === geracao) abrindo = 0;
        if (suspensa && !document.hidden && !stream) retomarCamera();
      }
    }

    tela.querySelector('.camera-disparo').addEventListener('click', () => {
      if (fechada || !stream || !video.videoWidth || video.readyState < 2) return;
      const captura = ++geracaoCaptura;
      const escala = Math.min(1, MAX_LADO / Math.max(video.videoWidth, video.videoHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(video.videoWidth * escala);
      canvas.height = Math.round(video.videoHeight * escala);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        erro.textContent = 'Não foi possível preparar a câmera. Feche e tente novamente.';
        erro.hidden = false;
        return;
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      carimbar(ctx, canvas.width, canvas.height, legenda);
      canvas.toBlob(async (b) => {
        if (fechada || captura !== geracaoCaptura) return;
        if (!b) {
          erro.textContent = 'Não foi possível preparar a foto. Tente tirar novamente.';
          erro.hidden = false;
          return;
        }
        try { if (onCapture) await onCapture(b); }
        catch { erro.textContent = 'Não foi possível salvar esta foto. Tente novamente antes de sair.'; erro.hidden = false; return; }
        if (fechada || captura !== geracaoCaptura) return;
        mostrarPrevia(b);
      }, 'image/jpeg', QUALIDADE);
    });

    function mostrarPrevia(b) {
        blobAtual = b;
        urlPreview = URL.createObjectURL(b);
        preview.src = urlPreview;
        preview.hidden = false;
        video.hidden = true;
        barra.hidden = true;
        confirmar.hidden = false;
        parar();
    }

    tela.querySelector('.camera-refazer').addEventListener('click', async () => {
      geracaoCaptura++;
      try { if (onRetake) await onRetake(); }
      catch { erro.textContent = 'Não foi possível descartar a foto salva. Tente novamente.'; erro.hidden = false; return; }
      URL.revokeObjectURL(urlPreview);
      urlPreview = null;
      blobAtual = null;
      preview.hidden = true;
      video.hidden = false;
      barra.hidden = false;
      confirmar.hidden = true;
      ligar();
    });
    tela.querySelector('.camera-usar').addEventListener('click', () => fechar(blobAtual));
    tela.querySelector('.camera-cancelar').addEventListener('click', () => fechar(null));
    tela.querySelector('.camera-virar').addEventListener('click', () => {
      geracaoCaptura++;
      facing = facing === 'environment' ? 'user' : 'environment';
      abrindo = 0;
      ligar();
    });

    window.addEventListener('pagehide', aoSair);
    document.addEventListener('visibilitychange', aoVisibilidade);
    window.addEventListener('pageshow', retomarCamera);
    if (initialPhoto instanceof Blob) mostrarPrevia(initialPhoto); else ligar();
  });
}
