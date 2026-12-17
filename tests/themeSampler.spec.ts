import { afterEach, describe, expect, it, vi } from "vitest";
import { createThemeSampler } from "../src/canvas/theme/themeSampler";
import { oklabToOklch, rgbToOklab } from "../src/canvas/theme/colorUtils";

function hexToRgb(hex: string): [number, number, number] {
  const normalized = hex.replace("#", "");
  return [
    Number.parseInt(normalized.slice(0, 2), 16),
    Number.parseInt(normalized.slice(2, 4), 16),
    Number.parseInt(normalized.slice(4, 6), 16)
  ];
}

function brightness(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (r + g + b) / 3;
}

function hueOf(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  const lab = rgbToOklab(r, g, b);
  return oklabToOklch(lab.L, lab.a, lab.b).h;
}

function chromaOf(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  const lab = rgbToOklab(r, g, b);
  return oklabToOklch(lab.L, lab.a, lab.b).C;
}

function hueDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

function createImageData(size: number, rgb: [number, number, number]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(size * size * 4);

  for (let index = 0; index < data.length; index += 4) {
    data[index] = rgb[0];
    data[index + 1] = rgb[1];
    data[index + 2] = rgb[2];
    data[index + 3] = 255;
  }

  return data;
}

function createImageDataWithOutlier(
  size: number,
  baseRgb: [number, number, number],
  outlierRgb: [number, number, number],
  outlierRatio = 0.01
): Uint8ClampedArray {
  const data = createImageData(size, baseRgb);
  const totalPixels = size * size;
  const outlierCount = Math.max(1, Math.floor(totalPixels * outlierRatio));
  for (let index = 0; index < outlierCount * 4; index += 4) {
    data[index] = outlierRgb[0];
    data[index + 1] = outlierRgb[1];
    data[index + 2] = outlierRgb[2];
    data[index + 3] = 255;
  }
  return data;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createThemeSampler", () => {
  it("forces the existing dark/light branch regardless of sampled brightness", () => {
    const imageData = createImageData(96, [255, 255, 255]);
    const fakeContext = {
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({ data: imageData }))
    };
    const originalCreateElement = document.createElement.bind(document);

    vi.spyOn(document, "createElement").mockImplementation(((tagName: string) => {
      if (tagName === "canvas") {
        return {
          width: 0,
          height: 0,
          getContext: () => fakeContext
        } as unknown as HTMLCanvasElement;
      }

      return originalCreateElement(tagName);
    }) as typeof document.createElement);

    const darkSampler = createThemeSampler();
    const lightSampler = createThemeSampler();

    darkSampler.setThemeMode("dark");
    lightSampler.setThemeMode("light");

    for (let index = 0; index < 80; index += 1) {
      darkSampler.sample({} as CanvasImageSource);
      lightSampler.sample({} as CanvasImageSource);
    }

    expect(brightness(darkSampler.current().bg)).toBeLessThan(brightness(lightSampler.current().bg));
    expect(brightness(darkSampler.current().text)).toBeGreaterThan(
      brightness(lightSampler.current().text)
    );
  });

  it("interpolates the theme by transition progress instead of frame count", () => {
    const fakeContext = {
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({ data: createImageData(96, [200, 230, 255]) }))
    };
    const createElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tag: string) =>
      tag === "canvas"
        ? ({ width: 0, height: 0, getContext: () => fakeContext } as unknown as HTMLCanvasElement)
        : createElement(tag)
    ) as typeof document.createElement);

    const sampler = createThemeSampler();
    sampler.setThemeMode("light");
    for (let i = 0; i < 80; i += 1) sampler.sample({} as CanvasImageSource);
    const start = sampler.current();
    sampler.beginTransition({} as CanvasImageSource, "dark");
    expect(sampler.transition(0).bg).toBe(start.bg);
    const mid = sampler.transition(0.5);
    expect(sampler.transition(0.5)).toEqual(mid);
    const end = sampler.transition(1);

    expect(brightness(mid.bg)).toBeLessThan(brightness(start.bg));
    expect(brightness(mid.bg)).toBeGreaterThan(brightness(end.bg));
    expect(brightness(mid.text)).toBeGreaterThan(brightness(start.text));
    expect(brightness(mid.text)).toBeLessThan(brightness(end.text));
  });

  it("ignores tiny high-chroma outlier spikes when using the average strategy", () => {
    let activeData = createImageData(96, [110, 155, 115]);
    const fakeContext = {
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({ data: activeData }))
    };
    const createElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tag: string) =>
      tag === "canvas"
        ? ({ width: 0, height: 0, getContext: () => fakeContext } as unknown as HTMLCanvasElement)
        : createElement(tag)
    ) as typeof document.createElement);

    const sampler = createThemeSampler();
    sampler.setThemeMode("dark");
    sampler.setThemeStrategy("average");
    for (let i = 0; i < 100; i += 1) sampler.sample({} as CanvasImageSource);
    const baselineAccent = sampler.current().accent;
    const baselineBg = sampler.current().bg;

    activeData = createImageDataWithOutlier(96, [110, 155, 115], [255, 0, 200], 0.01);
    for (let i = 0; i < 20; i += 1) sampler.sample({} as CanvasImageSource);
    const withSpikeAccent = sampler.current().accent;

    expect(brightness(baselineBg)).toBeLessThan(50);
    expect(hueDistance(hueOf(baselineAccent), hueOf(withSpikeAccent))).toBeLessThan(15);
  });

  it("interpolates average strategy in Cartesian Oklab so opposite hues desaturate instead of sweeping a rainbow", () => {
    let activeData = createImageData(96, [255, 140, 40]);
    const fakeContext = {
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({ data: activeData }))
    };
    const createElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tag: string) =>
      tag === "canvas"
        ? ({ width: 0, height: 0, getContext: () => fakeContext } as unknown as HTMLCanvasElement)
        : createElement(tag)
    ) as typeof document.createElement);

    const sampler = createThemeSampler();
    sampler.setThemeMode("dark");
    sampler.setThemeStrategy("average");
    for (let i = 0; i < 120; i += 1) sampler.sample({} as CanvasImageSource);
    const startChroma = chromaOf(sampler.current().accent);

    activeData = createImageData(96, [40, 155, 255]);
    for (let i = 0; i < 8; i += 1) sampler.sample({} as CanvasImageSource);
    const midChroma = chromaOf(sampler.current().accent);

    expect(midChroma).toBeLessThan(startChroma * 0.75);
  });
});
