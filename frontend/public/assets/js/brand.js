export const CASA_COLOR = '#b9470b';
const MAX_BYTES = 180 * 1024;

export function contrastOnWhite(hex) {
    const rgb = hex.match(/[\da-f]{2}/gi).map(n => parseInt(n, 16) / 255);
    const linear = rgb.map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return 1.05 / (linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722 + .05);
}
export function accessibleColor(value) {
    let hex = /^#[\da-f]{6}$/i.test(value || '') ? value : CASA_COLOR;
    while (contrastOnWhite(hex) < 4.5) hex = '#' + hex.match(/[\da-f]{2}/gi).map(n => Math.floor(parseInt(n, 16) * .92).toString(16).padStart(2, '0')).join('');
    return hex;
}
function mix(hex, target, amount) {
    return '#' + hex.match(/[\da-f]{2}/gi).map(n => Math.round(parseInt(n, 16) * (1 - amount) + target * amount).toString(16).padStart(2, '0')).join('');
}
export function applyBrand(empresa = null) {
    const color = empresa?.branding?.logoDataUrl ? accessibleColor(empresa.branding.primaryColor) : CASA_COLOR;
    const root = document.documentElement;
    root.style.setProperty('--cor', color);
    root.style.setProperty('--cor-escura', mix(color, 0, .2));
    root.style.setProperty('--cor-suave', mix(color, 255, .92));
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
    const casa = !empresa || /casa\s+zanotto/i.test(empresa.nome || '');
    const logo = empresa?.branding?.logoDataUrl || (casa ? '/assets/img/logo-horizontal.webp' : '/assets/img/icons-modern/properties.webp');
    const headerLogo = casa ? '/assets/img/logo-horizontal.webp' : logo;
    const name = empresa?.nome || 'Casa Zanotto';
    if (empresa) document.title = document.title.split(' · ')[0] + ' · ' + name;
    document.querySelectorAll('[data-brand-logo]').forEach(el => {
        el.src = el.closest('[data-brand-lockup]') ? headerLogo : logo;
        el.alt = name;
    });
    document.querySelectorAll('[data-brand-name]').forEach(el => { el.textContent = name; });
    const emblemCasa = !empresa || /^(?:pousada\s+)?casa\s+zanotto$/i.test(String(empresa.nome || '').trim());
    document.querySelectorAll('[data-brand-emblem]').forEach(frame => {
        frame.dataset.emblemCasa = String(emblemCasa);
        const image = frame.querySelector('img');
        if (!image) return;
        const uploaded = empresa?.branding?.logoDataUrl;
        image.src = emblemCasa ? '/assets/img/logo.webp' : typeof uploaded === 'string' && /^data:image\/(png|jpeg|webp);base64,/i.test(uploaded) ? uploaded : '/assets/img/icons-modern/properties.webp';
        image.alt = name;
    });
}
function dominantColor(ctx, width, height) {
    const pixels = ctx.getImageData(0, 0, width, height).data;
    const buckets = new Map();
    for (let i = 0; i < pixels.length; i += 16) {
        const [r, g, b, a] = pixels.slice(i, i + 4);
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        if (a < 180 || max > 242 && min > 225 || max < 30 || max - min < 22) continue;
        const key = [r, g, b].map(n => Math.round(n / 32)).join(',');
        const bucket = buckets.get(key) || { score: 0, count: 0, r: 0, g: 0, b: 0 };
        bucket.score += 1 + (max - min) / 255; bucket.count++; bucket.r += r; bucket.g += g; bucket.b += b;
        buckets.set(key, bucket);
    }
    const best = [...buckets.values()].sort((a, b) => b.score - a.score)[0];
    return best ? accessibleColor('#' + [best.r, best.g, best.b].map(n => Math.round(n / best.count).toString(16).padStart(2, '0')).join('')) : CASA_COLOR;
}
export async function prepareLogo(file) {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Escolha uma imagem PNG, JPEG ou WebP.');
    if (file.size > 12 * 1024 * 1024) throw new Error('Escolha uma imagem de até 12 MB.');
    const url = URL.createObjectURL(file), img = new Image();
    try {
        await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(new Error('Não foi possível ler esta imagem.')); img.src = url; });
        if (img.naturalWidth * img.naturalHeight > 32_000_000) throw new Error('Use uma imagem menor da logo.');
        const scale = Math.min(1, 640 / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const primaryColor = dominantColor(ctx, canvas.width, canvas.height);
        let blob;
        for (const quality of [.88, .7, .5]) {
            blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', quality));
            if (blob && blob.size <= MAX_BYTES) break;
        }
        if (!blob || blob.size > MAX_BYTES) throw new Error('Não foi possível compactar a logo. Use uma versão mais simples.');
        const logoDataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(blob);
        });
        return { logoDataUrl, primaryColor };
    } finally { URL.revokeObjectURL(url); }
}
export function createBrandEditor(root, initial = null) {
    const file = root.querySelector('[data-brand-file]');
    const preview = root.querySelector('[data-brand-preview]'), status = root.querySelector('[data-brand-status]');
    const sample = root.querySelector('[data-brand-sample]'), remove = root.querySelector('[data-brand-remove]');
    let logo = initial?.logoDataUrl || null, busy = false;
    let primaryColor = logo ? accessibleColor(initial?.primaryColor) : CASA_COLOR;
    function update() {
        preview.src = logo || '/assets/img/icons-modern/properties.webp';
        sample.style.background = primaryColor;
        sample.textContent = logo ? 'Cor da logo' : 'Laranja padrão';
        remove.disabled = busy || !logo;
    }
    function setBusy(value) {
        busy = value; file.disabled = value;
        root.setAttribute('aria-busy', String(value));
        remove.disabled = value || !logo;
    }
    file.addEventListener('change', async () => {
        if (!file.files[0]) return;
        setBusy(true);
        status.textContent = 'Preparando logo e identificando as cores…';
        try {
            const result = await prepareLogo(file.files[0]); logo = result.logoDataUrl; primaryColor = result.primaryColor;
            status.textContent = 'As cores da logo serão aplicadas ao salvar.'; update();
        } catch (e) { status.textContent = e.message; file.value = ''; }
        finally { setBusy(false); }
    });
    remove.addEventListener('click', () => {
        if (busy) return;
        logo = null; primaryColor = CASA_COLOR; file.value = '';
        status.textContent = 'Ao salvar, a logo será removida e o sistema voltará ao laranja padrão.'; update();
    });
    update();
    return { value() { if (busy) throw new Error('Aguarde a preparação da logo.'); return { logoDataUrl: logo, primaryColor }; } };
}
