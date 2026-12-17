import type {
  CanvasRenderFrame,
  CanvasRenderer,
  CanvasSceneDefinition,
  InteractiveSceneSource
} from "../types";

export interface ExternalInteractiveInstance {
  canvas: HTMLCanvasElement;
  step(nowMs?: number): void;
  resize(pixelWidth?: number, pixelHeight?: number): void;
  destroy(): void;
}

export interface ExternalInteractiveModule {
  createMiniFarm(
    container: HTMLElement,
    options?: {
      initialTime?: InteractiveSceneSource["initialTime"];
      cycleDuration?: number;
      sound?: boolean;
      assetBase?: string;
      aspectMode?: "square" | "fill";
      externalLoop?: boolean;
    }
  ): Promise<ExternalInteractiveInstance>;
}

export type InteractiveModuleLoader = (moduleUrl: string) => Promise<ExternalInteractiveModule>;

const moduleCache = new Map<string, Promise<ExternalInteractiveModule>>();

const defaultModuleLoader: InteractiveModuleLoader = (moduleUrl) => {
  let pending = moduleCache.get(moduleUrl);
  if (!pending) {
    pending = import(/* @vite-ignore */ moduleUrl) as Promise<ExternalInteractiveModule>;
    moduleCache.set(moduleUrl, pending);
  }
  return pending;
};

export function createInteractiveRenderer(
  loadModule: InteractiveModuleLoader = defaultModuleLoader
): CanvasRenderer {
  let hostElement: HTMLDivElement | null = null;
  let instance: ExternalInteractiveInstance | null = null;
  let disposed = false;
  let pendingWidth = 1;
  let pendingHeight = 1;

  function ensureHostElement(): HTMLDivElement {
    if (!hostElement) {
      hostElement = document.createElement("div");
      hostElement.dataset.canvasInteractive = "true";
      hostElement.style.position = "absolute";
      hostElement.style.inset = "0";
      hostElement.style.width = "100%";
      hostElement.style.height = "100%";
      hostElement.style.visibility = "hidden";
      hostElement.style.pointerEvents = "none";
      hostElement.style.zIndex = "0";
    }
    return hostElement;
  }

  return {
    kind: "interactive",
    mount(canvas) {
      pendingWidth = Math.max(1, canvas.width || 1);
      pendingHeight = Math.max(1, canvas.height || 1);
      ensureHostElement();
    },
    async load(scene: CanvasSceneDefinition) {
      if (scene.kind !== "interactive") {
        throw new Error(`Expected interactive scene, received ${scene.kind}`);
      }
      disposed = false;
      const source = scene.source as InteractiveSceneSource;
      const host = ensureHostElement();
      const mod = await loadModule(source.moduleUrl);
      if (disposed) {
        return;
      }
      const created = await mod.createMiniFarm(host, {
        initialTime: source.initialTime,
        cycleDuration: source.cycleDuration,
        sound: source.sound,
        assetBase: source.assetBase,
        aspectMode: "fill",
        externalLoop: true
      });
      if (disposed) {
        created.destroy();
        return;
      }
      instance = created;
      if (pendingWidth > 1 && pendingHeight > 1) {
        instance.resize(pendingWidth, pendingHeight);
      }
    },
    render(frame: CanvasRenderFrame) {
      if (!instance) {
        return;
      }
      if (frame.width !== pendingWidth || frame.height !== pendingHeight) {
        pendingWidth = Math.max(1, frame.width);
        pendingHeight = Math.max(1, frame.height);
        instance.resize(pendingWidth, pendingHeight);
      }
      instance.step(frame.globalTimeMs);
    },
    resize(width, height) {
      pendingWidth = Math.max(1, Math.round(width));
      pendingHeight = Math.max(1, Math.round(height));
      instance?.resize(pendingWidth, pendingHeight);
    },
    dispose() {
      disposed = true;
      instance?.destroy();
      instance = null;
      hostElement?.remove();
      hostElement = null;
    },
    captureFrame() {
      return instance?.canvas ?? null;
    },
    getInteractiveElement() {
      return ensureHostElement();
    }
  };
}
