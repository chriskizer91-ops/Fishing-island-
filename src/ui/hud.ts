/**
 * Everything on the screen that is not the 3D scene: the strip of facts, the
 * message, the line-strain bar, the reel slider, the catch card and the three
 * little panels (places, rods, journal). Plain page elements over the canvas.
 */
import { CLASS_LABEL, OZ, ROSTER, formatWeight, type Journal } from '../game/catch';
import { ROD_PRICE, nextRod } from '../game/money';
import { PLACES, place } from '../game/places';
import { boatNow, canGo, lostText, type Landed, type Lost, type Save } from '../game/session';
import type { Fight } from '../game/fight';
import { TEMPERS } from '../game/temper';
import { BOATS, LOW_GEAR, RODS, rod, type BoatId } from '../game/tackle';
import { TRIPS, trip, tripSizes } from '../game/trips';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
const boatName = (id: BoatId): string => BOATS.find((b) => b.id === id)?.name ?? id;
const coins = (n: number): string => n.toLocaleString('en-US') + (n === 1 ? ' coin' : ' coins');

export type Tone = '' | 'warn' | 'danger' | 'safe';
export interface PanelActions { trip: (id: string) => void; travel: (id: string) => void; buyRod: () => void; close: () => void; skipAhead: () => void; startOver: () => void }

export class Hud {
  readonly slider = $('slider');
  readonly action = $<HTMLButtonElement>('act');
  readonly cardCanvas = $<HTMLCanvasElement>('cardFish');
  private open: '' | 'places' | 'shop' | 'journal' = '';

  constructor(private readonly actions: PanelActions, private readonly isModelled: (species: string) => boolean) {
    $('openPlaces').addEventListener('click', () => this.toggle('places'));
    $('openShop').addEventListener('click', () => this.toggle('shop'));
    $('openJournal').addEventListener('click', () => this.toggle('journal'));
    $('panelSheet').addEventListener('click', (e) => { if (e.target === $('panelSheet') && this.save?.trip) this.closePanel(); });
  }

  /** True while a panel covers the water, so clicks on it are not casts. */
  get busy(): boolean { return this.open !== ''; }
  private save: Save | null = null;

  facts(save: Save): void {
    this.save = save;
    $('placeName').textContent = save.trip ? trip(save.trip).name : 'Fishing Island';
    $('coins').textContent = save.money.toLocaleString('en-US');
    $('rodName').textContent = rod(save.rod).name;
    $('boatName').textContent = save.trip ? trip(save.trip).from : boatName(boatNow(save));
    const next = nextRod(save.rod);
    $('openShop').classList.toggle('ready', !!next && save.money >= ROD_PRICE[next]);
    if (this.open) this.render();
  }
  message(text: string, tone: Tone = ''): void {
    const el = $('msg');
    if (el.textContent !== text) el.textContent = text;
    el.dataset.tone = tone;
  }
  /** `warn` says what else is going wrong (the hook working loose, the line wearing through). */
  strain(show: boolean, tension = 0, lineOut = 0, warn = ''): void {
    $('strain').classList.toggle('on', show);
    if (!show) return;
    $('mark').style.left = Math.round(Math.max(0, Math.min(1, tension)) * 1000) / 10 + '%';
    const says = $('strainSays');
    if (says.textContent !== (warn || 'Line strain')) says.textContent = warn || 'Line strain';
    says.classList.toggle('bad', !!warn);
    $('lineOut').textContent = 'Line out ' + Math.ceil(lineOut) + ' m';
  }
  reel(v: number, enabled: boolean): void {
    const pct = Math.round(v * 100);
    $('fill').style.width = pct + '%';
    $('thumb').style.left = pct + '%';
    this.slider.setAttribute('aria-valuenow', String(pct));
    this.slider.setAttribute('aria-disabled', String(!enabled));
  }
  readonly leanButton = $<HTMLButtonElement>('lean');
  /** What this rod can do in a fight: a two-speed reel marks its slow end, a harness has a button to lean back with. */
  tackle(f: Fight | null, reel: number): void {
    const feel = f ? rod(f.rod).feel : null;
    this.slider.classList.toggle('two', !!feel?.lowGear);
    $('low').style.width = LOW_GEAR * 100 + '%';
    const gear = feel?.lowGear && reel > 0.1 && reel <= LOW_GEAR ? 'Low gear: winching' : 'Reel speed';
    if ($('gear').textContent !== gear) $('gear').textContent = gear;
    const b = this.leanButton;
    b.classList.toggle('off', !feel?.harness);
    if (!f || !feel?.harness) return;
    b.classList.toggle('now', f.braced);
    b.classList.toggle('spent', !f.braced && f.breath < 0.25);
    (b.firstElementChild as HTMLElement).style.transform = 'scaleY(' + f.breath.toFixed(2) + ')';
  }
  readonly chumButton = $<HTMLButtonElement>('chum');
  /** The chum button: shown between casts, counting down until more can be thrown. */
  chum(show: boolean, wait: number): void {
    const b = this.chumButton;
    b.classList.toggle('off', !show);
    b.disabled = wait > 0;
    const text = wait > 0 ? 'Chum ' + Math.ceil(wait) : 'Chum';
    if (b.textContent !== text) b.textContent = text;
  }
  actionLabel(text: string): void {
    if (this.action.textContent !== text) this.action.textContent = text;
  }
  loaded(): void { $('loading').classList.add('off'); }

  card(landed: Landed | null): void {
    $('cardSheet').classList.toggle('on', !!landed);
    if (!landed) return;
    const c = landed.card;
    const tags = [
      c.newSpecies ? '<span class="tag new">New species</span>' : c.newClass ? '<span class="tag new">New size</span>' : '',
      c.personalBest ? '<span class="tag best">Your best ' + esc(c.name.split(' ').slice(-1)[0]) + '</span>' : '',
      c.heaviestEver ? '<span class="tag best">Your heaviest fish</span>' : '',
      '<span class="tag">' + esc(c.discoveredText) + '</span>',
    ].join('');
    $('cardBody').innerHTML =
      '<h2>' + esc(c.name) + '</h2><div class="tags">' + tags + '</div>' +
      '<div class="stats"><div><small>Size</small><b>' + esc(c.classLabel) + '</b></div><div><small>Weight</small><b>' + esc(c.weight) + '</b></div><div><small>Sold for</small><b>' + esc(coins(landed.value)) + '</b></div></div>' +
      (landed.newBoat ? '<p class="note"><b>You have earned the ' + esc(boatName(landed.newBoat).toLowerCase()) + '.</b> Open Places to see where it can take you.</p>' : '') +
      '<p class="note">Landed in ' + Math.round(landed.time) + ' seconds. Press Space, or tap, to keep fishing.</p>';
  }
  lost(lost: Lost | null): void {
    $('lostSheet').classList.toggle('on', !!lost);
    if (!lost) return;
    const [big, small] = lostText(lost);
    $('lostBody').innerHTML = '<h2>' + esc(big) + '</h2><p class="note">' + esc(small) + '</p><p class="note">Press Space, or tap, to cast again.</p>';
  }

  /** Open the choice of where to fish (the demo starts on it). */
  choose(): void {
    this.open = 'places';
    this.render();
  }
  private toggle(which: 'places' | 'shop' | 'journal'): void {
    this.open = this.open === which ? '' : which;
    this.render();
  }
  closePanel(): void {
    this.open = '';
    this.render();
    this.actions.close();
  }
  private render(): void {
    const sheet = $('panelSheet'), body = $('panelBody'), save = this.save;
    sheet.classList.toggle('on', !!this.open && !!save);
    if (!this.open || !save) return;
    const head = (t: string): string => '<div class="head"><h2>' + t + '</h2><button class="small" id="closePanel" type="button">Close</button></div>';
    let html = '';
    if (this.open === 'places') {
      // the demo: four trips, each with its own rod and its own size of fish, and nothing to earn first
      const names = (ids: string[]): string => ids.filter((f) => this.isModelled(f)).map((f) => ROSTER.find((r) => r.id === f)?.name.split(' ').slice(-1)[0] ?? f).join(', ');
      html = (save.trip ? head('Where to fish') : '<div class="head"><h2>Where do you want to fish?</h2></div>') +
        '<p class="note">Each spot comes with its own rod and its own size of fish. Nothing has to be earned: go anywhere, any time.</p><div class="rows">';
      for (const t of TRIPS) {
        const here = save.trip === t.id;
        const heaviest = Math.max(...t.fish.filter((f) => this.isModelled(f)).flatMap((f) => tripSizes(t, f as never).map((z) => z.hi)));
        const sub = rod(t.rod).name + ' (' + rod(t.rod).feel.gives.toLowerCase() + ') · ' + names(t.fish) + ' · ' + formatWeight(t.fromOz) + ' to ' + formatWeight(heaviest > OZ ? Math.ceil(heaviest / OZ) * OZ : heaviest);
        html += '<div class="rowi"><div><b>' + esc(t.name) + '</b><small>' + esc(sub) + '</small></div>' +
          '<button class="go" type="button" data-trip="' + t.id + '"' + (here ? ' disabled' : '') + '>' + (here ? 'You are here' : 'Fish here') + '</button></div>';
      }
      html += '</div>' + (save.trip ? '<div class="rows"><div class="rowi"><div><b>Start over</b><small>Empty the journal and the purse</small></div><button class="go" type="button" id="startOver">Start over</button></div></div>' : '');
    } else if (this.open === 'shop') {
      html = head('Rods') + '<p class="note">Your rod decides the heaviest fish you can land. A fish too heavy for it breaks the line.</p><div class="rows">';
      const have = RODS.findIndex((r) => r.id === save.rod);
      RODS.forEach((r, i) => {
        const lands = r.underOz === Infinity ? 'Lands anything' : 'Lands fish under ' + formatWeight(r.underOz);
        const isNext = i === have + 1;
        const btn = i <= have ? '<span class="tag">' + (i === have ? 'In your hands' : 'Outgrown') + '</span>' : isNext ? '<button class="go" type="button" id="buyRod"' + (save.money >= ROD_PRICE[r.id] ? '' : ' disabled') + '>Buy for ' + ROD_PRICE[r.id].toLocaleString('en-US') + '</button>' : '<span class="tag">' + ROD_PRICE[r.id].toLocaleString('en-US') + ' coins</span>';
        html += '<div class="rowi' + (i > have + 1 ? ' dim' : '') + '"><div><b>' + esc(r.name) + '</b><small>' + esc(lands + '. ' + r.feel.gives + '.') + '</small></div>' + btn + '</div>';
      });
      html += '</div><p class="note">You have ' + esc(coins(save.money)) + '.</p>';
    } else {
      html = head('Journal') + journalRows(save.journal, this.isModelled);
    }
    body.innerHTML = html;
    document.getElementById('closePanel')?.addEventListener('click', () => this.closePanel());
    body.querySelectorAll<HTMLButtonElement>('[data-trip]').forEach((b) => b.addEventListener('click', () => { this.actions.trip(b.dataset.trip as string); this.closePanel(); }));
    body.querySelectorAll<HTMLButtonElement>('[data-go]').forEach((b) => b.addEventListener('click', () => { this.actions.travel(b.dataset.go as string); this.closePanel(); }));
    document.getElementById('buyRod')?.addEventListener('click', () => this.actions.buyRod());
    document.getElementById('skipAhead')?.addEventListener('click', () => this.actions.skipAhead());
    document.getElementById('startOver')?.addEventListener('click', () => { this.actions.startOver(); this.closePanel(); });
  }
}

function journalRows(journal: Journal, isModelled: (species: string) => boolean): string {
  const caught = ROSTER.filter((s) => journal.species[s.id]);
  let html = '<p class="note">' + caught.length + ' of ' + ROSTER.length + ' species landed.' + (journal.heaviest ? ' Heaviest: <b>' + esc(formatWeight(journal.heaviest.record.oz)) + '</b>.' : '') + '</p><div class="rows">';
  for (const s of ROSTER) {
    const j = journal.species[s.id];
    if (j) {
      const sizes = s.classes.map((c, i) => (j.discovered.includes(i) ? CLASS_LABEL[c] : '?')).join(' · ');
      html += '<div class="rowi"><div><b>' + esc(s.name) + '</b><small>' + esc(sizes) + '</small><small class="says">' + esc(TEMPERS[s.id].says) + '</small></div><div style="text-align:right"><b>' + esc(formatWeight(j.best.oz)) + '</b><small>best of ' + j.landed + '</small></div></div>';
    } else {
      html += '<div class="rowi dim"><div><b>Not yet landed</b><small>' + (isModelled(s.id) ? 'It is out there' : 'Not in the demo yet') + '</small></div></div>';
    }
  }
  return html + '</div>';
}
