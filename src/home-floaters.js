/* ───────── 메인 화면: 샘플 잔들이 양옆에서 위 → 아래로 가라앉음 ─────────
   잔 만들기 시작 화면의 샘플 잔과 같은 규칙으로 만든 랜덤 잔들이
   위쪽 물결 아래에서 스르륵 나타나 천천히 흔들리며 화면 아래로 계속 가라앉습니다.
   가운데 로고·문구·버튼 자리는 비워 두고 양옆 공간으로만 흐릅니다. */
import { shapes, temperaments, mixColor, computeCup, darkenKeepSaturation, rimStopsFor } from "../cup-geometry.js";
import { createSampleCup } from "../samples.js";

const deps = { shapes, computeCup, temperaments, mixColor, rimStopsFor, darkenKeepSaturation };
const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
const rand = (min, max) => min + Math.random() * (max - min);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const CUP_RATIO = 520 / 300;      // 잔 그림의 세로/가로 비율
const SINK = [45, 72];            // 가라앉는 속도 (px/s)

export function startHomeFloaters(home) {
    if (!home || home.querySelector(".home-floaters")) return;

    const layer = document.createElement("div");
    layer.className = "home-floaters";
    layer.setAttribute("aria-hidden", "true");
    home.prepend(layer);   // 위쪽 물결(하늘)보다 아래에 깔림

    const floaters = [];
    let width = 0;
    let height = 0;
    let lanes = [];        // 잔이 떠오르는 양옆 구역 [{ left, right }]
    let nextSide = Math.random() < .5 ? 0 : 1;
    let last = performance.now();
    let spawnTimer = 0;

    function measure() {
        width = layer.clientWidth;
        height = layer.clientHeight;
        const parts = [".brand-logo", ".tagline", ".home-nav"]
            .map((s) => home.querySelector(s)?.getBoundingClientRect())
            .filter((r) => r && r.width);
        // 가운데 묶음 중 가장 넓은 버튼 줄 기준으로 양옆을 나눔
        // 잔이 버튼 줄 양끝에 살짝 걸칠 만큼까지 안쪽으로 들어올 수 있음
        const overlap = 34;
        const midLeft = parts.length ? Math.min(...parts.map((r) => r.left)) + overlap : width * .35;
        const midRight = parts.length ? Math.max(...parts.map((r) => r.right)) - overlap : width * .65;
        const edge = 16;
        lanes = [
            { left: edge, right: Math.max(edge + 60, midLeft) },
            { left: Math.min(width - edge - 60, midRight), right: width - edge }
        ];
    }

    const wanted = () => (width < 560 ? 3 : width < 1100 ? 6 : 9);
    const surfaceY = () => height * .1;     // 물결 높이 (여기서부터 나타나기 시작)
    const clearAt = () => height * .38;     // 여기까지 내려오면 또렷해짐

    function spawn(y) {
        const node = createSampleCup(deps, "home-floater-cup");
        if (!node) return;

        const side = nextSide;
        const lane = lanes[side];
        nextSide = 1 - nextSide;
        const depth = Math.random();                         // 0 = 멀리, 1 = 가까이
        const base = Math.min(width, height * 1.3);
        const h = Math.max(80, base * rand(.125, .18) * (.75 + depth * .45));
        const w = h / CUP_RATIO;
        const room = Math.max(0, lane.right - lane.left - w);

        // 같은 쪽에서 방금 떠오른 잔과 너무 겹치지 않는 자리
        // 가장자리에만 붙지 않게, 버튼 쪽(안쪽)으로 조금 더 자주 오도록 치우침
        const inward = () => {
            const t = 1 - Math.pow(Math.random(), 1.7);   // 0 = 바깥, 1 = 안쪽 (안쪽이 더 잦음)
            return lane.left + room * (side === 0 ? t : 1 - t);
        };
        let x = inward();
        for (let i = 0; i < 8; i += 1) {
            const tryX = inward();
            const clash = floaters.some((f) => f.y < height * .4 && Math.abs(f.x - tryX) < (f.w + w) * .6);
            x = tryX;
            if (!clash) break;
        }

        const el = document.createElement("div");
        el.className = "home-floater";
        el.style.width = `${w.toFixed(1)}px`;
        el.style.height = `${h.toFixed(1)}px`;
        el.style.setProperty("--floater-opacity", (.55 + depth * .35).toFixed(2));
        el.append(node);
        layer.append(el);
        node.setup();

        const f = {
            el, node, w, h, x,
            y: y ?? surfaceY() - h * rand(.2, .5),
            sink: rand(...SINK) * (.8 + depth * .35),     // 가까운 잔이 조금 더 빠름
            swayPhase: rand(0, Math.PI * 2),
            swaySpeed: rand(.5, .9),
            swaySize: rand(6, 16),
            tiltPhase: rand(0, Math.PI * 2),
            tiltSize: rand(4, 10),
            nextBubble: rand(.2, 1)
        };
        floaters.push(f);
        place(f, performance.now() / 1000);
    }

    // 가라앉는 잔 둘레에서 작은 물방울이 조금씩 생겨 위로 떠오름 (마우스 물방울과 같은 모양)
    function bubble(f) {
        const opacity = Number(f.el.style.opacity) || 0;
        if (opacity < .25) return;
        const b = document.createElement("span");
        b.className = "home-floater-bubble";
        const size = rand(5, 11);
        const x = f.x + f.sway + f.w * rand(.15, .85);
        const y = f.y + f.h * rand(0, .35);
        b.style.cssText = `left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${size.toFixed(1)}px;height:${size.toFixed(1)}px;`
            + `--bubble-drift:${rand(-14, 14).toFixed(1)}px;--bubble-rise:${rand(45, 95).toFixed(0)}px;`
            + `--bubble-duration:${rand(1400, 2400).toFixed(0)}ms;--bubble-alpha:${(.55 + opacity * .35).toFixed(2)}`;
        b.addEventListener("animationend", () => b.remove(), { once: true });
        layer.append(b);
    }

    function place(f, t) {
        const sway = Math.sin(t * f.swaySpeed + f.swayPhase) * f.swaySize;
        f.sway = sway;
        const tilt = Math.sin(t * f.swaySpeed * 1.3 + f.tiltPhase) * f.tiltSize;
        const top = f.y;
        // 물결 아래에서 흐릿하게 나타나 내려올수록 또렷해지고, 화면 아래로 빠져나갈 때 살짝 흐려짐
        const fadeIn = clamp01((top + f.h * .5 - surfaceY()) / (clearAt() - surfaceY()));
        const fadeOut = clamp01((height + 10 - top) / 140);
        const scale = .88 + .12 * fadeIn;
        f.el.style.opacity = (fadeIn * fadeIn * (3 - 2 * fadeIn) * fadeOut).toFixed(3);
        f.el.style.transform =
            `translate3d(${(f.x + sway).toFixed(1)}px, ${top.toFixed(1)}px, 0) rotate(${tilt.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
    }

    function frame(now) {
        const dt = Math.min(.05, (now - last) / 1000);
        last = now;
        if (!document.hidden) {
            const t = now / 1000;
            for (let i = floaters.length - 1; i >= 0; i -= 1) {
                const f = floaters[i];
                f.y += f.sink * dt;
                if (f.y > height + 20) {                // 화면 아래로 다 가라앉으면 치움
                    f.el.remove();
                    floaters.splice(i, 1);
                    continue;
                }
                place(f, t);
                f.node.update(now);
                f.nextBubble -= dt;
                if (f.nextBubble <= 0) {
                    bubble(f);
                    if (Math.random() < .35) bubble(f);      // 가끔 두 개씩
                    f.nextBubble = rand(.3, .75);
                }
            }

            // 계속 위에서 새 잔이 가라앉아 내려오게 (한꺼번에 몰리지 않게 간격을 둠)
            spawnTimer -= dt;
            if (spawnTimer <= 0 && floaters.length < wanted()) {
                spawn();
                const travel = (height - surfaceY()) / ((SINK[0] + SINK[1]) / 2);
                spawnTimer = travel / wanted() * rand(.85, 1.35);
            }
        }
        requestAnimationFrame(frame);
    }

    measure();
    home.querySelector(".brand-logo")?.addEventListener("load", measure, { once: true });
    window.addEventListener("resize", measure);

    // 처음부터 화면이 비어 보이지 않게 여러 높이에 미리 띄워 둠
    const first = Math.round(wanted() * .7);
    for (let i = 0; i < first; i += 1) {
        spawn(surfaceY() + (height - surfaceY()) * ((i + rand(.2, .8)) / first));
    }

    layer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1400, easing: "ease-out" });

    if (motion.matches) return;
    requestAnimationFrame((now) => { last = now; frame(now); });
}
