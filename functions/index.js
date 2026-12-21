// HealthTracker server jobs · Build 1
//
// nightlyBackup: every night at 3:00 AM (Toronto time) writes a full JSON copy of
// each family (people, events, illnesses, imports, photos) to Cloud Storage at
//   gs://<bucket>/backups/<familyId>/<YYYY-MM-DD>.json
// then reads it back and records the result in families/<id>/backups so the app
// can show "Backed up today at 3:00 AM · checked".
// Old copies are pruned: 30 daily + the 1st of each month for 12 months.
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { createHash } from 'node:crypto';

initializeApp();
const db = getFirestore();
const COLS = ['people', 'events', 'episodes', 'imports', 'attachments'];

async function backupFamily(fid, kind) {
  const fam = await db.doc(`families/${fid}`).get();
  const out = { app: 'HealthTracker', format: 1, exportedAt: new Date().toISOString(), family: { name: fam.get('name'), places: fam.get('places') || [] } };
  const counts = {};
  for (const c of COLS) {
    const snap = await db.collection(`families/${fid}/${c}`).get();
    out[c] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    counts[c] = snap.size;
  }
  const body = JSON.stringify(out);
  const sha = createHash('sha256').update(body).digest('hex');
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
  const path = `backups/${fid}/${day}${kind === 'manual' ? '-manual-' + Date.now() : ''}.json`;
  const file = getStorage().bucket().file(path);
  await file.save(body, { contentType: 'application/json', resumable: false });
  // Check the copy: download it again and compare checksums.
  const [back] = await file.download();
  const verified = createHash('sha256').update(back).digest('hex') === sha;
  await db.collection(`families/${fid}/backups`).add({ at: new Date().toISOString(), path, sizeBytes: body.length, counts, sha256: sha, verified, kind });
  return { path, verified, counts };
}

async function prune(fid) {
  const [files] = await getStorage().bucket().getFiles({ prefix: `backups/${fid}/` });
  const daily = files.filter(f => /\d{4}-\d{2}-\d{2}\.json$/.test(f.name)).sort((a, b) => b.name.localeCompare(a.name));
  const keep = new Set(daily.slice(0, 30).map(f => f.name));
  daily.filter(f => f.name.endsWith('-01.json')).slice(0, 12).forEach(f => keep.add(f.name));
  await Promise.all(daily.filter(f => !keep.has(f.name)).map(f => f.delete().catch(() => {})));
}

export const nightlyBackup = onSchedule({ schedule: '0 3 * * *', timeZone: 'America/Toronto', memory: '512MiB', timeoutSeconds: 540 }, async () => {
  const fams = await db.collection('families').get();
  for (const f of fams.docs) {
    try { await backupFamily(f.id, 'daily'); await prune(f.id); }
    catch (e) { console.error('Backup failed for', f.id, e); }
  }
});

// "Back up now" from the app (any family member).
export const backupNow = onCall({ memory: '512MiB' }, async req => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  const user = await db.doc(`users/${uid}`).get();
  const fid = user.get('familyId');
  const fam = fid && (await db.doc(`families/${fid}`).get());
  if (!fam?.exists || !(fam.get('members') || []).includes(uid)) throw new HttpsError('permission-denied', 'Not a member of this family.');
  return backupFamily(fid, 'manual');
});
