/* ───────────────────────── 담인 인구 기록 공간 ─────────────────────────
   태어난 담인들을 태어난 차례대로 칸에 담아 보여 줍니다. 칸은 담인이 있을 때만 생깁니다.
   칸을 누르면 잔이 왼쪽으로 자연스럽게 옮겨 가고, 오른쪽에 그 담인의 기록지가 펼쳐집니다.
   기록지 아래의 삭제 / 환생은 한 번 더 물어본 뒤에만 실행됩니다. */

import { loadAll, removeDamin, revive, isMine } from "./src/damins.js";
import { waveOf, waveY } from "./src/wave.js";

const NEW_KEY = "ondam-new-damin";      // 잔 광장에서 풍덩 들어올 담인
const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
const svgNS = "http://www.w3.org/2000/svg";

/* ───────── 수명 (잔 광장과 같은 계산) ───────── */
const LIFE_FULL_MS = 30 * 60 * 1000;
const LIFE_MIN_MS = 60 * 1000;

function lifeSpan(data) {
    const level = Number(data.record?.lifeLevel);
    return Math.max(LIFE_MIN_MS, LIFE_FULL_MS * (Number.isFinite(level) ? level : 50) / 100);
}

function lifeLeft(data, now = Date.now()) {
    if (data.dead) return 0;
    const born = Date.parse(data.createdAt) || now;
    return Math.max(0, 1 - (now - born) / lifeSpan(data) - (data.cup.drained ?? 0));
}

const isDead = (d) => Boolean(d.dead) || lifeLeft(d) <= 0;

// 태어날 때의 물 높이: 잔 만들기와 같은 계산 (잔 모양 + 기록지의 물높이)
// 예전에 광장에서 줄어든 물높이가 저장돼 있어도 처음 높이로 되돌릴 수 있습니다.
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

// 얼음이 녹는 시간: 녹는 속도 0 = 20분, 100 = 1분
const iceLife = (speed) => 20 * 60 * 1000 * Math.pow(1 / 20, (Number.isFinite(speed) ? speed : 50) / 100);

/* ───────── 담인 불러오기 (모두가 함께 보는 저장소) ───────── */
async function loadDamins() {
    let list = [];
    try { list = await loadAll(); } catch { list = []; }
    for (const d of list) d.cup.startSurface = birthSurface(d);
    return list;
}

let damins = [];
const quiet = () => { };

/* ───────── 잔 그리기 ───────── */
let uid = 0;
const stopTags = (list) => list.map((s) => `<stop offset="${s.offset}%" stop-color="${s.color}" />`).join("");

function waterPath(surface, ms = 0, wave = { amp: 0 }) {
    let d = "";
    for (let x = 0; x <= 300; x += 6) {
        const y = surface + waveY(wave, x, ms);
        d += `${x ? "L" : "M"}${x} ${y.toFixed(1)} `;
    }
    return `${d}V520 H0 Z`;
}

function cupMarkup(data) {
    const key = `rec-${uid++}`;
    const id = (name) => `${key}-${name}`;
    const cup = data.cup;
    const stops = [...cup.waterStops].sort((a, b) => a.offset - b.offset);
    const start = cup.startSurface ?? cup.surface;
    const left = lifeLeft(data);
    const surface = cup.bottom - (cup.bottom - start) * left;

    return `
<svg viewBox="0 0 300 520" xmlns="${svgNS}" aria-hidden="true" data-surface="${surface.toFixed(1)}">
  <defs>
    <path id="${id("shape")}" d="${cup.silhouette}" />
    <clipPath id="${id("clip")}" clipPathUnits="userSpaceOnUse"><use href="#${id("shape")}" /></clipPath>
    <linearGradient id="${id("body")}" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop stop-color="#fff" stop-opacity=".04" />
      <stop offset=".60" stop-color="#fff" stop-opacity=".25" />
      <stop offset="1" stop-color="#fff" stop-opacity=".76" />
    </linearGradient>
    <linearGradient id="${id("rim")}">${stopTags(cup.rimStops ?? [])}</linearGradient>
    <linearGradient id="${id("water")}" class="rec-water-fill" gradientUnits="userSpaceOnUse"
      x1="0" x2="0" y1="${surface.toFixed(1)}" y2="${cup.bottom}">${stopTags(stops)}</linearGradient>
  </defs>
  <use href="#${id("shape")}" fill="url(#${id("body")})" />
  <g clip-path="url(#${id("clip")})">
    ${left > 0 ? `<path class="rec-water" fill="url(#${id("water")})" opacity=".88" d="${waterPath(surface)}" />` : ""}
    <g class="rec-ice"></g>
    <g class="rec-foam"></g>
    <path d="${cup.rim}" fill="url(#${id("rim")})" />
  </g>
  <use href="#${id("shape")}" fill="none" stroke="#376473" stroke-width="1" vector-effect="non-scaling-stroke" />
</svg>`;
}

/* 얼음: 잔 광장처럼 태어난 뒤 시간만큼 작아지고 떠올라 있습니다 (다 녹은 얼음은 없음). */
const iceAssets = new Map();

function iceAsset(asset) {
    if (!iceAssets.has(asset)) {
        iceAssets.set(asset, fetch(`./ice/${asset}.svg`)
            .then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); })
            .catch(() => null));
    }
    return iceAssets.get(asset);
}

function paintIce(markup, { primary, first, last }) {
    if (!first || !last) return markup.replace(/#096a8e\b/gi, primary);
    const tint = `<defs><linearGradient id="ondam-ice-tint" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${first}"/><stop offset="28%" stop-color="${primary}"/>
      <stop offset="72%" stop-color="${primary}"/><stop offset="100%" stop-color="${last}"/>
    </linearGradient></defs>`;
    return markup.replace(/#096a8e\b/gi, "url(#ondam-ice-tint)").replace("</svg>", `${tint}</svg>`);
}

function addIce(svg, data) {
    if (isDead(data)) return;
    const layer = svg.querySelector(".rec-ice");
    const list = Array.isArray(data.cup.ice) ? data.cup.ice : [];
    const surface = Number(svg.dataset.surface);
    const age = Date.now() - (Date.parse(data.createdAt) || Date.now());

    for (const p of list) {
        if (!Number.isFinite(p?.x) || !Number.isFinite(p?.y) || !(p?.size > 0)) continue;
        const left = Math.max(0, 1 - age / iceLife(p.speed));
        if (left <= 0) continue;

        const melt = 1 - left;
        const size = p.size * (.18 + .82 * Math.pow(left, .8));
        const floatY = surface + Math.max(1.4, size * .1);
        const m = Math.min(1, melt * 1.7);
        const k = p.floating ? 1 : m * m * (3 - 2 * m);
        const deepY = Math.max(p.y, surface + (p.float ?? 0));
        const y = Math.min(deepY + (floatY - deepY) * k, data.cup.bottom - size * .42);

        const image = document.createElementNS(svgNS, "image");
        image.setAttribute("x", "-50");
        image.setAttribute("y", "-50");
        image.setAttribute("width", "100");
        image.setAttribute("height", "100");
        const base = {
            x: p.x, y, angle: (p.angle ?? 0) * 180 / Math.PI, scale: size / 100,
            floating: k > .5, phase: Math.random() * Math.PI * 2
        };
        image.ondamBase = base;          // 정보 보기에서 살랑살랑 움직일 때 기준 위치
        image.setAttribute("transform",
            `translate(${p.x} ${y.toFixed(1)}) rotate(${base.angle.toFixed(1)}) scale(${base.scale.toFixed(3)})`);
        image.setAttribute("opacity", Math.min(1, left / .12).toFixed(3));
        layer.append(image);

        iceAsset(p.asset).then((markup) => {
            if (!markup) return image.remove();
            const painted = paintIce(markup, { primary: p.primary ?? "#096a8e", first: p.first, last: p.last });
            image.setAttribute("href", `data:image/svg+xml;charset=utf-8,${encodeURIComponent(painted)}`);
        });
    }
}

/* ───────── 칸 (담인이 있을 때만 생김) ───────── */
const grid = document.getElementById("records-grid");
const scroller = document.getElementById("records-scroll");
const empty = document.getElementById("records-empty");

function renderGrid() {
    grid.replaceChildren();

    damins.forEach((d, index) => {
        const item = document.createElement("li");
        const tile = document.createElement("button");
        tile.type = "button";
        tile.className = "records-tile";
        tile.dataset.id = d.id;
        tile.style.setProperty("--order", Math.min(index, 24));
        tile.innerHTML = `${cupMarkup(d)}<span class="records-tile-name"></span>`;
        tile.querySelector(".records-tile-name").textContent = d.name || "이름 없는 담인";
        tile.setAttribute("aria-label", `${d.name || "이름 없는 담인"}${isDead(d) ? " (생을 마침)" : ""} 기록 보기`);
        if (isDead(d)) tile.classList.add("is-dead");
        addIce(tile.querySelector("svg"), d);
        item.append(tile);
        grid.append(item);
    });

    empty.hidden = damins.length > 0;
}

// 불러오는 대로 칸이 생김
loadDamins().then((list) => {
    damins = list;
    renderGrid();
});

/* ───────── 기록지 열기 / 닫기 ───────── */
const detail = document.getElementById("records-detail");
const stage = document.getElementById("records-stage");
const panel = document.getElementById("records-panel");
const nameEl = document.getElementById("records-name");
const deleteButton = document.getElementById("records-delete");
const rebirthButton = document.getElementById("records-rebirth");
const confirmLayer = document.getElementById("records-confirm");
const confirmText = document.getElementById("records-confirm-text");
const confirmOk = document.getElementById("records-confirm-ok");
const confirmCancel = document.getElementById("records-confirm-cancel");
const page = document.querySelector(".records-page");

let current = null;        // { data, tile, svg }
let busy = false;
let waveFrame = 0;

const fill = (id, text) => { document.getElementById(id).textContent = text?.trim() ? text : "-"; };

function fillRecord(d) {
    const r = d.record ?? {};
    nameEl.textContent = `이름: ${d.name || "이름 없는 담인"}`;

    fill("detail-personality", r.personality);
    fill("detail-temperament", r.temperament);
    fill("detail-state", r.state);
    fill("detail-events", r.events);
    fill("detail-thoughts", r.thoughts);

    // 수명 게이지 (물 색으로): 처음엔 0에서 차오르고, 그 뒤로는 남은 생을 실시간으로 반영
    const gauge = document.getElementById("detail-life-fill");
    const colors = [...d.cup.waterStops].sort((a, b) => a.offset - b.offset).map((s) => s.color);
    gauge.style.transition = "none";
    gauge.style.width = "0%";
    gauge.style.background = colors.length === 1 ? colors[0] : `linear-gradient(90deg, ${colors.join(", ")})`;
    void gauge.offsetWidth;
    gauge.style.transition = "";
    gaugeFilled = false;
    requestAnimationFrame(() => updateLife(d));

    // 삭제는 이 브라우저에서 만든 담인만 (누가 만들었는지는 화면에 보이지 않음)
    deleteButton.disabled = true;
    deleteButton.title = "";
    isMine(d).then((mine) => {
        if (current?.data !== d) return;
        deleteButton.disabled = !mine;
        deleteButton.title = mine ? "" : "내가 만든 담인만 삭제할 수 있어요";
    });
}

// 게이지 너비: 태어날 때의 물높이(기록지) × 남은 생. 생을 마치면 비어 있음.
function lifeWidth(d) {
    if (isDead(d)) return 0;
    const level = Number(d.record?.lifeLevel);
    return Math.max(1.5, (Number.isFinite(level) ? level : 50) * lifeLeft(d));
}

let gaugeFilled = false;

function updateLife(d) {
    const gauge = document.getElementById("detail-life-fill");
    const dead = isDead(d);

    if (gaugeFilled) gauge.style.transition = "width 1s linear";   // 실시간: 1초마다 부드럽게
    gauge.style.width = `${lifeWidth(d).toFixed(2)}%`;
    if (!gaugeFilled) setTimeout(() => { gaugeFilled = true; }, 1800);

    const text = dead ? "세계의 물로 돌아감" : (d.record?.life?.trim() || "-");
    const lifeText = document.getElementById("detail-life");
    if (lifeText.textContent !== text) lifeText.textContent = text;

    // 환생은 생을 마친 담인만
    rebirthButton.disabled = !dead;
    rebirthButton.title = dead ? "" : "생을 마친 담인만 되살릴 수 있어요";
    stage.classList.toggle("is-dead", dead);
}

// 기록지를 보는 동안 1초마다 수명 게이지와 잔 속 물높이를 새로 반영
setInterval(() => {
    if (!current) return;
    const wasAlive = !current.svg.closest(".is-dead");
    updateLife(current.data);
    if (wasAlive && isDead(current.data)) {
        current.svg.querySelector(".rec-water")?.remove();
        current.svg.querySelector(".rec-ice")?.replaceChildren();
        current.svg.querySelector(".rec-foam")?.replaceChildren();
        current.tile.classList.add("is-dead");
        const tileSvg = current.tile.querySelector("svg");
        tileSvg.querySelector(".rec-water")?.remove();
        tileSvg.querySelector(".rec-ice")?.replaceChildren();
    }
}, 1000);

// svg 안에서 실제 잔이 그려지는 상자 (viewBox 비율 유지)
function contentRect(svg) {
    const r = svg.getBoundingClientRect();
    const scale = Math.min(r.width / 300, r.height / 520);
    const w = 300 * scale;
    const h = 520 * scale;
    return { x: r.left + (r.width - w) / 2, y: r.top + (r.height - h) / 2, w, h };
}

function flipFrom(from, to) {
    const s = from.w / to.w;
    const dx = (from.x + from.w / 2) - (to.x + to.w / 2);
    const dy = (from.y + from.h / 2) - (to.y + to.h / 2);
    return `translate(${dx}px, ${dy}px) scale(${s})`;
}

/* 정보 보기의 잔: 수면이 찰랑이고, 얼음이 살랑이고, 물거품(생각)이 피어올랐다 사라짐 (칸 상태에서는 멈춰 있음) */
const FOAM_MAX = [3, 7, 12];
const FOAM_EVERY = [1100, 560, 300];

function foamSpot(d, shape, surface) {
    const { bottom } = d.cup;
    const width = d.cup.width ?? 120;
    const safeTop = surface + 3 + waveOf(d.cup).amp;
    const depth = bottom - surface;
    const endY = bottom - depth * .08;
    if (depth <= 8) return null;

    const inside = (x, y, pad) => {
        for (let k = 0; k < 12; k += 1) {
            const a = k / 12 * Math.PI * 2;
            try {
                if (!shape.isPointInFill(new DOMPoint(x + Math.cos(a) * pad, y + Math.sin(a) * pad))) return false;
            } catch { return true; }
        }
        return true;
    };

    for (let attempt = 0; attempt < 16; attempt += 1) {
        const size = Math.min(16 + Math.random() * 28, (endY - safeTop) * .7, width * .48);
        if (size < 6) return null;
        const half = size * .52 + 2;
        const startY = safeTop + half;
        if (startY >= endY) continue;

        const x = 150 - width / 2 + Math.random() * width;
        const y = startY + Math.random() * (endY - startY);
        const drift = (Math.random() - .5) * 9;
        const rise = Math.min(13 + Math.random() * 24, y - half - safeTop);
        if (rise < 0) continue;

        const pad = size * .52 + 1.5;
        if (inside(x, y, pad) && inside(x + drift, y - rise, pad)) return { x, y, size, drift, rise };
    }
    return null;
}

function spawnFoam(d, svg, surface, foam) {
    const shape = svg.querySelector("defs path");
    const layer = svg.querySelector(".rec-foam");
    const spot = shape && layer ? foamSpot(d, shape, surface) : null;
    if (!spot) return;

    const { x, y, size, drift, rise } = spot;
    const file = foam.files[Math.floor(Math.random() * foam.files.length)];
    const node = document.createElementNS(svgNS, "g");
    const image = document.createElementNS(svgNS, "image");
    node.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    image.setAttribute("href", `./foam/${file}.svg`);
    image.setAttribute("x", -size / 2);
    image.setAttribute("y", -size / 2);
    image.setAttribute("width", size);
    image.setAttribute("height", size);
    node.append(image);
    layer.append(node);
    foam.live += 1;

    image.style.transformOrigin = "0px 0px";
    image.animate([
        { opacity: 0, transform: "translate(0px, 2px) scale(.55)" },
        { opacity: .94, transform: "translate(0px, -3px) scale(.93)", offset: .22 },
        { opacity: .82, transform: `translate(${drift * .6}px, ${-rise * .68}px) scale(1.04)`, offset: .72 },
        { opacity: 0, transform: `translate(${drift}px, ${-rise}px) scale(.8)` }
    ], { duration: 1450 + Math.random() * 1050, easing: "ease-in-out", fill: "both" }).onfinish = () => {
        node.remove();
        foam.live -= 1;
    };
}

function animateStageWater(d, svg) {
    cancelAnimationFrame(waveFrame);
    const water = svg.querySelector(".rec-water");
    if (!water || motion.matches) return;
    const wave = waveOf(d.cup);
    const amp = wave.amp;
    const begin = performance.now();
    const start = d.cup.startSurface ?? d.cup.surface;
    const fillNode = svg.querySelector(".rec-water-fill");
    const ice = [...svg.querySelectorAll(".rec-ice image")].filter((image) => image.ondamBase);
    const foam = {
        files: (d.cup.foam?.files ?? []).filter((n) => Number.isFinite(n)),
        amount: Math.min(2, Math.max(0, Number(d.cup.foam?.amount ?? 1))),
        live: 0,
        next: 0
    };

    const tick = (now) => {
        const seconds = (now - begin) / 1000;
        const left = lifeLeft(d);

        // 생을 마치면 물·얼음·물거품이 모두 사라짐 (1초마다 도는 updateLife가 정리)
        if (left <= 0 || !water.isConnected) return;

        // 남은 생만큼 물높이도 실시간으로 (조금씩 낮아짐)
        const surface = d.cup.bottom - (d.cup.bottom - start) * left;
        water.setAttribute("d", waterPath(surface, now - begin, wave));
        fillNode?.setAttribute("y1", surface.toFixed(1));

        // 얼음: 뜬 얼음은 수면을 따라 둥실, 가라앉은 얼음은 아주 조금만 흔들림
        for (const image of ice) {
            const b = image.ondamBase;
            const bob = Math.sin(seconds * (b.floating ? 1.4 : .9) + b.phase) * (b.floating ? Math.max(.6, Math.min(2.2, amp * .7)) : .6);
            const tilt = Math.sin(seconds * (b.floating ? 1.1 : .8) + b.phase) * (b.floating ? 3 : 1.2);
            image.setAttribute("transform",
                `translate(${b.x} ${(b.y + bob).toFixed(1)}) rotate(${(b.angle + tilt).toFixed(1)}) scale(${b.scale.toFixed(3)})`);
        }

        // 물거품: 고른 생각들이 생각의 양만큼 피어오름
        if (foam.files.length && now >= foam.next && foam.live < FOAM_MAX[foam.amount]) {
            foam.next = now + FOAM_EVERY[foam.amount] * (.7 + Math.random() * .6);
            spawnFoam(d, svg, surface, foam);
        }

        waveFrame = requestAnimationFrame(tick);
    };
    waveFrame = requestAnimationFrame(tick);
}

function openDetail(tile) {
    if (busy || current) return;
    const d = damins.find((x) => x.id === tile.dataset.id);
    if (!d) return;
    busy = true;

    fillRecord(d);
    stage.classList.toggle("is-dead", isDead(d));
    stage.innerHTML = cupMarkup(d);
    const svg = stage.querySelector("svg");
    addIce(svg, d);

    const tileSvg = tile.querySelector("svg");
    const from = contentRect(tileSvg);

    detail.hidden = false;
    panel.classList.remove("is-closing");
    panel.classList.add("is-open");
    scroller.classList.add("is-away");
    scroller.inert = true;

    const to = contentRect(svg);
    current = { data: d, tile, svg };
    animateStageWater(d, svg);

    const done = () => {
        busy = false;
        nameEl.focus({ preventScroll: true });
    };

    if (motion.matches) {
        done();
        return;
    }

    // 칸 속 잔이 왼쪽 자리로 떠오르듯 옮겨 감
    tileSvg.style.visibility = "hidden";
    svg.animate([
        { transform: flipFrom(from, to) },
        { transform: "none" }
    ], { duration: 820, easing: "cubic-bezier(.3, .75, .2, 1)" }).finished.then(() => {
        tileSvg.style.visibility = "";
        done();
    });
}

function closeDetail({ removed = false } = {}) {
    if (!current) return Promise.resolve();
    busy = true;
    closeConfirm();

    const { tile, svg } = current;
    const tileSvg = tile.isConnected ? tile.querySelector("svg") : null;

    const finish = () => {
        cancelAnimationFrame(waveFrame);
        detail.hidden = true;
        stage.replaceChildren();
        panel.classList.remove("is-open", "is-closing");
        if (tileSvg) tileSvg.style.visibility = "";
        current = null;
        busy = false;
    };

    scroller.inert = false;
    scroller.classList.remove("is-away");

    if (motion.matches) {
        finish();
        if (!removed && tile.isConnected) tile.focus({ preventScroll: true });
        return Promise.resolve();
    }

    panel.classList.remove("is-open");
    panel.classList.add("is-closing");

    let flight;
    if (removed || !tileSvg) {
        // 삭제된 담인: 잔이 물처럼 흩어지며 사라짐
        flight = svg.animate([
            { opacity: 1, filter: "blur(0)", transform: "none" },
            { opacity: 0, filter: "blur(10px)", transform: "translateY(-14px) scale(.92)" }
        ], { duration: 620, easing: "ease-in", fill: "forwards" });
    } else {
        // 칸 속 제자리로 돌아감
        tileSvg.style.visibility = "hidden";
        const from = contentRect(svg);
        const to = contentRect(tileSvg);
        flight = svg.animate([
            { transform: "none" },
            { transform: flipFrom(to, from) }
        ], { duration: 700, easing: "cubic-bezier(.45, 0, .2, 1)", fill: "forwards" });
    }

    return flight.finished.then(() => {
        finish();
        if (!removed && tile.isConnected) tile.focus({ preventScroll: true });
    });
}

grid.addEventListener("click", (event) => {
    const tile = event.target.closest(".records-tile");
    if (tile) openDetail(tile);
});

// 기록지 오른쪽 위 X: 칸 목록으로 돌아감
document.getElementById("records-close").addEventListener("click", () => {
    if (current && !busy) closeDetail();
});

// 기록지를 보는 중에는 돌아가기 / Esc 가 칸 목록으로 돌아가게
document.addEventListener("click", (event) => {
    if (!current || !event.target.closest?.(".records-back")) return;
    event.preventDefault();
    event.stopPropagation();
    if (!busy) closeDetail();
}, true);

document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !current || busy) return;
    if (!confirmLayer.hidden) closeConfirm(true);
    else closeDetail();
});

/* ───────── 한 번 더 묻기 ───────── */
let confirmAction = null;
let confirmFrom = null;

function askConfirm({ text, ok, danger, action, from }) {
    confirmText.textContent = text;
    confirmOk.textContent = ok;
    confirmOk.classList.toggle("records-button--delete", danger);
    confirmAction = action;
    confirmFrom = from;
    confirmLayer.hidden = false;
    confirmCancel.focus({ preventScroll: true });
}

function closeConfirm(restoreFocus = false) {
    confirmLayer.hidden = true;
    confirmAction = null;
    if (restoreFocus) confirmFrom?.focus({ preventScroll: true });
    confirmFrom = null;
}

confirmCancel.addEventListener("click", () => closeConfirm(true));
confirmLayer.addEventListener("click", (event) => {
    if (event.target === confirmLayer) closeConfirm(true);
});
confirmOk.addEventListener("click", () => {
    const action = confirmAction;
    closeConfirm();
    action?.();
});

/* ───────── 삭제 ───────── */
deleteButton.addEventListener("click", () => {
    if (!current || busy || deleteButton.disabled) return;
    askConfirm({
        text: "정말로 삭제하시겠습니까?\n삭제하면 복구가 불가능합니다.",
        ok: "삭제",
        danger: true,
        from: deleteButton,
        action: removeCurrent
    });
});

function removeCurrent() {
    if (!current) return;
    const { data, tile } = current;
    damins = damins.filter((d) => d.id !== data.id);
    // 저장소에서 삭제 (실패하면 목록을 다시 불러와 원래대로)
    removeDamin(data.id).catch(async () => {
        damins = await loadDamins();
        if (!current) renderGrid();
    });

    // 잔 광장으로 들어가려던 담인이었다면 그것도 지움
    try {
        const fresh = JSON.parse(sessionStorage.getItem(NEW_KEY) ?? "null");
        if (fresh?.id === data.id) sessionStorage.removeItem(NEW_KEY);
    } catch { }

    const item = tile.closest("li");
    tile.classList.add("is-leaving");
    closeDetail({ removed: true }).then(() => {
        if (motion.matches) {
            item?.remove();
            empty.hidden = damins.length > 0;
            return;
        }
        // 빈자리는 남기지 않고 칸들이 자연스럽게 당겨짐
        const before = new Map([...grid.children].map((li) => [li, li.getBoundingClientRect()]));
        item?.remove();
        for (const [li, rect] of before) {
            if (!li.isConnected) continue;
            const now = li.getBoundingClientRect();
            const dx = rect.left - now.left;
            const dy = rect.top - now.top;
            if (dx || dy) {
                li.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }],
                    { duration: 520, easing: "cubic-bezier(.3, .7, .2, 1)" });
            }
        }
        empty.hidden = damins.length > 0;
        grid.querySelector(".records-tile")?.focus({ preventScroll: true });
    });
}

/* ───────── 환생: 같은 정보 그대로 잔 광장에 다시 풍덩 ───────── */
rebirthButton.addEventListener("click", () => {
    if (!current || busy || rebirthButton.disabled) return;
    askConfirm({
        text: "잔 광장으로 다시 생성됩니다.\n되살리시겠습니까?",
        ok: "되살리기",
        danger: false,
        from: rebirthButton,
        action: rebirth
    });
});

let leaving = false;

function rebirth() {
    if (!current || leaving) return;
    leaving = true;

    const d = current.data;
    d.dead = false;
    delete d.diedAt;
    d.createdAt = new Date().toISOString();
    d.cup.drained = 0;
    d.cup.startSurface = birthSurface(d);      // 광장에서 줄어든 물이 아니라 태어날 때의 물높이로
    d.cup.surface = d.cup.startSurface;

    try {
        sessionStorage.setItem(NEW_KEY, JSON.stringify(d));
        sessionStorage.setItem("ondam-plaza-reveal", "1");   // 잔 광장에서 파란 물이 걷히고 잔이 풍덩
    } catch { }

    // 저장소에 '다시 담김'을 저장하는 동안 로딩 화면 (늦어지면 잔 광장이 한 번 더 저장합니다)
    goWithLoading("./gallery.html", null, revive(d.id, d.createdAt).catch(quiet));
}

/* ───────── 다른 페이지로 (물빛 로딩) ───────── */
function goWithLoading(href, flag, task = null) {
    const screen = document.createElement("div");
    screen.className = "water-page loading-screen is-visible route-return";
    screen.innerHTML = `
    <div class="loading-content">
      <img class="brand-logo" src="./ondam-logo.svg" alt="" width="146" height="235" />
      <p tabindex="-1" role="status">Loading · · ·</p>
      <div class="loading-bubbles" aria-hidden="true">
        <i></i><i></i><i></i><i></i><i></i>
        <i></i><i></i><i></i><i></i>
      </div>
    </div>`;
    document.body.append(screen);
    screen.querySelector('[role="status"]').focus({ preventScroll: true });
    page.inert = true;

    if (flag) {
        try { sessionStorage.setItem(flag, "1"); } catch { }
    }
    const minimum = new Promise((resolve) => setTimeout(resolve, motion.matches ? 250 : 1450));
    const limit = new Promise((resolve) => setTimeout(resolve, 3500));
    Promise.all([minimum, Promise.race([task ?? Promise.resolve(), limit])])
        .then(() => window.location.assign(href));
}

// 뒤로 가기로 돌아왔을 때 로딩 화면이 남아 있지 않게
window.addEventListener("pageshow", (event) => {
    document.querySelectorAll(".records-page ~ .loading-screen.route-return").forEach((node) => node.remove());
    page.inert = false;
    leaving = false;
    if (event.persisted) {
        if (current) closeDetail();
        loadDamins().then((list) => {
            damins = list;
            renderGrid();
        });
    }
});

/* ───────── 돌아가기: 잔 광장의 담인 목록으로 들어왔으면 잔 광장으로 ───────── */
{
    const back = document.querySelector(".records-back");
    let fromPlaza = false;
    try { fromPlaza = sessionStorage.getItem("ondam-records-from") === "plaza"; } catch { }
    if (back && fromPlaza) back.setAttribute("href", "./gallery.html");
}

/* ───────── 들어올 때: 로딩 화면이 스르륵 사라짐 ───────── */
const loadingCover = document.getElementById("records-loading");
if (document.documentElement.classList.contains("records-fading") && loadingCover) {
    requestAnimationFrame(() => {
        loadingCover.classList.add("is-fading");
        loadingCover.addEventListener("animationend", (event) => {
            if (event.target === loadingCover) {
                loadingCover.classList.add("is-gone");
                document.documentElement.classList.remove("records-fading");
            }
        });
    });
}