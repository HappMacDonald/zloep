// Single place to tune what new things look like. Edit freely.
export const DEFAULTS = {
  durationMs: 2000,           // used when a new clip starts at/after the project end
  caption: {
    text: 'Caption',
    fontFamily: 'sans-serif',
    fontSize: 32,
    fontWeight: 'bold',
    fill: '#ffffff',
    outline: { color: '#000000', width: 4 },
    shadow: null,
    margin: 16,               // px from left/bottom edge
  },
  rect: {
    fill: '#000000',
    alpha: 0.5,
    width: 200,
    height: 100,
  },
  // What ticking the Outline / Shadow checkbox in the Controls tab writes (copy before use).
  outlineOn: { color: '#000000', width: 4 },
  shadowOn: { color: '#000000', blur: 4, dx: 2, dy: 2 },
};
