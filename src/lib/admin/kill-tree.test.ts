import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { GROUPED, killTree } from './kill-tree';

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

describe('killTree', () => {
  it('arrête la commande et son petit-fils', async () => {
    // La commande écrit le numéro de ce qu'elle lance ; sortie non partagée, pour
    // que la fin de l'un ne dise rien de celle de l'autre.
    const child = spawn(
      process.execPath,
      [
        '-e',
        `const c=require('child_process').spawn(process.execPath,['-e','setTimeout(()=>{},20000)'],{stdio:'ignore'});console.log(c.pid);setTimeout(()=>{},20000)`,
      ],
      { stdio: ['ignore', 'pipe', 'ignore'], detached: GROUPED, windowsHide: true },
    );
    const [first] = (await once(child.stdout, 'data')) as [Buffer];
    const grandchild = Number(first.toString());
    expect(alive(grandchild)).toBe(true);

    killTree(child, 'SIGKILL');
    await once(child, 'close');
    await vi.waitFor(() => expect(alive(grandchild)).toBe(false), { timeout: 5000 });
  });

  it('une commande jamais lancée (sans numéro) : la poignée seule', () => {
    const kill = vi.fn();
    killTree({ pid: undefined, kill } as unknown as ChildProcess, 'SIGTERM');
    expect(kill).toHaveBeenCalledWith('SIGTERM');
  });
});
