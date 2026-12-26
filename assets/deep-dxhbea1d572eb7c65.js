// Runs the strongest noise filter (crates/denoise-deep) in a thread of its
// own. It takes too much at a time for the one where the browser makes sound,
// in which whatever is late is a gap; meter.js, which runs there, sends the
// sound here in blocks and gets them back without the noise.

// Browsers begin with code that is quick to make and slow to run, and make
// better of what is used much. This many blocks have it done beforehand.
const PRACTICE = 150;

onmessage = ({ data: { program, port } }) => {
  const { exports: filter } = new WebAssembly.Instance(program, {});
  filter.load();
  // Anew each time, as the filter's memory may have moved.
  const place = () => new Float32Array(filter.memory.buffer, filter.block(), filter.block_length());
  for (let i = 0; i < PRACTICE; i++) {
    place().forEach((_, at, block) => (block[at] = (Math.random() - 0.5) / 500));
    filter.filter();
  }
  port.onmessage = ({ data: [number, block] }) => {
    place().set(block);
    filter.filter();
    block.set(place());
    port.postMessage([number, block], [block.buffer]);
  };
  port.postMessage("ready");
};
