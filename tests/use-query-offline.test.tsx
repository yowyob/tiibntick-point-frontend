// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearQueryCache, setCacheScope } from "@/lib/client/query-cache";
import { useQuery } from "@/lib/client/use-query";
import { loadSnapshot, saveSnapshot } from "@/lib/client/offline-snapshots";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => cleanup());
beforeEach(() => { setCacheScope("u1:t1"); clearQueryCache(); });

// Pas d'IndexedDB sous jsdom : le stockage par défaut est alors la mémoire du module, partagée par ces tests.
describe("useQuery hors ligne", () => {
  it("garde la lecture réussie puis, sans réseau, montre la copie datée", async () => {
    const ok = renderHook(() => useQuery(async () => ["colis A"], [], { key: "parcels:P1", offline: true }));
    await waitFor(() => expect(ok.result.current.data).toEqual(["colis A"]));
    expect(ok.result.current.savedAt).toBeNull();
    await waitFor(async () => expect((await loadSnapshot("u1:t1", "parcels:P1"))?.data).toEqual(["colis A"]));
    ok.unmount();

    clearQueryCache(); // autre visite : le cache mémoire est vide, le réseau est tombé
    const down = renderHook(() => useQuery(async () => { throw new Error("Network Error"); }, [], { key: "parcels:P1", offline: true }));
    await waitFor(() => expect(down.result.current.data).toEqual(["colis A"]));
    expect(down.result.current.savedAt).toBeTypeOf("number");
    expect(down.result.current.error).toBeUndefined();
  });

  it("un refus du serveur n'est pas masqué par la copie", async () => {
    await saveSnapshot("u1:t1", "parcels:P2", ["vieux"]);
    const refused = renderHook(() => useQuery(async () => { throw { response: { status: 403 } }; }, [], { key: "parcels:P2", offline: true }));
    await waitFor(() => expect(refused.result.current.error).toMatchObject({ response: { status: 403 } }));
    expect(refused.result.current.data).toBeUndefined();
  });

  it("sans option offline, rien n'est gardé ni relu", async () => {
    const f = vi.fn(async () => { throw new Error("Network Error"); });
    await saveSnapshot("u1:t1", "plain", ["x"]);
    const r = renderHook(() => useQuery(f, [], { key: "plain" }));
    await waitFor(() => expect(r.result.current.error).toBeDefined());
    expect(r.result.current.data).toBeUndefined();
  });

  it("une autre personne ne voit pas la copie", async () => {
    await saveSnapshot("u1:t1", "parcels:P3", ["à u1"]);
    setCacheScope("u2:t1");
    const r = renderHook(() => useQuery(async () => { throw new Error("Network Error"); }, [], { key: "parcels:P3", offline: true }));
    await waitFor(() => expect(r.result.current.error).toBeDefined());
    expect(r.result.current.data).toBeUndefined();
  });
});
