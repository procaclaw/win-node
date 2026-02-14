# Windows OpenClaw Node Plan

## 1) Findings From OpenClaw

### macOS node app implementation
- The macOS app is a native Swift package (`apps/macos/Package.swift`) using SwiftUI/AppKit and shared Swift package code from `apps/shared/OpenClawKit`.
- Node mode is managed by `MacNodeModeCoordinator` (`apps/macos/Sources/OpenClaw/NodeMode/MacNodeModeCoordinator.swift`), which:
  - connects to Gateway WebSocket with role `node`,
  - declares `caps`, `commands`, and `permissions`,
  - retries with backoff,
  - routes incoming `node.invoke.request` to runtime handlers.
- Runtime command handling is in `MacNodeRuntime` (`apps/macos/Sources/OpenClaw/NodeMode/MacNodeRuntime.swift`) and includes canvas, camera, screen, location, and system command families.

### Node architecture in OpenClaw
- A node is a capability host (camera/screen/system/browser proxy/etc.) that connects to the same Gateway WS protocol as other clients.
- Gateway transport is WS JSON-RPC-like frames:
  - Client sends `req` method `connect`.
  - Gateway responds with `hello-ok` and later method/event traffic.
  - Node-specific invoke flow:
    - Gateway emits `event` `node.invoke.request`.
    - Node runs command locally.
    - Node returns `req` method `node.invoke.result`.
- Server node session tracking is in `src/gateway/node-registry.ts`.
- Server methods for node list/pair/invoke are in `src/gateway/server-methods/nodes.ts`.

### Gateway comm/security model
- WS connection emits `connect.challenge` nonce first (see `src/gateway/server/ws-connection.ts`).
- Connect payload includes:
  - client identity (`client.id`, `mode`, `platform`, etc.),
  - `role` (`node` here),
  - `caps`, `commands`, `permissions`,
  - auth (`token`/`password`),
  - signed `device` identity payload.
- Device identity signature and payload format are in:
  - `src/infra/device-identity.ts`
  - `src/gateway/device-auth.ts`
- Pairing and auth enforcement happens during handshake (`src/gateway/server/ws-connection/message-handler.ts`).

### Tech/frameworks in OpenClaw
- macOS/iOS: native Swift (SwiftUI/AppKit/UIKit).
- Android: native Kotlin + Jetpack Compose.
- Gateway/core runtime: Node.js/TypeScript.
- Not Electron/Tauri for first-party desktop node mode today.

### Key feature areas for Windows node parity
- Browser control: via node-host browser proxy pattern (`browser.proxy` command path).
- Messaging: indirect through gateway RPC/event plane (node itself hosts capabilities).
- File operations/system integration: primarily via `system.run` and related safe execution controls.
- OS integrations: camera/screen/location/notifications eventually map to Windows APIs.

## 2) Recommended Windows Stack

### Recommendation: staged strategy
1. **Phase 1 (now): Node.js + TypeScript service/CLI node**
   - Fastest path to protocol parity with existing Gateway client and `node-host` behavior.
   - Reuses protocol/security patterns directly.
   - Great for headless/service operation and CI.
2. **Phase 2: native Windows host shell**
   - Add user-facing app + permission UX using:
     - **WinUI 3 (.NET)** preferred for modern native UX, or
     - **WPF** only if team already has deep WPF expertise.
   - Host/launch the Node runtime process or move capability handlers to .NET over time.

### Electron vs Tauri vs Native
- **Electron**
  - Pros: fast UI delivery, broad ecosystem.
  - Cons: heavier footprint, duplicates web stack, less native-feel permissions/shell integration.
- **Tauri**
  - Pros: lighter than Electron, good perf.
  - Cons: extra Rust/tooling complexity; still needs native plugins for deep OS features.
- **Native WinUI/WPF**
  - Pros: strongest Windows integration (services, permissions, shell APIs, installer integration).
  - Cons: slower to start if protocol/core must also be rebuilt from scratch.

Decision:
- Start with **TypeScript node runtime now** for gateway compatibility.
- Add **WinUI shell** when capability and UX requirements stabilize.

## 3) Target Architecture (Windows, OpenClaw-aligned)

### Components
- `WinNodeService` (TS process)
  - owns WS connection lifecycle + reconnect + handshake.
  - signs device identity.
  - registers role/caps/commands.
- `CommandRouter`
  - handles `node.invoke.request`.
  - dispatches by command name.
- `CapabilityHandlers`
  - `system.run`, `system.which` first.
  - later: `browser.proxy`, camera, screen, location, notifications, file ops.
- `StateStore`
  - local node identity keypair.
  - cached gateway/device token (future enhancement).
  - optional approvals/allowlists.

### Protocol behavior
- Parse `connect.challenge`.
- Send `connect` with nonce-backed device signature.
- Handle `event` frames:
  - `tick` for liveness.
  - `node.invoke.request` for command execution.
- Send `node.invoke.result` and optional `node.event`.

### Deployment shape
- Phase 1: CLI/service executable (`npm run dev/start`).
- Phase 2: Windows Service wrapper + WinUI control panel.

## 4) Feature Breakdown and Priority

### P0 (must-have for useful first node)
- WS connect/reconnect + challenge/nonce handshake.
- Device identity generation/signing.
- Node registration (`role=node`, caps/commands).
- `system.which`.
- `system.run` (timeout, output caps, return structured result).
- Minimal config/env support.

### P1 (next)
- Command policy and approvals parity (allowlist/ask/security modes).
- Browser proxy command (`browser.proxy`) compatible with gateway node-host flow.
- Structured health/state endpoint/logging.
- Persistent device token cache and revoke/refresh behavior.

### P2
- Windows-native capabilities:
  - camera snap/clip,
  - screen capture/record,
  - notifications,
  - location.
- Packaging:
  - NSSM/SC service install scripts,
  - auto-update path.
- WinUI companion UX for pairing status and permissions.

### P3
- Advanced parity:
  - exec approvals socket protocol equivalent to mac app flow,
  - richer telemetry/events,
  - multi-profile gateway target management.

## 5) Effort Estimate

Assumptions:
- 1 experienced full-stack engineer.
- Existing OpenClaw gateway available for integration tests.
- Scope is production-quality implementation with tests.

Estimates:
- P0 scaffold + basic reliability: **3-5 days**
  - protocol client + reconnect/signing: 1.5-2 days
  - command router + `system.*`: 1-1.5 days
  - config, logging, smoke tests: 0.5-1 day
- P1 hardening + browser proxy + approvals: **1.5-2.5 weeks**
- P2 native capability integrations + service packaging: **2-4 weeks**
- WinUI shell (optional but recommended): **2-3 weeks** initial usable version
- Total to strong v1 parity for common workflows: **6-10 weeks**

## 6) Implementation Plan In This Repo

### Immediate (this session)
- Create TS workspace scaffold.
- Implement OpenClaw-compatible gateway client subset.
- Implement basic Windows node runtime:
  - `system.which`
  - `system.run`
- Make it runnable against gateway via env vars.

### Next commits
- Add tests for:
  - frame parsing,
  - connect payload/signature builder,
  - invoke command handlers.
- Add command allowlist + approval policy.
- Add browser proxy pass-through.

