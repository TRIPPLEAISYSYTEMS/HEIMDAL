"""Top-level PyInstaller entrypoint for Heimdal Desktop.

Running desktop_app.py directly as a frozen script leaves __package__ unset,
which breaks relative imports. Launching via this wrapper ensures the
heimdal_pilot package is always imported cleanly.
"""

from heimdal_pilot.desktop_app import main


if __name__ == "__main__":
    main()
