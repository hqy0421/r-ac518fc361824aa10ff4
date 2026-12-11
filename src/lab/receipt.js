const ASSET_PREFIX = '/assets/';

function assetKind(path) {
  return path.startsWith(ASSET_PREFIX) ? 'build' : 'module';
}

function classifyTransfer(resource) {
  if (resource.transfer > 0) return '传输';
  return resource.decoded > 0 ? '缓存或复用' : '体积不可用';
}

function receiptEntry(resource) {
  return {
    path: resource.path,
    kind: assetKind(resource.path),
    startedMs: Math.round(resource.start * 10) / 10,
    elapsedMs: Math.round(resource.duration * 10) / 10,
    bytes: resource.decoded,
    transfer: resource.transfer,
    delivery: classifyTransfer(resource)
  };
}

function totalize(entries) {
  const sizeKnown = entries.filter(entry => entry.bytes > 0);
  const network = entries.filter(entry => entry.transfer > 0);
  return {
    decodedBytes: sizeKnown.reduce((sum, entry) => sum + entry.bytes, 0),
    transferredBytes: network.reduce((sum, entry) => sum + entry.transfer, 0),
    deliveredCount: network.length,
    unmeasurableCount: entries.length - sizeKnown.length
  };
}

function gatheredAt(snapshot) {
  return new Date(snapshot.origin + snapshot.age).toISOString();
}

function identity(entry) {
  return entry.path + '@' + entry.startedMs;
}

export function captureResourceReceipt(snapshot, groupId, navigation = null) {
  const entries = snapshot.resources.map(receiptEntry);
  return {
    phase: 'first-open',
    groupId,
    gatheredAt: gatheredAt(snapshot),
    ageMs: Math.round(snapshot.age * 10) / 10,
    navigationMs: Number.isFinite(navigation) ? Math.round(navigation * 10) / 10 : null,
    entries,
    ...totalize(entries),
    reopen: null
  };
}

/**
 * Records a later opening of the lab without replacing the first-open evidence.
 * A resource request already captured (same path and start time) is reported as
 * reused, keeps no new transfer, and remains visible in the first-open entries.
 * Only requests never seen before are acquired, and only those add to the
 * post-first-open totals. Reuse is therefore never counted as a download.
 */
export function recordReopen(receipt, snapshot, groupId) {
  if (!receipt) return captureResourceReceipt(snapshot, groupId);
  const previous = receipt.reopen?.acquired ?? [];
  const seen = new Map([...receipt.entries, ...previous].map(entry => [identity(entry), entry]));
  const knownPaths = new Set([...seen.values()].map(entry => entry.path));
  const current = snapshot.resources.map(receiptEntry);
  const reused = current
    .filter(entry => seen.has(identity(entry)))
    .map(entry => ({
      ...entry,
      firstTransfer: seen.get(identity(entry)).transfer,
      transfer: 0,
      delivery: '重开复用'
    }));
  const reclaimed = current
    .filter(entry => !seen.has(identity(entry)) && knownPaths.has(entry.path))
    .map(entry => ({...entry, delivery: '重开重取'}));
  const fresh = current
    .filter(entry => !knownPaths.has(entry.path))
    .map(entry => ({...entry, delivery: '重开新取'}));
  const acquired = [...reclaimed, ...fresh];
  const allAcquired = [...previous, ...acquired];
  const totals = totalize(allAcquired);
  return {
    ...receipt,
    reopen: {
      groupId,
      gatheredAt: gatheredAt(snapshot),
      ageMs: Math.round(snapshot.age * 10) / 10,
      reused,
      reusedCount: reused.length,
      acquired: allAcquired,
      acquiredCount: allAcquired.length,
      latestNewCount: acquired.length,
      acquiredBytes: totals.decodedBytes,
      acquiredTransfer: totals.transferredBytes
    }
  };
}
