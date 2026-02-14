# BUILD.md

## Build OpenClaw Windows Node on Windows 10/11

### 1. Prerequisites
- Windows 10 or Windows 11 (64-bit)
- Node.js 22.12+ (`node -v`)
- npm 10+
- Visual Studio Build Tools 2022 (Desktop development with C++)
- Git

### 2. Clone and install
```powershell
git clone <your-repo-url> win-node
cd win-node
npm install
```

### 3. Compile TypeScript
```powershell
npm run build
```

Output: `dist/` with compiled Electron main process files.

### 4. Build Windows installer and portable EXE
```powershell
npm run dist:win
```

Artifacts are created in `release/`:
- `OpenClaw-Windows-Node-<version>-x64.exe` (NSIS installer)
- `OpenClaw-Windows-Node-<version>-x64-portable.exe` (portable app)

### 5. Optional unsigned build notes
- By default, artifacts are unsigned.
- To sign in CI or locally, configure Electron Builder signing env vars/certificates before `npm run dist:win`.

## Linux/macOS notes
- You can run unit tests and compile logic on Linux/macOS.
- Build final Windows installer on a Windows machine for production release.
