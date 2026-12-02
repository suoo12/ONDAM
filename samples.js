// 잔 만들기 시작 화면에 랜덤 샘플 잔을 옆으로 넘기며 보여줍니다.
// 실제 잔 만들기 규칙을 따릅니다: 도형 4개, 기질(물 색) 1~4개, 물거품 1종류 이상, 얼음은 최대 7개.
const svgNS = "http://www.w3.org/2000/svg";
const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

const holdMs = 2000;     // 잔이 멈춰 있는 시간
const slideMs = 750;     // 옆으로 넘어가는 시간
const iceFiles = [1, 2, 3, 4, 5, 6];
const foamFiles = [1, 2, 3, 4, 5];
const maxIce = 7;
const foamLimits = [3, 7, 12];          // 물거품 양(적음/보통/많음)에 따른 최대 개수
const foamIntervals = [950, 460, 245];  // 물거품이 새로 생기는 간격(ms)
const refraction = 1.22;                // 물속 얼음은 굴절로 조금 더 크게 보입니다.

const rand = (min, max) => min + Math.random() * (max - min);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const shuffle = (list) => [...list].sort(() => Math.random() - .5);
const assetUrl = (folder, file) =>
    new URL(`./${folder}/${file}.svg`, import.meta.url).href;

const iceMarkup = new Map();
function loadIce(file) {
    if (!iceMarkup.has(file)) {
        iceMarkup.set(file, fetch(assetUrl("ice", file)).then((r) => r.text()).catch(() => null));
    }
    return iceMarkup.get(file);
}

function svg(tag, attributes = {}) {
    const node = document.createElementNS(svgNS, tag);
    for (const [name, value] of Object.entries(attributes)) {
        node.setAttribute(name, value);
    }
    return node;
}

// 물 색 그라디언트에서 특정 위치(0~100)의 색
function colorAt(stops, at, mixColor) {
    if (at <= stops[0].offset) return stops[0].color;
    for (let i = 1; i < stops.length; i += 1) {
        const a = stops[i - 1];
        const b = stops[i];
        if (at <= b.offset) return mixColor(a.color, b.color, (at - a.offset) / (b.offset - a.offset || 1));
    }
    return stops.at(-1).color;
}

export function startCupSamples(host, {
    shapes, computeCup, temperaments, mixColor, rimStopsFor, darkenKeepSaturation
}) {
    if (!host) return;

    let serial = 0;
    let current = null;
    let sliding = false;
    const live = new Set();   // 지금 화면에 있는 샘플(넘어가는 중인 것 포함)

    // 실제 잔 만들기처럼 4칸(외부/일상1/일상2/내면)을 모두 채웁니다.
    function randomSelection() {
        return [0, 1, 2, 3].map(() => Math.floor(Math.random() * shapes.length));
    }

    // 기질은 1~4개, 위치는 잔 만들기에서 색을 추가할 때처럼 고르게 나눕니다.
    function randomWater() {
        const count = pick([1, 1, 2, 2, 3, 4]);
        return shuffle(temperaments).slice(0, count).map(([, [from, to]], index) => ({
            color: mixColor(from, to, Math.random()),
            offset: count === 1 ? 0 : Math.round(4 + 92 * index / (count - 1))
        }));
    }

    function buildSample() {
        const cup = computeCup(randomSelection());
        if (!cup) return null;

        const id = `sample-${++serial}`;
        const root = svg("svg", {
            viewBox: "0 0 300 520",
            preserveAspectRatio: "xMidYMid meet",
            "aria-hidden": "true"
        });

        const water = randomWater();
        const first = water[0].color;
        const waterStops = water.length === 1
            ? [{ color: mixColor(first, "#ffffff", .36), offset: 0 }, { color: first, offset: 100 }]
            : water;

        // 수면 높이와 출렁임은 잔 만들기 화면과 같은 방식으로 계산합니다.
        const height = cup.bottom - cup.top;
        const maxAmplitude = Math.min(16, height * .12);
        const edgeSpace = Math.min(height * .24, Math.max(height * .04, maxAmplitude + 3 + 3));
        const depth = edgeSpace + rand(.35, .9) * (height - edgeSpace * 2);
        const surface = cup.bottom - depth;
        const strength = Math.random() < .25 ? 0 : rand(.2, 1);
        const amplitude = strength * Math.max(0, Math.min(maxAmplitude, edgeSpace - 5));
        const wavelength = Math.max(34, cup.width / 1.65);
        const period = 3600 - 1400 * strength;
        const wavePhase = rand(0, 1);

        const defs = svg("defs");
        const bodyGradient = svg("linearGradient", { id: `${id}-body`, x1: "0%", y1: "0%", x2: "0%", y2: "100%" });
        bodyGradient.append(
            svg("stop", { "stop-color": "#fff", "stop-opacity": ".04" }),
            svg("stop", { offset: ".6", "stop-color": "#fff", "stop-opacity": ".25" }),
            svg("stop", { offset: "1", "stop-color": "#fff", "stop-opacity": ".76" })
        );

        // 테두리는 잔 만들기 2단계와 같은 두께 그라디언트를 씁니다.
        const rimGradient = svg("linearGradient", { id: `${id}-rim` });
        rimStopsFor(waterStops).forEach(({ offset, color }) => {
            rimGradient.append(svg("stop", { offset: `${offset}%`, "stop-color": color }));
        });

        const waterGradient = svg("linearGradient", {
            id: `${id}-water`,
            gradientUnits: "userSpaceOnUse",
            x1: 0, x2: 0, y1: surface, y2: cup.bottom
        });
        waterStops.forEach(({ color, offset }) => {
            waterGradient.append(svg("stop", { offset: `${offset}%`, "stop-color": color }));
        });

        const clip = svg("clipPath", { id: `${id}-clip`, clipPathUnits: "userSpaceOnUse" });
        const clipPath = svg("path", { d: cup.silhouette });
        clip.append(clipPath);
        defs.append(bodyGradient, rimGradient, waterGradient, clip);

        const body = svg("path", { d: cup.silhouette, fill: `url(#${id}-body)` });
        const waterShape = svg("path", { fill: `url(#${id}-water)`, opacity: ".88" });

        const inner = svg("g", { "clip-path": `url(#${id}-clip)` });
        const iceLayer = svg("g");
        const foamLayer = svg("g");
        const rim = svg("path", { d: cup.rim, fill: `url(#${id}-rim)` });
        inner.append(waterShape, iceLayer, foamLayer, rim);

        const outline = svg("path", {
            d: cup.silhouette,
            fill: "none",
            stroke: "#376473",
            "stroke-width": 1,
            "vector-effect": "non-scaling-stroke"
        });

        root.append(defs, body, inner, outline);

        const slide = document.createElement("div");
        slide.className = "welcome-sample";
        slide.append(root);

        // 물결 (잔 만들기 화면의 수면 움직임과 같은 식)
        function paintSurface(time) {
            if (amplitude <= 0) {
                waterShape.setAttribute("d", `M0 ${surface} H300 V520 H0 Z`);
                return;
            }
            const phase = (time / period + wavePhase) * Math.PI * 2;
            const lift = Math.sin(phase + .65) * amplitude * .2;
            const rocking = amplitude * (.22 + .58 * Math.sin(phase));
            let d = "";
            for (let x = 0; x <= 300; x += 3) {
                const y = surface + lift + Math.sin((x - 150) / wavelength * Math.PI * 2) * rocking;
                d += `${x === 0 ? "M" : "L"}${x} ${y.toFixed(2)} `;
            }
            waterShape.setAttribute("d", `${d}V520 H0 Z`);
        }

        // 파도 골이 내려오는 높이보다 아래만 '물 안'으로 봅니다.
        const safeTop = surface + amplitude + 3;
        const left = 150 - cup.width / 2;
        const right = 150 + cup.width / 2;
        const inJar = (x, y, pad) => Array.from({ length: 16 }, (_, k) => {
            const angle = k / 16 * Math.PI * 2;
            return new DOMPoint(x + Math.cos(angle) * pad, y + Math.sin(angle) * pad);
        }).every((point) => clipPath.isPointInFill(point));

        // 얼음 흔들림 (잔 만들기 3단계와 같은 느낌)
        const feel = {
            omega: Math.PI * 2 / (4.4 - 2.2 * strength) * .55,
            bob: 1.2 + 4.5 * strength,
            sway: 1.6 + 6 * strength,
            tilt: (1.5 + 6 * strength) * Math.PI / 180
        };
        const ices = [];
        const wobble = (omega, t, phase) =>
            (Math.sin(omega * t + phase) + .5 * Math.sin(omega * 1.93 * t + phase * 2.3)) / 1.5;

        // 잔 만들기의 fitsJar와 같은 방식: 기울어진 얼음 사각형의 네 변을 따라 점을 찍어
        // 모두 잔 안쪽(벽에서 조금 떨어진 곳)에 있는지 확인합니다.
        const wallGap = 1.5;
        function iceFits(x, y, size, angle) {
            const half = size * refraction / 2;
            const c = Math.cos(angle);
            const s = Math.sin(angle);
            const corners = [[-half, -half], [half, -half], [half, half], [-half, half]]
                .map(([px, py]) => ({ x: x + px * c - py * s, y: y + px * s + py * c }));

            for (let edge = 0; edge < 4; edge += 1) {
                const a = corners[edge];
                const b = corners[(edge + 1) % 4];
                const count = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2));
                for (let i = 0; i <= count; i += 1) {
                    const px = a.x + (b.x - a.x) * i / count;
                    const py = a.y + (b.y - a.y) * i / count;
                    // 벽 쪽(가로 방향)과 위아래로 여유를 두고 확인합니다.
                    const outward = px >= 150 ? wallGap : -wallGap;
                    if (!clipPath.isPointInFill(new DOMPoint(px + outward, py))) return false;
                    if (!clipPath.isPointInFill(new DOMPoint(px, py + wallGap))) return false;
                }
            }
            return true;
        }

        // 흔들리는 범위의 양 끝(좌우·위아래·기울기)에서도 잔 안에 있는지 확인합니다.
        function iceFitsWhileMoving(x, y, size, angle) {
            const dx = feel.sway * .6;
            const dy = feel.bob;
            const da = feel.tilt;
            return [[0, 0, 0], [-dx, -dy, -da], [dx, -dy, da], [-dx, dy, da], [dx, dy, -da],
            [-dx, 0, da], [dx, 0, -da], [0, -dy, da], [0, dy, -da]]
                .every(([ox, oy, oa]) => iceFits(x + ox, y + oy, size, angle + oa));
        }

        // 얼음: 최대 7개, 종류는 최대한 겹치지 않게 섞습니다.
        function placeIce() {
            const count = Math.floor(rand(1, maxIce + 1));
            const kinds = [];
            while (kinds.length < count) kinds.push(...shuffle(iceFiles));

            for (const file of kinds.slice(0, count)) {
                for (let attempt = 0; attempt < 60; attempt += 1) {
                    const size = Math.min(rand(22, 46), depth * .55, cup.width * .42);
                    const half = size * refraction / 2 * 1.42;   // 기울어져도 들어가는 반지름
                    const x = rand(left, right);
                    const y = rand(safeTop + half + feel.bob, cup.bottom - half - feel.bob);
                    const angle = rand(-.5, .5);
                    if (y - half - feel.bob < safeTop) continue;
                    if (ices.some((o) => Math.hypot(o.x - x, o.y - y) < (o.half + half) * .78)) continue;
                    if (!iceFitsWhileMoving(x, y, size, angle)) continue;

                    const group = svg("g");
                    const image = svg("image", {
                        x: -size / 2, y: -size / 2, width: size, height: size,
                        preserveAspectRatio: "xMidYMid meet"
                    });
                    group.append(image);
                    iceLayer.append(group);

                    const ice = {
                        x, y, size, half, group,
                        angle,
                        phase: rand(0, Math.PI * 2)
                    };
                    ices.push(ice);

                    // 잔 만들기처럼 깊이에 맞는 물 색으로 얼음 색을 입힙니다.
                    const tint = darkenKeepSaturation(
                        colorAt(waterStops, (y - surface) / depth * 100, mixColor), .78
                    );
                    loadIce(file).then((markup) => {
                        const art = markup
                            ? markup.replace(/#096a8e\b/gi, tint)
                            : null;
                        image.setAttribute("href", art
                            ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(art)}`
                            : assetUrl("ice", file));
                    });
                    break;
                }
            }
        }

        function moveIce(t) {
            for (const ice of ices) {
                const x = ice.x + feel.sway * .6 * wobble(feel.omega * .83, t, ice.phase);
                const y = ice.y + feel.bob * wobble(feel.omega * 1.1, t, ice.phase * .7);
                const angle = ice.angle + feel.tilt * wobble(feel.omega, t, ice.phase * 1.7);
                ice.group.setAttribute("transform",
                    `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${(angle * 180 / Math.PI).toFixed(2)}) scale(${refraction})`);
            }
        }

        // 물거품: 1~3종류, 물 안에서만 생기고 떠오르다 사라집니다.
        const foamKinds = shuffle(foamFiles).slice(0, Math.floor(rand(1, 4)));
        const foamAmount = Math.floor(rand(0, 3));
        let foamCount = 0;
        let nextFoamAt = 0;

        function spawnFoam() {
            if (foamCount >= foamLimits[foamAmount]) return;

            const endY = cup.bottom - depth * .08;
            for (let attempt = 0; attempt < 20; attempt += 1) {
                const size = Math.min(rand(14, 30), (endY - safeTop) * .7, cup.width * .42);
                if (size < 6) return;
                const half = size * .52 + 2;
                if (safeTop + half >= endY) return;

                const x = rand(left, right);
                const y = rand(safeTop + half, endY);
                const drift = (Math.random() - .5) * 9;
                const rise = Math.min(13 + Math.random() * 24, y - half - safeTop);
                const pad = size * .52 + 1.5;
                if (rise < 0 || !inJar(x, y, pad) || !inJar(x + drift * .6, y - rise * .68, pad) ||
                    !inJar(x + drift, y - rise, pad)) continue;

                const node = svg("g", { transform: `translate(${x} ${y})` });
                const image = svg("image", {
                    href: assetUrl("foam", pick(foamKinds)),
                    x: -size / 2, y: -size / 2, width: size, height: size,
                    preserveAspectRatio: "xMidYMid meet"
                });
                node.append(image);
                foamLayer.append(node);
                foamCount += 1;

                image.style.transformOrigin = "0px 0px";
                const animation = image.animate([
                    { opacity: 0, transform: "translate(0px, 2px) scale(.55)" },
                    { opacity: .94, transform: "translate(0px, -3px) scale(.93)", offset: .22 },
                    { opacity: .82, transform: `translate(${drift * .6}px, ${-rise * .68}px) scale(1.04)`, offset: .72 },
                    { opacity: 0, transform: `translate(${drift}px, ${-rise}px) scale(.80)` }
                ], { duration: 1450 + Math.random() * 1050, easing: "ease-in-out", fill: "both" });
                animation.onfinish = () => { node.remove(); foamCount -= 1; };
                return;
            }
        }

        slide.setup = () => {
            placeIce();
            paintSurface(performance.now());
            moveIce(performance.now() / 1000);
            if (motion.matches) {
                // 움직임 줄이기 설정이면 물거품만 몇 개 고정해 보여줍니다.
                for (let n = 0; n < 3; n += 1) spawnFoam();
                foamLayer.querySelectorAll("image").forEach((image) => {
                    image.getAnimations().forEach((a) => a.cancel());
                    image.setAttribute("opacity", ".86");
                });
            }
        };

        slide.update = (time) => {
            paintSurface(time);
            moveIce(time / 1000);
            if (time >= nextFoamAt) {
                spawnFoam();
                nextFoamAt = time + foamIntervals[foamAmount] * rand(.7, 1.3);
            }
        };

        return slide;
    }

    function tick(time) {
        if (!document.hidden && host.offsetParent !== null) {
            live.forEach((slide) => slide.update(time));
        }
        requestAnimationFrame(tick);
    }

    function makeSlide() {
        const slide = buildSample();
        if (!slide) return null;

        host.append(slide);
        slide.setup();
        if (!motion.matches) live.add(slide);
        return slide;
    }

    function removeSlide(slide) {
        live.delete(slide);
        slide.remove();
    }

    async function advance() {
        if (sliding || document.hidden || host.offsetParent === null) return;

        const next = makeSlide();
        if (!next) return;

        if (motion.matches || !current) {
            if (current) removeSlide(current);
            current = next;
            return;
        }

        sliding = true;
        const options = { duration: slideMs, easing: "cubic-bezier(.45, 0, .25, 1)", fill: "both" };
        const leaving = current;

        leaving.animate(
            [{ transform: "translateX(0)" }, { transform: "translateX(-100%)" }], options
        );
        const entering = next.animate(
            [{ transform: "translateX(100%)" }, { transform: "translateX(0)" }], options
        );

        try {
            await entering.finished;
        } catch {
            // 도중에 취소돼도 아래 정리 과정은 그대로 진행합니다.
        }

        removeSlide(leaving);
        entering.cancel();
        current = next;
        sliding = false;
    }

    current = makeSlide();
    if (!motion.matches) requestAnimationFrame(tick);
    window.setInterval(advance, holdMs + slideMs);
}
