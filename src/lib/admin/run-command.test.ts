import { describe, expect, it } from 'vitest';
import { runCommand } from './run-command';

const node = (code: string, timeoutMs = 10_000) =>
  runCommand(process.execPath, ['-e', code], { timeoutMs });

describe('runCommand', () => {
  it('rend le code et les deux sorties, sans figer le serveur', async () => {
    let ticks = 0;
    const timer = setInterval(() => ticks++, 5);
    const r = await node(
      'setTimeout(()=>{console.log("a");console.error("b");process.exitCode=3},150)',
    );
    clearInterval(timer);
    expect(r).toEqual({ ok: false, code: 3, stdout: 'a\n', stderr: 'b\n' });
    expect(ticks).toBeGreaterThan(3);
  });

  it('git ne peut pas demander un identifiant', async () => {
    const r = await node('process.stdout.write(process.env.GIT_TERMINAL_PROMPT)');
    expect(r).toMatchObject({ ok: true, stdout: '0' });
  });

  it('introuvable : l’échec est rendu, pas levé', async () => {
    const r = await runCommand('quick-commande-absente', [], { timeoutMs: 1000 });
    expect(r).toMatchObject({ ok: false, code: null, error: expect.stringContaining('ENOENT') });
  });

  it('au délai, la commande ET ce qu’elle a lancé s’arrêtent', async () => {
    // Le petit-fils tient la sortie ouverte : arrêter le parent seul attendrait sa fin.
    const start = Date.now();
    const r = await node(
      `require('child_process').spawn(process.execPath,['-e','setTimeout(()=>{},20000)'],{stdio:'inherit'});setTimeout(()=>{},20000)`,
      400,
    );
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/arrêtée après/);
    expect(Date.now() - start).toBeLessThan(5000);
  });
});
