import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { FileText, Move, Rotate3d, RotateCw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { UiSoundKind } from '../game/binauralAudio';
import { PaperInspectSpec } from '../game/types';

interface PaperInspectModalProps {
  spec: PaperInspectSpec;
  onPlaySound: (kind: UiSoundKind) => void;
  onClose: () => void;
}

type PaperDragMode = 'move' | 'rotate';

const SHEET_CANVAS_W = 1024;
const SHEET_CANVAS_H = 1365;
const MIN_ZOOM = 1;
const MAX_ZOOM = 2.4;
const ZOOM_STEP = 0.28;
const DEFAULT_TILT = { x: -0.04, y: 0 };

function clampPan(pan: { x: number; y: number }, zoom: number): { x: number; y: number } {
  const extra = Math.max(0, zoom - 1);
  const maxPanX = 0.72 + extra * 1.15;
  const maxPanY = 0.92 + extra * 1.38;
  return {
    x: THREE.MathUtils.clamp(pan.x, -maxPanX, maxPanX),
    y: THREE.MathUtils.clamp(pan.y, -maxPanY, maxPanY),
  };
}

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawAgedSheetBase(ctx: CanvasRenderingContext2D, isBack: boolean): void {
  const grad = ctx.createLinearGradient(0, 0, SHEET_CANVAS_W, SHEET_CANVAS_H);
  if (isBack) {
    grad.addColorStop(0, '#dfd4bb');
    grad.addColorStop(0.5, '#eae0ca');
    grad.addColorStop(1, '#d3c5a6');
  } else {
    grad.addColorStop(0, '#efe7d3');
    grad.addColorStop(0.55, '#e8dec5');
    grad.addColorStop(1, '#d8cab0');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, SHEET_CANVAS_W, SHEET_CANVAS_H);

  // Fine paper grain & foxing speckles
  for (let i = 0; i < 1600; i += 1) {
    const x = ((i * 137) % 1009) + (i % 15);
    const y = ((i * 251) % 1349) + (i % 17);
    ctx.fillStyle =
      i % 4 === 0 ? 'rgba(98, 74, 46, 0.055)' : 'rgba(130, 102, 68, 0.032)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle horizontal fold crease across middle
  const creaseY = Math.round(SHEET_CANVAS_H * 0.5);
  const creaseGrad = ctx.createLinearGradient(0, creaseY - 12, 0, creaseY + 12);
  creaseGrad.addColorStop(0, 'rgba(72, 54, 34, 0)');
  creaseGrad.addColorStop(0.5, 'rgba(72, 54, 34, 0.11)');
  creaseGrad.addColorStop(1, 'rgba(72, 54, 34, 0)');
  ctx.fillStyle = creaseGrad;
  ctx.fillRect(0, creaseY - 12, SHEET_CANVAS_W, 24);

  // Faint water/coffee stain ring near bottom edge
  ctx.save();
  ctx.strokeStyle = 'rgba(122, 82, 40, 0.09)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(isBack ? 240 : 810, isBack ? 320 : 1140, 88, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Outer hospital stationery hairline border
  ctx.strokeStyle = 'rgba(66, 52, 36, 0.24)';
  ctx.lineWidth = 2;
  ctx.strokeRect(46, 46, SHEET_CANVAS_W - 92, SHEET_CANVAS_H - 92);
}

function drawFrontPaperTexture(
  canvas: HTMLCanvasElement,
  spec: PaperInspectSpec
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  drawAgedSheetBase(ctx, false);

  const padX = 86;
  const maxW = SHEET_CANVAS_W - padX * 2;
  let y = 104;

  // Institutional header
  ctx.fillStyle = '#5e231c';
  ctx.font = '600 20px "IBM Plex Mono", monospace';
  ctx.fillText(spec.header, padX, y);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#3b3024';
  ctx.fillText(spec.code.toUpperCase(), SHEET_CANVAS_W - padX, y);
  ctx.textAlign = 'left';

  y += 20;
  ctx.strokeStyle = 'rgba(94, 35, 28, 0.45)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(SHEET_CANVAS_W - padX, y);
  ctx.stroke();

  // Optional rubber stamp
  if (spec.stampText) {
    ctx.save();
    ctx.translate(SHEET_CANVAS_W - 228, 222);
    ctx.rotate(-0.18);
    ctx.strokeStyle = 'rgba(153, 27, 27, 0.72)';
    ctx.lineWidth = 4;
    ctx.strokeRect(-146, -28, 292, 54);
    ctx.fillStyle = 'rgba(153, 27, 27, 0.78)';
    ctx.font = '600 21px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(spec.stampText.toUpperCase(), 0, 7);
    ctx.restore();
    ctx.textAlign = 'left';
  }

  // Document Title
  y += 66;
  ctx.fillStyle = '#17130f';
  ctx.font = '700 44px "Cormorant Garamond", Georgia, serif';
  for (const line of wrapCanvasLines(ctx, spec.title, maxW - 180)) {
    ctx.fillText(line, padX, y);
    y += 50;
  }

  // Metadata row
  const metaParts = [spec.subtitle, spec.date, spec.author].filter(Boolean);
  if (metaParts.length > 0) {
    y += 6;
    ctx.fillStyle = '#4e4133';
    ctx.font = '500 18px "IBM Plex Mono", monospace';
    for (const line of wrapCanvasLines(ctx, metaParts.join('  ·  '), maxW)) {
      ctx.fillText(line, padX, y);
      y += 26;
    }
  }

  y += 14;
  ctx.strokeStyle = 'rgba(59, 48, 36, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(SHEET_CANVAS_W - padX, y);
  ctx.stroke();

  // Body paragraphs (adaptive scale so long notes never clip past maxBodyY)
  const bodyStartY = y + 48;
  const maxBodyY = spec.frontHandwrittenNote ? SHEET_CANVAS_H - 274 : SHEET_CANVAS_H - 110;
  const availableBodyH = Math.max(200, maxBodyY - bodyStartY);

  const measureFrontBodyHeight = (fontSize: number): number => {
    const lineH = Math.round(fontSize * 1.32);
    const monoFontSize = Math.max(18, fontSize - 3);
    const monoLineH = Math.round(monoFontSize * 1.38);
    const paraGap = Math.round(fontSize * 0.56);
    let total = 0;
    for (const para of spec.frontBody) {
      if (para.trim() === '---') {
        total += Math.round(fontSize * 0.9);
        continue;
      }
      const isCodeCallout =
        para.includes('3  -  8') ||
        para.includes('1  -  4') ||
        para.includes('[ 3 8 1 4 ]');
      ctx.font = isCodeCallout
        ? `600 ${monoFontSize}px "IBM Plex Mono", monospace`
        : `500 ${fontSize}px "Cormorant Garamond", Georgia, serif`;
      const lines = wrapCanvasLines(ctx, para, maxW);
      total += lines.length * (isCodeCallout ? monoLineH : lineH) + paraGap;
    }
    return total;
  };

  let bodyFontSize = 28;
  while (bodyFontSize > 19 && measureFrontBodyHeight(bodyFontSize) > availableBodyH) {
    bodyFontSize -= 1;
  }
  const bodyLineH = Math.round(bodyFontSize * 1.32);
  const monoFontSize = Math.max(18, bodyFontSize - 3);
  const monoLineH = Math.round(monoFontSize * 1.38);
  const paraGap = Math.round(bodyFontSize * 0.56);

  y = bodyStartY;
  ctx.fillStyle = '#1f1a14';

  for (const para of spec.frontBody) {
    if (para.trim() === '---') {
      const ruleY = y + Math.round(bodyFontSize * 0.12);
      ctx.strokeStyle = 'rgba(94, 35, 28, 0.34)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(padX, ruleY);
      ctx.lineTo(SHEET_CANVAS_W - padX, ruleY);
      ctx.stroke();
      y += Math.round(bodyFontSize * 0.9);
      continue;
    }
    const isCodeCallout =
      para.includes('3  -  8') ||
      para.includes('1  -  4') ||
      para.includes('[ 3 8 1 4 ]');
    ctx.font = isCodeCallout
      ? `600 ${monoFontSize}px "IBM Plex Mono", monospace`
      : `500 ${bodyFontSize}px "Cormorant Garamond", Georgia, serif`;
    ctx.fillStyle = isCodeCallout ? '#6b1c15' : '#1f1a14';
    const lines = wrapCanvasLines(ctx, para, maxW);
    for (const line of lines) {
      if (y > maxBodyY) break;
      ctx.fillText(line, padX, y);
      y += isCodeCallout ? monoLineH : bodyLineH;
    }
    if (y > maxBodyY) break;
    y += paraGap;
  }

  // Handwritten margin / bottom ink note
  if (spec.frontHandwrittenNote) {
    const noteY = Math.max(y + 12, SHEET_CANVAS_H - 242);
    ctx.fillStyle = 'rgba(26, 40, 74, 0.06)';
    ctx.fillRect(padX - 10, noteY - 26, maxW + 20, 152);
    ctx.strokeStyle = 'rgba(26, 40, 74, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(padX - 10, noteY - 26, maxW + 20, 152);

    ctx.fillStyle = '#16284c';
    ctx.font = '600 32px "Caveat", "Cormorant Garamond", cursive';
    let ny = noteY + 18;
    for (const line of wrapCanvasLines(ctx, spec.frontHandwrittenNote, maxW - 12).slice(0, 3)) {
      ctx.fillText(line, padX + 6, ny);
      ny += 38;
    }
  }

  ctx.fillStyle = '#6c5a46';
  ctx.font = '500 16px "IBM Plex Mono", monospace';
  ctx.fillText('ARCHIVAL EVIDENCE · DRAG TO ROTATE · TAP FLIP', padX, SHEET_CANVAS_H - 64);
}

function drawBackPaperTexture(
  canvas: HTMLCanvasElement,
  spec: PaperInspectSpec
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  drawAgedSheetBase(ctx, true);

  const padX = 96;
  const maxW = SHEET_CANVAS_W - padX * 2;
  let y = 148;

  ctx.fillStyle = '#5e231c';
  ctx.font = '600 20px "IBM Plex Mono", monospace';
  ctx.fillText(`${spec.code.toUpperCase()} · REVERSE SIDE`, padX, y);

  y += 22;
  ctx.strokeStyle = 'rgba(94, 35, 28, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(SHEET_CANVAS_W - padX, y);
  ctx.stroke();

  y += 66;
  const backLines = spec.backBody ?? [];
  const isThermalStrip =
    Boolean(spec.backTitle?.toUpperCase().includes('TELEMETRY')) ||
    backLines.some((line) => line.includes('[AUTO-PRINT') || line.includes('|  HR:'));

  if (isThermalStrip) {
    // Clipped thermal-paper ECG telemetry strip in crisp monospace
    ctx.fillStyle = '#2d261e';
    ctx.font = '700 24px "IBM Plex Mono", monospace';
    for (const line of wrapCanvasLines(ctx, spec.backTitle ?? 'TELEMETRY STRIP', maxW)) {
      ctx.fillText(line, padX, y);
      y += 32;
    }
    y += 24;

    const stripPadX = 24;
    const stripX = padX - 18;
    const stripW = maxW + 36;
    const stripH = Math.min(680, Math.max(260, backLines.length * 52 + 80));

    // Faint paper clip strip backing
    ctx.fillStyle = '#f5f2ea';
    ctx.fillRect(stripX, y, stripW, stripH);
    ctx.strokeStyle = 'rgba(130, 56, 48, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(stripX, y, stripW, stripH);

    // Subtle ECG grid lines across thermal paper
    ctx.strokeStyle = 'rgba(176, 86, 78, 0.14)';
    ctx.lineWidth = 1;
    for (let gx = stripX + 20; gx < stripX + stripW; gx += 20) {
      ctx.beginPath();
      ctx.moveTo(gx, y);
      ctx.lineTo(gx, y + stripH);
      ctx.stroke();
    }
    for (let gy = y + 20; gy < y + stripH; gy += 20) {
      ctx.beginPath();
      ctx.moveTo(stripX, gy);
      ctx.lineTo(stripX + stripW, gy);
      ctx.stroke();
    }

    let ty = y + 52;
    for (const line of backLines) {
      const isAlert =
        line.includes('ASYSTOLE') ||
        line.includes('FLATLINE') ||
        line.includes('REMOTE ALARM');
      const isHeader = line.startsWith('[AUTO-PRINT');
      const isFooter = line.startsWith('(Strip ends');
      ctx.font = isHeader
        ? '600 18px "IBM Plex Mono", monospace'
        : isFooter
          ? 'italic 18px "Cormorant Garamond", Georgia, serif'
          : isAlert
            ? '700 18px "IBM Plex Mono", monospace'
            : '500 18px "IBM Plex Mono", monospace';
      ctx.fillStyle = isAlert ? '#8a1c14' : isHeader ? '#4a3d31' : '#1e1b18';
      ctx.fillText(line, stripX + stripPadX, ty);
      ty += isHeader ? 48 : isFooter ? 42 : 44;
      if (ty > y + stripH - 18) break;
    }
  } else if (spec.backTitle || backLines.length > 0) {
    ctx.fillStyle = '#1c2438';
    ctx.font = '700 38px "Caveat", "Cormorant Garamond", cursive';
    ctx.fillText(spec.backTitle ?? 'HANDWRITTEN MARGIN NOTES', padX, y);
    y += 58;

    const availBackH = SHEET_CANVAS_H - 125 - y;
    let backFont = 34;
    const measureBack = (fs: number) => {
      ctx.font = `600 ${fs}px "Caveat", "Cormorant Garamond", cursive`;
      const lh = Math.round(fs * 1.24);
      const pg = Math.round(fs * 0.65);
      let total = 0;
      for (const p of backLines) {
        total += wrapCanvasLines(ctx, p, maxW).length * lh + pg;
      }
      return total;
    };
    while (backFont > 24 && measureBack(backFont) > availBackH) {
      backFont -= 2;
    }
    const backLineH = Math.round(backFont * 1.24);
    const backGap = Math.round(backFont * 0.65);

    ctx.font = `600 ${backFont}px "Caveat", "Cormorant Garamond", cursive`;
    ctx.fillStyle = '#192642';
    for (const para of backLines) {
      for (const line of wrapCanvasLines(ctx, para, maxW)) {
        if (y > SHEET_CANVAS_H - 125) break;
        ctx.fillText(line, padX, y);
        y += backLineH;
      }
      y += backGap;
    }
  } else {
    ctx.fillStyle = 'rgba(72, 58, 44, 0.55)';
    ctx.font = 'italic 28px "Cormorant Garamond", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('— Blank Reverse Side —', SHEET_CANVAS_W / 2, SHEET_CANVAS_H / 2);
    ctx.textAlign = 'left';
  }

  ctx.fillStyle = '#6c5a46';
  ctx.font = '500 16px "IBM Plex Mono", monospace';
  ctx.fillText('TAP FLIP TO RETURN TO FRONT', padX, SHEET_CANVAS_H - 64);
}

export const PaperInspectModal: React.FC<PaperInspectModalProps> = ({
  spec,
  onPlaySound,
  onClose,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [zoomPct, setZoomPct] = useState(100);
  const [dragMode, setDragMode] = useState<PaperDragMode>('move');
  const [hasViewOffset, setHasViewOffset] = useState(false);
  const [webglFallback, setWebglFallback] = useState(false);

  const flipTargetRef = useRef(0);
  const tiltTargetRef = useRef({ ...DEFAULT_TILT });
  const panTargetRef = useRef({ x: 0, y: 0 });
  const zoomTargetRef = useRef(1);
  const dragModeRef = useRef<PaperDragMode>('move');
  const stageMetricsRef = useRef({ baseCamDist: 3.8, height: 600 });
  const dragRef = useRef<{ active: boolean; x: number; y: number; mode: PaperDragMode }>({
    active: false,
    x: 0,
    y: 0,
    mode: 'move',
  });
  const pinchRef = useRef<{ dist: number; zoom: number } | null>(null);

  useEffect(() => {
    dragModeRef.current = dragMode;
  }, [dragMode]);

  useEffect(() => {
    panTargetRef.current = { x: 0, y: 0 };
    tiltTargetRef.current = { ...DEFAULT_TILT };
    zoomTargetRef.current = 1;
    setZoomPct(100);
    setHasViewOffset(false);
  }, [spec]);

  const handleToggleFlip = useCallback(() => {
    onPlaySound('page_turn');
    setFlipped((prev) => {
      const next = !prev;
      flipTargetRef.current = next ? Math.PI : 0;
      return next;
    });
  }, [onPlaySound]);

  const applyZoom = useCallback((next: number) => {
    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
    zoomTargetRef.current = clamped;
    panTargetRef.current = clampPan(panTargetRef.current, clamped);
    setZoomPct(Math.round(clamped * 100));
    if (clamped > 1.001) {
      setHasViewOffset(true);
    }
  }, []);

  const resetView = useCallback(() => {
    panTargetRef.current = { x: 0, y: 0 };
    tiltTargetRef.current = { ...DEFAULT_TILT };
    zoomTargetRef.current = 1;
    setZoomPct(100);
    setHasViewOffset(false);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.code === 'KeyE') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.code === 'KeyR' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        handleToggleFlip();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        applyZoom(zoomTargetRef.current + ZOOM_STEP);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        applyZoom(zoomTargetRef.current - ZOOM_STEP);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [applyZoom, handleToggleFlip, onClose]);

  useEffect(() => {
    const container = stageRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFallback(true);
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = false;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFallback(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 25);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();

    const hemiLight = new THREE.HemisphereLight(0xfff1dc, 0x161412, 0.88);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffe9c7, 1.5);
    keyLight.position.set(1.5, 2.4, 3.0);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x95aec8, 0.52);
    rimLight.position.set(-2.2, 1.0, -2.2);
    scene.add(rimLight);

    // Curved paper geometry (slight archival bow & corner flex)
    const sheetW = 1.48;
    const sheetH = 1.98;
    const geom = new THREE.PlaneGeometry(sheetW, sheetH, 20, 26);
    const pos = geom.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const nx = vx / (sheetW * 0.5);
      const ny = vy / (sheetH * 0.5);
      const arch = Math.cos(nx * Math.PI * 0.5) * 0.038;
      const cornerCurl = Math.pow(Math.max(0, nx * ny), 2) * 0.045;
      const ripple = Math.sin(ny * Math.PI) * 0.012;
      pos.setZ(i, arch + ripple - cornerCurl);
    }
    geom.computeVertexNormals();

    const frontCanvas = document.createElement('canvas');
    frontCanvas.width = SHEET_CANVAS_W;
    frontCanvas.height = SHEET_CANVAS_H;
    drawFrontPaperTexture(frontCanvas, spec);

    const backCanvas = document.createElement('canvas');
    backCanvas.width = SHEET_CANVAS_W;
    backCanvas.height = SHEET_CANVAS_H;
    drawBackPaperTexture(backCanvas, spec);

    const frontTex = new THREE.CanvasTexture(frontCanvas);
    frontTex.colorSpace = THREE.SRGBColorSpace;
    frontTex.anisotropy = 4;

    const backTex = new THREE.CanvasTexture(backCanvas);
    backTex.colorSpace = THREE.SRGBColorSpace;
    backTex.anisotropy = 4;

    const frontMat = new THREE.MeshStandardMaterial({
      map: frontTex,
      roughness: 0.86,
      metalness: 0.02,
      side: THREE.FrontSide,
    });
    const backMat = new THREE.MeshStandardMaterial({
      map: backTex,
      roughness: 0.88,
      metalness: 0.02,
      side: THREE.FrontSide,
    });

    const paperGroup = new THREE.Group();
    const frontMesh = new THREE.Mesh(geom, frontMat);
    frontMesh.position.z = 0.0015;
    paperGroup.add(frontMesh);

    const backMesh = new THREE.Mesh(geom, backMat);
    backMesh.rotation.y = Math.PI;
    backMesh.position.z = -0.0015;
    paperGroup.add(backMesh);

    scene.add(paperGroup);

    let baseCamDist = 3.8;
    const resize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      baseCamDist = camera.aspect < 0.85 ? 4.45 : camera.aspect < 1.15 ? 4.05 : 3.55;
      stageMetricsRef.current = { baseCamDist, height: h };
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      applyZoom(zoomTargetRef.current + (e.deltaY < 0 ? 0.16 : -0.16));
    };
    container.addEventListener('wheel', onWheel, { passive: false });

    let curFlip = 0;
    let curTiltX = DEFAULT_TILT.x;
    let curTiltY = DEFAULT_TILT.y;
    let curPanX = 0;
    let curPanY = 0;
    let curZoom = 1;
    let prevTime = performance.now();
    let rafId = 0;

    const animate = (now: number) => {
      const dt = Math.min(0.05, (now - prevTime) / 1000);
      prevTime = now;

      curFlip = THREE.MathUtils.damp(curFlip, flipTargetRef.current, 10, dt);
      curTiltX = THREE.MathUtils.damp(curTiltX, tiltTargetRef.current.x, 12, dt);
      curTiltY = THREE.MathUtils.damp(curTiltY, tiltTargetRef.current.y, 12, dt);
      curPanX = THREE.MathUtils.damp(curPanX, panTargetRef.current.x, 14, dt);
      curPanY = THREE.MathUtils.damp(curPanY, panTargetRef.current.y, 14, dt);
      curZoom = THREE.MathUtils.damp(curZoom, zoomTargetRef.current, 12, dt);

      const floatY = Math.sin(now * 0.0014) * 0.012;
      paperGroup.position.set(curPanX, floatY + curPanY, 0);
      paperGroup.rotation.set(curTiltX, curFlip + curTiltY, 0);

      camera.position.set(0, 0, baseCamDist / curZoom);
      camera.lookAt(0, 0, 0);

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      container.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      geom.dispose();
      frontMat.dispose();
      backMat.dispose();
      frontTex.dispose();
      backTex.dispose();
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, [applyZoom, spec]);

  const applyPanDelta = (dx: number, dy: number) => {
    const { baseCamDist, height } = stageMetricsRef.current;
    const zoom = zoomTargetRef.current;
    const visibleHeight = 2 * (baseCamDist / zoom) * Math.tan(THREE.MathUtils.degToRad(32) / 2);
    const unitsPerPx = visibleHeight / Math.max(1, height);
    panTargetRef.current = clampPan(
      {
        x: panTargetRef.current.x + dx * unitsPerPx,
        y: panTargetRef.current.y - dy * unitsPerPx,
      },
      zoom
    );
    setHasViewOffset(true);
  };

  const applyTiltDelta = (dx: number, dy: number, sensitivity: number) => {
    tiltTargetRef.current.y = THREE.MathUtils.clamp(
      tiltTargetRef.current.y + dx * sensitivity,
      -0.85,
      0.85
    );
    tiltTargetRef.current.x = THREE.MathUtils.clamp(
      tiltTargetRef.current.x + dy * sensitivity,
      -0.72,
      0.72
    );
    setHasViewOffset(true);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    const mode: PaperDragMode = e.button === 2 || e.shiftKey ? 'rotate' : dragModeRef.current;
    dragRef.current = { active: true, x: e.clientX, y: e.clientY, mode };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer id
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.x;
      const dy = e.clientY - dragRef.current.y;
      dragRef.current.x = e.clientX;
      dragRef.current.y = e.clientY;
      if (dragRef.current.mode === 'move') {
        applyPanDelta(dx, dy);
      } else {
        applyTiltDelta(dx, dy, 0.007);
      }
    } else if (dragModeRef.current === 'rotate') {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
        tiltTargetRef.current.x = THREE.MathUtils.clamp(-0.04 + ny * 0.12, -0.72, 0.72);
        tiltTargetRef.current.y = THREE.MathUtils.clamp(nx * 0.16, -0.85, 0.85);
      }
    }
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length >= 2) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      pinchRef.current = {
        dist: Math.max(12, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY)),
        zoom: zoomTargetRef.current,
      };
      return;
    }
    const t = e.changedTouches[0];
    if (t) {
      dragRef.current = { active: true, x: t.clientX, y: t.clientY, mode: dragModeRef.current };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length >= 2 && pinchRef.current) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.max(12, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
      applyZoom(pinchRef.current.zoom * (dist / pinchRef.current.dist));
      return;
    }
    if (e.touches.length === 1 && dragRef.current.active) {
      const t = e.touches[0];
      const dx = t.clientX - dragRef.current.x;
      const dy = t.clientY - dragRef.current.y;
      dragRef.current.x = t.clientX;
      dragRef.current.y = t.clientY;
      if (dragRef.current.mode === 'move') {
        applyPanDelta(dx, dy);
      } else {
        applyTiltDelta(dx, dy, 0.008);
      }
    }
  };

  const handleTouchEnd = () => {
    dragRef.current.active = false;
    pinchRef.current = null;
  };

  return (
    <div className="fixed inset-0 z-30 flex h-[100dvh] w-[100dvw] flex-col bg-[#060807]/95 text-[#E6EFE7]">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[#1E2620] bg-[#0A0D0B] px-3 py-2 sm:px-5 sm:py-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 shrink-0 text-[#52c844]" />
            <h2 className="font-display text-lg sm:text-xl font-semibold text-[#E8FCE5] truncate">
              {spec.title}
            </h2>
            <span className="hidden sm:inline font-mono-osd text-xs text-[#4B5E4E]">·</span>
            <span className="hidden sm:inline font-mono-osd text-xs text-[#52c844]">
              {spec.code}
            </span>
          </div>
          <div className="truncate font-mono-osd text-[11px] text-[#8E9B90]">
            {spec.subtitle ?? spec.header}
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="flex items-center border border-[#242D26] bg-[#121814]">
            <button
              type="button"
              onClick={() => setDragMode('move')}
              aria-pressed={dragMode === 'move'}
              className={`inline-flex min-h-[40px] items-center justify-center gap-1 px-2.5 font-mono-osd text-[11px] whitespace-nowrap shrink-0 transition-colors ${
                dragMode === 'move'
                  ? 'bg-[#52c844] font-semibold text-[#060807]'
                  : 'text-[#DDFBE0] hover:text-[#52c844]'
              }`}
              aria-label="Move paper mode"
            >
              <Move className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Move</span>
            </button>
            <button
              type="button"
              onClick={() => setDragMode('rotate')}
              aria-pressed={dragMode === 'rotate'}
              className={`inline-flex min-h-[40px] items-center justify-center gap-1 border-l border-[#1E2620] px-2.5 font-mono-osd text-[11px] whitespace-nowrap shrink-0 transition-colors ${
                dragMode === 'rotate'
                  ? 'bg-[#52c844] font-semibold text-[#060807]'
                  : 'text-[#DDFBE0] hover:text-[#52c844]'
              }`}
              aria-label="Rotate paper mode"
            >
              <Rotate3d className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Rotate</span>
            </button>
          </div>

          <div className="flex items-center border border-[#242D26] bg-[#121814]">
            <button
              type="button"
              onClick={() => applyZoom(zoomTargetRef.current - ZOOM_STEP)}
              disabled={zoomPct <= 100}
              className="inline-flex min-h-[40px] min-w-[38px] items-center justify-center px-2 text-[#DDFBE0] hover:text-[#52c844] disabled:opacity-35"
              aria-label="Zoom out paper"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={resetView}
              disabled={zoomPct <= 100 && !hasViewOffset}
              title="Reset paper position, angle, and zoom"
              className="min-h-[40px] border-x border-[#1E2620] px-2 font-mono-osd text-[11px] text-[#52c844] tabular-nums disabled:text-[#8E9B90]"
              aria-label="Reset paper view"
            >
              {zoomPct}%
            </button>
            <button
              type="button"
              onClick={() => applyZoom(zoomTargetRef.current + ZOOM_STEP)}
              disabled={zoomPct >= Math.round(MAX_ZOOM * 100)}
              className="inline-flex min-h-[40px] min-w-[38px] items-center justify-center px-2 text-[#DDFBE0] hover:text-[#52c844] disabled:opacity-35"
              aria-label="Zoom in paper"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleToggleFlip}
            className="inline-flex min-h-[40px] sm:min-h-[44px] items-center justify-center gap-1.5 border border-[#242D26] bg-[#121814] px-3 py-2 font-mono-osd text-xs text-[#DDFBE0] hover:border-[#52c844] hover:text-white whitespace-nowrap shrink-0"
          >
            <RotateCw className="h-4 w-4 text-[#52c844]" />
            <span>{flipped ? 'Front' : 'Flip'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[40px] sm:min-h-[44px] items-center justify-center gap-1.5 border border-[#52c844] bg-[#52c844] px-3 py-2 font-mono-osd text-xs font-semibold text-[#060807] hover:bg-[#9be890] whitespace-nowrap shrink-0"
          >
            <X className="h-4 w-4" />
            <span>Store in Notebook</span>
          </button>
        </div>
      </header>

      <div className="relative min-h-0 flex-1 overflow-hidden">
        {!webglFallback ? (
          <div
            ref={stageRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onDoubleClick={resetView}
            onContextMenu={(e) => e.preventDefault()}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            className={`h-full w-full touch-none select-none ${
              dragMode === 'move' ? 'cursor-move' : 'cursor-grab active:cursor-grabbing'
            }`}
            aria-label="3D Inspectable Document Sheet"
          />
        ) : (
          <div className="vhs-scroll flex h-full w-full items-center justify-center overflow-auto p-4 sm:p-8">
            <div className="w-full max-w-2xl border border-[#4a3e30] bg-[#efe7d3] p-6 sm:p-8 text-[#1f1a14] shadow-2xl space-y-4">
              {!flipped ? (
                <>
                  <div className="flex items-center justify-between border-b border-[#5e231c]/40 pb-2 font-mono-osd text-xs text-[#5e231c]">
                    <span>{spec.header}</span>
                    <span>{spec.code}</span>
                  </div>
                  <h3 className="font-display text-3xl font-bold text-[#17130f]">
                    {spec.title}
                  </h3>
                  <div className="font-mono-osd text-xs text-[#4e4133]">
                    {[spec.subtitle, spec.date, spec.author].filter(Boolean).join(' · ')}
                  </div>
                  <div className="space-y-3 pt-1 font-display text-lg leading-relaxed">
                    {spec.frontBody.map((p, idx) => (
                      <p key={idx}>{p}</p>
                    ))}
                  </div>
                  {spec.frontHandwrittenNote && (
                    <div className="border border-[#16284c]/25 bg-[#16284c]/5 p-3 font-hand text-2xl text-[#16284c]">
                      {spec.frontHandwrittenNote}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="border-b border-[#5e231c]/40 pb-2 font-mono-osd text-xs text-[#5e231c]">
                    {spec.code} · REVERSE SIDE
                  </div>
                  <h3 className="font-hand text-3xl font-bold text-[#192642]">
                    {spec.backTitle ?? 'Handwritten Notes'}
                  </h3>
                  <div className="space-y-3 font-hand text-2xl leading-snug text-[#192642]">
                    {(spec.backBody ?? ['— Blank Reverse Side —']).map((p, idx) => (
                      <p key={idx}>{p}</p>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      <footer className="shrink-0 border-t border-[#1E2620] bg-[#0A0D0B] px-4 py-2 text-center font-mono-osd text-[11px] text-[#8E9B90]">
        Drag to move sheet (or toggle Rotate) · Right-drag tilts · Double-click resets · Pinch to zoom
      </footer>
    </div>
  );
};
