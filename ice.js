const categories = [
    {
        name: "관계",
        asset: "1",
        text: "친구, 가족, 사랑 등 어떠한 관계들과 관련하여 일어난 일",
        guide: "친구, 가족, 사랑 등 어떠한 관계들과 관련하여 일어난 일은 관계 얼음으로 나타난다."
    },
    {
        name: "성취",
        asset: "2",
        text: "사소한 것부터 큰 일까지 무언가를 성취해본 일",
        guide: "사소한 것부터 큰 일까지 무언가를 성취해본 일들은 성취얼음으로 나타난다."
    },
    {
        name: "변화",
        asset: "3",
        text: "내적, 외적, 행동, 마음가짐 등등 변화하게 된 일",
        guide: "내적, 외적, 행동, 마음가짐 등등 변화하게 된 일들은 변화얼음으로 나타난다."
    },
    {
        name: "경제",
        asset: "4",
        text: "경제적인 일과 관련하여 일어난 일",
        guide: "경제적인 일과 관련하여 일어난 일들은 경제 얼음으로 나타난다."
    },
    {
        name: "건강",
        asset: "5",
        text: "건강과 관련하여 일어난 일",
        guide: "건강과 관련하여 일어난 일들은 건강얼음으로 나타난다."
    },
    {
        name: "발견",
        asset: "6",
        text: "사소한 것이라도 무언가를 발견한 경험",
        guide: "사소한 것이라도 무언가를 발견한 경험은 발견 얼음으로 나타난다."
    }
];

const byId = (id) => document.getElementById(id);
const svgNS = "http://www.w3.org/2000/svg";
const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

const controls = byId("ice-controls");
const guide = byId("ice-guide");
const layer = byId("cup-ice");
const outline = byId("cup-clip-outline");
const liquidPath = byId("cup-water");
const waterFill = byId("water-fill");

const categoryName = byId("ice-category-name");
const description = byId("ice-category-description");
const preview = byId("ice-category-image");
const sizeInput = byId("ice-size");
const speedInput = byId("ice-speed");
const addButton = byId("ice-add");
const previousButton = byId("ice-previous");
const nextButton = byId("ice-next");
const list = byId("ice-list");
const dots = byId("ice-dots");

const refractionScale = 1.22;
const minimumSize = 8;
const wallGap = 1;
const iceGap = .6;

const drafts = categories.map(() => ({ size: 50, speed: 50 }));
const serials = categories.map(() => 0);
const pieces = [];
const assetCache = new Map();
const widthCache = new Map();

let categoryIndex = 0;
let selectedId = null;
let nextId = 0;
let stepVersion = 0;
let active = false;
let bounds = null;
let frame = null;
let lastWaterPath = "";
let surfacePoints = [];
let lastTime = null;

const crowdRoom = .92;    // 얼음끼리 8%까지는 겹쳐도 되어 빽빽한 곳에서도 움직일 틈이 생김
const placeGaps = [7, 4, iceGap];   // 자리를 잡을 때 얼음 사이에 남겨 둘 여유(움직일 틈). 공간이 모자라면 점점 줄임
let placeGap = iceGap;
const motionGap = .4;    // 움직일 때도 잔 벽에서 이만큼은 떨어져 있게 합니다(잔 밖으로 삐져나와 잘려 보이지 않도록)

function svg(tag, attributes = {}) {
    const element = document.createElementNS(svgNS, tag);

    for (const [key, value] of Object.entries(attributes)) {
        element.setAttribute(key, value);
    }

    return element;
}

function showWarning(message) {
    controls.dispatchEvent(new CustomEvent("ice-warning", { detail: message }));
}

function assetUrl(category) {
    return new URL(`./ice/${category.asset}.svg`, import.meta.url).href;
}

function getAsset(category) {
    if (!assetCache.has(category.asset)) {
        const request = fetch(assetUrl(category))
            .then((response) => {
                if (!response.ok) throw new Error(`SVG ${category.asset}: ${response.status}`);
                return response.text();
            })
            .catch((error) => {
                assetCache.delete(category.asset);
                throw error;
            });

        assetCache.set(category.asset, request);
    }

    return assetCache.get(category.asset);
}

/* 물결의 실제 경로를 굴절과 얼음 위치에 함께 사용합니다. */
const defs = svg("defs");

const wetClip = svg("clipPath", {
    id: "ondam-ice-wet",
    clipPathUnits: "userSpaceOnUse"
});

const dryMask = svg("mask", {
    id: "ondam-ice-dry",
    maskUnits: "userSpaceOnUse",
    maskContentUnits: "userSpaceOnUse",
    x: 0,
    y: 0,
    width: 300,
    height: 520,
    "mask-type": "luminance"
});

const wetShape = svg("path");
const dryCutout = svg("path", { fill: "#000" });

wetClip.append(wetShape);
dryMask.append(
    svg("rect", { x: 0, y: 0, width: 300, height: 520, fill: "#fff" }),
    dryCutout
);
defs.append(wetClip, dryMask);
layer.ownerSVGElement.prepend(defs);

function syncSurface() {
    const path = liquidPath.getAttribute("d") ?? "";
    if (path === lastWaterPath) return;

    lastWaterPath = path;
    wetShape.setAttribute("d", path);
    dryCutout.setAttribute("d", path);

    // 물 경로에서 수면만 읽습니다. V 뒤에는 잔 바닥을 닫는 경로가 옵니다.
    const edge = path.split(/V/i, 1)[0];
    const tokens = edge.match(/[MLH]|[-+]?(?:\d*\.?\d+)(?:e[-+]?\d+)?/gi) ?? [];
    const points = [];
    let y = bounds.surface;

    for (let i = 0; i < tokens.length;) {
        const command = tokens[i++].toUpperCase();

        if (command === "M" || command === "L") {
            const x = Number(tokens[i++]);
            y = Number(tokens[i++]);

            if (Number.isFinite(x) && Number.isFinite(y)) points.push({ x, y });
        } else if (command === "H") {
            const x = Number(tokens[i++]);

            if (Number.isFinite(x)) points.push({ x, y });
        } else {
            break;
        }
    }

    surfacePoints = points;
}

function surfaceAt(x) {
    if (!surfacePoints.length) return bounds.surface;

    const first = surfacePoints[0];
    const last = surfacePoints.at(-1);

    if (x <= first.x) return first.y;
    if (x >= last.x) return last.y;

    let low = 0;
    let high = surfacePoints.length - 1;

    while (high - low > 1) {
        const middle = (low + high) >> 1;

        if (surfacePoints[middle].x < x) low = middle;
        else high = middle;
    }

    const a = surfacePoints[low];
    const b = surfacePoints[high];
    const t = (x - a.x) / Math.max(.001, b.x - a.x);

    return a.y + (b.y - a.y) * t;
}

function makeGraphic(id) {
    const group = svg("g", { visibility: "hidden" });
    const artId = `ondam-ice-art-${id}`;
    const art = svg("image", {
        id: artId,
        x: -50,
        y: -50,
        width: 100,
        height: 100,
        preserveAspectRatio: "xMidYMid meet"
    });

    const dry = svg("g", { mask: "url(#ondam-ice-dry)" });
    const wet = svg("g", { "clip-path": "url(#ondam-ice-wet)" });
    const dryPose = svg("g");
    const wetPose = svg("g");

    const ring = svg("rect", {
        x: -50,
        y: -50,
        width: 100,
        height: 100,
        rx: 7,
        fill: "none",
        stroke: "#fff164",
        "stroke-width": 1.5,
        "vector-effect": "non-scaling-stroke",
        opacity: 0
    });

    defs.append(art);
    dryPose.append(svg("use", { href: `#${artId}` }));
    wetPose.append(svg("use", { href: `#${artId}` }));
    dry.append(dryPose);
    wet.append(wetPose);
    group.append(wet, dry, ring);
    layer.append(group);

    return { group, art, dryPose, wetPose, ring };
}

function updatePreview() {
    const scale = .42 + Number(sizeInput.value) / 100 * .72;
    preview.style.setProperty("--ice-preview-scale", String(scale));
}

function updateSelection() {
    list.querySelectorAll("[data-select-ice]").forEach((button) => {
        const selected = Number(button.dataset.selectIce) === selectedId;
        button.setAttribute("aria-pressed", String(selected));
        button.closest("li").classList.toggle("is-selected", selected);
    });

    for (const piece of pieces) {
        piece.graphic.ring.setAttribute("opacity", piece.id === selectedId ? 1 : 0);
    }
}

function renderList() {
    list.replaceChildren(...pieces
        .filter((piece) => piece.category === categoryIndex)
        .map((piece) => {
            const row = document.createElement("li");
            const select = document.createElement("button");
            const remove = document.createElement("button");

            row.className = "ice-list-row";
            select.type = "button";
            select.dataset.selectIce = piece.id;
            select.textContent = `${categories[piece.category].name}얼음 ${piece.serial}`;

            remove.type = "button";
            remove.dataset.removeIce = piece.id;
            remove.setAttribute("aria-label", `${select.textContent} 삭제`);
            remove.textContent = "×";

            row.append(select, remove);
            return row;
        }));

    updateSelection();
}

function renderCard() {
    const category = categories[categoryIndex];
    const draft = drafts[categoryIndex];

    categoryName.textContent = category.name;
    description.textContent = `( ${category.text} )`;
    preview.src = assetUrl(category);
    preview.alt = `${category.name} 얼음 패턴`;
    sizeInput.value = draft.size;
    speedInput.value = draft.speed;
    updatePreview();

    dots.querySelectorAll("button").forEach((button, index) => {
        button.setAttribute("aria-pressed", String(index === categoryIndex));
    });

    previousButton.disabled = categoryIndex === 0;
    nextButton.disabled = categoryIndex === categories.length - 1;

    renderList();
}

function chooseCategory(index) {
    categoryIndex = Math.max(0, Math.min(categories.length - 1, index));
    selectedId = null;
    renderCard();
}

dots.replaceChildren(...categories.map((category, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.category = index;
    button.setAttribute("aria-label", `${category.name} 얼음`);
    return button;
}));

guide.querySelector(".ice-guide-grid").innerHTML = categories.map((category) => `
  <div class="ice-guide-item">
    <img src="${assetUrl(category)}" alt="" width="88" height="88" />
    <div>
      <h3>${category.name} 얼음</h3>
      <p>${category.guide}</p>
    </div>
  </div>
`).join("");

previousButton.addEventListener("click", () => chooseCategory(categoryIndex - 1));
nextButton.addEventListener("click", () => chooseCategory(categoryIndex + 1));

dots.addEventListener("click", (event) => {
    const button = event.target.closest("[data-category]");
    if (button) chooseCategory(Number(button.dataset.category));
});

document.addEventListener("pointerdown", (event) => {
    if (selectedId === null ||
        list.contains(event.target) ||
        event.target.closest(".ice-sliders")) return;

    selectedId = null;
    updateSelection();
});

/* 잔 외벽과 회전한 얼음의 실제 변을 기준으로 공간을 확인합니다. */
function halfWidthAt(y) {
    const row = Math.floor(y);
    if (widthCache.has(row)) return widthCache.get(row);

    function measure(at) {
        let low = 0;
        let high = bounds.width / 2;

        for (let i = 0; i < 10; i += 1) {
            const middle = (low + high) / 2;

            if (outline.isPointInFill(new DOMPoint(150 + middle, at))) {
                low = middle;
            } else {
                high = middle;
            }
        }

        return low;
    }

    const width = Math.min(measure(row), measure(row + 1));
    widthCache.set(row, width);
    return width;
}

function iceCorners(pose) {
    const half = pose.size * refractionScale / 2;
    const c = Math.cos(pose.angle);
    const s = Math.sin(pose.angle);

    return [[-half, -half], [half, -half], [half, half], [-half, half]]
        .map(([x, y]) => ({
            x: pose.x + x * c - y * s,
            y: pose.y + x * s + y * c
        }));
}

function fitsJar(pose, gap = wallGap) {
    const corners = iceCorners(pose);

    for (let edge = 0; edge < corners.length; edge += 1) {
        const a = corners[edge];
        const b = corners[(edge + 1) % corners.length];
        const count = Math.max(1, Math.ceil(Math.abs(b.y - a.y) / 2));

        for (let i = 0; i <= count; i += 1) {
            const t = i / count;
            const x = a.x + (b.x - a.x) * t;
            const y = a.y + (b.y - a.y) * t;

            if (y <= bounds.top + gap || y >= bounds.bottom - gap) return false;
            if (Math.abs(x - 150) + gap > halfWidthAt(y)) return false;
        }
    }

    return true;
}

function squaresOverlap(a, b, gapValue = iceGap) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const aSize = a.size * refractionScale;
    const bSize = b.size * refractionScale;
    const outerDistance = (aSize + bSize) * Math.SQRT1_2 + gapValue;

    if (dx * dx + dy * dy > outerDistance ** 2) return false;

    return [a.angle, a.angle + Math.PI / 2, b.angle, b.angle + Math.PI / 2]
        .every((axis) => {
            const distance = Math.abs(dx * Math.cos(axis) + dy * Math.sin(axis));
            const aRadius = aSize / 2 *
                (Math.abs(Math.cos(a.angle - axis)) + Math.abs(Math.sin(a.angle - axis)));
            const bRadius = bSize / 2 *
                (Math.abs(Math.cos(b.angle - axis)) + Math.abs(Math.sin(b.angle - axis)));

            return distance < aRadius + bRadius + gapValue;
        });
}

function noCollision(pose, occupied) {
    return !occupied.some((other) => squaresOverlap(pose, other, placeGap));
}

function preferredPose(piece, size) {
    const speed = piece.speed / 100;
    const half = size * refractionScale / 2 *
        (Math.abs(Math.cos(piece.angle)) + Math.abs(Math.sin(piece.angle)));

    const firstY = Math.max(
        bounds.lowestSurface + Math.max(1.4, size * .10),
        bounds.top + half + wallGap + 1
    );
    const lastY = bounds.bottom - half - wallGap - 1;

    return {
        x: piece.anchor?.x ?? 150 + piece.lane * bounds.width * .12,
        // 녹는 속도가 느릴수록(무거울수록) 아래로, 빠를수록(가벼울수록) 수면 쪽으로 고르게 나뉩니다.
        y: firstY + Math.max(0, lastY - firstY) * (1 - speed) ** 1.15 * .92,
        size,
        angle: piece.angle
    };
}

function findSpace(target, occupied) {
    const firstY = bounds.lowestSurface + 1;
    let best = null;
    let bestCost = Infinity;

    function consider(x, y) {
        if (y < firstY) return;

        const cost = (x - target.x) ** 2 + (y - target.y) ** 2 * 1.25;
        if (cost >= bestCost) return;

        const pose = { ...target, x, y };
        if (!noCollision(pose, occupied) || !fitsJar(pose)) return;

        best = pose;
        bestCost = cost;
    }

    consider(target.x, target.y);
    if (best) return best;
    consider(150, target.y);

    const left = 150 - bounds.width / 2;
    const right = 150 + bounds.width / 2;

    for (let y = firstY; y < bounds.bottom; y += 3) {
        consider(150, y);

        for (let x = left; x <= right; x += 3) {
            consider(x, y);
        }
    }

    if (!best) return null;

    const coarse = best;
    for (let dy = -3; dy <= 3; dy += .75) {
        for (let dx = -3; dx <= 3; dx += .75) {
            consider(coarse.x + dx, coarse.y + dy);
        }
    }

    return best;
}

function findPiecePose(piece, occupied) {
    const requested = 15 + piece.size * .39;
    const sizes = [
        requested,
        requested * .87,
        requested * .75,
        requested * .63,
        requested * .51,
        requested * .4,
        minimumSize
    ];

    try {
        for (const size of sizes) {
            if (size < minimumSize) continue;

            const target = preferredPose(piece, size);

            placeGap = iceGap;
            if (!findSpace(target, [])) continue;
            if (!occupied.length) return findSpace(target, []);

            // 크기를 줄이기 전에 먼저 얼음 사이 여유를 줄여 봅니다.
            for (const gap of placeGaps) {
                placeGap = gap;
                const pose = findSpace(target, occupied);
                if (pose) return pose;
            }
        }
    } finally {
        placeGap = iceGap;
    }

    return null;
}

function occupiedByOthers(id) {
    return pieces.filter((piece) => piece.id !== id && piece.anchor)
        .map((piece) => piece.anchor);
}

/* 물색이 여러 개면 가까운 물색을 중심으로 나머지 색을 가장자리에 섞습니다. */
function readWaterStops() {
    return [...waterFill.querySelectorAll("stop")].map((stop) => {
        const offset = stop.getAttribute("offset") ?? "0";
        return {
            offset: parseFloat(offset) / (offset.endsWith("%") ? 100 : 1),
            color: stop.getAttribute("stop-color")
        };
    }).filter(({ color }) => /^#[\da-f]{6}$/i.test(color ?? ""));
}

function rgb(hex) {
    return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
}

function blend(a, b, amount) {
    return a.map((channel, i) => channel + (b[i] - channel) * amount);
}

function colorAtDepth(depth) {
    const stops = bounds.stops;
    if (!stops.length) return rgb("#48aacc");

    const index = stops.findIndex((stop) => stop.offset >= depth);
    if (index === 0) return rgb(stops[0].color);
    if (index < 0) return rgb(stops.at(-1).color);

    const first = stops[index - 1];
    const last = stops[index];
    const fraction = (depth - first.offset) / Math.max(.001, last.offset - first.offset);

    return blend(rgb(first.color), rgb(last.color), fraction);
}

function darker([r, g, b]) {
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    const lightness = (max + min) / 2;
    const saturation = delta ? delta / (1 - Math.abs(2 * lightness - 1)) : 0;

    let hue = 0;

    if (delta) {
        if (max === r) hue = (g - b) / delta * 60;
        else if (max === g) hue = ((b - r) / delta + 2) * 60;
        else hue = ((r - g) / delta + 4) * 60;
    }

    return `hsl(${(hue + 360) % 360}, ${saturation * 100}%, ${Math.max(0, lightness * 100 - 14)}%)`;
}

// 얼음 색: 놓인 깊이의 물색을 조금 어둡게 (여러 색 물이면 위아래 색도 살짝 섞음)
function iceColors(piece) {
    const depth = Math.max(0, Math.min(1,
        (piece.anchor.y - bounds.surface) / Math.max(1, bounds.bottom - bounds.surface)
    ));

    const local = colorAtDepth(depth);
    const primary = darker(local);

    if (!(bounds.multicolor && bounds.stops.length > 1)) return { primary };

    return {
        primary,
        first: darker(blend(local, rgb(bounds.stops[0].color), .35)),
        last: darker(blend(local, rgb(bounds.stops.at(-1).color), .35))
    };
}

function paintColor(piece) {
    const { primary, first, last } = iceColors(piece);
    let markup = piece.markup.replace(/#096a8e\b/gi, primary);

    if (first && last) {

        const tint = `
      <defs>
        <linearGradient id="ondam-ice-tint" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${first}"/>
          <stop offset="28%" stop-color="${primary}"/>
          <stop offset="72%" stop-color="${primary}"/>
          <stop offset="100%" stop-color="${last}"/>
        </linearGradient>
      </defs>
    `;

        markup = piece.markup
            .replace(/#096a8e\b/gi, "url(#ondam-ice-tint)")
            .replace("</svg>", `${tint}</svg>`);
    }

    piece.graphic.art.setAttribute(
        "href",
        `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`
    );
}

function floatDepth(size) {
    return Math.max(1.4, size * .10);
}

// 수면 가까이에 자리 잡은 얼음은 물 위에 뜬 얼음으로 다룹니다.
function isFloating(anchor) {
    const expectedY = bounds.lowestSurface + floatDepth(anchor.size);
    return anchor.y - expectedY <= Math.max(6, anchor.size * .4);
}

function assignAnchor(piece, pose) {
    piece.anchor = pose;

    if (!pose) {
        piece.graphic.group.setAttribute("visibility", "hidden");
        return;
    }

    piece.floating = isFloating(pose);
    piece.base = null;
    piece.stuck = 0;
    piece.pose ??= { ...pose };
    paintColor(piece);
}

function placeExistingPieces() {
    const occupied = [];
    let missing = false;

    for (const piece of pieces) {
        const pose = findPiecePose(piece, occupied);
        assignAnchor(piece, pose);

        if (pose) occupied.push(pose);
        else missing = true;
    }

    if (missing && active) {
        showWarning("물 높이나 잔 모양이 바뀌어 일부 얼음이 들어갈 공간이 없어요.");
    }
}

/* 얼음 움직임: 물속에서 천천히 가라앉거나 뜨고, 물결에 따라 계속 흔들립니다. */
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

function mixPose(a, b, amount) {
    return {
        x: a.x + (b.x - a.x) * amount,
        y: a.y + (b.y - a.y) * amount,
        angle: a.angle + (b.angle - a.angle) * amount,
        size: b.size
    };
}

function spring(position, velocity, target, omega, zeta, dt) {
    const acceleration = omega * omega * (target - position) - 2 * zeta * omega * velocity;
    return clamp(velocity + acceleration * dt, -420, 420);
}

function visualHalfHeight(pose) {
    return pose.size / 2 * (Math.abs(Math.cos(pose.angle)) + Math.abs(Math.sin(pose.angle)));
}

// 2단계의 출렁임 정도(0~1)에 따라 물속 얼음이 흔들리는 크기와 빠르기가 달라집니다.
function waveFeel() {
    const s = bounds.strength;

    return {
        // 얼음은 물결보다 한 박자 느리고 작게 움직여 차분하게 보이도록 합니다.
        omega: Math.PI * 2 / (4.4 - 2.2 * s) * .55,
        bob: 1.2 + 4.5 * s,
        sway: 1.6 + 6 * s,
        tilt: (1.5 + 6 * s) * Math.PI / 180
    };
}

// 두 개의 느린 흔들림을 섞어 같은 동작이 반복되는 느낌을 줄입니다.
function wobble(omega, t, phase) {
    return (Math.sin(omega * t + phase) + .5 * Math.sin(omega * 1.93 * t + phase * 2.3)) / 1.5;
}

function restPose(piece, t, feel) {
    const anchor = piece.anchor;
    const base = piece.base ?? anchor;
    const pose = piece.pose;
    const phase = piece.phase;
    const waterDepth = Math.max(1, bounds.bottom - bounds.surface);
    const depthRatio = clamp((base.y - bounds.surface) / waterDepth, 0, 1);

    const swayAmp = feel.sway * (piece.floating ? .3 : 1);
    const wx = wobble(feel.omega * .83, t, phase);
    let x = base.x + swayAmp * wx;

    if (!piece.floating && piece.range) {
        // 좁은 곳에서는 갈 수 있는 범위 안에서만 흔들려서, 벽에 걸려 멈추지 않고 항상 움직입니다.
        const lo = Math.max(base.x - swayAmp, piece.range.x0);
        const hi = Math.min(base.x + swayAmp, piece.range.x1);
        if (hi - lo < swayAmp * 2 && hi > lo) x = (lo + hi) / 2 + (hi - lo) / 2 * wx;
    }
    let angle = anchor.angle + feel.tilt * wobble(feel.omega, t, phase * 1.7);
    let y;

    if (piece.floating) {
        // 떠 있는 얼음은 물결 높이와 기울기를 그대로 따라갑니다.
        const surface = surfaceAt(pose.x);
        const slope = (surfaceAt(pose.x + 8) - surfaceAt(pose.x - 8)) / 16;

        y = surface + floatDepth(anchor.size) + feel.bob * .5 * wobble(feel.omega * 1.1, t, phase);
        angle += clamp(Math.atan(slope) * .45, -.25, .25);
    } else {
        const surface = surfaceAt(base.x);
        const waveRise = Math.max(0, bounds.lowestSurface - surface);
        const sizeBoost = Math.min(.12, Math.max(0, anchor.size - 20) * .004);
        const response = .72 - depthRatio * .30 + sizeBoost;

        const bobAmp = feel.bob * (1 - depthRatio * .5);
        const wy = wobble(feel.omega * 1.1, t, phase * .7);
        const center = base.y - waveRise * response;
        y = center + bobAmp * wy;

        if (piece.range) {
            const lo = Math.max(center - bobAmp, piece.range.y0);
            const hi = Math.min(center + bobAmp, piece.range.y1);
            if (hi - lo < bobAmp * 2 && hi > lo) y = (lo + hi) / 2 + (hi - lo) / 2 * wy;
            else if (hi <= lo) y = clamp(y, piece.range.y0, piece.range.y1);
        }
    }

    return { x, y, angle };
}

function massOf(piece) {
    return (piece.next.size / 30) ** 2 + .3;
}

// 겹친 얼음은 서로 밀어내고, 부딪히는 속도에 따라 부드럽게 튕겨 냅니다.
function separate(live) {
    for (let round = 0; round < 2; round += 1) {
        for (let i = 0; i < live.length; i += 1) {
            for (let j = i + 1; j < live.length; j += 1) {
                const a = live[i];
                const b = live[j];
                const reach = (a.next.size + b.next.size) * refractionScale / 2 * crowdRoom;
                let dx = b.next.x - a.next.x;
                let dy = b.next.y - a.next.y;

                if (Math.abs(dx) > reach || Math.abs(dy) > reach) continue;

                let distance = Math.hypot(dx, dy);
                if (distance >= reach) continue;

                if (distance < .001) {
                    dx = a.id < b.id ? 1 : -1;
                    dy = 0;
                    distance = 1;
                }

                const nx = dx / distance;
                const ny = dy / distance;
                const overlap = reach - distance;
                const ma = massOf(a);
                const mb = massOf(b);
                const wa = mb / (ma + mb);
                const wb = ma / (ma + mb);

                a.next.x -= nx * overlap * wa;
                a.next.y -= ny * overlap * wa;
                b.next.x += nx * overlap * wb;
                b.next.y += ny * overlap * wb;

                const approach = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;

                if (approach < 0) {
                    const impulse = -1.15 * approach / (1 / ma + 1 / mb);

                    a.vx -= impulse * nx / ma;
                    a.vy -= impulse * ny / ma;
                    b.vx += impulse * nx / mb;
                    b.vy += impulse * ny / mb;
                }
            }
        }
    }
}

// 떠 있는 얼음은 파도가 아무리 커도 물에 반드시 걸쳐 있게 합니다.
function keepOnSurface(piece, pose) {
    const surface = surfaceAt(pose.x);

    if (!piece.floating) {
        if (pose.y < surface + 1) {
            pose.y = surface + 1;
            if (piece.vy < 0) piece.vy *= .3;
        }

        return;
    }

    const half = visualHalfHeight(pose);
    const margin = Math.min(half * .4, 3.5);
    const clamped = clamp(pose.y, surface - half + margin, surface + half - margin);

    if (clamped !== pose.y) {
        pose.y = clamped;
        piece.vy *= .3;
    }
}

// 좁은 곳에서도 얼음이 움직이도록 벽과는 조금 겹쳐도 되게 하고,
// 한 방향이 막히면 나머지 방향으로는 미끄러지듯 움직이게 합니다.
function settle(piece) {
    const from = piece.pose;
    let to = piece.next;
    const gap = piece.jam ? 0 : motionGap;

    // 수면에 걸치게 하는 보정을 먼저 하고, 그 결과가 벽을 뚫으면 아래에서 벽을 우선합니다.
    keepOnSurface(piece, to);

    if (!fitsJar(to, gap)) {
        if (fitsJar(from, gap)) {
            const slideY = { ...to, x: from.x };
            const slideX = { ...to, y: from.y };
            const turnOnly = { ...from, angle: to.angle };

            if (fitsJar(slideY, gap)) {
                to = slideY;
                piece.vx *= .3;
            } else if (fitsJar(slideX, gap)) {
                to = slideX;
                piece.vy *= .3;
            } else {
                let low = 0;
                let high = 1;

                for (let i = 0; i < 7; i += 1) {
                    const middle = (low + high) / 2;

                    if (fitsJar(mixPose(from, to, middle), gap)) low = middle;
                    else high = middle;
                }

                to = low > 0 ? mixPose(from, to, low)
                    : fitsJar(turnOnly, gap) ? turnOnly : { ...from, size: to.size };
                piece.vx *= .35;
                piece.vy *= .35;
            }
        } else {
            // 벽에 걸쳐 끼었다면 가장 가까운 빈자리로 살짝 빼내고, 안 되면 제자리로 천천히 되돌립니다.
            let freed = null;
            for (let r = 1.5; r <= 14 && !freed; r += 1.5) {
                for (let k = 0; k < 12; k += 1) {
                    const a = k / 12 * Math.PI * 2;
                    const test = { ...from, x: from.x + Math.cos(a) * r, y: from.y + Math.sin(a) * r };
                    if (fitsJar(test, gap)) { freed = test; break; }
                }
            }
            to = freed ? { ...freed, angle: to.angle, size: to.size } : mixPose(from, piece.anchor, .3);
            if (!freed) piece.vx = piece.vy = piece.va = 0;
            if (freed && piece.floating) keepOnSurface(piece, to);
        }
    }

    piece.pose = to;
}

// 지금 자리에서 상하좌우로 얼마나 움직일 수 있는지 재서 절대 좌표 범위로 저장합니다.
function probeRange(piece) {
    const p = piece.pose;
    const gap = piece.jam ? 0 : motionGap;
    const limit = 16;
    const reach = (dx, dy) => {
        let ok = 0;
        for (let d = 2; d <= limit; d += 2) {
            if (fitsJar({ ...p, x: p.x + dx * d, y: p.y + dy * d }, gap)) ok = d;
            else break;
        }
        return ok;
    };
    piece.range = {
        x0: p.x - reach(-1, 0), x1: p.x + reach(1, 0),
        y0: p.y - reach(0, -1), y1: p.y + reach(0, 1)
    };

    // 사방이 꽉 막힌 얼음은 벽 여유를 거의 없애서라도 계속 움직이게 합니다.
    const room = piece.range.x1 - piece.range.x0 + piece.range.y1 - piece.range.y0;
    piece.jam = room < 3 && !piece.jam ? true : (room > 8 ? false : piece.jam);
    if (piece.jam && room < 3) { piece.jam = true; }
}

function stepPieces(live, time, dt) {
    const t = time / 1000;
    const feel = waveFeel();

    for (const piece of live) {
        if (piece.settling > 0) { piece.range = null; continue; }
        piece.probeIn = (piece.probeIn ?? piece.id * .07) - dt;
        if (piece.probeIn <= 0) { probeRange(piece); piece.probeIn = .35; }
    }

    for (const piece of live) {
        const anchor = piece.anchor;
        const pose = piece.pose;
        const size = pose.size + (anchor.size - pose.size) * Math.min(1, dt * 7);
        const heavy = clamp(1.1 - size / 150, .65, 1.05);
        const rest = restPose(piece, t, feel);
        piece.rest = rest;

        piece.vx = spring(pose.x, piece.vx, rest.x, 2.6 * heavy, 1, dt);
        piece.va = spring(pose.angle, piece.va, rest.angle, 3.4 * heavy, .9, dt);

        if (piece.settling > 0) {
            // 처음 나타난 얼음: 가벼우면 천천히 떠오르고 무거우면 천천히 가라앉습니다(물의 저항 때문에 넘치지 않음).
            piece.settling -= dt;
            const rising = rest.y < pose.y;
            piece.vy = spring(pose.y, piece.vy, rest.y, rising ? 1.8 : 1.5, 1.05, dt);
        } else if (piece.floating) {
            piece.vy = spring(pose.y, piece.vy, rest.y, 5 * heavy, .85, dt);
        } else {
            piece.vy = spring(pose.y, piece.vy, rest.y, 3 * heavy, .9, dt);
        }

        piece.next = {
            x: pose.x + piece.vx * dt,
            y: pose.y + piece.vy * dt,
            angle: pose.angle + piece.va * dt,
            size
        };
    }

    separate(live);

    for (const piece of live) {
        settle(piece);
        reseatIfStuck(piece, dt);
    }
}

// 다른 얼음이나 좁은 벽에 막혀 오래 멈춰 있으면 그 자리를 새 기준점으로 삼아 계속 흔들리게 합니다.
function reseatIfStuck(piece, dt) {
    if (piece.settling > 0) return;

    const { pose, anchor } = piece;

    // 막혀서 옮겨 둔 기준점은 천천히 원래 자리로 되돌려, 시간이 지나도 위치가 한쪽으로 밀려가지 않게 합니다.
    if (piece.base && !piece.floating) {
        const pull = Math.min(1, dt * .4);
        piece.base = {
            ...piece.base,
            x: piece.base.x + (anchor.x - piece.base.x) * pull,
            y: piece.base.y + (anchor.y - piece.base.y) * pull
        };
        if (Math.hypot(anchor.x - piece.base.x, anchor.y - piece.base.y) < .5) piece.base = null;
    }

    // 기준점이 아니라 지금 가야 할 자리(흔들림 포함)와 비교해야, 천천히 흔들리는 것을 '막힘'으로 오해하지 않습니다.
    const target = piece.rest ?? piece.base ?? anchor;
    const away = Math.hypot(pose.x - target.x, pose.y - target.y);

    // 속도가 아니라 실제로 움직인 거리로 판단합니다. (밀고 있어도 제자리면 막힌 것)
    const last = piece.lastPos ?? pose;
    const moved = Math.hypot(pose.x - last.x, pose.y - last.y);
    piece.lastPos = { x: pose.x, y: pose.y };

    const blocked = away > Math.max(4, pose.size * .25) && moved < .03 * dt * 60;

    if (blocked) piece.stuck += dt;
    else piece.stuck = Math.max(0, piece.stuck - dt * 2);

    // 좁은 목에 끼어 수면에 닿을 수 없는 큰 얼음은 물속 얼음처럼 그 자리에서 흔들리게 합니다.
    if (piece.floating) {
        const sf = surfaceAt(pose.x);
        const half = visualHalfHeight(pose);
        const touching = pose.y - half < sf && pose.y + half > sf;
        piece.offSurface = touching ? 0 : (piece.offSurface ?? 0) + dt;
        if (piece.offSurface > .6 || (moved < .05 * dt * 60 && piece.stuck > .5)) {
            piece.floating = false;
            piece.offSurface = 0;
            piece.base = { x: pose.x, y: pose.y, angle: anchor.angle };
            piece.stuck = 0;
        }
    }

    if (piece.stuck > .8) {
        piece.base = { x: pose.x, y: pose.y, angle: anchor.angle };
        piece.stuck = 0;
    }
}

// 물속 중간쯤에서 작게 나타나 자기 자리로 떠오르거나 가라앉습니다.
function startRise(piece) {
    const anchor = piece.anchor;

    piece.vx = 0;
    piece.vy = 0;
    piece.va = 0;
    piece.stuck = 0;

    if (motion.matches) {
        piece.pose = { ...anchor };
        piece.settling = 0;
        return;
    }

    syncSurface();

    const middleY = (Math.max(bounds.lowestSurface, bounds.surface) + bounds.bottom) / 2;
    const lowestY = bounds.lowestSurface + anchor.size * .6;
    let spawn = { ...anchor };

    // 가운데 높이에서 자기 자리 쪽으로 오면서 처음으로 잔 안에 들어가는 높이를 고릅니다.
    for (let i = 0; i <= 12; i += 1) {
        const y = Math.max(lowestY, middleY) + (anchor.y - Math.max(lowestY, middleY)) * i / 12;
        const pose = { ...anchor, y };

        if (fitsJar(pose)) {
            spawn = pose;
            break;
        }
    }

    piece.pose = { ...spawn, size: anchor.size * .22, angle: anchor.angle + (Math.random() - .5) * .5 };
    piece.va = (Math.random() - .5) * 1.6;
    piece.settling = 4.5;
}

function drawPiece(piece, pose, time) {
    const age = Math.max(0, time - piece.born);
    const fade = motion.matches ? 1 : Math.min(1, age / 260);
    const scale = pose.size / 100;
    const degrees = pose.angle * 180 / Math.PI;

    // 물속은 항상 굴절로 더 크게 보이고, 물 밖은 원래 크기로 보입니다.
    const wetScale = scale * refractionScale;
    const transform = `translate(${pose.x} ${pose.y}) rotate(${degrees})`;

    piece.graphic.group.removeAttribute("visibility");
    piece.graphic.group.setAttribute("opacity", fade);
    piece.graphic.dryPose.setAttribute("transform", `${transform} scale(${scale})`);
    piece.graphic.wetPose.setAttribute("transform", `${transform} scale(${wetScale})`);
    // 노란 테두리는 보이는 얼음 크기에 맞춥니다. (물에 잠긴 만큼 굴절 배율을 적용)
    const below = clamp((pose.y - surfaceAt(pose.x)) / Math.max(1, pose.size * refractionScale) + .5, 0, 1);
    const ringScale = scale * (1 + (refractionScale - 1) * below);
    piece.graphic.ring.setAttribute("transform", `${transform} scale(${ringScale})`);
}

function stopLoop() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
}

function startLoop() {
    if (frame !== null || !active || !bounds || !pieces.length) return;
    lastTime = null;
    frame = requestAnimationFrame(tick);
}

function tick(time) {
    frame = null;
    if (!active || !bounds || !pieces.length) return;

    syncSurface();

    const live = pieces.filter((piece) => piece.anchor);
    const dt = lastTime === null
        ? 1 / 60
        : Math.min(.033, Math.max(.001, (time - lastTime) / 1000));

    lastTime = time;

    if (motion.matches) {
        for (const piece of live) {
            piece.settling = 0;
            piece.pose = { ...piece.anchor };
            if (piece.floating) keepOnSurface(piece, piece.pose);
            drawPiece(piece, piece.pose, time);
        }

        return;
    }

    stepPieces(live, time, dt);
    live.forEach((piece) => drawPiece(piece, piece.pose, time));

    if (live.length) frame = requestAnimationFrame(tick);
}

function updateSelectedPiece(property, value) {
    const piece = pieces.find((item) => item.id === selectedId);
    if (!piece || !bounds) return;

    const candidate = { ...piece, [property]: value };
    const pose = findPiecePose(candidate, occupiedByOthers(piece.id));

    if (!pose) {
        drafts[categoryIndex][property] = piece[property];
        sizeInput.value = drafts[categoryIndex].size;
        speedInput.value = drafts[categoryIndex].speed;
        updatePreview();
        showWarning("지금 크기의 얼음이 들어갈 빈 공간이 없어요.");
        return;
    }

    piece[property] = value;
    assignAnchor(piece, pose);
    // 새 자리까지 천천히 떠오르거나 가라앉게 합니다. (이동 중에 '막혔다'고 판단해 멈추지 않도록)
    piece.settling = Math.max(piece.settling ?? 0, 3);
    piece.stuck = 0;
    startLoop();
}

sizeInput.addEventListener("input", () => {
    const size = Number(sizeInput.value);
    drafts[categoryIndex].size = size;
    updatePreview();
    updateSelectedPiece("size", size);
});

speedInput.addEventListener("input", () => {
    const speed = Number(speedInput.value);
    drafts[categoryIndex].speed = speed;
    updateSelectedPiece("speed", speed);
});

list.addEventListener("click", (event) => {
    const remove = event.target.closest("[data-remove-ice]");

    if (remove) {
        const id = Number(remove.dataset.removeIce);
        const index = pieces.findIndex((piece) => piece.id === id);
        if (index < 0) return;

        const [piece] = pieces.splice(index, 1);
        piece.graphic.group.remove();
        piece.graphic.art.remove();

        if (selectedId === id) selectedId = null;
        if (bounds && pieces.some((item) => !item.anchor)) placeExistingPieces();

        renderList();
        startLoop();
        addButton.focus({ preventScroll: true });
        return;
    }

    const select = event.target.closest("[data-select-ice]");
    if (!select) return;

    const piece = pieces.find((item) => item.id === Number(select.dataset.selectIce));
    if (!piece) return;

    selectedId = piece.id;
    drafts[categoryIndex] = { size: piece.size, speed: piece.speed };
    sizeInput.value = piece.size;
    speedInput.value = piece.speed;
    updatePreview();
    updateSelection();
});

addButton.addEventListener("click", async () => {
    if (!active || !bounds || addButton.disabled) return;

    const index = categoryIndex;
    const version = stepVersion;
    const draft = { ...drafts[index] };
    addButton.disabled = true;

    try {
        const markup = await getAsset(categories[index]);
        if (!active || version !== stepVersion) return;

        const id = nextId + 1;
        const piece = {
            id,
            category: index,
            ...draft,
            markup,
            angle: (((id * 11) % 25) - 12) * Math.PI / 180,
            lane: ((id * 17) % 9 - 4) / 4,
            phase: (id * 2.399) % (Math.PI * 2),
            born: performance.now()
        };

        const occupied = occupiedByOthers(null);
        const pose = findPiecePose(piece, occupied);

        if (!pose) {
            const smallerFits = piece.size > 0 &&
                Boolean(findPiecePose({ ...piece, size: 0 }, occupied));

            showWarning(smallerFits
                ? "이 크기의 얼음은 들어갈 자리가 없어요. 더 작은 얼음은 추가할 수 있어요."
                : "잔에 빈 공간이 없어 얼음을 추가할 수 없어요."
            );
            return;
        }

        nextId = id;
        piece.serial = ++serials[index];
        piece.graphic = makeGraphic(id);
        assignAnchor(piece, pose);
        startRise(piece);
        pieces.push(piece);

        if (categoryIndex === index) selectedId = id;

        renderList();
        startLoop();
    } catch (error) {
        console.error("얼음 생성 오류", error);
        showWarning("얼음을 불러오지 못했어요. ice 폴더의 SVG 파일을 확인해주세요.");
    } finally {
        addButton.disabled = false;
    }
});

motion.addEventListener("change", () => {
    stopLoop();
    startLoop();
});

// 최종 기록지용: 종류별 얼음 개수
export function getIceSummary() {
    return categories
        .map((category, index) => ({
            name: category.name,
            count: pieces.filter((piece) => piece.category === index).length
        }))
        .filter(({ count }) => count > 0);
}

// 잔 광장으로 보낼 얼음 정보 (자리 잡은 위치, 크기, 기울기, 색)
export function getIceSnapshot() {
    if (!bounds) return [];

    return pieces.filter((piece) => piece.anchor).map((piece) => {
        const { x, y, size, angle } = piece.anchor;
        const round = (value) => Math.round(value * 10) / 10;

        return {
            asset: categories[piece.category].asset,
            x: round(x),
            y: round(y),
            size: round(size),
            angle: Math.round(angle * 1000) / 1000,
            speed: piece.speed,          // 녹는 속도 (0 느림 ~ 100 빠름) → 잔 광장에서 녹는 시간
            floating: isFloating(piece.anchor),
            float: round(floatDepth(size)),
            ...iceColors(piece)
        };
    });
}

export function setIceStep(open) {
    if (active !== open) stepVersion += 1;

    active = open;
    controls.hidden = !open;
    layer.style.display = open ? "" : "none";

    if (open) {
        startLoop();
    } else {
        stopLoop();
    }
}

export function setIceWater({ top, bottom, surface, width }) {
    stopLoop();
    widthCache.clear();

    const height = bottom - top;
    const amplitudeLimit = Math.min(16, height * .12);
    const edgeSpace = Math.min(
        height * .24,
        Math.max(height * .04, amplitudeLimit + 6)
    );

    const waveStrength = Number(byId("water-wave")?.value ?? 0) / 100;
    const waveRoom = waveStrength *
        Math.max(0, Math.min(amplitudeLimit, edgeSpace - 5));

    bounds = {
        top,
        bottom,
        surface,
        width,
        lowestSurface: surface + waveRoom,
        strength: waveStrength,
        stops: readWaterStops(),
        multicolor: document.querySelectorAll(".water-swatch").length > 1
    };

    placeExistingPieces();
    startLoop();
}

renderCard();