/* ───────────────────────── 잔 SVG 내보내기 (샘플북 인쇄용) ─────────────────────────
   만들어진 담인들의 잔을 배경 없이 벡터(SVG)로 저장합니다.
   - 태어날 때 모습 그대로: 물은 처음 높이, 얼음은 녹지 않은 크기와 자리
   - 얼음·물거품 그림도 이미지가 아니라 도형으로 풀어 넣어서 일러스트레이터에서 편집할 수 있습니다.
   - 사이트 메뉴에는 없는 작업용 페이지입니다. (주소: /export.html) */

import { waveOf, waveY, STILL } from "./src/wave.js";

const svgNS = "http://www.w3.org/2000/svg";
const REFRACTION = 1.22;             // 물속 얼음은 굴절로 조금 크게 (사이트와 같게)
const FOAM_COUNT = [3, 6, 9];        // 생각의 양(적음/보통/많음)에 따른 물거품 개수
const TEXT_COLOR = "#13627e";
const FONT = "Gowun Dodum, sans-serif";

const grid = document.getElementById("export-grid");
const empty = document.getElementById("export-empty");
const form = document.getElementById("export-options");
const allButton = document.getElementById("export-all");
const status = document.getElementById("export-status");

let damins = [];

/* ───────── 설정 ───────── */
function options() {
    const data = new FormData(form);
    return {
        parts: data.get("parts"),            // "all" | "water"
        caption: data.get("caption"),        // "none" | "basic" | "full"
        name: data.get("name") === "on",
        flat: data.get("surface") !== "wave"  // 샘플북은 평평한 수면이 기본
    };
}

/* ───────── 담인별로 항상 같은 '무작위' (미리보기와 저장 파일이 같게) ───────── */
function seeded(text) {
    let h = 1779033703 ^ text.length;
    for (let i = 0; i < text.length; i += 1) {
        h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
        h = (h << 13) | (h >>> 19);
    }
    return () => {
        h = Math.imul(h ^ (h >>> 16), 2246822507);
        h = Math.imul(h ^ (h >>> 13), 3266489909);
        h ^= h >>> 16;
        return (h >>> 0) / 4294967296;
    };
}

/* ───────── 태어날 때의 물 높이 (잔 만들기와 같은 계산) ───────── */
function birthSurface(d) {
    const { top, bottom } = d.cup;
    const level = Number(d.record?.lifeLevel);
    if (!Number.isFinite(top) || !Number.isFinite(bottom) || !Number.isFinite(level)) {
        return d.cup.startSurface ?? d.cup.surface;
    }
    const height = bottom - top;
    const edge = Math.min(height * .24, Math.max(height * .04, Math.min(16, height * .12) + 6));
    return bottom - (edge + level / 100 * (height - edge * 2));
}

function waterPath(surface, wave) {
    let d = "";
    for (let x = 0; x <= 300; x += 6) {
        const y = surface + waveY(wave, x, 0, STILL);
        d += `${x ? "L" : "M"}${x} ${y.toFixed(2)} `;
    }
    return `${d}V520 H0 Z`;
}

/* ───────── 얼음·물거품 그림을 도형으로 풀어 넣기 ───────── */
const assetText = new Map();
function fetchText(path) {
    if (!assetText.has(path)) {
        assetText.set(path, fetch(path).then((r) => (r.ok ? r.text() : null)).catch(() => null));
    }
    return assetText.get(path);
}

function paintIce(markup, { primary = "#096a8e", first, last }) {
    if (!first || !last) return markup.replace(/#096a8e\b/gi, primary);
    const tint = `<defs><linearGradient id="ondam-ice-tint" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${first}"/><stop offset="28%" stop-color="${primary}"/>
      <stop offset="72%" stop-color="${primary}"/><stop offset="100%" stop-color="${last}"/>
    </linearGradient></defs>`;
    return markup.replace(/#096a8e\b/gi, "url(#ondam-ice-tint)").replace("</svg>", `${tint}</svg>`);
}

// 같은 그림을 여러 번 넣어도 이름(id, class)이 겹치지 않게 앞에 표시를 붙임
function prefixNames(root, prefix) {
    const fixRefs = (value) => value
        .replace(/url\(\s*#/g, `url(#${prefix}`)
        .replace(/^#/, `#${prefix}`);

    for (const el of [root, ...root.querySelectorAll("*")]) {
        if (el.hasAttribute("id")) el.setAttribute("id", prefix + el.getAttribute("id"));
        if (el.hasAttribute("class")) {
            el.setAttribute("class", el.getAttribute("class").split(/\s+/).filter(Boolean)
                .map((name) => prefix + name).join(" "));
        }
        for (const attr of [...el.attributes]) {
            if (attr.name === "id" || attr.name === "class") continue;
            if (attr.value.includes("url(#") || ((attr.name === "href" || attr.name === "xlink:href") && attr.value.startsWith("#"))) {
                el.setAttribute(attr.name, fixRefs(attr.value));
            }
        }
        if (el.localName === "style") {
            el.textContent = el.textContent
                .replace(/\.(-?[_a-zA-Z][\w-]*)/g, `.${prefix}$1`)
                .replace(/url\(\s*#/g, `url(#${prefix}`);
        }
    }
}

// 그림 파일을 (-50,-50)~(50,50) 상자에 맞춘 그룹으로
async function inlineAsset(path, prefix, paint) {
    let markup = await fetchText(path);
    if (!markup) return null;
    if (paint) markup = paint(markup);

    const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
    const root = doc.documentElement;
    if (root.localName !== "svg") return null;
    prefixNames(root, prefix);

    const vb = (root.getAttribute("viewBox") ||
        `0 0 ${parseFloat(root.getAttribute("width")) || 100} ${parseFloat(root.getAttribute("height")) || 100}`)
        .split(/[\s,]+/).map(Number);
    const [mx, my, w, h] = vb;
    const s = 100 / Math.max(w, h);
    const g = document.createElementNS(svgNS, "g");
    g.setAttribute("transform",
        `translate(${(-50 + (100 - w * s) / 2 - mx * s).toFixed(3)} ${(-50 + (100 - h * s) / 2 - my * s).toFixed(3)}) scale(${s.toFixed(5)})`);
    for (const child of [...root.childNodes]) g.append(document.importNode(child, true));
    return g;
}

/* ───────── 글 (성격·기질 등) ───────── */
function captionLines(d, opt) {
    const r = d.record ?? {};
    const lines = [];
    const section = (title, text) => {
        const body = String(text ?? "").trim();
        if (!body || body === "-") return;
        lines.push({ text: title, kind: "title" });
        body.split("\n").forEach((line) => lines.push({ text: line.trim(), kind: "body" }));
    };

    if (opt.name && d.name) lines.push({ text: d.name, kind: "name" });
    if (opt.caption !== "none") {
        section("성격", r.personality);
        section("기질", r.temperament);
    }
    if (opt.caption === "full") {
        section("일어난 사건", r.events);
        section("떠올리는 생각들", r.thoughts);
    }
    return lines;
}

/* ───────── 잔 SVG 만들기 ───────── */
let serial = 0;

async function buildSvg(d, opt, host) {
    const c = d.cup;
    const key = `ondam${serial++}-`;
    const id = (name) => key + name;
    const rand = seeded(d.id ?? d.name ?? "ondam");
    const stops = [...c.waterStops].sort((a, b) => a.offset - b.offset);
    const tags = (list) => list.map((s) => `<stop offset="${s.offset}%" stop-color="${s.color}"/>`).join("");
    const surface = birthSurface(d);
    const wave = opt.flat ? { amp: 0 } : waveOf(c);
    const amp = wave.amp;
    const water = waterPath(surface, wave);

    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("xmlns", svgNS);
    svg.setAttribute("viewBox", "0 0 300 520");
    svg.innerHTML = `
  <defs>
    <clipPath id="${id("cup")}" clipPathUnits="userSpaceOnUse"><path d="${c.silhouette}"/></clipPath>
    <clipPath id="${id("wet")}" clipPathUnits="userSpaceOnUse"><path d="${water}"/></clipPath>
    <linearGradient id="${id("glass")}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity=".04"/>
      <stop offset=".6" stop-color="#ffffff" stop-opacity=".25"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity=".76"/>
    </linearGradient>
    <linearGradient id="${id("rim")}" x1="0" y1="0" x2="1" y2="0">${tags(c.rimStops ?? [])}</linearGradient>
    <linearGradient id="${id("water")}" gradientUnits="userSpaceOnUse" x1="0" y1="${surface.toFixed(2)}" x2="0" y2="${c.bottom}">${tags(stops)}</linearGradient>
  </defs>
  <g id="${id("glass-body")}"><path d="${c.silhouette}" fill="url(#${id("glass")})"/></g>
  <g id="${id("inside")}" clip-path="url(#${id("cup")})">
    <path id="${id("water-shape")}" d="${water}" fill="url(#${id("water")})" fill-opacity=".88"/>
    <g id="${id("ice")}"></g>
    <g id="${id("foam")}"></g>
    <path id="${id("rim-shape")}" d="${c.rim}" fill="url(#${id("rim")})"/>
  </g>
  <path id="${id("outline")}" d="${c.silhouette}" fill="none" stroke="#376473" stroke-width="1.2"/>
  <g id="${id("caption")}"></g>`;

    host.replaceChildren(svg);
    const outline = svg.querySelector(`#${CSS.escape(id("outline"))}`);
    const box = outline.getBBox();

    if (opt.parts === "all") {
        // 얼음: 녹지 않은 처음 크기와 자리
        const iceLayer = svg.querySelector(`#${CSS.escape(id("ice"))}`);
        const pieces = Array.isArray(c.ice) ? c.ice : [];
        for (const [index, p] of pieces.entries()) {
            if (!Number.isFinite(p?.x) || !Number.isFinite(p?.y) || !(p?.size > 0)) continue;
            const art = await inlineAsset(`./ice/${p.asset}.svg`, `${key}i${index}-`, (m) => paintIce(m, p));
            if (!art) continue;
            const y = p.floating ? surface + Math.max(1.4, p.size * .1) : Math.max(p.y, surface + (p.float ?? 0));
            const scale = p.size / 100 * (p.floating ? 1 : REFRACTION);
            const g = document.createElementNS(svgNS, "g");
            g.setAttribute("transform",
                `translate(${p.x.toFixed(2)} ${y.toFixed(2)}) rotate(${((p.angle ?? 0) * 180 / Math.PI).toFixed(2)}) scale(${scale.toFixed(4)})`);
            g.append(art);
            iceLayer.append(g);
        }

        // 물거품: 고른 생각들이 물속에 떠 있는 한 순간
        const files = (c.foam?.files ?? []).filter((n) => Number.isFinite(n));
        const foamLayer = svg.querySelector(`#${CSS.escape(id("foam"))}`);
        if (files.length) {
            const width = c.width || box.width;
            const safeTop = surface + amp + 4;
            const endY = c.bottom - (c.bottom - surface) * .08;
            const inside = (x, y, pad) => Array.from({ length: 12 }, (_, k) => {
                const a = k / 12 * Math.PI * 2;
                return new DOMPoint(x + Math.cos(a) * pad, y + Math.sin(a) * pad);
            }).every((pt) => { try { return outline.isPointInFill(pt); } catch { return true; } });
            const want = FOAM_COUNT[Math.min(2, Math.max(0, Number(c.foam?.amount ?? 1)))];
            const placed = [];

            for (let attempt = 0; attempt < want * 30 && placed.length < want; attempt += 1) {
                const size = Math.min(12 + rand() * 24, (endY - safeTop) * .6, width * .42);
                if (size < 6) break;
                const x = 150 - width / 2 + rand() * width;
                const y = safeTop + size / 2 + rand() * Math.max(0, endY - safeTop - size);
                const file = files[Math.floor(rand() * files.length)];
                if (!inside(x, y, size * .55 + 1.5)) continue;
                if (placed.some((o) => Math.hypot(o.x - x, o.y - y) < (o.size + size) * .5)) continue;
                const art = await inlineAsset(`./foam/${file}.svg`, `${key}f${placed.length}-`);
                if (!art) continue;
                placed.push({ x, y, size });
                const g = document.createElementNS(svgNS, "g");
                g.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${(size / 100).toFixed(4)})`);
                g.setAttribute("opacity", "0.9");
                g.append(art);
                foamLayer.append(g);
            }
        }
    }

    // 잔 둘레에 맞춰 자르고, 글이 있으면 아래에 붙임
    const pad = 8;
    let x0 = box.x - pad, y0 = box.y - pad, x1 = box.x + box.width + pad, y1 = box.y + box.height + pad;

    const lines = captionLines(d, opt);
    if (lines.length) {
        const caption = svg.querySelector(`#${CSS.escape(id("caption"))}`);
        const size = { name: 22, title: 15, body: 13 };
        const gapBefore = { name: 0, title: 10, body: 2 };
        let y = y1 + 14;
        lines.forEach((line, i) => {
            y += (i ? gapBefore[line.kind] : 0) + size[line.kind];
            const t = document.createElementNS(svgNS, "text");
            t.setAttribute("x", "150");
            t.setAttribute("y", y.toFixed(1));
            t.setAttribute("text-anchor", "middle");
            t.setAttribute("font-family", FONT);
            t.setAttribute("font-size", String(size[line.kind]));
            t.setAttribute("fill", TEXT_COLOR);
            if (line.kind === "body") t.setAttribute("fill-opacity", "0.85");
            t.textContent = line.text;
            caption.append(t);
            y += size[line.kind] * .45;
        });
        const tb = caption.getBBox();
        x0 = Math.min(x0, tb.x - pad);
        x1 = Math.max(x1, tb.x + tb.width + pad);
        y1 = Math.max(y1, tb.y + tb.height + pad);
    }

    const w = x1 - x0, h = y1 - y0;
    svg.setAttribute("viewBox", `${x0.toFixed(2)} ${y0.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`);
    svg.setAttribute("width", w.toFixed(1));
    svg.setAttribute("height", h.toFixed(1));
    return svg;
}

/* ───────── 저장 ───────── */
const fileName = (d) =>
    `온담_${(d.name || "담인").replace(/[\\/:*?"<>|]/g, "").trim() || "담인"}_${String(d.id ?? "").slice(-4)}.svg`;

function download(d, svg) {
    const text = `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(svg)}`;
    const url = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName(d);
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/* ───────── 화면 ───────── */
const cards = new Map();     // 담인 id → { preview, svg }

function makeCard(d) {
    const card = document.createElement("article");
    card.className = "export-card";
    card.innerHTML = `
      <div class="export-preview"></div>
      <p class="export-name"></p>
      <button type="button">SVG 저장</button>`;
    const name = card.querySelector(".export-name");
    name.textContent = d.name || "이름 없는 담인";
    const small = document.createElement("small");
    small.textContent = new Date(d.bornAt ?? d.createdAt).toLocaleDateString("ko-KR");
    name.append(small);

    const entry = { preview: card.querySelector(".export-preview"), svg: null };
    cards.set(d.id, entry);
    card.querySelector("button").addEventListener("click", () => {
        if (entry.svg) download(d, entry.svg);
    });
    return card;
}

let renderVersion = 0;

async function renderAll() {
    const version = ++renderVersion;
    const opt = options();
    for (const d of damins) {
        if (version !== renderVersion) return;        // 설정을 또 바꾸면 처음부터 다시
        const entry = cards.get(d.id);
        try {
            entry.svg = await buildSvg(d, opt, entry.preview);
        } catch {
            entry.svg = null;
            entry.preview.textContent = "그리지 못했어요";
        }
    }
}

form.addEventListener("change", renderAll);

allButton.addEventListener("click", async () => {
    allButton.disabled = true;
    let count = 0;
    for (const d of damins) {
        const entry = cards.get(d.id);
        if (!entry?.svg) continue;
        download(d, entry.svg);
        count += 1;
        status.textContent = `${count} / ${damins.length} 저장 중…`;
        await new Promise((resolve) => setTimeout(resolve, 350));   // 브라우저가 한꺼번에 막지 않게 천천히
    }
    status.textContent = `${count}개 저장했어요`;
    allButton.disabled = false;
});

async function start() {
    try {
        const { loadAll } = await import("./src/damins.js");
        damins = (await loadAll()).filter((d) => d?.cup?.silhouette);
    } catch {
        empty.textContent = "담인을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.";
        return;
    }

    if (!damins.length) {
        empty.textContent = "아직 태어난 담인이 없어요.";
        return;
    }

    empty.remove();
    grid.append(...damins.map(makeCard));
    renderAll();
}

start();