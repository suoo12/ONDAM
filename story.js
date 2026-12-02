const LINE_RATIO = 0.36; // 0.5 = 정중앙, 숫자가 작을수록 글자가 위로 올라감
const lineOffset = () => reader.clientHeight * LINE_RATIO;
const reader = document.querySelector(".story-reader");
const copy = document.querySelector(".story-copy");
const paragraphs = [...copy.querySelectorAll("p")];
const buttons = [...document.querySelectorAll(".story-chapters button")];
const track = document.querySelector(".story-track");
const marker = document.querySelector(".story-marker");
const wave = document.querySelector("#story-wave");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const firstInChapter = buttons.map((_, index) =>
    paragraphs.findIndex(paragraph => Number(paragraph.dataset.chapter) === index)
);

let centers = [];
let markerStops = [];
let pendingFrame = false;
let activeChapter = -1;

function waveY(x) {
    return 21 - 10 * Math.cos(x * Math.PI * 5 / 1000);
}

wave.setAttribute("d", Array.from({ length: 101 }, (_, index) => {
    const x = index * 10;
    return `${index === 0 ? "M" : "L"} ${x} ${waveY(x).toFixed(2)}`;
}).join(" "));

function measure() {
    const line = lineOffset();

    copy.style.setProperty("--space-before",
        `${Math.max(0, line - paragraphs[0].offsetHeight / 2)}px`);
    copy.style.setProperty("--space-after",
        `${Math.max(0, reader.clientHeight - line - paragraphs.at(-1).offsetHeight / 2)}px`);

    const readerTop = reader.getBoundingClientRect().top;

    centers = paragraphs.map(paragraph => {
        const rect = paragraph.getBoundingClientRect();
        return rect.top - readerTop + reader.scrollTop + rect.height / 2;
    });

    const trackRect = track.getBoundingClientRect();

    markerStops = buttons.map((button, index) => {
        const rect = button.getBoundingClientRect();
        const start = firstInChapter[index];
        const scroll = index === 0
            ? centers[0]
            : (centers[start - 1] + centers[start]) / 2;
        const inset = index === 0 ? rect.width / 2 : Math.min(10, rect.width * .12);
        const x = (rect.left - trackRect.left + inset) / trackRect.width;

        return { scroll, x };
    });

    const lastButton = buttons.at(-1).getBoundingClientRect();
    markerStops.push({
        scroll: centers.at(-1),
        x: (lastButton.right - trackRect.left - 8) / trackRect.width
    });

    paint();
}

function paint() {
    pendingFrame = false;
    if (!centers.length) return;

    const readingLine = reader.scrollTop + lineOffset();
    let current = 0;

    for (let index = 1; index < centers.length; index += 1) {
        const distance = Math.abs(centers[index] - readingLine);
        const currentDistance = Math.abs(centers[current] - readingLine);

        if (distance < currentDistance) current = index;
    }

    paragraphs.forEach((paragraph, index) => {
        const distance = centers[index] - readingLine;
        const reach = reader.clientHeight * (distance < 0 ? .37 : .55);
        const fade = Math.min(1, Math.abs(distance) / reach);

        paragraph.style.setProperty("--paragraph-opacity", (1 - fade).toFixed(3));
        paragraph.classList.toggle("is-reading", index === current);
    });

    const chapter = Number(paragraphs[current].dataset.chapter);

    if (chapter !== activeChapter) {
        activeChapter = chapter;

        buttons.forEach((button, index) => {
            if (index === chapter) {
                button.setAttribute("aria-current", "true");
            } else {
                button.removeAttribute("aria-current");
            }
        });
    }

    const from = markerStops[chapter];
    const to = markerStops[chapter + 1];
    const span = Math.max(1, to.scroll - from.scroll);
    const progress = Math.max(0, Math.min(1, (readingLine - from.scroll) / span));
    const x = from.x + (to.x - from.x) * progress;

    marker.style.left = `${x * 100}%`;
    marker.style.top = `${waveY(x * 1000) / 44 * 100}%`;
}

reader.addEventListener("scroll", () => {
    if (pendingFrame) return;

    pendingFrame = true;
    requestAnimationFrame(paint);
}, { passive: true });

buttons.forEach((button, index) => {
    button.addEventListener("click", () => {
        reader.scrollTo({
            top: centers[firstInChapter[index]] - lineOffset(),
            behavior: reducedMotion.matches ? "auto" : "smooth"
        });
    });
});

const observer = new ResizeObserver(measure);
observer.observe(reader);
buttons.forEach(button => observer.observe(button));
paragraphs.forEach(paragraph => observer.observe(paragraph));

measure();

let wheelIdleTimer;
let wheelStepTaken = false;
let wheelDistance = 0;

document.querySelector(".story-page").addEventListener("wheel", (event) => {
    if (
        event.ctrlKey ||
        !centers.length ||
        Math.abs(event.deltaX) > Math.abs(event.deltaY) ||
        event.deltaY === 0
    ) return;

    event.preventDefault();

    window.clearTimeout(wheelIdleTimer);
    wheelIdleTimer = window.setTimeout(() => {
        wheelStepTaken = false;
        wheelDistance = 0;
    }, 160);

    if (wheelStepTaken) return;

    const unit = event.deltaMode === 1 ? 16 :
        event.deltaMode === 2 ? reader.clientHeight : 1;

    wheelDistance += event.deltaY * unit;
    if (Math.abs(wheelDistance) < 12) return;

    wheelStepTaken = true;

    const readingLine = reader.scrollTop + lineOffset();
    const current = centers.reduce((nearest, center, index) =>
        Math.abs(center - readingLine) < Math.abs(centers[nearest] - readingLine)
            ? index
            : nearest,
        0
    );

    const next = Math.max(0, Math.min(
        centers.length - 1,
        current + Math.sign(wheelDistance)
    ));

    reader.scrollTo({
        top: centers[next] - lineOffset(),
        behavior: reducedMotion.matches ? "auto" : "smooth"
    });
}, { passive: false });

