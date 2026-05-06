// Browser-side audio denoiser + normalizer.
//
// Uses Web Audio's OfflineAudioContext to:
//  1. Decode any browser-supported audio file (mp3/wav/m4a/webm/ogg/flac).
//  2. Down-mix to mono and resample to 16 kHz (ideal for Whisper/Gemini).
//  3. Apply a cleanup chain: high-pass (rumble/hum) → low-pass (hiss above
//     speech band) → dynamics compressor (level + transient control).
//  4. Re-encode to a 16-bit PCM WAV file ready for upload.
//
// This is a pragmatic in-browser denoise — not a neural model, but it
// removes the bulk of fan/AC rumble, hum, and hiss while normalizing
// loudness, which markedly improves transcription quality.

const TARGET_SAMPLE_RATE = 16000;

export type DenoiseProgress = (stage: string) => void;

/** Decode an arbitrary audio file the browser supports into an AudioBuffer. */
async function decodeFile(file: File): Promise<AudioBuffer> {
  const arrayBuf = await file.arrayBuffer();
  // A throwaway AudioContext just for decoding.
  const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
  try {
    return await ctx.decodeAudioData(arrayBuf.slice(0));
  } finally {
    ctx.close();
  }
}

/** Run the denoise chain against an AudioBuffer offline. */
async function renderClean(input: AudioBuffer): Promise<AudioBuffer> {
  const duration = input.duration;
  const offline = new OfflineAudioContext(
    1, // mono out
    Math.ceil(duration * TARGET_SAMPLE_RATE),
    TARGET_SAMPLE_RATE,
  );

  const src = offline.createBufferSource();
  src.buffer = input;

  // High-pass: remove low-frequency rumble, AC hum, plosives below speech.
  const highpass = offline.createBiquadFilter();
  highpass.type = "highpass";
  highpass.frequency.value = 90;
  highpass.Q.value = 0.7;

  // Notch around 50/60 Hz mains hum (covered by HP, but a gentle dip helps).
  const notch = offline.createBiquadFilter();
  notch.type = "notch";
  notch.frequency.value = 60;
  notch.Q.value = 8;

  // Low-pass: trim hiss above intelligible speech band.
  const lowpass = offline.createBiquadFilter();
  lowpass.type = "lowpass";
  lowpass.frequency.value = 7500;
  lowpass.Q.value = 0.7;

  // Compressor: tame peaks, lift quiet voices.
  const comp = offline.createDynamicsCompressor();
  comp.threshold.value = -28;
  comp.knee.value = 24;
  comp.ratio.value = 3;
  comp.attack.value = 0.005;
  comp.release.value = 0.18;

  // Output gain to recover headroom after compression.
  const makeup = offline.createGain();
  makeup.gain.value = 1.4;

  src.connect(highpass);
  highpass.connect(notch);
  notch.connect(lowpass);
  lowpass.connect(comp);
  comp.connect(makeup);
  makeup.connect(offline.destination);

  src.start(0);
  return offline.startRendering();
}

/** Encode a mono AudioBuffer to a 16-bit PCM WAV blob. */
function encodeWav(buffer: AudioBuffer): Blob {
  const samples = buffer.getChannelData(0);
  const sampleRate = buffer.sampleRate;
  const numChannels = 1;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples.length * bytesPerSample;
  const bufferSize = 44 + dataSize;
  const ab = new ArrayBuffer(bufferSize);
  const view = new DataView(ab);

  function writeStr(offset: number, str: string) {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  }

  // RIFF header
  writeStr(0, "RIFF");
  view.setUint32(4, bufferSize - 8, true);
  writeStr(8, "WAVE");
  // fmt chunk
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bytesPerSample * 8, true);
  // data chunk
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  // PCM samples (clip + convert)
  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    let s = samples[i];
    if (s > 1) s = 1;
    else if (s < -1) s = -1;
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Blob([ab], { type: "audio/wav" });
}

/**
 * Denoise + normalize an audio file in the browser.
 * Returns a new File (16 kHz mono WAV) ready for upload.
 *
 * If anything fails (unsupported codec, decoder error), returns the
 * original file unchanged so the upload still proceeds.
 */
export async function denoiseAudioFile(
  file: File,
  onProgress?: DenoiseProgress,
): Promise<File> {
  try {
    onProgress?.("Decoding audio…");
    const decoded = await decodeFile(file);
    onProgress?.("Cleaning noise…");
    const cleaned = await renderClean(decoded);
    onProgress?.("Encoding…");
    const wav = encodeWav(cleaned);
    const baseName = file.name.replace(/\.[^.]+$/, "");
    return new File([wav], `${baseName}-clean.wav`, { type: "audio/wav" });
  } catch (err) {
    console.warn("[denoise] failed, falling back to original file", err);
    return file;
  }
}
