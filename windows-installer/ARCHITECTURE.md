# Windows installer architecture

StoryFlow Studio uses one installer path only:

1. Electron Builder produces the native x64 unpacked application folder.
2. That folder is stored as a ZIP payload rooted at `win-unpacked/`.
3. A native x64 GUI bootstrap executable precedes the ZIP.
4. The 16-byte `SFPAYLD1` footer records the exact payload length.
5. Setup lets the user keep the recommended Program Files directory or browse to another directory.
6. The same native bootstrap is copied without the payload and registered as the Windows uninstaller.

The checked-in bootstrap was built from `StoryFlowSetup.c`, `StoryFlowSetup.rc`, and `StoryFlowSetup.manifest`. It is intentionally fixed-base: its ASLR declaration is disabled because this build has no relocation section. The validator rejects the malformed combination that caused Windows to reject the previous build before setup started.

No NSIS, CMD/PowerShell wrapper package, portable launcher, alternate C runtime shim, or debug bootstrap is part of the release source.
