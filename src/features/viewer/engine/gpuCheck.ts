/**
 * A quick test of the graphics the browser offers, run before the 30 MB model is downloaded.
 * The viewer needs WebGL2. Without it, or with only a software renderer, the model either
 * cannot be shown at all or runs at a few frames per second.
 */

export type GraphicsCheck =
  | { ok: true; renderer: string; software: boolean }
  | { ok: false; message: string };

// Names the browser reports when the work is done on the CPU instead of a graphics card
const SOFTWARE_RENDERERS = /swiftshader|llvmpipe|softpipe|software|microsoft basic render/i;

const HELP =
  "Turn on hardware acceleration in your browser settings, update your graphics driver, or try the latest Chrome, Edge or Firefox.";

export function checkGraphics(): GraphicsCheck {
  let canvas: HTMLCanvasElement | null = null;
  let gl: WebGL2RenderingContext | null = null;
  try {
    canvas = document.createElement("canvas");
    // The same hint the scene uses, so this test sees the graphics chip the viewer will get
    gl = canvas.getContext("webgl2", { powerPreference: "high-performance" });
  } catch {
    gl = null;
  }

  if (!gl) {
    return {
      ok: false,
      message: `This browser could not start WebGL2, which the 3D viewer needs. ${HELP}`,
    };
  }

  let renderer = "unknown graphics";
  try {
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    renderer = String(
      gl.getParameter(
        info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER,
      ) ?? renderer,
    );
  } catch {
    // Some browsers hide the name, the check still passes
  }

  // Free the test context straight away, browsers only allow a handful at once
  try {
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    // Nothing to do
  }

  return { ok: true, renderer, software: SOFTWARE_RENDERERS.test(renderer) };
}
