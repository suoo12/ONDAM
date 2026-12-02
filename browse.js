/* ─────────────────────────────────────────────────────────────
   잔 둘러보기
   - 왼쪽 카드: 잔 광장 지도 (담인들이 광장을 천천히 도는 모습)
   - 오른쪽 카드: 태어난 담인들을 태어난 차례대로 물색 동그라미로 놓음
   - 잔 광장 카드를 누르면 물빛 로딩 화면을 거쳐 잔 광장으로 갑니다.
   ───────────────────────────────────────────────────────────── */

import { loadAll } from "./src/damins.js";

const motion = matchMedia("(prefers-reduced-motion: reduce)");

// 모두가 함께 보는 저장소에서 불러온 담인들 (태어난 차례)
let damins = [];

// 잔 광장과 같은 수명 계산 (물이 꽉 찬 담인 30분, 중간 15분, 끌고 다닌 만큼 더 빨리)
const LIFE_FULL_MS = 30 * 60 * 1000;
const LIFE_MIN_MS = 60 * 1000;
function isDead(d, now = Date.now()) {
    if (d.dead) return true;
    const level = Number(d.record?.lifeLevel);
    const span = Math.max(LIFE_MIN_MS, LIFE_FULL_MS * (Number.isFinite(level) ? level : 50) / 100);
    const born = Date.parse(d.createdAt);
    if (!born) return false;
    return 1 - (now - born) / span - (d.cup.drained ?? 0) <= 0;
}
const stopsOf = (d) => [...d.cup.waterStops].sort((a, b) => a.offset - b.offset);

/* ───────────────────────── 오른쪽: 담인 기록 (동그라미) ───────────────────────── */
const census = document.getElementById("browse-census");

function waterGradient(stops) {
    if (stops.length === 1) return stops[0].color;
    return `linear-gradient(180deg, ${stops.map((s) => `${s.color} ${s.offset}%`).join(", ")})`;
}

function layoutCensus() {
    const box = census.getBoundingClientRect();
    const n = damins.length;
    if (!n || !box.width || !box.height) return;

    // 칸 안에 모두 들어가는 가장 큰 동그라미 크기를 고릅니다. (너무 크지 않게 최대 34px)
    let size = 34;
    for (; size > 6; size -= 1) {
        const gap = Math.max(4, size * .45);
        const perRow = Math.floor((box.width + gap) / (size + gap));
        const rows = Math.ceil(n / Math.max(1, perRow));
        if (perRow > 0 && rows * (size + gap) - gap <= box.height) break;
    }
    census.style.setProperty("--dot", `${size}px`);
    census.style.setProperty("--dot-gap", `${Math.max(4, size * .45)}px`);
}

function renderCensus() {
    census.replaceChildren();

    if (!damins.length) {
        const empty = document.createElement("span");
        empty.className = "browse-empty";
        empty.textContent = "아직 태어난 담인이 없어요";
        census.parentElement.append(empty);
        return;
    }

    // 태어난 차례대로 한 개씩 톡톡 나타나게
    const step = Math.min(70, 1400 / damins.length);
    damins.forEach((d, index) => {
        const dot = document.createElement("span");
        dot.className = "browse-dot";
        // 생을 마친 담인은 흑백으로
        if (isDead(d)) dot.classList.add("is-dead");
        dot.title = d.name ?? "";
        dot.style.setProperty("--water", waterGradient(stopsOf(d)));
        dot.style.setProperty("--delay", `${500 + index * step}ms`);
        census.append(dot);
    });

    layoutCensus();
}

/* ───────────────────────── 왼쪽: 잔 광장 지도 ───────────────────────── */
const map = document.getElementById("browse-map");
const ctx = map.getContext("2d");
let scale = 1;

// 광장에서처럼 각자 다른 길(안쪽~바깥쪽)을 따라 시계 방향으로 천천히 돕니다.
let walkers = [];

function makeWalkers() {
    walkers = damins.filter((d) => !isDead(d)).map((d, index) => ({
        stops: stopsOf(d),
        lane: .22 + ((index * 0.618) % 1) * .7,
        angle: Math.random() * Math.PI * 2,
        speed: .045 + Math.random() * .03,
        wobble: Math.random() * 10
    }));
}

function sizeMap() {
    scale = Math.min(window.devicePixelRatio || 1, 2);
    const rect = map.getBoundingClientRect();
    map.width = Math.max(1, Math.round(rect.width * scale));
    map.height = Math.max(1, Math.round(rect.height * scale));
}

function drawMap(seconds) {
    const W = map.width, H = map.height, px = scale;
    ctx.clearRect(0, 0, W, H);

    // 물빛 바탕 (잔 광장 지도와 같은 결)
    const sea = ctx.createLinearGradient(0, 0, 0, H);
    sea.addColorStop(0, "rgba(214, 242, 247, .55)");
    sea.addColorStop(.55, "rgba(150, 218, 236, .45)");
    sea.addColorStop(1, "rgba(70, 178, 214, .45)");
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(W * .7, H * .15, 0, W * .7, H * .15, W * .7);
    glow.addColorStop(0, "rgba(255, 255, 255, .4)");
    glow.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // 광장을 도는 물길
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, .6)";
    ctx.lineWidth = 1.2 * px;
    ctx.setLineDash([3 * px, 6 * px]);
    ctx.lineDashOffset = -seconds * 8 * px;
    for (const k of [.42, .26]) {
        ctx.beginPath();
        ctx.ellipse(W / 2, H / 2, W * k, H * k, 0, 0, Math.PI * 2);
        ctx.stroke();
    }
    ctx.restore();

    // 담인들
    const r = Math.max(3 * px, Math.min(6 * px, W * .012));
    for (const w of walkers) {
        const a = w.angle + seconds * w.speed;
        const lane = w.lane + Math.sin(seconds * .4 + w.wobble) * .02;
        const x = W / 2 + Math.cos(a) * W * .44 * lane;
        const y = H / 2 + Math.sin(a) * H * .44 * lane;

        const grad = ctx.createLinearGradient(0, y - r, 0, y + r);
        w.stops.forEach((s) => grad.addColorStop(Math.min(1, Math.max(0, s.offset / 100)), s.color));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, .95)";
        ctx.lineWidth = 1 * px;
        ctx.stroke();
    }
}

function frame(time) {
    drawMap(motion.matches ? 0 : time / 1000);
    if (!motion.matches) requestAnimationFrame(frame);
}

sizeMap();
requestAnimationFrame(frame);

// 불러오는 대로 동그라미와 지도 속 담인들이 나타남
loadAll()
    .then((list) => { damins = list; })
    .catch(() => { damins = []; })
    .finally(() => {
        renderCensus();
        makeWalkers();
        if (motion.matches) drawMap(0);
    });

window.addEventListener("resize", () => {
    sizeMap();
    layoutCensus();
    if (motion.matches) drawMap(0);
});
motion.addEventListener("change", () => requestAnimationFrame(frame));

/* ───────────────────────── 잔 광장 · 담인 기록 공간으로 이동 (물빛 로딩) ───────────────────────── */
const page = document.querySelector(".browse-page");
let leaving = false;

document.querySelectorAll("[data-browse-link]").forEach((link) => link.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    event.preventDefault();
    if (leaving) return;
    leaving = true;

    const href = event.currentTarget.href;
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

    // 로딩 화면을 그대로 둔 채 넘어가고, 잔 광장에서 이 화면이 스르륵 사라집니다.
    try {
        const toRecords = new URL(href).pathname.endsWith("records.html");
        sessionStorage.removeItem("ondam-records-from");       // 기록 공간의 돌아가기 → 잔 둘러보기
        sessionStorage.setItem(toRecords ? "ondam-records-loading" : "ondam-plaza-loading", "1");
    } catch {
        // 연출 없이 넘어갑니다.
    }

    const quick = motion.matches;
    setTimeout(() => window.location.assign(href), quick ? 250 : 1450);
}));

// 뒤로 가기로 돌아왔을 때 로딩 화면이 남아 있지 않게
window.addEventListener("pageshow", () => {
    document.querySelectorAll(".browse-page ~ .loading-screen.route-return").forEach((node) => node.remove());
    page.inert = false;
    leaving = false;
});