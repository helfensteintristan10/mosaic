# Mosaic ↔ Blender. Mosaic starts Blender with this script (blender --python mosaic_blender.py).
# It opens a small local server inside Blender so Mosaic's agents can run Python (bpy) code,
# read the scene and take a picture of the 3D view. Only Mosaic, which holds the key, can use it.
import base64, contextlib, hmac, io, json, os, queue, tempfile, threading, traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import bpy

PORT = int(os.environ.get("MOSAIC_BLENDER_PORT", "43171"))
TOKEN = os.environ.get("MOSAIC_BLENDER_TOKEN", "")
jobs = queue.Queue()
NS = {"bpy": bpy, "__name__": "__mosaic__"}  # shared, so one run can use what an earlier run defined


def scene_summary():
    s = bpy.context.scene
    objs = [f"{o.name} ({o.type}) at ({', '.join(f'{v:.2f}' for v in o.location)})" for o in s.objects]
    more = f" … and {len(objs) - 60} more" if len(objs) > 60 else ""
    return f"Scene '{s.name}', {len(objs)} objects: " + ("; ".join(objs[:60]) or "none") + more


def screenshot():
    # Renders the 3D view off-screen (reading the screen back fails on some graphics drivers), at half size.
    path = os.path.join(tempfile.gettempdir(), f"mosaic_blender_{PORT}.png")
    r = bpy.context.scene.render
    for win in bpy.context.window_manager.windows:
        for area in win.screen.areas:
            if area.type == "VIEW_3D":
                region = next(x for x in area.regions if x.type == "WINDOW")
                pct = r.resolution_percentage
                r.resolution_percentage = 50
                try:
                    with bpy.context.temp_override(window=win, area=area, region=region):
                        bpy.ops.render.opengl(view_context=True)
                finally:
                    r.resolution_percentage = pct
                bpy.data.images["Render Result"].save_render(path)
                with open(path, "rb") as f:
                    return base64.b64encode(f.read()).decode()
    return None


def run(job):
    action = job.get("action")
    if action == "exec":
        out = io.StringIO()
        try:
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
                exec(compile(job.get("code", ""), "<mosaic>", "exec"), NS)
            return {"ok": True, "output": out.getvalue()[-8000:], "scene": scene_summary()}
        except Exception:
            return {"ok": False, "output": out.getvalue()[-4000:], "error": traceback.format_exc()[-4000:], "scene": scene_summary()}
    if action == "scene":
        return {"ok": True, "scene": scene_summary(), "version": bpy.app.version_string}
    if action == "screenshot":
        img = screenshot()
        return {"ok": True, "image": img} if img else {"ok": False, "error": "No 3D view is open in Blender."}
    return {"ok": False, "error": f"Unknown action {action!r}"}


def pump():
    # bpy may only be used on Blender's main thread, so the server hands jobs over here.
    while not jobs.empty():
        job, box, done = jobs.get()
        try:
            box["r"] = run(job)
        except Exception:
            box["r"] = {"ok": False, "error": traceback.format_exc()[-4000:]}
        done.set()
    return 0.1


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        host = (self.headers.get("Host") or "").rsplit(":", 1)[0]
        key = self.headers.get("Authorization") or ""
        if host not in ("127.0.0.1", "localhost") or not hmac.compare_digest(key.encode(), f"Bearer {TOKEN}".encode()):
            self.send_response(403)
            self.end_headers()
            return
        n = int(self.headers.get("Content-Length") or 0)
        if n > 5_000_000:
            self.send_response(413)
            self.end_headers()
            return
        box, done = {}, threading.Event()
        jobs.put((json.loads(self.rfile.read(n) or b"{}"), box, done))
        r = box["r"] if done.wait(300) else {"ok": False, "error": "Blender did not answer within 5 minutes."}
        body = json.dumps(r).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


if not TOKEN:
    print("Mosaic: no MOSAIC_BLENDER_TOKEN set, so the Mosaic connection stays off. Start Blender from Mosaic instead.")
else:
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    bpy.app.timers.register(pump, persistent=True)
    print(f"Mosaic is connected to Blender on port {PORT}.")
