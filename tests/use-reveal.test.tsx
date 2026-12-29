// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useReveal } from "@/lib/client/use-reveal";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("useReveal : une valeur sensible masquée par défaut", () => {
  it("ne lit rien avant le clic, puis montre la valeur et la masque au bout du délai", async () => {
    const f = vi.fn(async () => "123456");
    const { result } = renderHook(() => useReveal(f, 400));
    expect(result.current.phase).toBe("idle");
    expect(f).not.toHaveBeenCalled();
    act(() => result.current.reveal());
    await waitFor(() => expect(result.current.phase).toBe("shown"));
    expect(result.current.value).toBe("123456");
    await waitFor(() => expect(result.current.phase).toBe("idle"), { timeout: 3000 });
    expect(result.current.value).toBeNull();
  });

  it("un second clic pendant la lecture n'envoie pas une seconde requête", async () => {
    let done!: (v: string) => void;
    const f = vi.fn(() => new Promise<string>((r) => { done = r; }));
    const { result } = renderHook(() => useReveal(f));
    act(() => { result.current.reveal(); result.current.reveal(); });
    expect(f).toHaveBeenCalledTimes(1);
    await act(async () => done("1"));
    expect(result.current.phase).toBe("shown");
  });

  it("échec : état d'erreur avec la cause, pas de valeur, rien rejoué ; un nouveau clic relit", async () => {
    const f = vi.fn().mockRejectedValueOnce({ response: { status: 403 } }).mockResolvedValueOnce("654321");
    const { result } = renderHook(() => useReveal(f));
    act(() => result.current.reveal());
    await waitFor(() => expect(result.current.phase).toBe("error"));
    expect(result.current.value).toBeNull();
    expect(f).toHaveBeenCalledTimes(1);
    act(() => result.current.reveal());
    await waitFor(() => expect(result.current.value).toBe("654321"));
  });

  it("masque et oublie la valeur quand l'onglet passe en arrière-plan", async () => {
    const { result } = renderHook(() => useReveal(async () => "111222"));
    act(() => result.current.reveal());
    await waitFor(() => expect(result.current.value).toBe("111222"));
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(result.current.value).toBeNull();
    expect(result.current.phase).toBe("idle");
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  });

  it("une réponse qui arrive après le masquage n'est jamais affichée", async () => {
    let done!: (v: string) => void;
    const { result } = renderHook(() => useReveal(() => new Promise<string>((r) => { done = r; })));
    act(() => result.current.reveal());
    act(() => result.current.hide());
    await act(async () => done("999999"));
    expect(result.current.value).toBeNull();
    expect(result.current.phase).toBe("idle");
  });
});
