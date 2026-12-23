import axios from "@/lib/axios";
import type { NewMember, Place, TeamMember, TeamRole } from "@/types/team";

/** Équipe du point relais : tout passe par le BFF de ce front, qui transmet au Core (lui seul décide des droits). */
const data = <T,>(res: { data: { data: T } }): T => res.data.data;
const base = (pointId: string) => `/api/relay-points/${pointId}/team`;

export async function listTeam(pointId: string): Promise<TeamMember[]> {
  return data(await axios.get(base(pointId)));
}
export async function addMember(pointId: string, member: NewMember): Promise<TeamMember> {
  return data(await axios.post(base(pointId), member));
}
export async function revokeMember(pointId: string, memberId: string): Promise<void> {
  await axios.post(`${base(pointId)}/${memberId}/revoke`, {});
}
export async function changeRole(pointId: string, memberId: string, roleCode: TeamRole, contractType?: string): Promise<TeamMember> {
  return data(await axios.post(`${base(pointId)}/${memberId}/role`, { roleCode, contractType }));
}
/** Ce que l'appelant est sur son point courant ; null quand il n'a pas de point (404 du Core). */
export async function myPlace(): Promise<Place | null> {
  return data(await axios.get("/api/me/place"));
}
