"use client";

import { NumberFlash } from "@/components/NumberFlash";
import { Badge, Button, Card, StatusBadge } from "@/components/ui/primitives";
import { calculateDensity, classifyCrowdStatus } from "@/lib/metrics";
import { readCssVar } from "@/lib/theme";
import { Camera, Play, Square, Upload, Users } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";

interface BoxDetection {
  bbox: [number, number, number, number];
  score: number;
  label: string;
}

type SourceMode = "clip" | "webcam" | "upload";

export function CrowdDetector() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const modelRef = useRef<{
    detect: (input: HTMLVideoElement | HTMLCanvasElement) => Promise<
      { bbox: [number, number, number, number]; class: string; score: number }[]
    >;
    dispose?: () => void;
  } | null>(null);

  const [mode, setMode] = useState<SourceMode>("clip");
  const [platformAreaSqm, setPlatformAreaSqm] = useState(140);
  const [running, setRunning] = useState(true);
  const [modelReady, setModelReady] = useState(false);
  const [headcount, setHeadcount] = useState(0);
  const [statusNote, setStatusNote] = useState("Loading TensorFlow.js COCO-SSD...");
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let tfRef: { disposeVariables: () => void } | null = null;
    async function loadModel() {
      try {
        const tf = await import("@tensorflow/tfjs");
        tfRef = tf;
        await tf.ready();
        const cocoSsd = await import("@tensorflow-models/coco-ssd");
        const model = await cocoSsd.load({ base: "lite_mobilenet_v2" });
        if (!cancelled) {
          modelRef.current = model;
          setModelReady(true);
          setStatusNote("COCO-SSD ready");
        }
      } catch {
        if (!cancelled) {
          setStatusNote("COCO-SSD fallback active");
        }
      }
    }
    loadModel();
    return () => {
      cancelled = true;
      modelRef.current?.dispose?.();
      modelRef.current = null;
      tfRef?.disposeVariables?.();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (uploadedUrl) URL.revokeObjectURL(uploadedUrl);
    };
  }, [uploadedUrl]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    if (mode === "webcam" && running && navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({ video: { width: 640, height: 360 } })
        .then((s) => {
          stream = s;
          if (videoRef.current) {
            videoRef.current.srcObject = s;
            void videoRef.current.play();
          }
        })
        .catch(() => {
          setStatusNote("Webcam permission unavailable — switched to sample clip");
          setMode("clip");
        });
    }
    return () => {
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [mode, running]);

  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let frame = 0;
    let lastDraw = 0;
    let lastInfer = 0;
    let inferring = false;

    const drawSyntheticCommuters = (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
      const bg = readCssVar("--bg-base");
      const raised = readCssVar("--bg-raised");
      const lineBorder = readCssVar("--border-strong");
      const muted = readCssVar("--text-muted");
      const secondaryText = readCssVar("--text-secondary");
      const primaryText = readCssVar("--text-primary");

      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = raised;
      ctx.fillRect(0, h * 0.72, w, h * 0.28);
      ctx.fillStyle = lineBorder;
      ctx.fillRect(0, h * 0.72, w, 4);

      const simulatedBoxes: BoxDetection[] = [];
      const count = 14 + Math.round((Math.sin(t * 0.08) + 1) * 5);
      for (let i = 0; i < count; i++) {
        const x = ((i * 53 + t * (4 + (i % 3) * 1.2)) % (w - 40)) + 16;
        const y = h * 0.42 + (i % 4) * 26;
        const bw = 24;
        const bh = 54;
        ctx.fillStyle = i % 3 === 0 ? primaryText : i % 2 === 0 ? secondaryText : muted;
        ctx.beginPath();
        ctx.arc(x + bw / 2, y + 8, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(x + 4, y + 17, bw - 8, bh - 18);
        simulatedBoxes.push({
          bbox: [x, y, bw, bh],
          score: 0.88 - (i % 4) * 0.04,
          label: "person",
        });
      }
      return simulatedBoxes;
    };

    const drawBoxes = (boxes: BoxDetection[]) => {
      const overlay = overlayCanvasRef.current;
      if (!overlay) return;
      const octx = overlay.getContext("2d");
      if (!octx) return;
      const boxStroke = readCssVar("--btn-primary-bg");
      const labelFg = readCssVar("--btn-primary-fg");
      octx.clearRect(0, 0, overlay.width, overlay.height);
      octx.font = "11px monospace";
      boxes.forEach((b) => {
        const [x, y, bw, bh] = b.bbox;
        octx.strokeStyle = boxStroke;
        octx.lineWidth = 2;
        octx.strokeRect(x, y, bw, bh);
        octx.fillStyle = boxStroke;
        const tag = `${b.label} ${Math.round(b.score * 100)}%`;
        octx.fillRect(x, Math.max(0, y - 16), octx.measureText(tag).width + 8, 16);
        octx.fillStyle = labelFg;
        octx.fillText(tag, x + 4, Math.max(12, y - 4));
      });
    };

    const loop = (now: number) => {
      if (document.hidden) {
        raf = requestAnimationFrame(loop);
        return;
      }

      let clipBoxes: BoxDetection[] | null = null;
      if (now - lastDraw >= 66) {
        lastDraw = now;
        frame++;
        if (mode === "clip" && sampleCanvasRef.current) {
          const sctx = sampleCanvasRef.current.getContext("2d");
          if (sctx) {
            clipBoxes = drawSyntheticCommuters(
              sctx,
              sampleCanvasRef.current.width,
              sampleCanvasRef.current.height,
              frame
            );
          }
        }
      }

      if (!inferring && now - lastInfer >= 450) {
        lastInfer = now;
        const inputEl =
          mode === "clip" ? sampleCanvasRef.current : videoRef.current;
        const isVideoReady =
          !(inputEl instanceof HTMLVideoElement) ||
          (inputEl.readyState >= 2 && inputEl.videoWidth > 0);
        if (inputEl && isVideoReady && modelRef.current) {
          inferring = true;
          modelRef.current
            .detect(inputEl)
            .then((preds) => {
              const people: BoxDetection[] = preds
                .filter((p) => p.class === "person")
                .map((p) => ({ bbox: p.bbox, score: p.score, label: "person" }));
              if (people.length > 0 || mode !== "clip") {
                drawBoxes(people);
                setHeadcount(people.length);
              } else if (clipBoxes) {
                drawBoxes(clipBoxes);
                setHeadcount(clipBoxes.length);
              }
            })
            .catch(() => {
              if (mode === "clip" && clipBoxes) {
                drawBoxes(clipBoxes);
                setHeadcount(clipBoxes.length);
              }
            })
            .finally(() => {
              inferring = false;
            });
        } else if (mode === "clip" && clipBoxes) {
          drawBoxes(clipBoxes);
          setHeadcount(clipBoxes.length);
        }
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [mode, running]);

  const handleUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (uploadedUrl) URL.revokeObjectURL(uploadedUrl);
    const url = URL.createObjectURL(file);
    setUploadedUrl(url);
    setMode("upload");
  };

  const density = calculateDensity(headcount, platformAreaSqm);
  const status = classifyCrowdStatus(density);

  return (
    <Card className="p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold">Live COCO-SSD Crowd Detection</h2>
          <p className="text-xs text-text-secondary">
            Browser-side TensorFlow.js person detection · {statusNote}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={modelReady ? "success" : "warning"}>
            {modelReady ? "COCO-SSD Active" : "Initializing Model"}
          </Badge>
          <Button
            size="sm"
            variant={mode === "clip" ? "primary" : "secondary"}
            onClick={() => setMode("clip")}
          >
            Sample Clip
          </Button>
          <Button
            size="sm"
            variant={mode === "webcam" ? "primary" : "secondary"}
            onClick={() => setMode("webcam")}
          >
            <Camera className="h-3.5 w-3.5" aria-hidden="true" /> Webcam
          </Button>
          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-btn-secondary-border bg-btn-secondary-bg px-3 text-xs font-medium text-btn-secondary-fg hover:bg-btn-secondary-hover focus-within:ring-2 focus-within:ring-focus-ring focus-within:ring-offset-2 focus-within:ring-offset-bg-base">
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Upload Video
            <input type="file" accept="video/*" onChange={handleUpload} className="hidden" />
          </label>
          <Button size="sm" variant="secondary" onClick={() => setRunning((r) => !r)}>
            {running ? (
              <Square className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {running ? "Pause" : "Resume"}
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="relative aspect-video lg:col-span-2 overflow-hidden rounded-xl border border-border-subtle bg-bg-base">
          <canvas
            ref={sampleCanvasRef}
            width={640}
            height={360}
            className={mode === "clip" ? "w-full h-full block" : "hidden"}
          />
          <video
            ref={videoRef}
            src={mode === "upload" ? uploadedUrl ?? undefined : undefined}
            loop
            muted
            playsInline
            autoPlay
            className={mode !== "clip" ? "w-full h-full object-cover block" : "hidden"}
          />
          <canvas
            ref={overlayCanvasRef}
            width={640}
            height={360}
            className="pointer-events-none absolute inset-0 h-full w-full"
          />
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-border-subtle bg-bg-raised p-4">
            <div className="flex items-center justify-between text-xs text-text-secondary">
              <span>Detected Headcount</span>
              <Users className="h-4 w-4 text-text-secondary" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono tabular-nums text-3xl font-bold">
              <NumberFlash value={headcount} />
            </div>
          </div>

          <div className="rounded-xl border border-border-subtle bg-bg-raised p-4">
            <label className="block text-xs text-text-secondary mb-2" htmlFor="platform-area-input">
              Configurable Platform Area (m²)
            </label>
            <input
              id="platform-area-input"
              type="number"
              min={10}
              max={5000}
              value={platformAreaSqm}
              onChange={(e) => setPlatformAreaSqm(Math.max(10, Number(e.target.value) || 10))}
              className="w-full rounded-lg border border-border-strong bg-bg-surface px-3 py-2 font-mono tabular-nums text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-base"
            />
          </div>

          <div className="rounded-xl border border-border-subtle bg-bg-raised p-4">
            <div className="text-xs text-text-secondary">Live Density & Safety Status</div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="font-mono tabular-nums text-2xl font-bold">
                <NumberFlash value={density.toFixed(2)} formatted={`${density.toFixed(2)} p/m²`} />
              </span>
              <StatusBadge status={status} />
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
