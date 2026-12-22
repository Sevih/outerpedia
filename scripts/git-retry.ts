/**
 * `git` quand un autre tient l'index (VS Code, un `git commit` au terminal, une
 * autre session) : le verrou `index.lock` dure une fraction de seconde. Refuser
 * tout de suite laissait un fichier écrit et pas committé — on réessaie un court
 * instant. Un verrou qui reste (un git tué) finit par remonter, son message avec.
 */
export interface GitOutput {
  ok: boolean;
  out: string;
}

const pause = (ms: number): void => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
};

export function whenUnlocked<T extends GitOutput>(run: () => T, tries = 8, waitMs = 250): T {
  let r = run();
  for (let i = 1; i < tries && !r.ok && /index\.lock/.test(r.out); i++) {
    pause(waitMs);
    r = run();
  }
  return r;
}
