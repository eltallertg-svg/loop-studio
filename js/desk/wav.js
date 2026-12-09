// Codifica canales Float32 (−1..1) en un archivo WAV PCM de 16 o 24 bits.
export function encodeWav(channels, sampleRate, bits = 16, dither = true) {
  const nch = channels.length, len = channels[0].length, bps = bits / 8;
  const ab = new ArrayBuffer(44 + len * nch * bps), v = new DataView(ab);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + len * nch * bps, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, nch, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * nch * bps, true); v.setUint16(32, nch * bps, true); v.setUint16(34, bits, true);
  str(36, 'data'); v.setUint32(40, len * nch * bps, true);
  const max = bits === 24 ? 8388607 : 32767;
  let o = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < nch; c++) {
      let x = Math.max(-1, Math.min(1, channels[c][i])) * max;
      if (dither && bits === 16) x += Math.random() - Math.random();
      x = Math.max(-max, Math.min(max, Math.round(x)));
      if (bits === 24) { v.setUint8(o, x & 255); v.setUint8(o + 1, (x >> 8) & 255); v.setInt8(o + 2, x >> 16); o += 3; }
      else { v.setInt16(o, x, true); o += 2; }
    }
  }
  return ab;
}
