import { useEffect, useRef } from "react";

/** Live waveform from a MediaStream using Web Audio analyser. */
export function LiveWaveform({ stream, color = "#a78bfa" }: { stream: MediaStream | null; color?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!stream || !canvasRef.current) return;
    const ctx = new AudioContext();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    const canvas = canvasRef.current;
    const c = canvas.getContext("2d")!;

    const draw = () => {
      analyser.getByteFrequencyData(data);
      const { width, height } = canvas;
      c.clearRect(0, 0, width, height);
      const barW = width / data.length;
      for (let i = 0; i < data.length; i++) {
        const v = data[i] / 255;
        const h = Math.max(2, v * height * 0.95);
        c.fillStyle = color;
        c.globalAlpha = 0.35 + v * 0.65;
        c.fillRect(i * barW, (height - h) / 2, barW * 0.7, h);
      }
      rafRef.current = requestAnimationFrame(draw);
    };
    draw();

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      source.disconnect();
      ctx.close();
    };
  }, [stream, color]);

  return <canvas ref={canvasRef} width={600} height={80} className="h-16 w-full rounded-md" />;
}

/** Static bars placeholder waveform for non-live cards. */
export function StaticWaveform({ seed = 42 }: { seed?: number }) {
  const bars = Array.from({ length: 40 }, (_, i) => {
    const x = Math.sin((i + seed) * 1.3) * 0.5 + 0.5;
    return 20 + x * 70;
  });
  return (
    <div className="flex h-12 w-full items-center gap-[3px]">
      {bars.map((h, i) => (
        <div
          key={i}
          className="flex-1 rounded-full bg-primary/40"
          style={{ height: `${h}%` }}
        />
      ))}
    </div>
  );
}
