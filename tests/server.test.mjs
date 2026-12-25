// Integration tests: start the real server on a temporary data folder and call its API.
// Run with: npm test
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const running = new Set();

const freePort = () =>
  new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

async function start({ dir = fs.mkdtempSync(path.join(os.tmpdir(), 'parkshare-test-')), env = {} } = {}) {
  const port = await freePort();
  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: ROOT,
    stdio: 'ignore',
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      TZ: 'UTC',
      DISABLE_HMR: 'true',
      DATA_DIR: dir,
      PORT: String(port),
      ...env,
    },
  });
  running.add(child);
  const base = `http://127.0.0.1:${port}`;
  const call = async (method, url, body, token, headers = {}) => {
    const res = await fetch(base + url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  for (let i = 0; ; i += 1) {
    try {
      await fetch(`${base}/api/public-config`);
      break;
    } catch (err) {
      if (i > 150) throw err;
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  const stop = () =>
    new Promise((resolve) => {
      running.delete(child);
      child.once('exit', resolve);
      child.kill('SIGKILL');
    });
  return { call, stop, dir, storePath: path.join(dir, 'parkshare-store.json') };
}

after(() => {
  for (const child of running) child.kill('SIGKILL');
});

const PIN = 'test-pin';
const inHours = (h) => new Date(Date.now() + h * 3600e3).toISOString();
const newSpot = (bayNumber, extra = {}) => ({
  buildingName: 'Test Residence',
  bayNumber,
  ownerDisplayName: 'Test Owner',
  ownerPhone: '+31600000000',
  ownerPin: PIN,
  availabilityMode: 'always',
  ...extra,
});
const guest = (n, extra = {}) => ({
  startIso: inHours(24),
  endIso: inHours(28),
  guestName: 'Test Guest',
  guestPhone: `06000000${String(n).padStart(2, '0')}`,
  guestUnit: `T${n}`,
  ...extra,
});
const building = (id) => ({
  id,
  name: id,
  nameFa: id,
  organization: 'Test Org',
  city: 'Test',
  cityFa: 'Test',
  floors: ['B1'],
  allowedUsagePolicies: ['residents_only'],
  allowPaidSharing: false,
  connectedCommunityIds: [],
  dataRetentionDays: 30,
  fairUsePolicy: {},
});
const entry = (communityId, id, bayCode, phone) => ({
  id,
  communityId,
  ownerName: `Resident ${id}`,
  unitNumber: `U-${id}`,
  bayCode,
  phone,
  email: `${id}@example.test`,
  floorOrZone: 'B1',
  status: 'invited',
});
const manager = async (s, username) =>
  (await s.call('POST', '/api/auth/register-manager', { username, password: 'test-password' })).body.token;

test('direct share: list, book, double booking, owner panel, cancel, restart', async () => {
  let s = await start();
  const added = await s.call('POST', '/api/direct/spots', newSpot('T1'));
  assert.equal(added.status, 201);
  const booked = await s.call('POST', '/api/direct/spots/test-t1/book', guest(1));
  assert.equal(booked.status, 201);
  assert.equal((await s.call('POST', '/api/direct/spots/test-t1/book', guest(2))).status, 409);

  const list = JSON.stringify((await s.call('GET', '/api/direct/spots')).body);
  for (const secret of ['0600000001', 'Test Guest', '+31600000000', booked.body.cancelCode]) {
    assert.ok(!list.includes(secret), `public list must not contain ${secret}`);
  }

  await s.stop();
  s = await start({ dir: s.dir });
  const panel = await s.call('POST', '/api/direct/spots/test-t1/owner-panel', { ownerPin: PIN });
  assert.equal(panel.body.bookings.length, 1);
  const url = `/api/direct/bookings/${booked.body.booking.id}/cancel`;
  assert.equal((await s.call('POST', url, { cancelCode: 'WRONG' })).status, 403);
  assert.equal((await s.call('POST', url, { cancelCode: booked.body.cancelCode })).status, 200);
  await s.stop();
});

test('a wrong owner PIN cannot be guessed without limit', async () => {
  const s = await start();
  await s.call('POST', '/api/direct/spots', newSpot('T1'));
  const seen = [];
  for (let i = 0; i < 12; i += 1) {
    seen.push((await s.call('POST', '/api/direct/spots/test-t1/owner-panel', { ownerPin: `bad${i}` })).status);
  }
  assert.equal(seen[0], 401);
  assert.equal(seen.at(-1), 429);
  await s.stop();
});

test('the public write endpoints are rate limited, reading is not', async () => {
  const s = await start();
  const seen = [];
  for (let i = 0; i < 40; i += 1) {
    seen.push((await s.call('POST', '/api/direct/spots/boston-177/thank')).status);
  }
  assert.equal(seen[0], 200);
  assert.equal(seen.at(-1), 429);
  assert.equal((await s.call('GET', '/api/direct/spots')).status, 200);
  await s.stop();
});

test('sign-in attempts are rate limited', async () => {
  const s = await start();
  await manager(s, 'manager-a');
  const seen = [];
  for (let i = 0; i < 25; i += 1) {
    seen.push((await s.call('POST', '/api/auth/login', { username: 'manager-a', password: `bad${i}` })).status);
  }
  assert.equal(seen[0], 401);
  assert.equal(seen.at(-1), 429);
  await s.stop();
});

test('a spot without an owner PIN takes no bookings', async () => {
  const s = await start();
  const res = await s.call('POST', '/api/direct/spots/boston-177/book', guest(1));
  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'OWNER_NOT_SET');
  await s.stop();
});

test('in production the platform owner account comes from the server settings only', async () => {
  const s = await start({ env: { NODE_ENV: 'production' } });
  const res = await s.call('POST', '/api/auth/setup-admin', { username: 'someone', password: 'long-password' });
  assert.equal(res.status, 403);
  await s.stop();
});

test('full backup: platform owner only, and a restore brings everything back', async () => {
  const s = await start();
  await s.call('POST', '/api/direct/spots', newSpot('B1'));
  const booked = await s.call('POST', '/api/direct/spots/test-b1/book', guest(1));
  assert.equal(booked.status, 201);
  const manager = await s.call('POST', '/api/auth/register-manager', { username: 'mgr', password: 'long-password' });
  const owner = await s.call('POST', '/api/auth/setup-admin', { username: 'boss', password: 'long-password' });
  assert.equal((await s.call('GET', '/api/admin/backup')).status, 401);
  assert.equal((await s.call('GET', '/api/admin/backup', undefined, manager.body.token)).status, 403);
  const backup = await s.call('GET', '/api/admin/backup', undefined, owner.body.token);
  assert.equal(backup.status, 200);
  await s.stop();

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'parkshare-restore-'));
  fs.writeFileSync(path.join(dir, 'parkshare-store.json'), JSON.stringify(backup.body));
  const r = await start({ dir });
  const panel = await r.call('POST', '/api/direct/spots/test-b1/owner-panel', { ownerPin: PIN });
  assert.equal(panel.body.bookings[0].id, booked.body.booking.id);
  const login = { username: 'boss', password: 'long-password', role: 'super_admin' };
  assert.equal((await r.call('POST', '/api/auth/login', login)).status, 200);
  await r.stop();
});

test('arrived and left: only with the code or PIN, owner sees the times, leaving frees the spot', async () => {
  const s = await start();
  await s.call('POST', '/api/direct/spots', newSpot('P1'));
  const book = (n, extra) => s.call('POST', '/api/direct/spots/test-p1/book', guest(n, extra));
  const b = (await book(1, { startIso: inHours(0.1), endIso: inHours(5), guestResidency: 'resident' })).body;
  const later = (await book(2, { startIso: inHours(20), endIso: inHours(22), guestResidency: 'nonsense' })).body;
  const mark = (booking, action, auth) =>
    s.call('POST', `/api/direct/bookings/${booking.booking.id}/presence`, { action, ...auth });
  const code = { cancelCode: b.cancelCode };
  const panel = async () =>
    (await s.call('POST', '/api/direct/spots/test-p1/owner-panel', { ownerPin: PIN })).body.bookings.find(
      (x) => x.id === b.booking.id
    );

  assert.equal((await mark(b, 'arrived', { cancelCode: 'WRONG1' })).status, 403);
  assert.equal((await mark(b, 'left', code)).status, 409, 'cannot leave before arriving or starting');
  assert.equal((await mark(later, 'arrived', { cancelCode: later.cancelCode })).status, 409, 'too early');

  const arrived = await mark(b, 'arrived', code);
  assert.equal(arrived.status, 200);
  assert.equal((await mark(b, 'arrived', { ownerPin: PIN })).body.arrivedAtIso, arrived.body.arrivedAtIso);
  assert.equal((await panel()).arrivedAtIso, arrived.body.arrivedAtIso);
  assert.equal((await panel()).guestResidency, 'resident');
  const open = JSON.stringify((await s.call('GET', '/api/direct/spots')).body);
  assert.doesNotMatch(open, /arrivedAt|leftAt|Residency|nonsense/);

  assert.equal((await mark(b, 'left', code)).status, 200);
  assert.ok(Date.parse((await panel()).endIso) <= Date.now());
  assert.equal((await mark(b, 'undo', code)).status, 200);
  assert.equal((await panel()).endIso, b.booking.endIso);
  assert.equal((await panel()).startIso, b.booking.startIso);

  await mark(b, 'left', code);
  assert.equal((await book(3, { startIso: inHours(1), endIso: inHours(3) })).status, 201, 'the spot is free again');
  assert.equal((await mark(b, 'undo', code)).body.code, 'ALREADY_REBOOKED');
  assert.ok((await panel()).leftAtIso);
  await s.stop();
});

test('contact details are erased 30 days after a booking ends, newer ones stay', async () => {
  let s = await start();
  await s.call('POST', '/api/direct/spots', newSpot('R1'));
  for (const n of [1, 2, 3]) {
    const times = { startIso: inHours(n * 10), endIso: inHours(n * 10 + 2), guestPlate: 'PLATE', note: 'NOTE' };
    assert.equal((await s.call('POST', '/api/direct/spots/test-r1/book', guest(n, times))).status, 201);
  }
  await s.stop();
  const data = JSON.parse(fs.readFileSync(s.storePath, 'utf8'));
  const days = { '0600000001': 31, '0600000002': 29, '0600000003': 31 };
  for (const b of data.directBookings) {
    const end = Date.now() - days[b.guestPhone] * 24 * 3600e3;
    b.startIso = new Date(end - 7200e3).toISOString();
    b.endIso = new Date(end).toISOString();
    if (b.guestPhone === '0600000003') b.status = 'Cancelled';
  }
  fs.writeFileSync(s.storePath, JSON.stringify(data));

  s = await start({ dir: s.dir });
  const saved = JSON.parse(fs.readFileSync(s.storePath, 'utf8')).directBookings;
  assert.equal(saved.length, 3);
  const erased = saved.filter((b) => b.contactErasedAtIso);
  assert.equal(erased.length, 2);
  assert.doesNotMatch(JSON.stringify(erased), /0600000|Test Guest|PLATE|NOTE|T[13]"/);
  assert.equal(saved.find((b) => !b.contactErasedAtIso).guestPhone, '0600000002');
  const panel = await s.call('POST', '/api/direct/spots/test-r1/owner-panel', { ownerPin: PIN });
  assert.equal(panel.body.bookings.filter((b) => b.contactErased).length, 2);
  await s.stop();
});

test('a deleted spot stays deleted after a restart', async () => {
  let s = await start();
  await s.call('POST', '/api/direct/spots/boston-177/claim-owner', { ownerPin: PIN });
  assert.equal((await s.call('POST', '/api/direct/spots/boston-177/delete', { ownerPin: PIN })).status, 200);
  await s.stop();
  s = await start({ dir: s.dir });
  assert.deepEqual((await s.call('GET', '/api/direct/spots')).body.spots, []);
  await s.stop();
});

test('an unreadable data file is kept, not overwritten', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'parkshare-test-'));
  fs.writeFileSync(path.join(dir, 'parkshare-store.json'), '{"directSpots": [ broken');
  const s = await start({ dir });
  await s.call('POST', '/api/direct/spots', newSpot('T1'));
  const kept = fs.readdirSync(dir).filter((f) => f.includes('unreadable'));
  assert.equal(kept.length, 1);
  assert.match(fs.readFileSync(path.join(dir, kept[0]), 'utf8'), /broken/);
  await s.stop();
});

test('owner settings: an invalid value changes nothing', async () => {
  const s = await start();
  await s.call('POST', '/api/direct/spots', newSpot('T1'));
  const patch = (body) => s.call('PATCH', '/api/direct/spots/test-t1/owner-settings', { ownerPin: PIN, ...body });
  assert.equal((await patch({ ownerDisplayName: 'Changed', newOwnerPin: '1' })).status, 400);
  assert.equal((await patch({ ownerDisplayName: 'Changed', availabilityMode: 'one_time' })).status, 400);
  const [spot] = (await s.call('GET', '/api/direct/spots?building=test')).body.spots;
  assert.equal(spot.ownerDisplayName, 'Test Owner');
  assert.equal(spot.availabilityMode, 'always');
  await s.stop();
});

test('the WhatsApp text for the owner uses Dutch time', async () => {
  const s = await start();
  await s.call('POST', '/api/direct/spots', newSpot('T1'));
  const g = guest(1);
  const res = await s.call('POST', '/api/direct/spots/test-t1/book', g);
  const expected = new Date(g.startIso).toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam' });
  assert.ok(decodeURIComponent(res.body.ownerWhatsAppUrl).includes(expected));
  await s.stop();
});

test('managers cannot reach or change another manager’s building', async () => {
  const s = await start();
  const a = await manager(s, 'manager-a');
  const b = await manager(s, 'manager-b');
  const mk = (token, id, invite) =>
    s.call('POST', '/api/manager/buildings', { community: building(id), initialInvite: invite }, token);
  assert.equal(
    (await mk(a, 'comm-a', { id: 'inv-a', communityId: 'comm-a', token: 'join-comm-a', active: true, submissionsCount: 0 })).status,
    201
  );
  await s.call('POST', '/api/manager/buildings/comm-a/roster', { entries: [entry('comm-a', 'r1', 'P1', '+31600000001')] }, a);

  assert.equal((await mk(b, 'comm-a')).status, 409, 'an existing building id is refused');
  assert.equal((await mk(b, 'comm-b')).status, 201);
  await s.call('POST', '/api/manager/buildings/comm-b/roster', { entries: [entry('comm-a', 'x1', 'P9', '+31600000009')] }, b);
  const stateA = (await s.call('GET', '/api/state', undefined, a)).body;
  const stateB = (await s.call('GET', '/api/state', undefined, b)).body;
  assert.deepEqual(stateA.rosterEntries.map((e) => e.bayCode), ['P1']);
  assert.ok(!JSON.stringify(stateB).includes('+31600000001'));
  assert.deepEqual(stateB.rosterEntries.map((e) => e.communityId), ['comm-b']);

  // A paused invite link stops working.
  assert.equal((await s.call('GET', '/api/invite/join-comm-a')).status, 200);
  const invite = stateA.inviteLinks[0];
  await s.call('PATCH', `/api/manager/invites/${invite.id}/toggle`, {}, a);
  assert.equal((await s.call('GET', '/api/invite/join-comm-a')).status, 404);

  // Residents: no booking in a building that is not connected, no writing into it, and revoking ends access.
  const reg = await s.call('POST', '/api/auth/register-resident', {
    identifier: '+31600000009', unitOrBay: 'P9', username: 'resident-b', password: 'test-password',
  });
  assert.equal(reg.status, 201);
  const r = reg.body.token;
  const foreign = stateA.resources[0].id;
  const booking = { option: { segments: [{ resource: { id: foreign }, startMin: 600, endMin: 660 }] } };
  assert.ok((await s.call('POST', '/api/bookings', booking, r)).status >= 400);
  assert.equal((await s.call('POST', '/api/reviews', { resourceId: foreign, communityId: 'comm-a', rating: 1 }, r)).status, 403);
  assert.equal((await s.call('POST', '/api/extended-requests', { communityId: 'comm-a' }, r)).status, 403);
  await s.call('POST', '/api/privacy/log-export', { communityId: 'comm-a', actorLabel: 'x' }, r);
  const after = (await s.call('GET', '/api/state', undefined, a)).body;
  assert.ok(!after.privacyAudits.some((x) => x.category === 'gdpr_export'));

  const own = stateB.rosterEntries[0];
  await s.call('PATCH', `/api/manager/roster/${own.id}/toggle`, {}, b);
  assert.equal((await s.call('GET', '/api/state', undefined, r)).status, 401);
  assert.equal((await s.call('POST', '/api/auth/login', { username: 'resident-b', password: 'test-password' })).status, 403);
  await s.stop();
});

test('the manager list accepts the usual ways to write a bay code and a phone number', async () => {
  const s = await start();
  const m = await manager(s, 'manager-a');
  await s.call('POST', '/api/manager/buildings', { community: building('comm-a') }, m);
  const entries = [entry('comm-a', 'r1', 'P6-204', '+31600000001'), entry('comm-a', 'r2', 'P6-205', '06 0000 0002')];
  await s.call('POST', '/api/manager/buildings/comm-a/roster', { entries }, m);
  const verify = async (identifier, unitOrBay) =>
    (await s.call('POST', '/api/invite/verify', { identifier, unitOrBay })).status;
  for (const phone of ['+31600000001', '0600000001', '0031600000001', '+31 (0)6 0000 0001', '31600000001']) {
    assert.equal(await verify(phone, 'P6 204'), 200, phone);
  }
  assert.equal(await verify('+31600000002', 'p6205'), 200);
  assert.equal(await verify('R1@Example.test', 'P6-204'), 200);
  assert.equal(await verify('0600000009', 'P6-204'), 403);
  assert.equal(await verify('0600000001', 'P6-205'), 403, 'someone else’s bay');
  await s.stop();
});

test('self-declared sign-up: per building, no takeover of a bay, no other residents’ details, revocable', async () => {
  const s = await start();
  const m = await manager(s, 'manager-a');
  const owner = (await s.call('POST', '/api/auth/setup-admin', { username: 'boss', password: 'long-password' })).body.token;
  for (const id of ['comm-a', 'comm-b']) {
    await s.call('POST', '/api/manager/buildings', { community: { ...building(id), strictWhitelistOnly: true } }, m);
  }
  await s.call('POST', '/api/manager/buildings/comm-a/roster', { entries: [entry('comm-a', 'r1', 'P1', '+31600000001')] }, m);
  const who = { identifier: '0600000005', unitOrBay: '12' };
  const verify = (extra) => s.call('POST', '/api/invite/verify', { ...who, ...extra });
  const join = (extra) =>
    s.call('POST', '/api/auth/register-resident', {
      ...who, declaredResident: true, communityId: 'comm-a', fullName: 'New Neighbour',
      username: 'neighbour', password: 'test-password', shareMyBay: false, ...extra,
    });

  assert.equal((await verify()).status, 403, 'closed by default');
  assert.equal((await join()).status, 403);
  const toggle = (token) => s.call('PATCH', '/api/admin/buildings/comm-a/toggle-open-signup', undefined, token);
  assert.equal((await toggle(m)).status, 403);
  assert.equal((await toggle(owner)).body.buildings.find((b) => b.id === 'comm-a').openSignup, true);

  const offer = await verify();
  assert.equal(offer.body.needsDeclaration, true);
  assert.deepEqual(offer.body.communities.map((c) => c.id), ['comm-a']);
  assert.equal((await verify({ inviteToken: 'join-comm-b' })).status, 403, 'other buildings stay closed');
  assert.equal((await verify({ identifier: 'nonsense' })).status, 403);

  assert.equal((await join({ declaredResident: false })).status, 403);
  assert.equal((await join({ communityId: 'comm-b' })).status, 403);
  assert.equal((await join({ fullName: '' })).status, 400);
  assert.equal((await join({ shareMyBay: true, bayCode: 'p-1' })).status, 409, 'bay belongs to someone on the list');
  const joined = await join({ shareMyBay: true, bayCode: 'P7' });
  assert.equal(joined.status, 201);

  const state = JSON.stringify((await s.call('GET', '/api/state', undefined, joined.body.token)).body);
  for (const secret of ['+31600000001', 'Resident r1', 'r1@example.test', 'U-r1']) {
    assert.ok(!state.includes(secret), `a self-declared resident must not see ${secret}`);
  }

  const list = (await s.call('GET', '/api/state', undefined, m)).body;
  assert.ok(list.resources.some((r) => r.code === 'P7'));
  const mine = list.rosterEntries.find((e) => e.selfDeclared);
  assert.equal(mine.ownerName, 'New Neighbour');
  await s.call('PATCH', `/api/manager/roster/${mine.id}/toggle`, {}, m);
  assert.equal((await s.call('GET', '/api/state', undefined, joined.body.token)).status, 401);
  assert.equal((await verify({ unitOrBay: '99' })).status, 403, 'a revoked person cannot declare again');
  await s.stop();
});
