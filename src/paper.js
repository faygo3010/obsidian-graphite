// Paper grain, made once in a canvas so the plugin needs no image files or network.

let cached = null;

export function paperGrainUrl() {
  if (cached) return cached;
  const size = 220;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  for (let i = 0; i < image.data.length; i += 4) {
    const fibre = Math.random() < 0.015 ? 40 : 0;
    const v = 128 + (Math.random() - 0.5) * 70 - fibre;
    image.data[i] = v;
    image.data[i + 1] = v;
    image.data[i + 2] = v;
    image.data[i + 3] = 26;
  }
  ctx.putImageData(image, 0, 0);
  cached = canvas.toDataURL('image/png');
  return cached;
}

export const THEMES = Object.freeze({
  paper: { ink: [0.13, 0.13, 0.14], cls: 'graphite-paper' },
  slate: { ink: [0.91, 0.9, 0.87], cls: 'graphite-slate' },
});
