import { describe, expect, it } from 'vitest'
import { createMemorySnapshotStore, isTransportError, loadSnapshot, MAX_AGE_MS, purgeSnapshots, readThrough, saveSnapshot } from '@/lib/client/offline-snapshots'

describe('copies locales des lectures (Point)', () => {
  it('isole par personne/espace et expire après 7 jours', async () => {
    const store = createMemorySnapshotStore()
    await saveSnapshot('u1:t1', 'parcels:P1', [1], store, 0)
    await saveSnapshot('u2:t1', 'parcels:P1', [2], store, 0)
    expect((await loadSnapshot('u1:t1', 'parcels:P1', store, 10))?.data).toEqual([1])
    expect((await loadSnapshot('u2:t1', 'parcels:P1', store, 10))?.data).toEqual([2])
    expect(await loadSnapshot('u1:t1', 'parcels:P1', store, MAX_AGE_MS + 1)).toBeNull()
  })
  it('sans réseau rend la copie, mais un refus du serveur reste un refus', async () => {
    const store = createMemorySnapshotStore()
    await saveSnapshot('u', 'k', ['OLD'], store)
    const down = async () => { throw new Error('Network Error') }
    expect((await readThrough('u', 'k', down, isTransportError, store)).data).toEqual(['OLD'])
    const refused = async () => { throw { response: { status: 403 } } }
    await expect(readThrough('u', 'k', refused, isTransportError, store)).rejects.toMatchObject({ response: { status: 403 } })
  })
  it('purge à la déconnexion', async () => {
    const store = createMemorySnapshotStore()
    await saveSnapshot('u', 'k', 1, store)
    await purgeSnapshots(undefined, store)
    expect(await store.all()).toHaveLength(0)
  })
  it('classe les erreurs de transport', () => {
    expect(isTransportError(new Error('x'))).toBe(true)
    expect(isTransportError({ response: { status: 503 } })).toBe(true)
    expect(isTransportError({ response: { status: 404 } })).toBe(false)
    expect(isTransportError({ response: { status: 401 } })).toBe(false)
  })
})
