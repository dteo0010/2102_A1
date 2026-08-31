/**
 * view.ts
 * The only module permitted to touch the DOM. render() is a pure
 * function of State in, side effects out — no game logic here.
 */

import type { State, DigitBank, FallingTargetView, PowerUpType, } from "./types";
import { isPowerUpActive } from "./action";
import { digitBankToBase, numberToBase } from "./util";



const Viewport = { CANVAS_WIDTH: 600, CANVAS_HEIGHT: 400 } as const;
const Target = { WIDTH: 64, HEIGHT: 36 } as const;
const DIGIT_COUNT = 8;

const POWERUP_TYPES: ReadonlyArray<PowerUpType> = ["slowFall", "doubleScore"];
 
const POWERUP_LABELS: Readonly<Record<PowerUpType, string>> = {
    slowFall: "Slow Fall",
    doubleScore: "2x Score",
};

 
/** Distinct fill colours make power-up targets visually stand out
 *  from ordinary white ones at a glance, on top of their hex text. */
const POWERUP_COLORS: Readonly<Record<PowerUpType, string>> = {
    slowFall: "#90CAF9",
    doubleScore: "#FFD54F",
};

const activePowerUpLabels = (s: State): string => {
    const active = POWERUP_TYPES.filter(type => isPowerUpActive(s, type));
    return active.length === 0
        ? "none"
        : active.map(type => POWERUP_LABELS[type]).join(", ");
};

const createSvgElement = (
    namespace: string | null,
    name: string,
    props: Record<string, string> = {},
): SVGElement => {
    const elem = document.createElementNS(namespace, name) as SVGElement;
    Object.entries(props).forEach(([k, v]) => elem.setAttribute(k, v));
    return elem;
};

const bringToForeground = (elem: SVGElement): void => {
    elem.parentNode?.appendChild(elem);
};

const show = (elem: SVGElement): void => {
    elem.setAttribute("visibility", "visible");
    bringToForeground(elem);
};

const hide = (elem: SVGElement): void => {
    elem.setAttribute("visibility", "hidden");
};

const renderTarget = (svg: SVGSVGElement, t: FallingTargetView, base: number,): void => {
    const fill = t.powerUp === null ? "white" : POWERUP_COLORS[t.powerUp];
    const rect = createSvgElement(svg.namespaceURI, "rect", {
        "data-fb-target-id": t.id,
        "data-fb-power-up": t.powerUp ?? "none",
        x: `${t.x}`,
        y: `${t.y}`,
        width: `${Target.WIDTH}`,
        height: `${Target.HEIGHT}`,
        rx: "6",
        fill,
        stroke: "black",
        "stroke-width": "2",
    });
    const text = createSvgElement(svg.namespaceURI, "text", {
        "data-fb-target-id": t.id,
        x: `${t.x + Target.WIDTH / 2}`,
        y: `${t.y + Target.HEIGHT / 2 + 8}`,
        "text-anchor": "middle",
        "font-family": "monospace",
        fill: "black",
    });
    text.textContent = numberToBase(t.value, base);
    svg.appendChild(rect);
    svg.appendChild(text);
};

const renderDigitBank = (svg: SVGSVGElement, bank: DigitBank): void => {
    const digitWidth = Viewport.CANVAS_WIDTH / DIGIT_COUNT;
    bank.bits.forEach((bit, i) => {
        const rect = createSvgElement(svg.namespaceURI, "rect", {
            "data-fb-digit-index": `${i}`,
            x: `${i * digitWidth + 4}`,
            y: `${Viewport.CANVAS_HEIGHT - 50}`,
            width: `${digitWidth - 8}`,
            height: "40",
            fill: bit === 1 ? "#A5D6A7" : "#EF9A9A",
            stroke: "black",
            "stroke-width": "2",
        });
        const text = createSvgElement(svg.namespaceURI, "text", {
            "data-fb-digit-index": `${i}`,
            x: `${i * digitWidth + digitWidth / 2}`,
            y: `${Viewport.CANVAS_HEIGHT - 22}`,
            "text-anchor": "middle",
            "font-family": "monospace",
            fill: "black",
        });
        text.textContent = `${bit}`;
        svg.appendChild(rect);
        svg.appendChild(text);
    });
};

export const render = (): ((s: State) => void) => {
    const svg = document.querySelector("#svgCanvas") as SVGSVGElement;
    const gameOverGroup = document.querySelector("#gameOver") as SVGElement;
    const pausedGroup = document.querySelector("#paused") as unknown as SVGElement;
    const scoreText = document.querySelector("#scoreText") as HTMLElement;
    const healthText = document.querySelector("#healthText") as HTMLElement;
    const digitBankText = document.querySelector("#digitBankText") as HTMLElement;
    const powerUpText = document.querySelector("#powerUpText") as HTMLElement;
    const baseValueText = document.querySelector("#baseValueText") as HTMLElement;
    const baseSlider = document.querySelector("#baseSlider") as HTMLInputElement;

    svg.setAttribute(
        "viewBox",
        `0 0 ${Viewport.CANVAS_WIDTH} ${Viewport.CANVAS_HEIGHT}`,
    );

    return (s: State): void => {
        svg.querySelectorAll("[data-fb-target-id]").forEach(el => el.remove());
        s.allCurrentTargetsInPlay.forEach(t => renderTarget(svg, t, s.numberBase));

        svg.querySelectorAll("[data-fb-digit-index]").forEach(el =>
            el.remove(),
        );
        renderDigitBank(svg, s.digitBank);

        scoreText.textContent = `${s.score}`;
        healthText.textContent = `${s.healthReserve}`;
        s.gameEnd ? show(gameOverGroup) : hide(gameOverGroup);
        s.isPaused && !s.gameEnd ? show(pausedGroup) : hide(pausedGroup);
        digitBankText.textContent = digitBankToBase(s.digitBank, s.numberBase);
        powerUpText.textContent = activePowerUpLabels(s);
        baseValueText.textContent = `${s.numberBase}`;
        // Keep the physical slider's displayed position in sync with
        // State — necessary for cases like restart, where numberBase
        // resets to 16 in State but the slider element itself would
        // otherwise still show wherever the player last dragged it.
        if (Number(baseSlider.value) !== s.numberBase) {
            baseSlider.value = `${s.numberBase}`;
        }
        s.gameEnd ? show(gameOverGroup) : hide(gameOverGroup);
        s.isPaused && !s.gameEnd ? show(pausedGroup) : hide(pausedGroup);
    };
};
