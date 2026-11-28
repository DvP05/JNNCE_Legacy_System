"""Windows fallback for psycopg.

Windows Application Control blocks psycopg's binary libpq DLL on some
machines. If the default import fails, fall back to psycopg's pure-Python
implementation using the libpq.dll bundled with pgserver (a dev dependency).
Runs before any psycopg import, via app/__init__.py.
"""

import os
import sys


def ensure_psycopg() -> None:
    if os.name != "nt" or "PSYCOPG_IMPL" in os.environ:
        return
    try:
        import psycopg  # noqa: F401
        return
    except ImportError as original:
        try:
            from pgserver._commands import POSTGRES_BIN_PATH
        except ImportError:
            raise original
        bin_path = str(POSTGRES_BIN_PATH)
        os.environ["PSYCOPG_IMPL"] = "python"
        os.environ["PATH"] = bin_path + os.pathsep + os.environ.get("PATH", "")
        os.add_dll_directory(bin_path)
        for name in [m for m in sys.modules if m == "psycopg" or m.startswith("psycopg.")]:
            del sys.modules[name]
        import psycopg  # noqa: F401


ensure_psycopg()
