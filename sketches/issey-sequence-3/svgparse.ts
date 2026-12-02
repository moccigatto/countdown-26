type Pt = { x: number; y: number };

export async function imgToPoints(img: HTMLImageElement, step = 2) {
  const text = await (await fetch(img.currentSrc || img.src)).text();
  return svgToPoints(text, step);
}

export function svgToPoints(svgText: string, step = 2): Pt[][] {
  const svg = new DOMParser()
    .parseFromString(svgText, 'image/svg+xml')
    .documentElement as unknown as SVGSVGElement;
  svg.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none';
  document.body.appendChild(svg);

  const toRoot = svg.getScreenCTM()!.inverse();
  const shapes = svg.querySelectorAll<SVGGeometryElement>(
    'path,line,polyline,polygon,rect,circle,ellipse'
  );

  const result = [...shapes].map(el => {
    const m = toRoot.multiply(el.getScreenCTM()!);
    const len = el.getTotalLength();
    const n = Math.max(1, Math.ceil(len / step));
    const pts: Pt[] = [];
    for (let i = 0; i <= n; i++) {
      const p = el.getPointAtLength((i / n) * len).matrixTransform(m);
      pts.push({ x: p.x, y: p.y });
    }
    return pts;
  });

  svg.remove();
  return result;
}