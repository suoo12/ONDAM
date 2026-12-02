/* ───────────────────────── 잔 이미지 저장 ─────────────────────────
   잔 만들기 최종완성에서 "잔 이미지 저장"을 누르면 잔 카드가 담긴 창이 뜨고,
   카드 그림(물빛 바탕 + 로고 + 잔)이 PNG로 저장됩니다. 파일 이름: 온담_이름.png */

import { waveOf, waveY, STILL } from "./src/wave.js";

const svgNS = "http://www.w3.org/2000/svg";
const REFRACTION = 1.22;
const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

/* ───────── 잔 그림 (얼음·물거품까지 그림 안에 담음) ───────── */
const assetCache = new Map();
function asset(path) {
    if (!assetCache.has(path)) {
        assetCache.set(path, fetch(path).then((r) => (r.ok ? r.text() : null)).catch(() => null));
    }
    return assetCache.get(path);
}

const dataUrl = (markup) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;

function paintIce(markup, { primary = "#096a8e", first, last }) {
    if (!first || !last) return markup.replace(/#096a8e\b/gi, primary);
    const tint = `<defs><linearGradient id="ondam-ice-tint" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${first}"/><stop offset="28%" stop-color="${primary}"/>
      <stop offset="72%" stop-color="${primary}"/><stop offset="100%" stop-color="${last}"/>
    </linearGradient></defs>`;
    return markup.replace(/#096a8e\b/gi, "url(#ondam-ice-tint)").replace("</svg>", `${tint}</svg>`);
}

export function waterPath(surface, wave = { amp: 0 }, ms = 0) {
    let d = "";
    for (let x = 0; x <= 300; x += 6) {
        const y = surface + waveY(wave, x, ms, STILL);
        d += `${x ? "L" : "M"}${x} ${y.toFixed(1)} `;
    }
    return `${d}V520 H0 Z`;
}

let uid = 0;
const FOAM_COUNT = [3, 6, 9];

/* 잔 SVG를 만들어 돌려줍니다. 잔 둘레에 맞춰 viewBox를 잘라서, 카드 안에서 잔이 가운데 오게 합니다. */
export async function buildCupSvg(d) {
    const c = d.cup;
    const key = `save-${uid++}`;
    const id = (name) => `${key}-${name}`;
    const stops = [...c.waterStops].sort((a, b) => a.offset - b.offset);
    const tags = (list) => list.map((s) => `<stop offset="${s.offset}%" stop-color="${s.color}" />`).join("");
    const surface = c.startSurface ?? c.surface;
    const wave = waveOf(c);
    const amp = wave.amp;

    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("xmlns", svgNS);
    svg.setAttribute("viewBox", "0 0 300 520");
    svg.innerHTML = `
  <defs>
    <path id="${id("shape")}" d="${c.silhouette}" />
    <clipPath id="${id("clip")}" clipPathUnits="userSpaceOnUse"><use href="#${id("shape")}" /></clipPath>
    <linearGradient id="${id("body")}" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop stop-color="#fff" stop-opacity=".04" />
      <stop offset=".60" stop-color="#fff" stop-opacity=".25" />
      <stop offset="1" stop-color="#fff" stop-opacity=".76" />
    </linearGradient>
    <linearGradient id="${id("rim")}">${tags(c.rimStops ?? [])}</linearGradient>
    <linearGradient id="${id("water")}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${surface}" y2="${c.bottom}">${tags(stops)}</linearGradient>
    <clipPath id="${id("wet")}" clipPathUnits="userSpaceOnUse"><path class="save-wet" d="${waterPath(surface, wave)}" /></clipPath>
    <mask id="${id("dry")}" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x="0" y="0" width="300" height="520">
      <rect width="300" height="520" fill="#fff" /><path class="save-dry" fill="#000" d="${waterPath(surface, wave)}" />
    </mask>
  </defs>
  <use href="#${id("shape")}" fill="url(#${id("body")})" />
  <g clip-path="url(#${id("clip")})">
    <path class="save-water" fill="url(#${id("water")})" opacity=".88" d="${waterPath(surface, wave)}" />
    <g class="save-ice"></g>
    <g class="save-foam"></g>
    <path d="${c.rim}" fill="url(#${id("rim")})" />
  </g>
  <use href="#${id("shape")}" fill="none" stroke="#376473" stroke-width="1.4" />`;

    // 크기·안쪽 판정을 하려면 잠깐 문서에 붙여 둡니다.
    svg.style.cssText = "position:absolute;left:-9999px;top:0;width:300px;height:520px;visibility:hidden";
    document.body.append(svg);
    const shape = svg.querySelector(`#${CSS.escape(id("shape"))}`);
    const box = shape.getBBox();

    // 얼음: 물속 부분은 굴절로 조금 크게, 물 밖 부분은 원래 크기로
    const iceLayer = svg.querySelector(".save-ice");
    await Promise.all((c.ice ?? []).map(async (p, index) => {
        if (!Number.isFinite(p?.x) || !Number.isFinite(p?.y) || !(p?.size > 0)) return;
        const markup = await asset(`./ice/${p.asset}.svg`);
        if (!markup) return;
        const y = p.floating ? surface + Math.max(1.4, p.size * .1) : Math.max(p.y, surface + (p.float ?? 0));
        const t = `translate(${p.x} ${y.toFixed(1)}) rotate(${(p.angle * 180 / Math.PI).toFixed(1)})`;
        const s = p.size / 100;
        const art = id(`ice-${index}`);
        const g = document.createElementNS(svgNS, "g");
        g.innerHTML = `
          <image id="${art}" x="-50" y="-50" width="100" height="100" href="${dataUrl(paintIce(markup, p))}" />
          <g clip-path="url(#${id("wet")})"><use href="#${art}" transform="${t} scale(${(s * REFRACTION).toFixed(3)})" /></g>
          <g mask="url(#${id("dry")})"><use href="#${art}" transform="${t} scale(${s.toFixed(3)})" /></g>`;
        // <image> 원본은 그리지 않고 참조용으로만 씁니다.
        const defs = svg.querySelector("defs");
        defs.append(g.querySelector("image"));
        iceLayer.append(...g.children);
    }));

    // 물거품: 고른 생각들이 물속 여기저기 떠 있는 모습 (사진에서는 멈춘 순간)
    const files = (c.foam?.files ?? []).filter((n) => Number.isFinite(n));
    const foamLayer = svg.querySelector(".save-foam");
    if (files.length) {
        const art = await Promise.all(files.map((f) => asset(`./foam/${f}.svg`)));
        const width = c.width || box.width;
        const safeTop = surface + amp + 4;
        const endY = c.bottom - (c.bottom - surface) * .08;
        const inside = (x, y, pad) => Array.from({ length: 12 }, (_, k) => {
            const a = k / 12 * Math.PI * 2;
            return new DOMPoint(x + Math.cos(a) * pad, y + Math.sin(a) * pad);
        }).every((pt) => { try { return shape.isPointInFill(pt); } catch { return true; } });
        const placed = [];
        const want = FOAM_COUNT[Math.min(2, Math.max(0, Number(c.foam?.amount ?? 1)))];

        for (let attempt = 0; attempt < want * 25 && placed.length < want; attempt += 1) {
            const size = Math.min(12 + Math.random() * 24, (endY - safeTop) * .6, width * .42);
            if (size < 6) break;
            const x = 150 - width / 2 + Math.random() * width;
            const y = safeTop + size / 2 + Math.random() * Math.max(0, endY - safeTop - size);
            if (!inside(x, y, size * .55 + 1.5)) continue;
            if (placed.some((o) => Math.hypot(o.x - x, o.y - y) < (o.size + size) * .5)) continue;
            const which = Math.floor(Math.random() * files.length);
            if (!art[which]) continue;
            placed.push({ x, y, size });
            const image = document.createElementNS(svgNS, "image");
            image.setAttribute("href", dataUrl(art[which]));
            image.setAttribute("x", (x - size / 2).toFixed(1));
            image.setAttribute("y", (y - size / 2).toFixed(1));
            image.setAttribute("width", size.toFixed(1));
            image.setAttribute("height", size.toFixed(1));
            image.setAttribute("opacity", (.75 + Math.random() * .2).toFixed(2));
            foamLayer.append(image);
        }
    }

    svg.remove();
    svg.removeAttribute("style");

    // 잔 둘레에 맞춰 자르기 (출렁이는 수면이 잘리지 않게 여유)
    const pad = 6;
    const vb = [box.x - pad, box.y - pad, box.width + pad * 2, box.height + pad * 2];
    svg.setAttribute("viewBox", vb.map((v) => v.toFixed(1)).join(" "));
    return { svg, box: vb, surface, amp, wave };
}

/* 잔이 담긴 카드를 화면에 붙이고, 수면이 살랑이게 합니다. 돌려준 함수를 부르면 멈춥니다. */
export async function mountCard(host, d) {
    host.replaceChildren();
    const card = document.createElement("div");
    card.className = "save-card";
    card.innerHTML = `<img class="save-card-logo" src="./ondam-logo.svg" alt="" /><div class="save-card-cup"></div>`;
    host.append(card);

    const { svg, surface, wave } = await buildCupSvg(d);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `${d.name || "담인"}의 잔`);
    card.querySelector(".save-card-cup").append(svg);

    let frame = 0;
    if (!motion.matches && wave.amp) {
        const paths = [...svg.querySelectorAll(".save-water, .save-wet, .save-dry")];
        const begin = performance.now();
        const tick = (now) => {
            const d2 = waterPath(surface, wave, now - begin);
            paths.forEach((p) => p.setAttribute("d", d2));
            frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
    }
    return () => cancelAnimationFrame(frame);
}

/* ───────── 저장용 PNG ───────── */
const loadImage = (src) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
});

function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

export async function renderCardBlob(d) {
    const W = 1080, H = 1526;          // 화면 속 카드와 같은 비율
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    // 물빛 바탕 (잔 만들기 미리보기와 같은 색)
    roundRect(ctx, 0, 0, W, H, 84);
    ctx.save();
    ctx.clip();
    const sea = ctx.createLinearGradient(0, 0, 0, H);
    sea.addColorStop(0, "#0387ad");
    sea.addColorStop(.6, "#85c3d3");
    sea.addColorStop(1, "#eff1e5");
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, W, H);

    // 온담 로고 (오른쪽 위)
    try {
        const logo = await loadImage("./ondam-logo.svg");
        const lw = W * .175;
        const lh = lw * (logo.naturalHeight && logo.naturalWidth ? logo.naturalHeight / logo.naturalWidth : 235 / 146);
        ctx.globalAlpha = .55;
        ctx.drawImage(logo, W * .77, H * .05, lw, lh);
        ctx.globalAlpha = 1;
    } catch { }

    // 잔
    const { svg, box } = await buildCupSvg(d);
    const cupH = H * .64;
    const cupW = cupH * box[2] / box[3];
    const fitW = Math.min(cupW, W * .7);
    const fitH = fitW * box[3] / box[2];
    svg.setAttribute("width", Math.round(fitW));
    svg.setAttribute("height", Math.round(fitH));
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }));
    try {
        const img = await loadImage(url);
        ctx.drawImage(img, (W - fitW) / 2, H * .56 - fitH / 2, fitW, fitH);
    } finally {
        URL.revokeObjectURL(url);
    }
    ctx.restore();

    return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

// 파일 이름: 온담_이름.png (파일 이름에 쓸 수 없는 글자는 뺍니다)
const fileName = (d) => `온담_${(d.name || "담인").replace(/[\\/:*?"<>|]/g, "").trim() || "담인"}.png`;

/* 내 컴퓨터/핸드폰에 저장: 핸드폰은 공유 창(사진에 저장), 컴퓨터는 바로 다운로드 */
export async function saveImage(d, blob) {
    blob ??= await renderCardBlob(d);
    const file = new File([blob], fileName(d), { type: "image/png" });
    const touch = window.matchMedia("(pointer: coarse)").matches;

    if (touch && navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file] });
            return;
        } catch (error) {
            if (error?.name === "AbortError") return;     // 공유 창을 닫음
        }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/* ───────── 저장 창 (잔 만들기 최종완성) ─────────
   "잔 이미지 저장"을 누르면 저장될 잔 카드가 담긴 창이 뜨고, 그림이 바로 저장됩니다. */
let dialog = null;
let stopCard = null;
let lastFocus = null;
let saving = false;

function buildDialog() {
    const root = document.createElement("div");
    root.className = "save-dialog";
    root.hidden = true;
    root.innerHTML = `
    <div class="save-box" role="dialog" aria-modal="true" aria-labelledby="save-title">
      <button class="save-close" type="button" aria-label="창 닫기">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6 L18 18 M18 6 L6 18" /></svg>
      </button>
      <div class="save-card-host"></div>
      <div class="save-message" role="status">
        <p class="save-title" id="save-title"></p>
        <p class="save-sub"></p>
      </div>
    </div>`;
    document.body.append(root);

    root.querySelector(".save-close").addEventListener("click", closeSaveDialog);
    root.addEventListener("click", (event) => { if (event.target === root) closeSaveDialog(); });
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !root.hidden) closeSaveDialog();
    });
    return root;
}

export async function openSaveDialog(d) {
    if (saving) return;
    saving = true;
    dialog ??= buildDialog();
    lastFocus = document.activeElement;

    const title = dialog.querySelector(".save-title");
    const sub = dialog.querySelector(".save-sub");
    title.textContent = "사진 저장 중 · · ·";
    sub.textContent = "잠시만 기다려 주세요.";

    dialog.hidden = false;
    dialog.classList.remove("is-closing");
    void dialog.offsetWidth;
    dialog.classList.add("is-open");
    dialog.querySelector(".save-close").focus({ preventScroll: true });

    try {
        stopCard?.();
        stopCard = await mountCard(dialog.querySelector(".save-card-host"), d);
        await saveImage(d);
        title.textContent = "사진 저장완료!";
        sub.textContent = "화면으로 돌아가서 담인을 생성해주세요.";
    } catch {
        title.textContent = "사진을 저장하지 못했어요.";
        sub.textContent = "창을 닫고 다시 눌러 주세요.";
    } finally {
        saving = false;
    }
}

export function closeSaveDialog() {
    if (!dialog || dialog.hidden) return;
    dialog.classList.remove("is-open");
    dialog.classList.add("is-closing");
    const done = () => {
        dialog.hidden = true;
        dialog.classList.remove("is-closing");
        stopCard?.();
        stopCard = null;
        lastFocus?.focus?.({ preventScroll: true });
    };
    if (motion.matches) done();
    else setTimeout(done, 280);
}