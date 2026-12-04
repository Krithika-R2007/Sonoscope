// Playback of the decoded recording with a media clock, speed control and segment playback.
export class Player {
  constructor(buffer) {
    this.buffer = buffer;
    this.ctx = null;
    this.node = null;
    this.gain = null;
    this.rate = 1;
    this.offset = 0; // media time at the last start/pause
    this.startedAt = 0; // ctx time at the last start
    this.playing = false;
    this.segmentEnd = null;
    this.onchange = () => {};
  }

  get duration() { return this.buffer.duration; }

  ensure() {
    if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  get time() {
    if (!this.playing) return this.offset;
    const t = this.offset + (this.ctx.currentTime - this.startedAt) * this.rate;
    return Math.min(this.segmentEnd ?? this.duration, t);
  }

  stopNode() {
    if (this.node) { this.node.onended = null; try { this.node.stop(); } catch { /* already stopped */ } this.node.disconnect(); }
    this.node = null;
  }

  play(from = this.offset, { until = null, fade = 0 } = {}) {
    const ctx = this.ensure();
    this.stopNode();
    if (from >= this.duration - 0.01) from = 0;
    const node = ctx.createBufferSource();
    node.buffer = this.buffer;
    node.playbackRate.value = this.rate;
    const gain = ctx.createGain();
    node.connect(gain).connect(ctx.destination);
    const now = ctx.currentTime;
    if (fade > 0 && until != null) {
      // Hann-shaped fades at both ends of the segment.
      const len = (until - from) / this.rate;
      const f = Math.min(fade, len / 2);
      const curve = (up) => Float32Array.from({ length: 32 }, (_, i) => {
        const v = 0.5 - 0.5 * Math.cos((Math.PI * i) / 31);
        return up ? v : 1 - v;
      });
      gain.gain.setValueAtTime(0, now);
      gain.gain.setValueCurveAtTime(curve(true), now, f);
      gain.gain.setValueCurveAtTime(curve(false), now + len - f, f);
    }
    node.start(now, from, until != null ? (until - from) : undefined);
    node.onended = () => {
      if (this.node !== node) return;
      this.offset = this.segmentEnd ?? this.duration;
      if (this.segmentEnd == null && this.offset >= this.duration - 0.05) this.offset = this.duration;
      this.playing = false; this.node = null; this.segmentEnd = null;
      this.onchange();
    };
    this.node = node; this.gain = gain;
    this.offset = from; this.startedAt = now;
    this.segmentEnd = until;
    this.playing = true;
    this.onchange();
  }

  pause() {
    if (!this.playing) return;
    this.offset = this.time;
    this.playing = false;
    this.segmentEnd = null;
    this.stopNode();
    this.onchange();
  }

  toggle() { if (this.playing) this.pause(); else this.play(this.offset >= this.duration - 0.05 ? 0 : this.offset); }

  seek(t) {
    const wasPlaying = this.playing && this.segmentEnd == null;
    this.pause();
    this.offset = Math.max(0, Math.min(this.duration, t));
    if (wasPlaying) this.play(this.offset);
    else this.onchange();
  }

  setRate(r) {
    const t = this.time;
    const was = this.playing && this.segmentEnd == null;
    this.rate = r;
    if (was) this.play(t); else { this.offset = t; this.onchange(); }
  }

  playSegment(start, end) { this.play(start, { until: Math.min(end, this.duration), fade: 0.2 }); }

  dispose() { this.stopNode(); this.ctx?.close().catch(() => {}); }
}
