// Cola única del cartel central. No crea sucesos: consume cadena y Ace recibidos.
export class CombatAnnouncements {
  constructor({ show, hide, now = () => Date.now(), later = setTimeout, cancel = clearTimeout }) {
    Object.assign(this, { show, hide, now, later, cancel });
    this.seen = new Set(); this.pending = []; this.current = null;
    this.startTimer = null; this.endTimer = null; this.exitTimer = null;
    this.observation = null; this.gameTime = null;
  }
  reset() {
    for (const timer of [this.startTimer, this.endTimer, this.exitTimer]) if (timer !== null) this.cancel(timer);
    this.startTimer = this.endTimer = this.exitTimer = null;
    this.pending = []; this.current = null; this.seen.clear(); this.hide();
  }
  remember(id) {
    if (this.seen.has(id)) return false;
    this.seen.add(id);
    if (this.seen.size > 256) this.seen.delete(this.seen.values().next().value);
    return true;
  }
  update(state, catalog) {
    const observation = state?.meta?.observationId || state?.meta?.gameId || null;
    const time = state?.meta?.gameTime;
    if ((observation && this.observation && observation !== this.observation)
      || (Number.isFinite(time) && Number.isFinite(this.gameTime) && time + 5 < this.gameTime)) this.reset();
    this.observation = observation; this.gameTime = time;
    const fresh = at => Number.isFinite(time) && Number.isFinite(at) && time - at >= -1 && time - at <= 3;
    const chain = state?.killFeed?.cadena;
    if (chain?.id && chain.nivel >= 3 && this.remember(`multi:${chain.id}`) && fresh(chain.lastTime ?? chain.gameTime)) {
      const item = { type: 'multi', data: chain, catalog, ready: this.now() + 2000 };
      if (this.current?.type === 'multi' && !this.current.exiting && this.current.data.killerId === chain.killerId) {
        this.current = item; this.show(item); this.cancel(this.endTimer); this.finishLater();
      } else {
        // Una triple pendiente que sube a cuádruple/penta es un solo anuncio.
        this.pending = this.pending.filter(x => x.type !== 'multi' || x.data.killerId !== chain.killerId);
        this.pending.push(item);
      }
    }
    for (const ace of state?.notices?.aces || []) {
      if (!ace?.id || !this.remember(`ace:${ace.id}`) || !fresh(ace.gameTime)) continue;
      this.pending.push({ type: 'ace', data: ace, catalog, info: state.info, ready: this.now() + 2000 });
    }
    this.schedule();
  }
  schedule() {
    if (this.current) return;
    if (this.startTimer !== null) this.cancel(this.startTimer);
    this.startTimer = null;
    // Esperar a la multikill pendiente aunque Ace haya llegado un frame antes.
    const item = this.pending.find(x => x.type === 'multi') || this.pending[0];
    if (!item) return;
    this.startTimer = this.later(() => {
      this.startTimer = null;
      const index = this.pending.indexOf(item); if (index < 0) return;
      this.pending.splice(index, 1); this.current = item; this.show(item); this.finishLater();
    }, Math.max(0, item.ready - this.now()));
  }
  finishLater() {
    this.endTimer = this.later(() => {
      this.endTimer = null;
      if (this.current) this.current.exiting = true;
      this.hide();
      // Terminar la salida CSS (400 ms) antes de reutilizar el mismo cartel.
      this.exitTimer = this.later(() => { this.exitTimer = null; this.current = null; this.schedule(); }, 420);
    }, 4000);
  }
}
