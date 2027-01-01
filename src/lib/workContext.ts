/**
 * Le contexte de travail de la session : l'organisation et l'agence du jeton (identifiants), avec leurs noms tels que
 * Yowyob les liste (`GET /api/auth/sso/contexts`). Logique pure, sans réseau : le bandeau et les textes s'en servent.
 */
export type ContextAgency = { agencyId: string; code: string | null; name: string | null; headquarter: boolean };
export type ContextOrganization = {
  tenantId: string;
  organizationId: string | null;
  organizationName: string | null;
  organizationCode: string | null;
  agencies: ContextAgency[];
};

export type WorkContext = {
  /** La session porte une organisation. */
  hasOrganization: boolean;
  /** La session porte une agence : sans elle, on travaille pour toute l'organisation. */
  hasAgency: boolean;
  organizationName: string | null;
  agencyName: string | null;
  /** Les noms ont pu être lus (sinon seuls les identifiants du jeton sont connus). */
  named: boolean;
};

const short = (id: string) => id.slice(0, 8);

export function resolveWorkContext(
  contexts: ContextOrganization[] | undefined,
  session: { organizationId?: string | null; agencyId?: string | null },
): WorkContext {
  const organizationId = session.organizationId || null;
  const agencyId = session.agencyId || null;
  const org = organizationId ? contexts?.find((c) => c.organizationId === organizationId) : undefined;
  const agency = agencyId ? (org?.agencies ?? contexts?.flatMap((c) => c.agencies) ?? []).find((a) => a.agencyId === agencyId) : undefined;
  return {
    hasOrganization: !!organizationId,
    hasAgency: !!agencyId,
    organizationName: organizationId ? org?.organizationName || org?.organizationCode || null : null,
    agencyName: agencyId ? agency?.name || agency?.code || null : null,
    named: !!contexts && (!organizationId || !!org),
  };
}

/** Le nom à montrer pour l'organisation ; à défaut de nom, un début d'identifiant plutôt que rien. */
export function organizationLabel(ctx: WorkContext, organizationId?: string | null): string {
  return ctx.organizationName || (organizationId ? short(organizationId) : "");
}

export function agencyLabel(ctx: WorkContext, agencyId?: string | null): string {
  return ctx.agencyName || (agencyId ? short(agencyId) : "");
}
