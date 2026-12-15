"""Start the two local development servers; Ctrl+C stops their process trees."""

import os
import shutil
import signal
import subprocess
import sys
import time
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]


def main():
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
    if not npm:
        raise SystemExit("Instala Node.js y npm antes de iniciar")
    commands = [
        (
            [
                sys.executable,
                "-m",
                "uvicorn",
                "candelarialab.api.app:app",
                "--host",
                "127.0.0.1",
                "--port",
                "8000",
            ],
            ROOT,
        ),
        ([npm, "run", "dev"], ROOT / "frontend"),
    ]
    processes = []
    started = time.monotonic()
    try:
        for command, cwd in commands:
            processes.append(
                subprocess.Popen(command, cwd=cwd, start_new_session=os.name != "nt")
            )
        print(
            "CandelariaLab: http://127.0.0.1:5173 · API: http://127.0.0.1:8000/docs",
            flush=True,
        )
        while all(p.poll() is None for p in processes):
            if "--smoke" in sys.argv:
                try:
                    for url in (
                        "http://127.0.0.1:8000/api/health",
                        "http://127.0.0.1:5173",
                    ):
                        with urlopen(url, timeout=1) as response:
                            assert response.status == 200
                    print("Smoke de arranque: API y frontend HTTP 200", flush=True)
                    return
                except (URLError, TimeoutError):
                    if time.monotonic() - started > 20:
                        raise SystemExit("No se iniciaron ambos servidores en 20 s")
            time.sleep(0.5)
    except KeyboardInterrupt:
        pass
    finally:
        for p in processes:
            if p.poll() is None:
                if os.name == "nt":
                    subprocess.run(
                        ["taskkill", "/PID", str(p.pid), "/T", "/F"],
                        check=False,
                        capture_output=True,
                    )
                else:
                    os.killpg(p.pid, signal.SIGTERM)
        for p in processes:
            p.wait()


if __name__ == "__main__":
    main()
