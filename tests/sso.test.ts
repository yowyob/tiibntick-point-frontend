import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { createHash } from "node:crypto";
import { NextRequest } from "next/server";

/** Faux Kernel + faux Core dans un seul serveur : on enregistre ce qu'ils reçoivent. */
let server: http.Server;
let base = "";
let seen: { method: string; url: string; headers: http.IncomingHttpHeaders; body: string }[] = [];
let tokenResponse: { status: number; body: unknown } = { status: 200, body: {} };
let coreMe: { status: number; body: unknown } = { status: 200, body: {} };
let kernelRefresh: { status: number; body: unknown } = { status: 200, body: {} };

const jwt = (claims: object) => `h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s`;
const ACCESS = jwt({ sub: "u-1", tid: "tenant-1", exp: 4102444800, authorities: ["ROLE_CLIENT"] });
const CORE_PROFILE = { id: "core-1", firstName: "Ada", lastName: "Lovelace", email: "ada@example.org", phone: "+237600000000", isActive: true, userType: "LIVREUR", clientId: "client-1", freelancerId: "free-1" };

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      seen.push({ method: req.method ?? "", url: req.url ?? "", headers: req.headers, body });
      const json = (status: number, payload: unknown) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(payload));
      };
      if (req.url === "/oauth2/token") return json(tokenResponse.status, tokenResponse.body);
      if (req.url === "/api/users/me") return json(200, { data: { firstName: "Ada", lastName: "Lovelace", email: "ada@example.org", phoneNumber: "+237600000000" } });
      if (req.url === "/api/auth/me") return json(coreMe.status, coreMe.body);
      if (req.url === "/api/auth/refresh") return json(kernelRefresh.status, kernelRefresh.body);
      if (req.url === "/api/auth/logout") return json(200, { data: { revoked: true } });
      json(404, {});
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

beforeEach(() => {
  seen = [];
  vi.resetModules();
  process.env.YOWAUTH_URL = "https://auth.example";
  process.env.KERNEL_BASE_URL = base;
  process.env.KERNEL_CLIENT_ID = "point-kernel-client";
  process.env.KERNEL_CLIENT_API_KEY = "secret+with/specials=";
  process.env.YOWAUTH_REDIRECT_URI = "https://point.example/auth/callback";
  process.env.CORE_BACKEND_URL = base;
  tokenResponse = {
    status: 200,
    body: { access_token: ACCESS, refresh_token: "r-1", expires_in: 900, refresh_expires_in: 1209600, tenant_id: "tenant-1", organization_id: "org-1", agency_id: "agency-1", user_id: "u-1" },
  };
  coreMe = { status: 200, body: CORE_PROFILE };
  kernelRefresh = { status: 200, body: { data: { accessToken: "new-access", refreshToken: "new-refresh", expiresInSeconds: 900 } } };
});
afterEach(() => vi.restoreAllMocks());

const cookieOf = (res: Response) => (res.headers.get("set-cookie") ?? "").split(";")[0];
const ORG = "11111111-2222-4333-8444-555555555555";
const AGENCY = "66666666-7777-4888-8999-000000000000";
const TENANT = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

async function start(query = "") {
  const { GET } = await import("@/app/api/auth/sso/start/route");
  return GET(new NextRequest(`https://point.example/api/auth/sso/start${query}`));
}
async function callback(cookie: string, state: string, code = "code-1") {
  const { POST } = await import("@/app/api/auth/sso/callback/route");
  return POST(new NextRequest("https://point.example/api/auth/sso/callback", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ code, state }) }));
}

describe("SSO : départ", () => {
  it("redirige vers One ID avec PKCE S256, state et adresse déclarée, et pose un cookie HttpOnly Lax", async () => {
    const res = await start("?prompt=create&next=/rp-manager");
    expect(res.status).toBe(307);
    const url = new URL(res.headers.get("location")!);
    expect(url.origin + url.pathname).toBe("https://auth.example/authorize");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("client_id")).toBe("point-kernel-client");
    expect(url.searchParams.get("redirect_uri")).toBe("https://point.example/auth/callback");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("prompt")).toBe("create");
    expect(url.searchParams.get("state")!.length).toBeGreaterThan(20);
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toMatch(/tnt_point_sso=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toMatch(/Secure/i);
    // le secret du client ne sort jamais dans la redirection
    expect(res.headers.get("location")).not.toContain("secret");
  });

  it("sans configuration complète : redirection relative vers /login, rien vers One ID", async () => {
    delete process.env.KERNEL_CLIENT_API_KEY;
    const res = await start();
    expect(res.headers.get("location")).toBe("/login?erreur=sso-indisponible");
    const { GET } = await import("@/app/api/auth/sso/status/route");
    expect(await (await GET()).json()).toMatchObject({ enabled: false });
  });

  it("transmet l'organisation, l'agence et select_account, et ignore le reste", async () => {
    const ok = new URL((await start(`?prompt=select_account&organization_id=${ORG}&agency_id=${AGENCY}`)).headers.get("location")!);
    expect(ok.searchParams.get("prompt")).toBe("select_account");
    expect(ok.searchParams.get("organization_id")).toBe(ORG);
    expect(ok.searchParams.get("agency_id")).toBe(AGENCY);
    const bad = new URL((await start("?prompt=none&organization_id=x&agency_id=1%20OR%201")).headers.get("location")!);
    expect(bad.searchParams.get("prompt")).toBeNull();
    expect(bad.searchParams.get("organization_id")).toBeNull();
    expect(bad.searchParams.get("agency_id")).toBeNull();
  });

  it("n'accepte que des chemins relatifs de l'application pour `next`", async () => {
    const { safeNext } = await import("@/lib/server/sso/config");
    expect(safeNext("/rp-manager")).toBe("/rp-manager");
    expect(safeNext("https://evil.example")).toBeUndefined();
    expect(safeNext("//evil.example")).toBeUndefined();
    expect(safeNext("/api/auth/sso/logout")).toBeUndefined();
    expect(safeNext("/auth/callback")).toBeUndefined();
  });
});

describe("SSO : retour et session", () => {
  it("échange le code (client_secret_post + verifier PKCE) et ouvre une session `via: sso` avec le profil métier du Core", async () => {
    const started = await start("?next=/rp-manager");
    const state = new URL(started.headers.get("location")!).searchParams.get("state")!;
    const challenge = new URL(started.headers.get("location")!).searchParams.get("code_challenge")!;
    const res = await callback(cookieOf(started), state);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.session).toMatchObject({
      token: ACCESS, refreshToken: "r-1", via: "sso", id: "core-1", tenantId: "tenant-1", organizationId: "org-1", agencyId: "agency-1",
      firstName: "Ada", email: "ada@example.org", userType: "LIVREUR", clientId: "client-1", deliveryPersonId: "free-1",
    });
    expect(data.next).toBe("/rp-manager");
    expect(res.headers.get("set-cookie")).toMatch(/tnt_point_sso=;/);

    const exchange = seen.find((s) => s.url === "/oauth2/token")!;
    const form = new URLSearchParams(exchange.body);
    expect(form.get("grant_type")).toBe("authorization_code");
    expect(form.get("client_id")).toBe("point-kernel-client");
    expect(form.get("client_secret")).toBe("secret+with/specials=");
    expect(form.get("redirect_uri")).toBe("https://point.example/auth/callback");
    expect(createHash("sha256").update(form.get("code_verifier")!, "ascii").digest("base64url")).toBe(challenge);
    // le profil métier est lu avec le jeton de la personne
    expect(seen.find((s) => s.url === "/api/auth/me")!.headers.authorization).toBe(`Bearer ${ACCESS}`);
  });

  it("sans profil métier côté Core : la session s'ouvre quand même, d'après le jeton et le Kernel", async () => {
    coreMe = { status: 404, body: { message: "Profil introuvable" } };
    const started = await start();
    const state = new URL(started.headers.get("location")!).searchParams.get("state")!;
    const res = await callback(cookieOf(started), state);
    expect(res.status).toBe(200);
    const { session } = await res.json();
    expect(session).toMatchObject({ token: ACCESS, via: "sso", id: "u-1", userType: "CLIENT", firstName: "Ada", email: "ada@example.org" });
    expect(session.clientId).toBeUndefined();
  });

  it("un jeton portant ROLE_TNT_ADMIN donne un compte administrateur quand le Core ne répond pas", async () => {
    const { userTypeFromAuthorities } = await import("@/lib/server/sso/session");
    expect(userTypeFromAuthorities(["ROLE_TNT_ADMIN"])).toBe("ADMIN");
    expect(userTypeFromAuthorities(["ROLE_FREELANCER"])).toBe("LIVREUR");
    expect(userTypeFromAuthorities(["ROLE_CLIENT"])).toBe("CLIENT");
    expect(userTypeFromAuthorities([])).toBe("CLIENT");
  });

  it("refuse un state qui ne correspond pas (anti-falsification) sans appeler le Kernel", async () => {
    const started = await start();
    const res = await callback(cookieOf(started), "autre-state");
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_state");
    expect(seen.some((s) => s.url === "/oauth2/token")).toBe(false);
  });

  it("sans cookie du parcours : login_expired", async () => {
    expect((await (await callback("", "x")).json()).error).toBe("login_expired");
  });

  it("remonte invalid_grant du Kernel (code expiré ou déjà utilisé)", async () => {
    tokenResponse = { status: 400, body: { error: "invalid_grant" } };
    const started = await start();
    const state = new URL(started.headers.get("location")!).searchParams.get("state")!;
    const res = await callback(cookieOf(started), state);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_grant");
  });
});

describe("SSO : renouvellement et déconnexion", () => {
  const post = async (path: string, body: unknown, headers: Record<string, string> = {}) => {
    const mod = path === "refresh" ? await import("@/app/api/auth/sso/refresh/route") : await import("@/app/api/auth/sso/logout/route");
    return mod.POST(new NextRequest(`https://point.example/api/auth/sso/${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) }));
  };

  it("renouvelle auprès du Kernel avec la clé de l'application et garde l'ancien refreshToken s'il n'en revient pas", async () => {
    kernelRefresh = { status: 200, body: { data: { accessToken: "new-access", expiresInSeconds: 900 } } };
    const res = await post("refresh", { refreshToken: "r-1" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ accessToken: "new-access", refreshToken: "r-1", expiresInSeconds: 900 });
    const sent = seen.find((s) => s.url === "/api/auth/refresh")!;
    expect(sent.headers["x-client-id"]).toBe("point-kernel-client");
    expect(sent.headers["x-api-key"]).toBe("secret+with/specials=");
    expect(JSON.parse(sent.body)).toEqual({ refreshToken: "r-1" });
  });

  it("refus définitif du Kernel : 401 (la session se termine) ; Kernel en panne : 5xx (le navigateur réessaie)", async () => {
    kernelRefresh = { status: 401, body: { message: "Jeton révoqué" } };
    expect((await post("refresh", { refreshToken: "r-1" })).status).toBe(401);
    kernelRefresh = { status: 503, body: {} };
    expect((await post("refresh", { refreshToken: "r-1" })).status).toBeGreaterThanOrEqual(500);
    expect((await post("refresh", {})).status).toBe(400);
  });

  it("déconnexion : révoque au Kernel et rend l'adresse de fermeture de la session One ID", async () => {
    const res = await post("logout", { refreshToken: "r-1" }, { authorization: "Bearer a-1" });
    const data = await res.json();
    expect(data.revoked).toBe(true);
    expect(new URL(data.redirect).origin).toBe("https://auth.example");
    const sent = seen.find((s) => s.url === "/api/auth/logout")!;
    expect(sent.headers.authorization).toBe("Bearer a-1");
    expect(JSON.parse(sent.body)).toEqual({ refreshToken: "r-1" });
  });
});

describe("SSO : organisation et agence", () => {
  const SWITCHED = jwt({ sub: "u-2", tid: TENANT, exp: 4102444800, authorities: ["ROLE_CLIENT"] });
  /** Le faux Kernel ci-dessus ne connaît pas le changement de contexte : on intercepte ces deux routes. */
  function fakeContexts(answer: (url: string) => Response | undefined) {
    const real = globalThis.fetch;
    const calls: { url: string; init?: RequestInit }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      calls.push({ url, init });
      const mine = answer(url);
      return mine ? Promise.resolve(mine) : real(input, init);
    });
    return calls;
  }
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const switchRequest = (body: unknown) =>
    new NextRequest("https://point.example/api/auth/sso/contexts", { method: "POST", headers: { authorization: "Bearer a-1", "content-type": "application/json" }, body: JSON.stringify(body) });

  it("change de contexte avec le jeton de la personne et la clé de ce front, et rend une nouvelle session", async () => {
    const calls = fakeContexts((url) =>
      url.endsWith("/api/auth/switch-context")
        ? reply(200, { data: { selectedTenantId: TENANT, selectedOrganizationId: ORG, selectedAgencyId: AGENCY, session: { accessToken: SWITCHED, refreshToken: "r-2", expiresInSeconds: 900 } } })
        : undefined,
    );
    const { POST } = await import("@/app/api/auth/sso/contexts/route");
    const res = await POST(switchRequest({ tenantId: TENANT, organizationId: ORG, agencyId: AGENCY }));
    expect(res.status).toBe(200);
    expect((await res.json()).session).toMatchObject({ token: SWITCHED, refreshToken: "r-2", via: "sso", tenantId: TENANT, organizationId: ORG, agencyId: AGENCY });
    const sent = calls.find((c) => c.url.endsWith("/api/auth/switch-context"))!;
    expect(sent.init?.headers).toMatchObject({ Authorization: "Bearer a-1", "X-Client-Id": "point-kernel-client" });
    expect(JSON.parse(String(sent.init?.body))).toEqual({ tenantId: TENANT, organizationId: ORG, agencyId: AGENCY });
  });

  it("second facteur exigé : renvoie vers le portail ; refus du Kernel : son message", async () => {
    let status = 202;
    fakeContexts((url) =>
      url.endsWith("/api/auth/switch-context")
        ? status === 202
          ? reply(202, { data: { nextStep: "CONFIRM_MFA", mfaToken: "m" } })
          : reply(403, { errorCode: "AGENCY_NOT_AVAILABLE", message: "Agence non accessible." })
        : undefined,
    );
    const { POST } = await import("@/app/api/auth/sso/contexts/route");
    expect((await (await POST(switchRequest({ tenantId: TENANT, organizationId: ORG }))).json()).next).toBe(`/api/auth/sso/start?prompt=select_account&organization_id=${ORG}`);
    status = 403;
    const refused = await POST(switchRequest({ tenantId: TENANT, organizationId: ORG }));
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ error: "AGENCY_NOT_AVAILABLE", message: "Agence non accessible." });
  });

  it("sans jeton ou sans espace valide : rien n'est envoyé au Kernel ; Kernel ancien : unsupported", async () => {
    const calls = fakeContexts((url) => (url.endsWith("/api/auth/me/contexts") ? reply(404, {}) : undefined));
    const { GET, POST } = await import("@/app/api/auth/sso/contexts/route");
    expect((await GET(new NextRequest("https://point.example/api/auth/sso/contexts"))).status).toBe(401);
    expect((await POST(switchRequest({ tenantId: "x" }))).status).toBe(400);
    expect(calls).toHaveLength(0);
    const old = await GET(new NextRequest("https://point.example/api/auth/sso/contexts", { headers: { authorization: "Bearer a-1" } }));
    expect(await old.json()).toEqual({ contexts: [], unsupported: true });
  });

  it("lanceur : départ SSO avec le contexte, environnement du portail, administration pour les seuls administrateurs", async () => {
    const { appLinks } = await import("@/lib/server/sso/apps");
    const links = Object.fromEntries(appLinks({ organizationId: ORG, agencyId: AGENCY, ssoSession: true }).map((a) => [a.id, a.href]));
    expect(links.stockman).toBe(`https://stockman.yowyob.com/api/auth/sso/start?organization_id=${ORG}&agency_id=${AGENCY}`);
    expect(links.go).toBe(`https://tiigo-dev.yowyob.com/api/auth/sso/start?organization_id=${ORG}&agency_id=${AGENCY}`);
    expect(links.agency).toBe("https://tiiagency-dev.yowyob.com/");
    expect(links.account).toBe("https://auth.example/");
    expect(links.admin).toBeUndefined();
    expect(appLinks({ admin: true, ssoSession: true }).find((a) => a.id === "admin")!.href).toBe("https://tiibntick.yowyob.com/api/auth/sso/start");
    // Portail de développement : les applications qui ont une jumelle -dev pointent dessus.
    process.env.YOWAUTH_URL = "https://auth-dev.yowyob.com";
    expect(appLinks({ ssoSession: true }).find((a) => a.id === "fabric")!.href).toBe("https://fabric-dev.yowyob.com/api/auth/sso/start");
    // Session ouverte par formulaire : de simples liens.
    expect(appLinks({}).find((a) => a.id === "ksm")!.href).toBe("https://ksm-dev.yowyob.com/");
  });
});

describe("Espace propriétaire : identité de la session Yowyob", () => {
  const me = async (headers: Record<string, string> = {}) => {
    vi.doMock("next/headers", () => ({ cookies: () => ({ get: () => undefined }) }));
    const { GET } = await import("@/app/api/relay-auth/me/route");
    return GET(new NextRequest("https://point.example/api/relay-auth/me", { headers }));
  };

  it("sans cookie ni jeton : 401", async () => {
    expect((await me()).status).toBe(401);
  });

  it("jeton vérifié par le Core : un espace vide pour un compte sans point relais lié", async () => {
    const res = await me({ authorization: "Bearer a-1" });
    expect(res.status).toBe(200);
    const data = (await res.json()).data;
    expect(data).toMatchObject({ id: "core-1", fullName: "Ada Lovelace", email: "ada@example.org", managedRelayPointIds: [], relayPoints: [] });
    expect(seen.find((s) => s.url === "/api/auth/me")!.headers.authorization).toBe("Bearer a-1");
  });

  it("jeton refusé par le Core : 401, jamais d'identité lue dans le jeton tel quel", async () => {
    coreMe = { status: 401, body: { message: "Jeton invalide" } };
    expect((await me({ authorization: `Bearer ${jwt({ email: "owner@example.org" })}` })).status).toBe(401);
  });
});
