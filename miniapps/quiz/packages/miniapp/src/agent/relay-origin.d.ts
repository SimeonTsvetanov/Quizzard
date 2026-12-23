// A build-time constant: the origin of the relay of "Connect an assistant" (app/vite.config.ts `define`, from app.config
// `agents.relay`; the e2e build's is local), or "off". Not defined under Vitest: agent/remote.ts then has no relay,
// and the tests hand one in.
declare const __QUIZZARD_AGENTS__: string | undefined;
