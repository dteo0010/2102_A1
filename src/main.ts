/**
 * Entry point: wires the State stream to the render function.
 * No game logic lives here — see observable.ts and actions.ts.
 */

import "./style.css";
import { fromEvent, switchMap, take } from "rxjs";
import { state$ } from "./observable";
import { render } from "./view";

if (typeof window !== "undefined") {
    const click$ = fromEvent(document.body, "mousedown").pipe(take(1));
    click$.pipe(switchMap(() => state$())).subscribe(render());
}