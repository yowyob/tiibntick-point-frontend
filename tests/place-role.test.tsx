// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/context/I18nContext", () => ({
  useT: () => (key: string, params?: Record<string, unknown>) => (params ? `${key}|${Object.values(params).join(",")}` : key),
}));

import { PlaceRoleTag } from "@/components/console/PlaceRoleTag";
import { placeRoles } from "@/lib/placeRole";

afterEach(cleanup);
const place = (owner: boolean, roles: string[]) => ({ relayPointId: "p", owner, roles, permissions: [] });

describe("rôle de la personne sur son point", () => {
  it("propriétaire d'abord, puis les rôles d'équipe du plus large au plus étroit, chacun une fois", () => {
    expect(placeRoles(place(true, []))).toEqual(["OWNER"]);
    expect(placeRoles(place(false, ["RELAY_POINT_DRIVER", "RELAY_POINT_MANAGER", "RELAY_POINT_DRIVER"]))).toEqual(["RELAY_POINT_MANAGER", "RELAY_POINT_DRIVER"]);
    expect(placeRoles(place(false, ["RELAY_POINT_OWNER"]))).toEqual(["OWNER"]);
  });
  it("un code inconnu n'est jamais montré ; sans place, aucun rôle", () => {
    expect(placeRoles(place(false, ["SUPER_ADMIN_X"]))).toEqual([]);
    expect(placeRoles(null)).toEqual([]);
    expect(placeRoles(undefined)).toEqual([]);
  });
  it("le bandeau dit « Votre rôle » avec le nom traduit ; rien sans rôle", () => {
    const { rerender, container } = render(<PlaceRoleTag place={place(false, ["RELAY_POINT_DRIVER"])} />);
    expect(screen.getByTestId("place-role").textContent).toBe("place.role.yours|team.role.RELAY_POINT_DRIVER");
    rerender(<PlaceRoleTag place={place(true, [])} />);
    expect(screen.getByTestId("place-role").textContent).toBe("place.role.yours|place.role.OWNER");
    rerender(<PlaceRoleTag place={null} />);
    expect(container.textContent).toBe("");
  });
});
