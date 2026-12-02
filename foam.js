const types = [
    {
        name: "고민",
        file: 2,
        text: "걱정되는 일이나 쉽게 결정하기 어려운 일에 대한 생각"
    },
    {
        name: "딴생각",
        file: 3,
        text: "지금 하고 있는 일과 상관없이 문득 떠오르는 생각"
    },
    {
        name: "회상",
        file: 4,
        text: "지나간 일이나 추억을 다시 떠올리는 생각"
    },
    {
        name: "상상",
        file: 5,
        text: "현실에 없는 것이나 아직 일어나지 않은 일에 대한 생각"
    },
    {
        name: "번뜩임",
        file: 1,
        text: "순간적으로 떠오르는 새로운 아이디어나 깨달음"
    }
];

const amountNames = ["적음", "보통", "많음"];
const maxParticles = [3, 7, 12];
const spawnInterval = [950, 460, 245];

const svgNS = "http://www.w3.org/2000/svg";
const byId = (id) => document.getElementById(id);
const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

const controls = byId("foam-controls");
const options = byId("foam-options");
const amount = byId("foam-amount");
const guideGrid = byId("foam-guide-grid");
const layer = byId("cup-foam");
const outline = byId("cup-clip-outline");

const selected = new Set();
const particles = new Map();

let running = false;
let bounds = null;
let timer = null;

function assetUrl(file) {
    return new URL(`./foam/${file}.svg`, import.meta.url).href;
}

options.innerHTML = types.map(({ name, file }, index) => `
  <button type="button" class="foam-option"
    data-foam="${index}" aria-pressed="false">
    <span class="foam-dot" aria-hidden="true"></span>
    <span class="foam-option-name">${name}</span>
    <span class="foam-tile" aria-hidden="true">
      <img src="${assetUrl(file)}" alt="" />
      <img src="${assetUrl(file)}" alt="" />
      <img src="${assetUrl(file)}" alt="" />
    </span>
  </button>
`).join("");

guideGrid.innerHTML = types.map(({ name, file, text }) => `
  <div class="foam-guide-item">
    <div class="foam-guide-icon">
      <img src="${assetUrl(file)}" alt="" />
    </div>
    <h3>${name}</h3>
    <p>${text}</p>
  </div>
`).join("");

function removeParticle(node) {
    const particle = particles.get(node);
    if (!particle) return;

    particles.delete(node);
    particle.animation?.cancel();
    node.remove();
}

function clearParticles() {
    for (const node of particles.keys()) removeParticle(node);
}

// 거품이 생겨서 떠오르다 사라질 때까지 전부 물 안(파도가 가장 낮아지는 수면보다 아래)에 있도록 자리를 고릅니다.
function giveParticleSpace() {
    if (!bounds) return null;

    const { top, bottom, surface, width } = bounds;
    const height = bottom - top;
    const waterDepth = bottom - surface;
    if (height <= 0 || width <= 0 || waterDepth <= 0) return null;

    // 파도 골이 내려오는 만큼 + 여유를 두고, 그보다 아래에서만 거품이 보이게 합니다.
    const safeTop = surface + (bounds.wave ?? 0) + 3;
    const endY = bottom - waterDepth * .08;
    const left = 150 - width / 2;
    const right = 150 + width / 2;
    // 거품 둘레를 따라 16곳을 확인해서, 비스듬한 벽에서도 삐져나가지 않게 합니다.
    const inJar = (x, y, padding) => Array.from({ length: 16 }, (_, k) => {
        const angle = k / 16 * Math.PI * 2;
        return new DOMPoint(x + Math.cos(angle) * padding, y + Math.sin(angle) * padding);
    }).every((point) => outline.isPointInFill(point));

    for (let attempt = 0; attempt < 28; attempt += 1) {
        const size = Math.min(16 + Math.random() * 28, (endY - safeTop) * .7, width * .48);
        if (size < 6) return null;

        // 커졌을 때(1.04배)의 반지름 + 시작할 때 살짝 내려가는 거리
        const half = size * .52 + 2;
        const startY = safeTop + half;
        if (startY >= endY) continue;

        const x = attempt > 20 ? 150 : left + Math.random() * (right - left);
        const y = startY + Math.random() * (endY - startY);
        const drift = (Math.random() - .5) * 9;
        const rise = Math.min(13 + Math.random() * 24, y - half - safeTop);
        if (rise < 0) continue;

        // 거품이 가장 커질 때(1.04배)의 반지름 + 벽과의 여유까지 잔 안에 들어와야 합니다.
        const padding = size * .52 + 1.5;
        const inside = inJar(x, y, padding) &&
            inJar(x + drift * .6, y - rise * .68, padding) &&
            inJar(x + drift, y - rise, padding);

        if (inside) return { x, y, size, drift, rise };
    }

    return null;
}

function spawnParticle(fixedType) {
    const limit = maxParticles[Number(amount.value)];

    if (!running || !selected.size || particles.size >= limit) return;

    const space = giveParticleSpace();
    if (!space) return;

    const choices = [...selected];
    const index = fixedType ?? choices[Math.floor(Math.random() * choices.length)];
    const { x, y, size, drift, rise } = space;
    const node = document.createElementNS(svgNS, "g");
    const image = document.createElementNS(svgNS, "image");

    node.setAttribute("transform", `translate(${x} ${y})`);
    image.setAttribute("href", assetUrl(types[index].file));
    image.setAttribute("x", String(-size / 2));
    image.setAttribute("y", String(-size / 2));
    image.setAttribute("width", String(size));
    image.setAttribute("height", String(size));
    image.setAttribute("preserveAspectRatio", "xMidYMid meet");

    node.append(image);
    layer.append(node);

    if (motion.matches) {
        image.setAttribute("opacity", ".86");
        particles.set(node, { type: index, animation: null });
        return;
    }

    image.style.transformOrigin = "0px 0px";

    const animation = image.animate([
        { opacity: 0, transform: "translate(0px, 2px) scale(.55)" },
        { opacity: .94, transform: "translate(0px, -3px) scale(.93)", offset: .22 },
        {
            opacity: .82,
            transform: `translate(${drift * .6}px, ${-rise * .68}px) scale(1.04)`,
            offset: .72
        },
        { opacity: 0, transform: `translate(${drift}px, ${-rise}px) scale(.80)` }
    ], {
        duration: 1450 + Math.random() * 1050,
        easing: "ease-in-out",
        fill: "both"
    });

    particles.set(node, { type: index, animation });
    animation.onfinish = () => removeParticle(node);
}

function restartParticles() {
    window.clearInterval(timer);
    timer = null;

    if (!running || document.hidden || !selected.size || !bounds) {
        clearParticles();
        return;
    }

    if (motion.matches) {
        clearParticles();

        const choices = [...selected];
        const count = maxParticles[Number(amount.value)];

        for (let i = 0; i < count; i += 1) {
            spawnParticle(choices[i % choices.length]);
        }

        return;
    }

    const index = Number(amount.value);
    const limit = maxParticles[index];

    while (particles.size > limit) {
        removeParticle(particles.keys().next().value);
    }

    if (!particles.size) spawnParticle();
    timer = window.setInterval(spawnParticle, spawnInterval[index]);
}

options.addEventListener("click", (event) => {
    const button = event.target.closest("[data-foam]");
    if (!button) return;

    const index = Number(button.dataset.foam);

    if (selected.has(index)) {
        selected.delete(index);

        for (const [node, particle] of particles) {
            if (particle.type === index) removeParticle(node);
        }
    } else {
        selected.add(index);
        if (!motion.matches) spawnParticle(index);
    }

    button.setAttribute("aria-pressed", String(selected.has(index)));
    const tile = button.querySelector(".foam-tile");
    if (tile) startTilePreview(tile);
    restartParticles();

    controls.dispatchEvent(new CustomEvent("foam-selection-change"));
});

amount.addEventListener("input", () => {
    amount.setAttribute("aria-valuetext", amountNames[Number(amount.value)]);
    restartParticles();
});

motion.addEventListener("change", () => {
    clearParticles();
    restartParticles();
});

document.addEventListener("visibilitychange", restartParticles);

// 최종 기록지용: 선택한 물거품(생각) 이름
export function getFoamSummary() {
    return [...selected].map((index) => types[index].name);
}

// 잔 광장으로 보낼 물거품 정보 (고른 모양 파일 번호와 생각의 양)
export function getFoamSnapshot() {
    return {
        files: [...selected].map((index) => types[index].file),
        amount: Number(amount.value)
    };
}

export function hasSelectedFoam() {
    return selected.size > 0;
}

export function setFoamStep(open) {
    running = open;
    restartParticles();
}

export function setFoamWater(nextBounds) {
    bounds = nextBounds;
    clearParticles();
    restartParticles();
} const tilePreviews = [...document.querySelectorAll(".foam-tile")];
const visibleTiles = new Set();
const previewFlights = new Map();

function randomBetween(min, max) {
    return min + Math.random() * (max - min);
}

function stopTilePreview(tile) {
    for (const image of tile.querySelectorAll("img")) {
        const flight = previewFlights.get(image);

        if (flight) {
            window.clearTimeout(flight.timer);
            flight.animation?.cancel();
            previewFlights.delete(image);
        }

        // 애니메이션에서 정한 위치와 크기를 지워 고정 배치로 돌아갑니다.
        image.style.removeProperty("left");
        image.style.removeProperty("width");
    }
}

function startTilePreview(tile) {
    stopTilePreview(tile);

    const button = tile.closest(".foam-option");

    if (
        button?.getAttribute("aria-pressed") !== "true" ||
        !visibleTiles.has(tile) ||
        document.hidden ||
        motion.matches
    ) return;

    tile.querySelectorAll("img").forEach((image, index) => {
        const delay = index * randomBetween(650, 950) + randomBetween(0, 450);
        queueTileBubble(tile, image, delay);
    });
}

function queueTileBubble(tile, image, delay) {
    const flight = { timer: null, animation: null };
    previewFlights.set(image, flight);

    flight.timer = window.setTimeout(() => {
        if (!visibleTiles.has(tile) || document.hidden || motion.matches) return;

        const height = tile.clientHeight;
        if (!height) {
            previewFlights.delete(image);
            return;
        }

        image.style.left = `${randomBetween(20, 80)}%`;
        image.style.width = `${randomBetween(16, 35)}%`;

        const rise = height * randomBetween(.82, 1.13);
        const drift = randomBetween(-10, 10);

        flight.animation = image.animate([
            { opacity: 0, transform: "translate(-50%, -10%) scale(1)" },
            {
                offset: .20,
                opacity: .94,
                transform: `translate(calc(-50% + ${drift * .2}px), ${-rise * .2}px) scale(.90)`
            },
            {
                offset: .72,
                opacity: .75,
                transform: `translate(calc(-50% + ${drift * .72}px), ${-rise * .72}px) scale(.63)`
            },
            {
                opacity: 0,
                transform: `translate(calc(-50% + ${drift}px), ${-rise}px) scale(.38)`
            }
        ], {
            duration: randomBetween(2400, 3600),
            easing: "linear"
        });

        flight.animation.onfinish = () => {
            previewFlights.delete(image);
            queueTileBubble(tile, image, randomBetween(80, 450));
        };
    }, delay);
}



const tileObserver = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
        if (isIntersecting) {
            visibleTiles.add(target);
            startTilePreview(target);
        } else {
            visibleTiles.delete(target);
            stopTilePreview(target);
        }
    }
});

tilePreviews.forEach((tile) => tileObserver.observe(tile));

function refreshTilePreviews() {
    for (const tile of visibleTiles) {
        stopTilePreview(tile);

        if (motion.matches) {
            for (const image of tile.querySelectorAll("img")) {
                image.style.removeProperty("left");
                image.style.removeProperty("width");
            }
        } else if (!document.hidden) {
            startTilePreview(tile);
        }
    }
}

motion.addEventListener("change", refreshTilePreviews);
document.addEventListener("visibilitychange", refreshTilePreviews);