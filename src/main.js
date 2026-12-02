const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const home = document.querySelector(".ondam-home");
const homeLoading = document.getElementById("page-loading");
const makePage = document.querySelector(".make-page, .story-page, .plaza-page, .browse-page, .records-page");
const backLink = makePage?.querySelector("a.make-back");
const welcome = document.getElementById("make-welcome");

// 메인 화면: 샘플 잔들이 떠다님 (메인에서만 불러옴)
if (home) {
    import("./home-floaters.js")
        .then(({ startHomeFloaters }) => startHomeFloaters(home))
        .catch(() => { });
}

const homeFadeMs = 350;
const loadingFadeMs = 400;
const loadingHoldMs = 750;
const waveMoveMs = 850;
const wavePauseMs = 120;

const topWavePath = "M0 30 C120 -15 135 80 310 74 S500 35 690 52 S900 87 1070 56 S1290 26 1440 58 V0 H0 Z";
const bottomWavePath = "M0 25 C110 110 124 47 286 47 S425 6 577 6 S724 46 871 47 S1027 7 1172 6 S1314 125 1440 78 V90 H0 Z";

let activeLink = null;
let timers = [];
let returnLoading = null;
let homeBottomWave = null;

function schedule(callback, delay) {
    timers.push(window.setTimeout(callback, delay));
}

function isNormalClick(event) {
    return !event.defaultPrevented && event.button === 0 &&
        !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

function createWave(edge) {
    const namespace = "http://www.w3.org/2000/svg";
    const wave = document.createElementNS(namespace, "svg");
    const path = document.createElementNS(namespace, "path");
    const isTop = edge === "top";

    wave.setAttribute("class", `waterline route-wave route-wave--${edge}`);
    wave.setAttribute("viewBox", isTop ? "0 0 1440 100" : "0 0 1440 90");
    wave.setAttribute("preserveAspectRatio", "none");
    wave.setAttribute("aria-hidden", "true");

    path.setAttribute("d", isTop ? topWavePath : bottomWavePath);
    wave.append(path);
    return wave;
}

if (home && homeLoading) {
    const loadingLabel = document.getElementById("loading-label");

    home.addEventListener("click", (event) => {
        const link = event.target.closest("a[data-loading-link]");
        if (!link || !isNormalClick(event)) return;

        event.preventDefault();
        if (activeLink) return;
        activeLink = link;

        const destination = new URL(link.href);
        const goingToMake = destination.pathname.endsWith("/make.html");
        // 잔 둘러보기: 아래 물결 없이 위쪽 흰 물결만 걷히며 화면이 물로 채워집니다.
        const goingToBrowse = destination.pathname.endsWith("/browse.html");
        const fillsTop = goingToMake || goingToBrowse;

        if (goingToMake) {
            homeBottomWave = createWave("bottom");
            homeLoading.prepend(homeBottomWave);
            homeLoading.classList.add("route-to-make");
        }

        homeLoading.hidden = false;
        loadingLabel.focus({ preventScroll: true });
        home.inert = true;
        home.classList.add("is-leaving");

        if (reducedMotion.matches) {
            homeLoading.classList.add("is-visible");
            schedule(() => window.location.assign(destination.href), 250);
            return;
        }

        schedule(() => {
            homeLoading.classList.add("is-visible");
        }, homeFadeMs);

        const waveStartAt = homeFadeMs + 240;

        if (fillsTop) {
            schedule(() => {
                home.classList.add("route-top-exit");
                homeLoading.classList.add("route-wave-shifted");
            }, waveStartAt);
        }

        const fadeOutAt = fillsTop
            ? waveStartAt + waveMoveMs + wavePauseMs
            : homeFadeMs + loadingFadeMs + loadingHoldMs;

        schedule(() => {
            homeLoading.classList.remove("is-visible");
        }, fadeOutAt);

        schedule(() => {
            if (goingToMake) rememberLogo();
            window.location.assign(destination.href);
        }, fadeOutAt + loadingFadeMs);
    });
}

// 로딩 화면 가운데 로고의 위치를 기억해 두면, 잔 만들기 페이지가 그 자리에서부터 로고를 옮겨 갑니다.
const logoHandoffKey = "ondam-logo-handoff";
let welcomeOffsetMs = 0;   // 로고가 옮겨 가는 동안은 시작 화면 문구들이 늦게 나타나게 합니다.

function rememberLogo() {
    const logo = home?.querySelector(".brand-logo");
    if (!logo) return;

    const rect = logo.getBoundingClientRect();
    try {
        sessionStorage.setItem(logoHandoffKey, JSON.stringify({
            x: rect.left, y: rect.top, width: rect.width, height: rect.height, at: Date.now()
        }));
    } catch {
        // 저장할 수 없으면 그냥 기본 위치에 나타납니다.
    }
}

function takeRememberedLogo() {
    try {
        const saved = JSON.parse(sessionStorage.getItem(logoHandoffKey) ?? "null");
        sessionStorage.removeItem(logoHandoffKey);
        return saved && Date.now() - saved.at < 6000 ? saved : null;
    } catch {
        return null;
    }
}

// 잔 만들기 시작 화면: 로딩 화면 가운데에 있던 로고가 왼쪽 아래 자리로 천천히 옮겨 갑니다.
{
    const logo = document.querySelector(".make-page .make-back-logo img");
    const from = logo ? takeRememberedLogo() : null;
    const root = document.documentElement;

    if (logo && from && !reducedMotion.matches) {
        welcomeOffsetMs = 1000;
        const start = () => {
            const to = logo.getBoundingClientRect();
            if (!to.width) {
                root.classList.remove("logo-handoff");
                return;
            }

            const scale = from.width / to.width;
            const dx = from.x - to.left;
            const dy = from.y - to.top;

            logo.style.transformOrigin = "0 0";
            const move = logo.animate([
                { transform: `translate(${dx}px, ${dy}px) scale(${scale})` },
                { transform: "translate(0, 0) scale(1)" }
            ], { duration: 1300, easing: "cubic-bezier(.45, 0, .2, 1)", fill: "backwards" });

            root.classList.remove("logo-handoff");
            move.finished.catch(() => { }).finally(() => { logo.style.transformOrigin = ""; });
        };

        if (logo.complete) start();
        else {
            logo.addEventListener("load", start, { once: true });
            logo.addEventListener("error", () => root.classList.remove("logo-handoff"), { once: true });
        }
    } else {
        root.classList.remove("logo-handoff");
    }
}

function createReturnLoading(destination) {
    const screen = document.createElement("div");
    screen.className = "water-page loading-screen is-visible route-return";

    screen.innerHTML = `
    <div class="loading-content">
      <img class="brand-logo" src="./ondam-logo.svg" alt=""
        width="146" height="235" />
      <p tabindex="-1" role="status">Loading · · ·</p>
      <div class="loading-bubbles" aria-hidden="true">
        <i></i><i></i><i></i><i></i><i></i>
        <i></i><i></i><i></i><i></i>
      </div>
    </div>
  `;

    // 잔 광장·잔 둘러보기는 아래 흰 물결이 없는 화면이라 아래 물결을 쓰지 않고,
    // 메인으로 돌아갈 때만 위쪽 흰 물결이 내려옵니다.
    const noBottomWave = makePage.matches(".plaza-page, .browse-page, .records-page");
    const toHome = new URL(destination, window.location.href).pathname.match(/\/(index\.html)?$/);

    if (noBottomWave) {
        if (toHome) screen.prepend(createWave("top"));
        return screen;
    }

    const bottomWave = createWave("bottom");
    const currentWavePath = makePage.querySelector(".make-wave path");

    // 돌아가기 직전의 굴곡에서 아래쪽 물결의 움직임을 시작합니다.
    if (currentWavePath) {
        const currentShape = getComputedStyle(currentWavePath).getPropertyValue("d");
        if (currentShape.startsWith("path(")) {
            bottomWave.querySelector("path").style.setProperty("d", currentShape);
        }
    }

    screen.prepend(bottomWave, createWave("top"));
    return screen;
}

if (backLink) {
    backLink.addEventListener("click", (event) => {
        if (!isNormalClick(event)) return;

        event.preventDefault();
        if (activeLink) return;
        activeLink = backLink;

        const destination = backLink.href;

        // 잔 광장·담인 기록 공간에서 돌아갈 때는 로딩 없이 바로 이동합니다.
        if (makePage.matches(".plaza-page, .records-page")) {
            try {
                // 잔 둘러보기로 돌아가면 카드들이 다시 떠오르지 않고 그대로 보이게
                if (new URL(destination).pathname.endsWith("/browse.html")) {
                    sessionStorage.setItem("ondam-browse-return", "1");
                }
            } catch { }
            window.location.assign(destination);
            return;
        }

        returnLoading = createReturnLoading(destination);
        document.body.append(returnLoading);
        returnLoading.querySelector('[role="status"]').focus({ preventScroll: true });
        makePage.inert = true;

        if (reducedMotion.matches) {
            returnLoading.classList.add("route-wave-shifted");
            schedule(() => window.location.assign(destination), 250);
            return;
        }

        const waveStartAt = loadingFadeMs;
        const fadeOutAt = waveStartAt + waveMoveMs + wavePauseMs;

        schedule(() => {
            returnLoading.classList.add("route-wave-shifted");
        }, waveStartAt);

        schedule(() => {
            returnLoading.classList.remove("is-visible");
        }, fadeOutAt);

        schedule(() => {
            window.location.assign(destination);
        }, fadeOutAt + loadingFadeMs);
    });
}

window.addEventListener("pageshow", () => {
    timers.forEach((timer) => window.clearTimeout(timer));
    timers = [];

    if (home && homeLoading) {
        homeLoading.hidden = true;
        homeLoading.classList.remove("is-visible", "route-to-make", "route-wave-shifted");
        home.classList.remove("is-leaving", "route-top-exit");
        home.inert = false;

        homeBottomWave?.remove();
        homeBottomWave = null;
    }

    if (returnLoading) {
        returnLoading.remove();
        returnLoading = null;
        makePage.inert = false;
    }

    activeLink?.focus({ preventScroll: true });
    activeLink = null;
});

if (welcome) {
    const welcomeItems = [
        welcome.querySelector(".welcome-samples"),
        welcome.querySelector("p"),
        welcome.querySelector(".glass-link")
    ];

    function setWelcomeTiming() {
        if (reducedMotion.matches || window.location.hash === "#make-editor") return;

        welcomeItems.forEach((element, index) => {
            const reveal = element?.getAnimations().find(
                (animation) => animation.animationName === "welcome-reveal"
            );

            reveal?.effect?.updateTiming({
                duration: 1000,
                delay: welcomeOffsetMs + index * 1000
            });
        });
    }

    setWelcomeTiming();
    window.addEventListener("hashchange", setWelcomeTiming);
}

// 모든 페이지의 마우스 기포
let cursor = null;
let bubbleTimer = null;

function releaseBubble() {
    if (!cursor || reducedMotion.matches || document.hidden) return;

    const bubble = document.createElement("span");
    const duration = 950 + Math.random() * 400;

    bubble.className = "ondam-cursor-bubble";
    bubble.setAttribute("aria-hidden", "true");
    bubble.style.setProperty("--bubble-x", `${cursor.x + Math.random() * 12 - 6}px`);
    bubble.style.setProperty("--bubble-y", `${cursor.y - 4}px`);
    bubble.style.setProperty("--bubble-size", `${4 + Math.random() * 6}px`);
    bubble.style.setProperty("--bubble-drift", `${Math.random() * 32 - 16}px`);
    bubble.style.setProperty("--bubble-duration", `${duration}ms`);

    document.body.append(bubble);
    window.setTimeout(() => bubble.remove(), duration + 100);
}

function stopBubbles() {
    window.clearInterval(bubbleTimer);
    bubbleTimer = null;
    cursor = null;
}

window.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || reducedMotion.matches) return;

    cursor = { x: event.clientX, y: event.clientY };

    if (bubbleTimer === null) {
        releaseBubble();
        bubbleTimer = window.setInterval(releaseBubble, 190);
    }
});

document.documentElement.addEventListener("pointerleave", stopBubbles);
window.addEventListener("blur", stopBubbles);
reducedMotion.addEventListener("change", stopBubbles);
document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopBubbles();
});

{
    const home = document.querySelector(".ondam-home");
    const storyLink = home?.querySelector("[data-story-link]");
    const homeContent = home?.querySelector(".home-content");
    const loader = document.getElementById("page-loading");
    const motion = matchMedia("(prefers-reduced-motion: reduce)");

    if (home && homeContent && storyLink && loader) {
        let story = null;
        let switching = false;

        const wait = (ms) => new Promise(resolve => {
            window.setTimeout(resolve, motion.matches ? 0 : ms);
        });

        function ordinaryClick(event) {
            return event.button === 0 &&
                !event.metaKey && !event.ctrlKey &&
                !event.shiftKey && !event.altKey;
        }

        function showLoading() {
            loader.classList.remove("is-story-fading");
            loader.classList.add("story-loading");
            loader.hidden = false;
        }

        function hideLoading() {
            loader.hidden = true;
            loader.classList.remove("story-loading", "is-story-fading");
        }

        async function prepareStory() {
            if (story) return;

            const url = new URL(storyLink.href);

            const stylesheet = document.createElement("link");
            stylesheet.rel = "stylesheet";
            stylesheet.href = new URL("./story.css", url).href;

            const stylesReady = new Promise((resolve, reject) => {
                stylesheet.addEventListener("load", resolve, { once: true });
                stylesheet.addEventListener("error", reject, { once: true });
            });

            document.head.append(stylesheet);

            let page;

            try {
                const [response] = await Promise.all([fetch(url), stylesReady]);
                if (!response.ok) throw new Error("이야기를 불러오지 못했습니다.");

                const html = await response.text();
                const parsed = new DOMParser().parseFromString(html, "text/html");

                page = parsed.querySelector(".story-page");
                if (!page) throw new Error("이야기 화면을 찾지 못했습니다.");

                page.querySelector(".story-waterline")?.remove();
                page.classList.add("story-embedded");
                page.style.visibility = "hidden";
                page.inert = true;

                page.addEventListener("click", event => {
                    const backLink = event.target.closest(".story-home > a");
                    if (!backLink || !ordinaryClick(event)) return;

                    event.preventDefault();
                    event.stopPropagation();
                    void closeStory();
                }, { capture: true });

                home.append(page);
                await import("../story.js");
                story = page;
            } catch (error) {
                page?.remove();
                stylesheet.remove();
                throw error;
            }
        }

        function revealStory() {
            story.classList.remove("is-story-fading");
            story.style.visibility = "visible";
            story.inert = false;

            for (const element of story.querySelectorAll(
                ".story-header, .story-reader, .story-home"
            )) {
                for (const animation of element.getAnimations()) {
                    if (animation.animationName === "story-appear") {
                        animation.currentTime = 0;
                        animation.play();
                    }
                }
            }

            story.querySelector(".story-reader")?.focus({ preventScroll: true });
        }

        async function openStory(event) {
            if (!ordinaryClick(event)) return;
            event.preventDefault();

            if (switching || story?.style.visibility === "visible") return;
            switching = true;

            home.classList.add("story-transition-active", "story-home-hidden");
            homeContent.inert = true;
            showLoading();

            try {
                await Promise.all([prepareStory(), wait(700)]);

                loader.classList.add("is-story-fading");
                home.classList.add("story-water-full");
                await wait(850);

                hideLoading();
                revealStory();
            } catch {
                hideLoading();
                home.classList.remove("story-home-hidden", "story-water-full");
                homeContent.inert = false;
                window.location.assign(storyLink.href);
            } finally {
                switching = false;
            }
        }

        async function closeStory() {
            if (switching) return;
            switching = true;

            story.inert = true;
            story.classList.add("is-story-fading");
            showLoading();

            await wait(420);
            story.style.visibility = "hidden";

            // 올라갔던 같은 물결을 메인에서 보이던 높이까지 내립니다.
            home.classList.remove("story-water-full");
            await wait(850);

            loader.classList.add("is-story-fading");
            home.classList.remove("story-home-hidden");
            await wait(420);

            hideLoading();
            homeContent.inert = false;
            storyLink.focus({ preventScroll: true });
            switching = false;
        }

        storyLink.addEventListener("click", openStory);
    }
}