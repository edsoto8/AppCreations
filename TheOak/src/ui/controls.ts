import { SEASON_NAMES, type SeasonName } from '../seasons/palette';

/** Interface state: which season, whether motion runs, and what the visitor is told. */
export interface ControlHandlers {
  season(name: SeasonName): void;
  motion(playing: boolean): void;
  reset(): void;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
export const title = (name: string) => name[0].toUpperCase() + name.slice(1);

export class Controls {
  playing: boolean;
  /** True once the visitor has chosen for themselves; the system preference then stops overriding. */
  private chosen = false;
  private hinted = false;
  private calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor(public season: SeasonName, private handlers: ControlHandlers) {
    this.playing = !this.calm.matches;
    $('seasons').insertAdjacentHTML(
      'beforeend',
      SEASON_NAMES.map((s) => `<label><input type="radio" name="season" id="season-${s}" value="${s}"${s === season ? ' checked' : ''}><span>${title(s)}</span></label>`).join(''),
    );
    $('seasons').addEventListener('change', (e) => this.setSeason((e.target as HTMLInputElement).value as SeasonName));
    $('motion').addEventListener('click', () => {
      this.chosen = true;
      this.setPlaying(!this.playing);
    });
    $('reset').addEventListener('click', () => {
      handlers.reset();
      this.say('View reset');
    });
    this.calm.addEventListener('change', () => {
      if (!this.chosen) this.setPlaying(!this.calm.matches);
    });
    this.labelMotion();
    this.setHint(window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse');
    // A laptop with a touchscreen gets the hint for whichever it is using.
    // Phones send a stray stationary mouse event on load, so wait for real movement or a press.
    const notice = (e: PointerEvent) => {
      if (!this.hinted && (e.type === 'pointerdown' || e.movementX || e.movementY)) this.setHint(e.pointerType);
    };
    window.addEventListener('pointermove', notice);
    window.addEventListener('pointerdown', notice);
  }

  get reducedMotion() {
    return this.calm.matches;
  }

  setSeason(season: SeasonName) {
    if (season === this.season) return;
    this.season = season;
    $<HTMLInputElement>(`season-${season}`).checked = true;
    this.say(`${title(season)}`);
    this.handlers.season(season);
  }

  /** The hint has done its job once the visitor moves the tree. */
  dismissHint() {
    if (this.hinted) return;
    this.hinted = true;
    $('hint').classList.add('done');
  }

  hide(...ids: string[]) {
    for (const id of ids) $(id).hidden = true;
  }

  private setPlaying(playing: boolean) {
    this.playing = playing;
    this.labelMotion();
    this.handlers.motion(playing);
  }

  private labelMotion() {
    $('motion').textContent = this.playing ? 'Pause motion' : 'Play motion';
  }

  private setHint(pointer: string) {
    $('hint').textContent = pointer === 'touch' ? 'Drag to orbit, pinch to zoom' : 'Drag to orbit, scroll to zoom';
  }

  private say(message: string) {
    $('status').textContent = message;
  }
}
