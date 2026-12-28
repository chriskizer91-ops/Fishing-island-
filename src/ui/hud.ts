/**
 * Everything on the screen that is not the 3D scene: the strip of facts, the
 * message, the line-strain bar, the reel slider, the catch card and the three
 * little panels (places, rods, journal). Plain page elements over the canvas.
 */
import { CLASS_LABEL, OZ, ROSTER, formatWeight } from '../game/catch';
import { BAITS, BOX_HOLDS, bait, type Bait, type BaitId } from '../game/bait';
import { ROD_PRICE, nextRod } from '../game/money';
import { PLACES, place } from '../game/places';
import { baitLeft, boatNow, canGo, goals, isOpen, lostText, type Landed, type Lost, type Save } from '../game/session';
import type { Fight } from '../game/fight';
import { TEMPERS } from '../game/temper';
import { BOATS, LOW_GEAR, RODS, boatOf, rod, type BoatId } from '../game/tackle';
import { TRIPS, trip, tripSizes } from '../game/trips';

type Panel = 'places' | 'shop' | 'journal' | 'bait';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
const boatName = (id: BoatId): string => BOATS.find((b) => b.id === id)?.name ?? id;
const coins = (n: number): string => n.toLocaleString('en-US') + (n === 1 ? ' coin' : ' coins');

export type Tone = '' | 'warn' | 'danger' | 'safe';
export interface PanelActions { trip: (id: string) => void; travel: (id: string) => void; buyRod: () => void; close: () => void; startOver: () => void;
  /** Begin or carry on the story (from the beach up), and how it stands, or null if it was never begun. */
  story: () => void; storySoFar: () => Save | null;
  setBait: (id: string) => void; buyBait: (id: string) => void; keep: () => void;
  /** A picture of a rod, a boat or a bait ("rod:cane"), if there is one yet. */
  picture: (key: string) => string | undefined }

function goalRows(g: ReturnType<typeof goals>): string {
  const row = (text: string, share: number): string => '<div class="goal"><span>' + esc(text) + '</span><i><u style="width:' + Math.round(share * 100) + '%"></u></i></div>';
  return (g.rod ? row(g.rod.share >= 1 ? `The ${rod(g.rod.id).name.toLowerCase()} is yours to buy` : `${rod(g.rod.id).name}: ${coins(g.rod.price)}`, g.rod.share) : '') +
    (g.boat ? row(`${boatName(g.boat.id)}: land a fish of ${formatWeight(g.boat.oz)}`, g.boat.share) : '');
}

export class Hud {
  readonly slider = $('slider');
  readonly action = $<HTMLButtonElement>('act');
  readonly cardCanvas = $<HTMLCanvasElement>('cardFish');
  private open: '' | Panel = '';
  /** False until the player has chosen where to fish. */
  chosen = true;

  constructor(private readonly actions: PanelActions, private readonly isModelled: (species: string) => boolean) {
    $('openPlaces').addEventListener('click', () => this.toggle('places'));
    $('openShop').addEventListener('click', () => this.toggle('shop'));
    $('openJournal').addEventListener('click', () => this.toggle('journal'));
    $('panelSheet').addEventListener('click', (e) => { if (e.target === $('panelSheet') && this.chosen) this.closePanel(); });
    this.baitButton.addEventListener('click', () => this.toggle('bait'));
    const top = $('top');
    new ResizeObserver(() => document.body.style.setProperty('--top', top.offsetHeight + 4 + 'px')).observe(top);
  }

  /** True while a panel covers the water, so clicks on it are not casts. */
  get busy(): boolean { return this.open !== ''; }
  private save: Save | null = null;

  facts(save: Save): void {
    this.save = save;
    $('placeName').textContent = save.trip ? trip(save.trip).name : place(save.place).name;
    $('coins').textContent = save.money.toLocaleString('en-US');
    $('rodName').textContent = rod(save.rod).name;
    $('boatName').textContent = save.trip ? trip(save.trip).from : boatName(boatNow(save));
    const next = nextRod(save.rod);
    $('openShop').style.display = isOpen(save) ? 'none' : '';
    $('openShop').classList.toggle('ready', !!next && save.money >= ROD_PRICE[next]);
    const g = goals(save);
    $('goals').innerHTML = isOpen(save) ? '' : goalRows(g);
    const left = baitLeft(save, save.hook), pic = this.actions.picture('bait:' + save.hook);
    this.baitButton.innerHTML = (pic ? '<img alt="" src="' + pic + '">' : '') + '<span>' + esc(bait(save.hook).name) + (left === Infinity ? '' : ' × ' + left) + '</span>';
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
  readonly baitButton = $<HTMLButtonElement>('bait');
  readonly netButton = $<HTMLButtonElement>('net');
  /** The bait button and the net button, shown between casts. */
  bait(show: boolean, net: boolean, wait: number, throwing = false): void {
    this.baitButton.disabled = throwing;
    this.baitButton.classList.toggle('off', !show);
    $('goals').classList.toggle('off', !show);
    const b = this.netButton;
    b.classList.toggle('off', !show || !net);
    b.disabled = wait > 0;
    const text = wait > 0 ? 'Net ' + Math.ceil(wait) : 'Net';
    if (b.textContent !== text) b.textContent = text;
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

  /** `keep` = the fish may be kept for bait; `save` shows how far along he is. */
  card(landed: Landed | null, save?: Save, keep = false): void {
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
      '<div class="stats"><div><small>Size</small><b>' + esc(c.classLabel) + '</b></div><div><small>Weight</small><b>' + esc(c.weight) + '</b></div><div><small>' + (landed.kept ? 'Kept' : 'Sold for') + '</small><b>' + esc(landed.kept ? 'For bait' : coins(landed.value)) + '</b></div></div>' +
      (landed.newBoat ? '<p class="note"><b>You have earned the ' + esc(boatName(landed.newBoat).toLowerCase()) + '.</b> Open Where to fish to see how far it can take you.</p>' : '') +
      (landed.kept ? '<p class="note"><b>In the live well.</b> Open the bait box to put it on the hook.</p>' : keep ? '<button class="go quiet" type="button" id="keep">Keep for bait instead (B)</button>' : '') +
      (save && !isOpen(save) ? goalRows(goals(save)) : '') +
      '<p class="note">Landed in ' + Math.round(landed.time) + ' seconds. Press Space, or tap, to keep fishing.</p>';
    const k = document.getElementById('keep');
    k?.addEventListener('pointerdown', (e) => e.stopPropagation());
    k?.addEventListener('click', () => this.actions.keep());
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
  private toggle(which: Panel): void {
    this.open = this.open === which ? '' : which;
    this.render();
  }
  /** Open the bait box (the B key). */
  baits(): void { this.toggle('bait'); }
  closePanel(): void {
    this.open = '';
    this.render();
    this.actions.close();
  }
  private render(): void {
    const sheet = $('panelSheet'), body = $('panelBody'), save = this.save;
    sheet.classList.toggle('on', !!this.open && !!save);
    if (!this.open || !save) return;
    const at = body.parentElement!.scrollTop, same = body.dataset.panel === this.open;
    body.dataset.panel = this.open;
    body.innerHTML = this.open === 'places' ? this.places(save) : this.open === 'shop' ? this.shop(save) : this.open === 'bait' ? this.baitBox(save) : head('Journal') + journalRows(save, this.isModelled);
    body.parentElement!.scrollTop = same ? at : 0;
    document.getElementById('closePanel')?.addEventListener('click', () => this.closePanel());
    const each = (what: string, act: (id: string) => void): void => body.querySelectorAll<HTMLButtonElement>(`[data-${what}]`).forEach((b) => b.addEventListener('click', () => act(b.dataset[what] as string)));
    each('trip', (id) => { this.actions.trip(id); this.closePanel(); });
    each('go', (id) => { this.actions.travel(id); this.closePanel(); });
    each('hook', (id) => { this.actions.setBait(id); this.closePanel(); });
    each('buy', (id) => this.actions.buyBait(id));
    document.getElementById('story')?.addEventListener('click', () => { this.actions.story(); this.closePanel(); });
    document.getElementById('buyRod')?.addEventListener('click', () => this.actions.buyRod());
    const over = document.getElementById('startOver');
    over?.addEventListener('click', () => {
      // (asked twice: it cannot be undone)
      if (over.dataset.sure) { this.actions.startOver(); this.closePanel(); } else { over.dataset.sure = '1'; over.textContent = 'Really?'; }
    });
  }

  /** Where to fish: his own story, from the beach up, and the four spots with nothing to earn. */
  private places(save: Save): string {
    const story = !save.trip && this.chosen;
    let html = this.chosen ? head('Where to fish') : '<div class="head"><h2>Where do you want to fish?</h2></div>';
    if (story) {
      html += '<div class="rows">';
      for (const p of PLACES) {
        const here = p.id === save.place, can = canGo(save, p.id);
        const known = p.fish.filter((f) => save.journal.species[f]).map(short), left = p.fish.length - known.length;
        const who = [...known, ...(left ? [known.length ? `${left} you have not caught` : `${left} kinds of fish you have not caught`] : [])].join(', ').replace(/^1 kinds/, '1 kind');
        html += '<div class="rowi' + (can ? '' : ' dim') + '"><div><b>' + esc(p.name) + '</b><small>' + esc(who) + '</small><small>Net: ' + esc(p.net.map((b) => bait(b).many).join(', ')) + '</small></div>' +
          (can ? '<button class="go" type="button" data-go="' + p.id + '"' + (here ? ' disabled' : '') + '>' + (here ? 'You are here' : 'Go') + '</button>' : '<span class="tag">Needs the ' + esc(boatName(p.boat).toLowerCase()) + '</span>') + '</div>';
      }
      html += '</div>';
    } else {
      const s = this.actions.storySoFar();
      html += '<div class="rowi lead">' + this.pic('rod:' + (s?.rod ?? 'cane')) + '<div><b>' + (s ? 'Carry on your story' : 'Start from the beach') + '</b><small>' +
        esc(s ? `${rod(s.rod).name}, ${boatName(boatNow(s)).toLowerCase()}, ${coins(s.money)}, ${Object.keys(s.journal.species).length} of ${ROSTER.length} kinds of fish.` : 'A cane pole, a tin of worms and no boat. Sell fish for better rods, land bigger ones to earn your boats.') +
        '</small></div><button class="go" type="button" id="story">' + (s ? 'Carry on' : 'Start') + '</button></div>';
    }
    // the four open spots, each with its own rod and its own size of fish, and nothing to earn first
    const names = (ids: string[]): string => ids.filter((f) => this.isModelled(f)).map(short).join(', ');
    html += '<p class="note">' + (story ? '<b>Or fish anywhere.</b> Nothing has to be earned at these, and your story waits where you left it.' : '<b>Or fish anywhere.</b> Every spot comes with its own rod, every bait, and nothing to earn.') + '</p><div class="rows">';
    for (const t of TRIPS) {
      const here = this.chosen && save.trip === t.id;
      const heaviest = Math.max(...t.fish.filter((f) => this.isModelled(f)).flatMap((f) => tripSizes(t, f as never).map((z) => z.hi)));
      const sub = rod(t.rod).name + ' · ' + names(t.fish) + ' · ' + formatWeight(t.fromOz) + ' to ' + formatWeight(heaviest > OZ ? Math.ceil(heaviest / OZ) * OZ : heaviest);
      html += '<div class="rowi">' + (t.id === 'beach' ? this.pic('rod:light') : this.pic('boat:' + t.id)) + '<div><b>' + esc(t.name) + '</b><small>' + esc(sub) + '</small></div>' +
        '<button class="go" type="button" data-trip="' + t.id + '"' + (here ? ' disabled' : '') + '>' + (here ? 'You are here' : 'Fish here') + '</button></div>';
    }
    html += '</div>';
    if (this.chosen) html += '<div class="rows"><div class="rowi"><div><b>Start over</b><small>' + (story ? 'Back to the cane pole, with an empty purse and journal' : 'Empty the journal and the purse of the open spots') + '</small></div><button class="go" type="button" id="startOver">Start over</button></div></div>';
    return html;
  }

  /** Rods to buy, boats to earn, bait by the packet. */
  private shop(save: Save): string {
    let html = head('Shop') + '<p class="note">You have <b>' + esc(coins(save.money)) + '</b>.</p><h3>Rods</h3><div class="rows">';
    const have = RODS.findIndex((r) => r.id === save.rod);
    RODS.forEach((r, i) => {
      const lands = r.underOz === Infinity ? 'Lands anything' : 'Lands fish under ' + formatWeight(r.underOz);
      const isNext = i === have + 1, price = ROD_PRICE[r.id];
      const btn = i <= have ? '<span class="tag">' + (i === have ? 'In your hands' : 'Outgrown') + '</span>' : isNext ? '<button class="go" type="button" id="buyRod"' + (save.money >= price ? '' : ' disabled') + '>Buy for ' + price.toLocaleString('en-US') + '</button>' : '<span class="tag">' + price.toLocaleString('en-US') + ' coins</span>';
      html += '<div class="rowi' + (i > have + 1 ? ' dim' : '') + '">' + this.pic('rod:' + r.id) + '<div><b>' + esc(r.name) + '</b><small>' + esc(lands + '. ' + r.feel.gives + '.') + '</small></div>' + btn + '</div>';
    });
    html += '</div><h3>Boats</h3><div class="rows">';
    const now = boatNow(save), at = BOATS.findIndex((b) => b.id === now);
    BOATS.forEach((b, i) => {
      if (b.id === 'shore') return;
      html += '<div class="rowi' + (i > at + 1 ? ' dim' : '') + '">' + this.pic('boat:' + b.id) + '<div><b>' + esc(b.name) + '</b><small>' + esc(b.gives) + '.</small></div><span class="tag">' + (i <= at ? (i === at ? 'Yours' : 'Yours too') : 'Land a fish of ' + formatWeight(b.earnedAtOz)) + '</span></div>';
    });
    html += '</div><h3>Bait</h3><div class="rows">' + BAITS.filter((b) => b.price).map((b) => this.baitRow(save, b)).join('') + '</div>';
    return html;
  }

  private baitBox(save: Save): string {
    const open = isOpen(save), well = boatOf(boatNow(save)).well;
    const part = (kind: Bait['kind'], title: string, note: string): string => '<h3>' + title + '</h3><p class="note">' + note + '</p><div class="rows">' + BAITS.filter((b) => b.kind === kind).map((b) => this.baitRow(save, b)).join('') + '</div>';
    return head('Bait') + '<p class="note">The rod decides what you can land. The bait decides who bites.</p>' +
      part('live', 'Live fish', open ? 'The best there is for anything that hunts. The bigger the hunter, the bigger the fish it wants.' : `The best there is. When you land a fish under 20 lb, press Keep for bait. You have ${save.live.length}, and room for ${well}.`) +
      part('gathered', 'Netted', open ? 'Favourites of the fish that do not hunt.' : 'Free. Press Net while you fish: each water has its own.') +
      part('bought', 'Bought', open ? 'Small fish take these.' : 'For small fish. Worms cost nothing.');
  }
  private baitRow(save: Save, b: Bait): string {
    const left = baitLeft(save, b.id), on = save.hook === b.id;
    const likes = Object.entries(save.tastes).filter(([, t]) => t?.[b.id] === 'loves').map(([id]) => short(id)), takes = Object.entries(save.tastes).filter(([, t]) => t?.[b.id] === 'takes').map(([id]) => short(id));
    const seen = [likes.length ? 'Favourite of: ' + likes.join(', ') : '', takes.length ? 'Taken by: ' + takes.join(', ') : ''].filter(Boolean).join('. ');
    const buy = b.price && !isOpen(save) ? '<button class="go quiet" type="button" data-buy="' + b.id + '"' + (save.money >= b.price && (save.box[b.id] ?? 0) < BOX_HOLDS ? '' : ' disabled') + '>' + b.pack + ' for ' + b.price + '</button>' : '';
    const hook = '<button class="go" type="button" data-hook="' + b.id + '"' + (left > 0 && !on ? '' : ' disabled') + '>' + (on ? 'On the hook' : left > 0 ? 'Put on' : 'None') + '</button>';
    return '<div class="rowi' + (left > 0 || buy ? '' : ' dim') + '">' + this.pic('bait:' + b.id) + '<div><b>' + esc(b.name) + (left === Infinity ? '' : ' × ' + left) + '</b><small>' + esc(b.says) + '</small>' + (seen ? '<small class="says">' + esc(seen) + '</small>' : '') + '</div><div class="acts">' + buy + hook + '</div></div>';
  }
  private pic(key: string): string {
    const src = this.actions.picture(key);
    return '<span class="pic">' + (src ? '<img alt="" src="' + src + '">' : '') + '</span>';
  }
}

const head = (t: string): string => '<div class="head"><h2>' + t + '</h2><button class="small" id="closePanel" type="button">Close</button></div>';
/** The last word of a fish's name: "Tarpon". */
export const short = (id: string): string => ROSTER.find((r) => r.id === id)?.name.split(' ').slice(-1)[0] ?? id;

function journalRows(save: Save, isModelled: (species: string) => boolean): string {
  const journal = save.journal;
  const caught = ROSTER.filter((s) => journal.species[s.id]);
  let html = '<p class="note">' + caught.length + ' of ' + ROSTER.length + ' species landed.' + (journal.heaviest ? ' Heaviest: <b>' + esc(formatWeight(journal.heaviest.record.oz)) + '</b>.' : '') + '</p><div class="rows">';
  for (const s of ROSTER) {
    const j = journal.species[s.id];
    if (j) {
      const sizes = s.classes.map((c, i) => (j.discovered.includes(i) ? CLASS_LABEL[c] : '?')).join(' · ');
      const known = Object.entries(save.tastes[s.id] ?? {}), of = (t: string): string => known.filter(([, v]) => v === t).map(([b]) => bait(b as BaitId).many).join(', ');
      const eats = [of('loves') ? 'Loves ' + of('loves') : '', of('takes') ? 'takes ' + of('takes') : '', of('no') ? 'leaves ' + of('no') : ''].filter(Boolean).join('; ');
      html += '<div class="rowi"><div><b>' + esc(s.name) + '</b><small>' + esc(sizes) + '</small>' + (eats ? '<small>' + esc(eats[0].toUpperCase() + eats.slice(1)) + '.</small>' : '') + '<small class="says">' + esc(TEMPERS[s.id].says) + '</small></div><div style="text-align:right"><b>' + esc(formatWeight(j.best.oz)) + '</b><small>best of ' + j.landed + '</small></div></div>';
    } else {
      html += '<div class="rowi dim"><div><b>Not yet landed</b><small>' + (isModelled(s.id) ? 'It is out there' : 'Not in the demo yet') + '</small></div></div>';
    }
  }
  return html + '</div>';
}
