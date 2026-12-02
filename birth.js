const byId = (id) => document.getElementById(id);
const svgNS = "http://www.w3.org/2000/svg";
const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

const page = document.querySelector(".make-page");
const editor = byId("make-editor");
const panel = editor.querySelector(".make-panel");
const preview = editor.querySelector(".cup-preview");
const cup = preview.querySelector("svg");
const back = page.querySelector(".make-back");

const form = byId("birth-name-form");
const nameInput = byId("birth-name");
const confirm = byId("birth-confirm");
const create = byId("birth-create");
const save = byId("birth-save");
const loader = byId("birth-loader");
const loadingMessage = byId("birth-loading-message");
const loadingName = byId("birth-loading-name");
const loadingTail = byId("birth-loading-tail");

const previewProperties = [
    "--birth-cup-left",
    "--birth-cup-top",
    "--birth-cup-width",
    "--birth-cup-height"
];

let confirmedName = "";
let creating = false;
let orbitFrame = null;

function svg(tag, attributes = {}) {
    const node = document.createElementNS(svgNS, tag);

    for (const [name, value] of Object.entries(attributes)) {
        node.setAttribute(name, value);
    }

    return node;
}

export function setBirthPreviewPinned(pinned) {
    if (!pinned) {
        preview.classList.remove("is-birth-pinned");
        previewProperties.forEach((name) => preview.style.removeProperty(name));
        return;
    }

    if (preview.classList.contains("is-birth-pinned")) return;

    const cupRect = cup.getBoundingClientRect();
    const previewRect = preview.getBoundingClientRect();
    if (!cupRect.width || !cupRect.height) return;

    const values = [
        cupRect.left - previewRect.left - preview.clientLeft,
        cupRect.top - previewRect.top - preview.clientTop,
        cupRect.width,
        cupRect.height
    ];

    previewProperties.forEach((name, index) => {
        preview.style.setProperty(name, `${values[index]}px`);
    });

    preview.classList.add("is-birth-pinned");
}

function warn(message, focus) {
    editor.dispatchEvent(new CustomEvent("birth-warning", {
        detail: { message, focus }
    }));
}

function clearWarning() {
    editor.dispatchEvent(new Event("birth-warning-clear"));
}

function reflectConfirmation() {
    const confirmed = Boolean(confirmedName) &&
        confirmedName === nameInput.value.trim();

    confirm.classList.toggle("is-confirmed", confirmed);
    confirm.textContent = confirmed ? "완료 ✓" : "완료";
    confirm.disabled = confirmed;
}

nameInput.addEventListener("input", () => {
    if (nameInput.value.trim() !== confirmedName) confirmedName = "";
    nameInput.removeAttribute("aria-invalid");
    reflectConfirmation();
    clearWarning();
});

form.addEventListener("submit", (event) => {
    event.preventDefault();

    const name = nameInput.value.trim();

    if (!name) {
        nameInput.setAttribute("aria-invalid", "true");
        warn("담인의 이름(별명)을 입력해주세요.", nameInput);
        return;
    }

    confirmedName = name;
    nameInput.value = name;
    nameInput.removeAttribute("aria-invalid");
    reflectConfirmation();
    clearWarning();
});

function requireConfirmedName() {
    if (confirmedName && confirmedName === nameInput.value.trim()) return true;

    warn(
        "이름 옆의 완료 버튼을 눌러주세요.",
        nameInput.value.trim() ? confirm : nameInput
    );
    return false;
}

save.addEventListener("click", () => {
    if (!requireConfirmedName()) return;

    editor.dispatchEvent(new CustomEvent("ondam-image-save-request", {
        bubbles: true,
        detail: { name: confirmedName }
    }));
});

function objectParticle(name) {
    const code = [...name].at(-1)?.codePointAt(0) ?? 0;
    const hangul = code >= 0xac00 && code <= 0xd7a3;
    return hangul && (code - 0xac00) % 28 !== 0 ? "을" : "를";
}

function wait(ms) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
}

const orbit = svg("svg", {
    class: "birth-orbit",
    viewBox: cup.getAttribute("viewBox") || "0 0 300 520",
    preserveAspectRatio: cup.getAttribute("preserveAspectRatio") || "xMidYMid meet",
    "aria-hidden": "true"
});

const rearOrbit = orbit.cloneNode(false);
rearOrbit.classList.add("birth-orbit-rear");
rearOrbit.style.display = "none";

const rearRingLayer = svg("g");
const ringLayer = svg("g");
const particleLayer = svg("g");

rearOrbit.append(rearRingLayer);
orbit.append(ringLayer, particleLayer);
orbit.style.display = "none";
preview.append(orbit, rearOrbit);

const rings = Array.from({ length: 40 }, (_, index) => {
    const node = svg("circle", {
        fill: "none",
        stroke: "#f5ffff",
        "stroke-width": .85,
        "vector-effect": "non-scaling-stroke"
    });

    return {
        node,
        phase: (index + Math.random() * .7) / 40,
        speed: .13 + Math.random() * .05,
        offset: (Math.random() - .5) * .65,
        radius: [2, 3.4, 2.5, 5.2, 2.2, 3.8][index % 6]
    };
});

function cupBox() {
    const outline = byId("cup-outline");

    try {
        const box = outline.getBBox();
        if (box.width > 0 && box.height > 0) return box;
    } catch {
        // 윤곽을 계산할 수 없으면 기본 범위를 사용합니다.
    }

    return { x: 87, y: 36, width: 126, height: 448 };
}

function startOrbit() {
    const box = cupBox();
    const center = box.x + box.width / 2;
    const spread = Math.min(117, box.width * .53 + 16);
    const started = performance.now();

    orbit.style.display = "";
    rearOrbit.style.display = "";
    ringLayer.style.opacity = "1";
    rearRingLayer.style.opacity = "1";

    function draw(time) {
        const seconds = (time - started) / 1000;

        for (const { node, phase, radius, speed, offset } of rings) {
            const rise = motion.matches ? phase : (phase + seconds * speed) % 1;
            const angle = rise * Math.PI * 4.5 + seconds * .42 + offset;
            const depth = (1 + Math.cos(angle)) / 2;
            const layer = depth >= .5 ? ringLayer : rearRingLayer;

            if (node.parentNode !== layer) layer.append(node);

            const fade = Math.min(1, rise / .15, (1 - rise) / .18);
            const x = center + Math.sin(angle) * spread;
            const y = box.y + box.height + 12 - rise * (box.height + 28);

            node.setAttribute("cx", x.toFixed(2));
            node.setAttribute("cy", y.toFixed(2));
            node.setAttribute("r", (radius * (.65 + depth * .42)).toFixed(2));
            node.setAttribute("opacity", (fade * (.08 + .65 * depth)).toFixed(3));
        }

        if (!motion.matches) orbitFrame = requestAnimationFrame(draw);
    }

    draw(started);
}

function stopOrbit() {
    if (orbitFrame !== null) cancelAnimationFrame(orbitFrame);
    orbitFrame = null;
    ringLayer.style.opacity = "0";
    rearRingLayer.style.opacity = "0";
}

function prepareDissolve(box) {
    const defs = svg("defs");
    const gradient = svg("linearGradient", {
        id: "ondam-birth-fade",
        gradientUnits: "userSpaceOnUse",
        x1: 0,
        x2: 0,
        y1: box.y + box.height,
        y2: box.y + box.height + 48
    });

    gradient.append(
        svg("stop", { offset: "0%", "stop-color": "white" }),
        svg("stop", { offset: "36%", "stop-color": "#ddd" }),
        svg("stop", { offset: "100%", "stop-color": "black" })
    );

    const mask = svg("mask", {
        id: "ondam-birth-mask",
        maskUnits: "userSpaceOnUse",
        maskContentUnits: "userSpaceOnUse",
        "mask-type": "luminance",
        x: -4,
        y: -4,
        width: 308,
        height: 528
    });

    mask.append(svg("rect", {
        x: -4,
        y: -4,
        width: 308,
        height: 528,
        fill: "url(#ondam-birth-fade)"
    }));

    defs.append(gradient, mask);

    const artwork = svg("g", { mask: "url(#ondam-birth-mask)" });
    const paint = [...cup.children].filter((node) =>
        !["defs", "title", "desc", "style"].includes(node.localName)
    );

    cup.prepend(defs);
    artwork.append(...paint);
    cup.append(artwork);

    return { gradient, artwork };
}

function makeDissolveParticles(box) {
    const outline = byId("cup-outline");
    const particles = [];
    const rows = 85;
    const columns = 24;

    for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < columns; column += 1) {
            const x = box.x + (column + Math.random()) / columns * box.width;
            const y = box.y + (row + Math.random()) / rows * box.height;

            if (!outline?.isPointInFill?.(new DOMPoint(x, y))) continue;

            const dot = svg("circle", {
                r: (.19 + Math.random() ** 2 * .62).toFixed(2),
                fill: column % 3 === 0 ? "#c5f0fb" : "#fff",
                opacity: 0
            });

            particleLayer.append(dot);
            particles.push({
                dot,
                x,
                y,
                drift: (Math.random() - .5) * 28,
                lift: 8 + Math.random() * 23
            });
        }
    }

    return particles;
}

function dissolveCup() {
    if (motion.matches) {
        cup.style.opacity = "0";
        orbit.style.display = "none";
        rearOrbit.style.display = "none";
        return Promise.resolve();
    }

    const box = cupBox();
    const { gradient, artwork } = prepareDissolve(box);
    const particles = makeDissolveParticles(box);
    const duration = 1850;
    const started = performance.now();
    const feather = 68;

    return new Promise((resolve) => {
        function draw(time) {
            const progress = Math.min(1, (time - started) / duration);
            const eased = progress * progress * (3 - 2 * progress);
            const front = box.y + box.height + 8 -
                eased * (box.height + feather + 16);

            gradient.setAttribute("y1", front.toFixed(2));
            gradient.setAttribute("y2", (front + feather).toFixed(2));

            for (const { dot, x, y, drift, lift } of particles) {
                const age = (y - front) / 92;

                if (age <= 0 || age >= 1) {
                    if (dot.getAttribute("opacity") !== "0") {
                        dot.setAttribute("opacity", 0);
                    }
                    continue;
                }

                dot.setAttribute("cx", (x + drift * age).toFixed(2));
                dot.setAttribute("cy", (y - lift * age).toFixed(2));
                dot.setAttribute("opacity", (Math.sin(age * Math.PI) * .42).toFixed(3));
            }

            if (progress < 1) {
                requestAnimationFrame(draw);
                return;
            }

            artwork.setAttribute("visibility", "hidden");
            particleLayer.replaceChildren();
            orbit.style.display = "none";
            rearOrbit.style.display = "none";
            resolve();
        }

        requestAnimationFrame(draw);
    });
}

create.addEventListener("click", async () => {
    if (creating || !requireConfirmedName()) return;

    creating = true;
    clearWarning();

    // 담인 생성 버튼을 누른 순간의 잔 위치와 크기를 고정합니다.
    setBirthPreviewPinned(true);

    const name = confirmedName;
    const quiet = motion.matches;

    loadingName.textContent = name;
    loadingTail.textContent = `${objectParticle(name)} 온담 세계에 생성하고 있습니다……`;

    loader.hidden = false;
    panel.inert = true;

    void loader.offsetWidth;
    page.classList.add("is-birth-loading");
    loadingMessage.focus({ preventScroll: true });

    await wait(quiet ? 0 : 480);
    startOrbit();

    await wait(quiet ? 800 : 2200);
    loadingName.textContent = "";
    const done = document.createElement("span");
    done.className = "birth-done-glow";
    done.textContent = "생성완료!";
    loadingTail.replaceChildren(done, " 온담 광장으로 이동합니다……");

    await wait(quiet ? 650 : 900);
    stopOrbit();
    page.classList.add("is-birth-dissolving");
    await dissolveCup();

    // 파란 물이 화면을 덮은 채로 잔 광장으로 넘어가고,
    // 잔 광장에서 이 물이 위로 걷히며 광장이 드러납니다.
    back.inert = true;
    page.classList.add("is-birth-handoff");
    await wait(quiet ? 0 : 380);

    editor.dispatchEvent(new CustomEvent("ondam-creation-finished", {
        bubbles: true,
        detail: { name }
    }));
});

reflectConfirmation();