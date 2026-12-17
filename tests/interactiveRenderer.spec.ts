import { describe, expect, it, vi } from "vitest";
import { createInteractiveRenderer } from "../src/canvas/renderers/interactiveRenderer";
import { createCanvasController } from "../src/canvas/controller";
import type { CanvasRenderer, CanvasSceneDefinition } from "../src/canvas/types";

describe("createInteractiveRenderer", () => {
  it("lazily loads external module with fill aspectMode and externalLoop, drives step/resize, and cleans up on dispose", async () => {
    const mockCanvas = document.createElement("canvas");
    const step = vi.fn();
    const resize = vi.fn();
    const destroy = vi.fn();
    const createMiniFarm = vi.fn().mockResolvedValue({
      canvas: mockCanvas,
      step,
      resize,
      destroy
    });
    const loader = vi.fn().mockResolvedValue({ createMiniFarm });

    const renderer = createInteractiveRenderer(loader);
    const runtimeCanvas = document.createElement("canvas");
    runtimeCanvas.width = 640;
    runtimeCanvas.height = 960;
    renderer.mount(runtimeCanvas);

    const scene: CanvasSceneDefinition = {
      id: "contact",
      runtimeKey: "minifarm",
      kind: "interactive",
      source: {
        moduleUrl: "/mock/minifarm.js",
        assetBase: "/mock/",
        initialTime: "day",
        cycleDuration: 165,
        sound: true
      }
    };

    await renderer.load(scene);

    expect(loader).toHaveBeenCalledWith("/mock/minifarm.js");
    expect(createMiniFarm).toHaveBeenCalledWith(
      renderer.getInteractiveElement?.(),
      expect.objectContaining({
        aspectMode: "fill",
        externalLoop: true,
        assetBase: "/mock/",
        initialTime: "day",
        cycleDuration: 165,
        sound: true
      })
    );
    expect(resize).toHaveBeenCalledWith(640, 960);
    expect(renderer.captureFrame()).toBe(mockCanvas);

    renderer.render({ globalTimeMs: 1234, pageTimeMs: 234, width: 640, height: 960 });
    expect(step).toHaveBeenCalledWith(1234);

    renderer.resize(800, 1000);
    expect(resize).toHaveBeenLastCalledWith(800, 1000);

    renderer.dispose();
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(renderer.captureFrame()).toBeNull();
  });

  it("hides interactive layer during 800ms live-mix transition, shows directly without 2D blit after completion, and disposes on leave", async () => {
    const shaderRenderer: CanvasRenderer = {
      kind: "shader",
      mount: vi.fn(),
      load: vi.fn().mockResolvedValue(undefined),
      render: vi.fn(),
      resize: vi.fn(),
      dispose: vi.fn(),
      captureFrame: vi.fn(() => document.createElement("canvas"))
    };
    const interactiveHost = document.createElement("div");
    const interactiveCanvas = document.createElement("canvas");
    const interactiveRenderer: CanvasRenderer = {
      kind: "interactive",
      mount: vi.fn(),
      load: vi.fn().mockResolvedValue(undefined),
      render: vi.fn(),
      resize: vi.fn(),
      dispose: vi.fn(() => interactiveHost.remove()),
      captureFrame: vi.fn(() => interactiveCanvas),
      getInteractiveElement: () => interactiveHost
    };
    const transitionRenderer = {
      mount: vi.fn(),
      render: vi.fn(),
      resize: vi.fn(),
      dispose: vi.fn(),
      getOutput: vi.fn(() => document.createElement("canvas"))
    };
    let animationCallback: FrameRequestCallback | null = null;
    vi.spyOn(performance, "now").mockReturnValue(1_000);

    const controller = createCanvasController({
      rendererFactory: (kind) => (kind === "interactive" ? interactiveRenderer : shaderRenderer),
      transitionRenderer,
      transitions: [{ id: "live-mix", fragmentShader: "void main() {}", durationMs: 800 }],
      defaultTransitionId: "live-mix",
      requestFrame: vi.fn((cb: FrameRequestCallback) => {
        animationCallback = cb;
        return 1;
      }),
      cancelFrame: vi.fn()
    });

    const container = document.createElement("div");
    const visibleCanvas = document.createElement("canvas");
    const visibleContext = { clearRect: vi.fn(), drawImage: vi.fn() };
    visibleCanvas.getContext = vi.fn((kind: string) =>
      kind === "2d" ? (visibleContext as unknown as CanvasRenderingContext2D) : null
    ) as unknown as HTMLCanvasElement["getContext"];
    container.appendChild(visibleCanvas);

    controller.bind(visibleCanvas);
    controller.registerScenes([
      { id: "About", runtimeKey: "cloud", kind: "shader", source: { fragmentShader: "a" } },
      {
        id: "contact",
        runtimeKey: "minifarm",
        kind: "interactive",
        transitionId: "live-mix",
        source: { moduleUrl: "/mock/minifarm.js" }
      }
    ]);

    await controller.activate("About", "init");
    vi.mocked(performance.now).mockReturnValue(2_000);
    await controller.activate("contact", "manual");

    expect(interactiveHost.parentElement).toBe(container);
    expect(interactiveHost.style.visibility).toBe("hidden");
    expect(interactiveHost.style.pointerEvents).toBe("none");

    // Mid-transition: composite via transitionRenderer
    (animationCallback as unknown as FrameRequestCallback)(2_400);
    expect(transitionRenderer.render).toHaveBeenCalled();
    expect(interactiveHost.style.visibility).toBe("hidden");

    // Complete transition: show interactive host directly
    (animationCallback as unknown as FrameRequestCallback)(2_800);
    expect(controller.getDebugState().transition).toBeNull();
    expect(interactiveHost.style.visibility).toBe("visible");
    expect(interactiveHost.style.pointerEvents).toBe("auto");

    // Steady state: no 2D blit to visible canvas
    visibleContext.drawImage.mockClear();
    (animationCallback as unknown as FrameRequestCallback)(2_850);
    expect(interactiveRenderer.render).toHaveBeenCalled();
    expect(visibleContext.drawImage).not.toHaveBeenCalled();

    // Leave contact: hide immediately during transition, dispose after completion
    vi.mocked(performance.now).mockReturnValue(3_000);
    await controller.activate("About", "manual");
    expect(interactiveHost.style.visibility).toBe("hidden");
    expect(interactiveHost.style.pointerEvents).toBe("none");
    expect(interactiveRenderer.dispose).not.toHaveBeenCalled();

    (animationCallback as unknown as FrameRequestCallback)(3_800);
    expect(interactiveRenderer.dispose).toHaveBeenCalledTimes(1);
    controller.dispose();
  });
});
