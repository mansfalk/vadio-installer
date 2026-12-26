// Measures how loud the microphone is, a hundred times a second, and takes
// the noise out of it if it is given what does that (crates/denoise). It runs
// where the browser makes sound, which goes on at full speed while the page
// is not in front; voice.js, which starts it, is told each level in decibels
// below full scale, when it was, in milliseconds, and, with the filter, how
// likely it is to be speech.
//
// Sent a port to the strongest filter (deep.js) later on, it uses that for the
// sound, and the first only to tell speech and in place of what is late. If
// much of it is late, it goes back to the first and says so.

// How many blocks of 10 ms the strongest filter has to give one back: at
// first, and at most. It gets one more whenever a block is late, as how soon
// messages arrive differs much between browsers, and one less again once it
// did not need them all for a while.
const SPARE = 2;
const MOST_SPARE = 6;
// How many blocks later than the first filter it is by itself: it looks at
// what follows.
const LATER = 2;
// With this many blocks out, it gets no more until it is done with them.
const MOST_OUT = 8;
// How long it is watched at a time, in blocks, and how many may be late when
// it has had the most time.
const WATCHED = 300;
const MOST_LATE = 60;
// What is quieter than this can be left out unheard.
const QUIET = 0.001;

class Meter extends AudioWorkletProcessor {
  power = 0;
  samples = 0;
  filter = null;
  deep = null;
  // The number of the block being gathered.
  number = 0;

  constructor({ processorOptions }) {
    super();
    if (!processorOptions?.filter) return;
    const { exports } = new WebAssembly.Instance(new WebAssembly.Module(processorOptions.filter));
    this.filter = exports;
    this.length = exports.block_length();
    // What came out of the filter last, played while the next is gathered.
    this.clean = new Float32Array(this.length);
    // What came out of it lately, by the number of the block.
    this.strong = Array.from({ length: MOST_SPARE + LATER + 1 }, () => new Float32Array(this.length));
    this.port.onmessage = ({ data }) => this.goDeep(data);
  }

  // Uses the strongest filter at "port" once it is ready, or none.
  goDeep(port) {
    this.deep?.port.close();
    this.deep = null;
    if (!port) return;
    port.onmessage = ({ data }) => {
      if (data === "ready") {
        this.deep = { port, since: this.number, spare: SPARE, back: new Map(), latest: 0, out: 0, waits: false, watched: 0, late: 0, ahead: Infinity, shorten: false };
      } else if (this.deep?.port === port) {
        const [number, block] = data;
        this.deep.out--;
        this.deep.latest = number;
        if (number >= this.number - this.deep.spare) this.deep.back.set(number, block);
      }
    };
  }

  process([[heard]], [[out]]) {
    if (this.filter) this.denoise(heard, out);
    else if (heard) this.measure(heard);
    return true;
  }

  measure(heard) {
    for (const sample of heard) this.power += sample * sample;
    this.samples += heard.length;
    if (this.samples >= sampleRate / 100) this.tell();
  }

  denoise(heard, out) {
    const { filter, length, clean } = this;
    // Anew each time, as the filter's memory may have moved.
    let block = new Float32Array(filter.memory.buffer, filter.block(), length);
    for (let i = 0; i < out.length; i++) {
      const sample = heard?.[i] ?? 0;
      out[i] = clean[this.samples];
      block[this.samples] = sample;
      this.power += sample * sample;
      if (++this.samples < length) continue;
      if (this.deep) this.send(block);
      const speech = filter.filter();
      block = new Float32Array(filter.memory.buffer, filter.block(), length);
      this.strong[this.number % this.strong.length].set(block);
      clean.set((this.deep && this.deepened()) ?? block);
      this.number++;
      this.tell(speech);
    }
  }

  send(block) {
    const { deep } = this;
    if (deep.out >= MOST_OUT) deep.waits = true;
    else if (deep.out === 0) deep.waits = false;
    if (deep.waits) return;
    deep.out++;
    const copy = block.slice();
    deep.port.postMessage([this.number, copy], [copy.buffer]);
  }

  // What the strongest filter made of an earlier block, or, if that is late,
  // what the first made of the same sound; none while it has just begun.
  deepened() {
    const { deep, number, strong } = this;
    const due = number - deep.spare;
    if (due < deep.since + LATER) return null;
    const block = deep.back.get(due);
    deep.back.forEach((_, old) => old <= due && deep.back.delete(old));
    deep.ahead = Math.min(deep.ahead, deep.latest - due);
    if (!block && deep.spare === MOST_SPARE) deep.late++;
    else if (!block) deep.spare++;
    else if (deep.shorten && block.every((sample) => Math.abs(sample) < QUIET)) {
      deep.spare--;
      deep.shorten = false;
    }
    if (++deep.watched === WATCHED) {
      if (deep.late > MOST_LATE) this.port.postMessage({ notDeep: "slow" });
      deep.shorten = deep.ahead > 1 && deep.spare > SPARE;
      deep.watched = deep.late = 0;
      deep.ahead = Infinity;
    }
    return block ?? strong[(due - LATER) % strong.length];
  }

  tell(speech) {
    this.port.postMessage([10 * Math.log10(this.power / this.samples), currentTime * 1000, speech]);
    this.power = this.samples = 0;
  }
}

registerProcessor("meter", Meter);
