import { backendPids, descendantsOf, killPids, readProcessTableAsync } from './processSweep.js';

function identityCheck(table, startup = false) {
  const live = new Map(table.map(p => [p.pid, p.created]));
  const protectedPids = backendPids(table);
  return ({ pid, created }) => (
    Number.isSafeInteger(pid) && pid > 1 && !protectedPids.has(pid)
    && live.has(pid) && live.get(pid) === created
    && (created > 0 || (created === 0 && !startup && process.platform !== 'win32'))
  );
}

export async function sampleInstances(instances, save, read = readProcessTableAsync) {
  const active = [...instances.values()].filter(i => !i.executionProfileId && i.pty?.pid && i.status !== 'exited');
  if (!active.length) return;
  const table = await read();
  if (!table.length) return; // A failed read says nothing about the previous sample.

  const matches = identityCheck(table);
  await Promise.all(active.map(instance => {
    if (instances.get(instance.id) !== instance || instance.status === 'exited') return;
    const root = instance.pty.pid;
    // Keep survivors even when an intermediate wrapper has exited.
    const owned = new Set(descendantsOf(root, table));
    for (const previous of instance.trackedPids || []) {
      if (matches(previous)) owned.add(previous.pid);
    }
    instance.trackedPids = table.filter(p => p.pid !== root && owned.has(p.pid) && matches(p))
      .map(({ pid, created }) => ({ pid, created }));
    return save(instance, instance.trackedPids);
  }));
}

// Manual stops also have a fresh tree snapshot. Signal each PID at most once.
export async function cleanExited(instance, save, table, snapshot = [], kill = killPids) {
  if (instance.executionProfileId) return;
  const tracked = instance.trackedPids || [];
  if (!tracked.length && !snapshot.length) return;
  const current = table || await readProcessTableAsync();
  if (!current.length) return;
  const protectedPids = backendPids(current);
  const known = new Set(tracked.map(p => p.pid));
  const targets = snapshot.filter(pid => !known.has(pid) && !protectedPids.has(pid));
  targets.push(...tracked.filter(identityCheck(current)).map(p => p.pid));
  const killed = kill(targets);
  if (killed.length) {
    console.info(`[stop ${instance.id}] force-killed ${killed.length} orphan descendant(s)`);
  }
  instance.trackedPids = [];
  if (tracked.length) await save(instance, []);
}

export async function cleanStartup(store, read = readProcessTableAsync, kill = killPids) {
  const records = (await store.trackedRecords()).filter(r => !r.executionProfileId);
  if (!records.length) return;
  const table = await read();
  if (!table.length) return;
  const targets = records.flatMap(r => r.trackedPids).filter(identityCheck(table, true));
  kill([...new Set(targets.map(p => p.pid))]);
  await Promise.all(records.map(r => store.saveTrackedPids({ ...r, id: r._id }, [])));
}
