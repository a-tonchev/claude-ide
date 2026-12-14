import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanExited, cleanStartup, sampleInstances } from '../backend/src/modules/instanceManager/pidTracking.js';

const proc = (pid, ppid, created = pid) => ({ pid, ppid, created, cmd: 'unused' });
const entry = (pid, created = pid) => ({ pid, created });
const instance = (id, pid) => ({ id, pty: { pid }, status: 'running' });
const mapOf = (...items) => new Map(items.map(i => [i.id, i]));

test('one sample covers Claude, Codex and terminals, retaining live detached children only', async () => {
  const claude = instance('claude', 101);
  const codex = { ...instance('codex', 201), provider: 'codex' };
  const terminal = { ...instance('shell', 301), type: 'terminal' };
  const instances = mapOf(claude, codex, terminal);
  const writes = new Map();
  const save = (i, pids) => writes.set(i.id, pids);
  let reads = 0;
  await sampleInstances(instances, save, () => {
    reads++;
    return [proc(101, 1), proc(102, 101), proc(103, 102), proc(104, 101),
      proc(201, 1), proc(202, 201), proc(301, 1), proc(302, 301), proc(303, 301, 100)];
  });
  assert.equal(reads, 1);
  assert.deepEqual(writes.get('claude'), [entry(102), entry(103), entry(104)]);
  assert.deepEqual(writes.get('codex'), [entry(202)]);
  assert.deepEqual(writes.get('shell'), [entry(302)]);
  await sampleInstances(instances, save, () => [
    proc(101, 1), proc(103, 1), proc(104, 1, 999), proc(105, 101),
  ]);
  assert.deepEqual(writes.get('claude'), [entry(103), entry(105)]);
  assert.deepEqual(writes.get('shell'), []);
  await sampleInstances(instances, save, () => []);
  assert.deepEqual(claude.trackedPids, [entry(103), entry(105)]);
});

test('a late sample cannot overwrite exit cleanup', async () => {
  const i = instance('a', 101);
  await sampleInstances(mapOf(i), assert.fail, () => {
    i.status = 'exited';
    return [proc(102, 101)];
  });
});

test('natural exit kills matching survivors, skips reused or gone PIDs and clears the record', async () => {
  const i = { ...instance('a', 101), trackedPids: [entry(102), entry(103), entry(104)] };
  const events = [];
  await cleanExited(i, (item, pids) => events.push(['save', item.id, pids]),
    [proc(102, 1), proc(103, 1, 999)], [], pids => { events.push(['kill', pids]); return []; });
  assert.deepEqual(events, [['kill', [102]], ['save', 'a', []]]);
  assert.deepEqual(i.trackedPids, []);
});

test('stop combines snapshot and tracking without bypassing creation or ancestor checks', async () => {
  const table = [proc(process.pid, 501), proc(501, 502), proc(502, 1),
    proc(102, 101), proc(103, 101, 999), proc(104, 1)];
  const i = { ...instance('a', 101), trackedPids: [entry(103), entry(104), entry(502)] };
  const killed = [];
  await cleanExited(i, () => {}, table, [102, 103, process.pid, 501], pids => killed.push(...pids));
  assert.deepEqual(killed, [102, 104]);
});

test('startup checks stored identities and clears AI and terminal records, excluding profiles', async () => {
  const cleared = [];
  const killed = [];
  await cleanStartup({
    trackedRecords: () => [
      { _id: 'a', trackedPids: [entry(102), entry(103), entry(104, 0), entry(process.pid)] },
      { _id: 'b', type: 'terminal', trackedPids: [entry(105)] },
      { _id: 'p', executionProfileId: 'lab', trackedPids: [entry(106)] },
    ],
    saveTrackedPids: (i, pids) => cleared.push([i.id, pids]),
  }, () => [proc(102, 1), proc(103, 1, 999), proc(104, 1, 0), proc(process.pid, 1),
    proc(105, 1), proc(106, 1)], pids => killed.push(...pids));
  assert.deepEqual(killed, [102, 105]);
  assert.deepEqual(cleared, [['a', []], ['b', []]]);
});

test('profile instances never sample or signal processes', async () => {
  const i = { ...instance('p', 101), executionProfileId: 'lab', trackedPids: [entry(102)] };
  await sampleInstances(mapOf(i), assert.fail, assert.fail);
  await cleanExited(i, assert.fail, [proc(102, 101)], [102], assert.fail);
});

test('unknown creation times work only within the same POSIX run', async () => {
  const i = { ...instance('a', 101), trackedPids: [entry(102, 0)] };
  const killed = [];
  await cleanExited(i, () => {}, [proc(102, 1, 0)], [], pids => killed.push(...pids));
  assert.deepEqual(killed, process.platform === 'win32' ? [] : [102]);
});
