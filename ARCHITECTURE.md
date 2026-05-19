# Form SDK Architecture

> `@happy/form-sdk` — Agent orchestration SDK extracted from happy-cli

## 1. System Architecture Overview

```mermaid
graph TB
    subgraph "Public API (index.ts)"
        API["createRunner(config)"]
    end

    subgraph "Orchestration Layer"
        AR["AgentRunner<br/>cc-switch + backend pool"]
    end

    subgraph "Config Layer"
        PC["ProviderConfig<br/>default + switchRules"]
        PM["PermissionMode<br/>7-mode → provider mapping"]
    end

    subgraph "Adapter Layer"
        CA["ClaudeAdapter<br/>AgentBackend impl"]
        CQ["ClaudeQuery<br/>arg builder"]
        COA["CodexAdapter<br/>AgentBackend impl"]
    end

    subgraph "Session Layer"
        SESS["Session<br/>immutable state"]
        STORE["SessionStore<br/>persistence"]
    end

    subgraph "Core Infrastructure"
        AB["AgentBackend<br/>interface"]
        MQ["MessageQueue<br/>mode-aware"]
        TYPES["Types + Zod schemas"]
    end

    API --> AR
    AR --> PC
    AR --> PM
    AR --> CA
    AR --> COA
    CA --> CQ
    CA --> AB
    COA --> AB
    CA --> SESS
    COA --> SESS
    SESS --> STORE
    AR --> MQ
    AB --> TYPES
    PC --> TYPES
```

## 2. Module Dependency Graph

```mermaid
graph LR
    index["src/index.ts"] --> core["core/"]
    index --> config["config/"]
    index --> adapters["adapters/"]
    index --> session["session/"]

    core --> types["types.ts"]
    core --> backend["AgentBackend.ts"]
    core --> runner["AgentRunner.ts"]
    core --> queue["MessageQueue.ts"]

    config --> pmode["PermissionMode.ts"]
    config --> pconfig["ProviderConfig.ts"]

    adapters --> claude_a["claude/"]
    adapters --> codex_a["codex/"]

    claude_a --> cadapter["ClaudeAdapter.ts"]
    claude_a --> cquery["ClaudeQuery.ts"]

    codex_a --> coadapter["CodexAdapter.ts"]

    runner --> backend
    runner --> pconfig
    runner --> claude_a
    runner --> codex_a

    cadapter --> pmode
    cadapter --> backend
    cadapter --> types

    coadapter --> pmode
    coadapter --> backend
    coadapter --> types

    pconfig --> types

    session --> sess["Session.ts"]
    session --> store["SessionStore.ts"]
    sess --> types

    style index fill:#4CAF50,color:#fff
    style core fill:#2196F3,color:#fff
    style config fill:#FF9800,color:#fff
    style adapters fill:#9C27B0,color:#fff
    style session fill:#F44336,color:#fff
```

## 3. Run Lifecycle Flow

```mermaid
sequenceDiagram
    participant User
    participant Runner as AgentRunner
    participant Config as ProviderConfig
    participant Backend as AgentBackend
    participant Adapter as Claude/Codex Adapter
    participant PM as PermissionMode

    User->>Runner: createRunner(config)
    Note over Runner: init backend pool<br/>set defaultProvider

    User->>Runner: run(prompt, options?)

    alt options.provider specified
        Runner->>Config: resolveProvider(config, {provider})
        Config-->>Runner: explicit provider
    else options.model matches switchRule
        Runner->>Config: resolveProvider(config, {model})
        Note over Config: globToRegex("o3-*")<br/>matches model name
        Config-->>Runner: rule-matched provider
    else default
        Runner-->>Runner: use config.defaultProvider
    end

    Runner->>Adapter: getBackend(provider)
    Note over Runner: lazy-create if not cached

    Adapter->>PM: mapToClaudeMode(mode)<br/>or mapToCodexApprovalPolicy(mode)
    PM-->>Adapter: mapped permission config

    Adapter->>Backend: startSession(prompt, opts)
    Backend-->>Adapter: {sessionId}

    loop streaming messages
        Adapter-->>User: yield {type: 'session_start', sessionId}
        Adapter-->>User: yield {type: 'result', sessionId, subtype}
    end

    User->>Runner: switchProvider('codex')
    Note over Runner: update currentProvider

    User->>Runner: run(prompt)
    Note over Runner: routes to CodexAdapter now

    User->>Runner: close()
    Runner->>Backend: dispose() (all backends)
```

## 4. cc-switch Routing Logic

```mermaid
flowchart TD
    START["run(prompt, options)"] --> CHECK_EXPLICIT{"options.provider<br/>explicitly set?"}

    CHECK_EXPLICIT -->|Yes| USE_EXPLICIT["Use options.provider"]
    CHECK_EXPLICIT -->|No| CHECK_SWITCHED{"currentProvider ≠<br/>defaultProvider?"}

    CHECK_SWITCHED -->|Yes| USE_CURRENT["Use currentProvider<br/>(manual switch)"]
    CHECK_SWITCHED -->|No| CHECK_MODEL{"options.model<br/>provided?"}

    CHECK_MODEL -->|Yes| CHECK_RULES["Iterate switchRules"]
    CHECK_MODEL -->|No| USE_DEFAULT["Use defaultProvider"]

    CHECK_RULES --> CHECK_MATCH{"rule.condition<br/>=== 'model-name'<br/>AND pattern matches?"}
    CHECK_MATCH -->|Yes| USE_RULE["Use rule.provider"]
    CHECK_MATCH -->|No| MORE_RULES{"More rules?"}
    MORE_RULES -->|Yes| CHECK_RULES
    MORE_RULES -->|No| USE_DEFAULT

    USE_EXPLICIT --> RESOLVE["resolveProvider() returns"]
    USE_CURRENT --> RESOLVE
    USE_RULE --> RESOLVE
    USE_DEFAULT --> RESOLVE

    RESOLVE --> GET_BACKEND["getBackend(provider)<br/>lazy-create adapter"]

    GET_BACKEND --> CLAUDE{"provider === 'claude'?"}
    CLAUDE -->|Yes| NEW_CLAUDE["new ClaudeAdapter()"]
    CLAUDE -->|No| NEW_CODEX["new CodexAdapter()"]

    NEW_CLAUDE --> STREAM["createRunStream(backend, prompt, opts)"]
    NEW_CODEX --> STREAM

    style START fill:#4CAF50,color:#fff
    style RESOLVE fill:#FF9800,color:#fff
    style STREAM fill:#2196F3,color:#fff
```

## 5. AgentBackend Interface

```mermaid
classDiagram
    class AgentBackend {
        <<interface>>
        +startSession(prompt, options) Promise~StartSessionResult~
        +continueSession(sessionId, prompt) Promise~void~
        +cancel(sessionId) Promise~void~
        +onMessage(handler) void
        +respondToPermission(requestId, approved) Promise~void~
        +dispose() Promise~void~
    }

    class ClaudeAdapter {
        -sessions: Map
        -messageHandler: AgentMessageHandler
        -_disposed: boolean
        +startSession(prompt, options) Promise~StartSessionResult~
        +continueSession(sessionId, prompt) Promise~void~
        +cancel(sessionId) Promise~void~
        +onMessage(handler) void
        +respondToPermission(requestId, approved) Promise~void~
        +dispose() Promise~void~
        +hasMessageHandler() boolean
        +isDisposed() boolean
    }

    class CodexAdapter {
        -sessions: Map
        -messageHandler: AgentMessageHandler
        -_disposed: boolean
        +startSession(prompt, options) Promise~StartSessionResult~
        +continueSession(sessionId, prompt) Promise~void~
        +cancel(sessionId) Promise~void~
        +onMessage(handler) void
        +respondToPermission(requestId, approved) Promise~void~
        +dispose() Promise~void~
        +hasMessageHandler() boolean
        +isDisposed() boolean
    }

    class ClaudeQuery {
        +buildClaudeArgs(options)$ string[]
    }

    AgentBackend <|.. ClaudeAdapter
    AgentBackend <|.. CodexAdapter
    ClaudeAdapter ..> ClaudeQuery : uses
    ClaudeAdapter ..> PermissionMode : mapToClaudeMode
    CodexAdapter ..> PermissionMode : mapToCodexApprovalPolicy
```

## 6. Permission Mode Mapping

```mermaid
graph LR
    subgraph "7 Unified Modes"
        M1["default"]
        M2["acceptEdits"]
        M3["bypassPermissions"]
        M4["plan"]
        M5["read-only"]
        M6["safe-yolo"]
        M7["yolo"]
    end

    subgraph "Claude 4 Modes"
        C1["default"]
        C2["acceptEdits"]
        C3["bypassPermissions"]
        C4["plan"]
    end

    subgraph "Codex Approval Policy"
        CO1["suggest + null sandbox"]
        CO2["auto-edit + null sandbox"]
        CO3["full-auto + null sandbox"]
        CO4["auto-edit + sandbox"]
    end

    M1 -->|"passthrough"| C1
    M2 -->|"passthrough"| C2
    M3 -->|"passthrough"| C3
    M4 -->|"passthrough"| C4

    M5 -->|"mapped"| C1
    M6 -->|"mapped"| C1
    M7 -->|"mapped"| C3

    M1 --> CO1
    M2 --> CO2
    M3 --> CO3
    M4 --> CO1
    M5 --> CO1
    M6 --> CO4
    M7 --> CO3

    style M1 fill:#4CAF50,color:#fff
    style M2 fill:#4CAF50,color:#fff
    style M3 fill:#4CAF50,color:#fff
    style M4 fill:#4CAF50,color:#fff
    style M5 fill:#FF9800,color:#fff
    style M6 fill:#FF9800,color:#fff
    style M7 fill:#FF9800,color:#fff
```

## 7. Session Lifecycle (Immutable)

```mermaid
stateDiagram-v2
    [*] --> Created: createSession({cwd})
    Created --> Active: setSessionId(id)
    Note right of Created: sessionId = null<br/>frozen object

    Active --> Active: setSessionId(newId)
    Note right of Active: triggers all callbacks<br/>returns NEW frozen instance

    Active --> Cleared: clearSessionId()
    Cleared --> Active: setSessionId(id)

    state Created {
        [*] --> Init
        Init --> WaitForID
    }

    state Active {
        [*] --> Running
        Running --> Callbacks
        Callbacks --> Running
    }

    Active --> Saved: SessionStore.save()
    Saved --> Active: SessionStore.get(id)

    Cleared --> [*]
    Saved --> [*]: SessionStore.delete(id)
```

## 8. MessageQueue Flow

```mermaid
sequenceDiagram
    participant Producer
    participant MQ as MessageQueue
    participant Consumer

    Producer->>MQ: push(message, mode)
    Note over MQ: queue.push({message, mode,<br/>modeHash, isolate:false})

    Producer->>MQ: push(message2, mode)
    Note over MQ: same modeHash → batched together

    Consumer->>MQ: waitForBatch(abortSignal?)
    MQ-->>Consumer: {message: "msg1\nmsg2",<br/>mode, hash, isolate:false}

    Producer->>MQ: pushIsolate(urgent, mode)
    Note over MQ: clears queue,<br/>replaces with isolated item

    Consumer->>MQ: waitForBatch()
    MQ-->>Consumer: {message: "urgent",<br/>mode, hash, isolate:true}

    Producer->>MQ: unshift(priority, mode)
    Note over MQ: prepends to front of queue

    Producer->>MQ: close()
    Note over MQ: closed=true,<br/>resolves pending waiter with false
```

## 9. File Map (18 source files)

| Layer | File | Role | Lines |
|-------|------|------|-------|
| **Entry** | `src/index.ts` | Public API barrel export | ~60 |
| **Core** | `src/core/types.ts` | Types + Zod schemas | ~80 |
| | `src/core/AgentBackend.ts` | Backend interface | ~50 |
| | `src/core/AgentRunner.ts` | Orchestration + cc-switch | ~110 |
| | `src/core/MessageQueue.ts` | Immutable mode-aware queue | ~170 |
| | `src/core/index.ts` | Core barrel | ~15 |
| **Config** | `src/config/PermissionMode.ts` | 7-mode → provider mapping | ~55 |
| | `src/config/ProviderConfig.ts` | cc-switch config + routing | ~90 |
| | `src/config/index.ts` | Config barrel | ~15 |
| **Adapters** | `src/adapters/claude/ClaudeAdapter.ts` | Claude AgentBackend impl | ~85 |
| | `src/adapters/claude/ClaudeQuery.ts` | CLI arg builder | ~75 |
| | `src/adapters/claude/index.ts` | Claude barrel | ~5 |
| | `src/adapters/codex/CodexAdapter.ts` | Codex AgentBackend impl | ~85 |
| | `src/adapters/codex/index.ts` | Codex barrel | ~3 |
| | `src/adapters/index.ts` | Adapters barrel | ~5 |
| **Session** | `src/session/Session.ts` | Immutable session state | ~60 |
| | `src/session/SessionStore.ts` | In-memory persistence | ~40 |
| | `src/session/index.ts` | Session barrel | ~5 |

## 10. Verification

```
Tests:   92 passing (11 files)
TSC:     --noEmit clean (0 errors)
Coverage: 84.2% statements
```
