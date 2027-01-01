# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller spec for building Heimdal.exe (native Windows companion app)."""

block_cipher = None

a = Analysis(
    ['launch_desktop.py'],
    pathex=['.'],
    binaries=[],
    datas=[],
    hiddenimports=[
        'webview',
        'websockets',
        'httpx',
        'heimdal_pilot',
        'heimdal_pilot.desktop_app',
        'heimdal_pilot.daemon',
        'heimdal_pilot.config',
        'heimdal_pilot.risk_gate',
        'heimdal_pilot.remote_host',
        'heimdal_pilot.pc_executor',
    ],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.zipfiles,
    a.datas,
    [],
    name='Heimdal',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=False,
    disable_windowed_traceback=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)
