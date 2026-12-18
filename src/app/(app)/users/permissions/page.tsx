import { Shell } from "@/components/shell";
import { Button, Card, Flash, LinkButton, PageHeader } from "@/components/ui";
import { getDb } from "@/db/client";
import { ACTIONS, AREAS } from "@/domain/access/areas";
import { can } from "@/domain/access/access";
import { listRolesWithPermissions } from "@/domain/users";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { setPermissionsAction } from "../actions";

const COL = { view: "canView", create: "canCreate", approve: "canApprove", change_approved: "canChangeApproved" } as const;

export default async function PermissionsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("users");
  const { t } = c;
  const list = await listRolesWithPermissions(getDb());
  const editable = can(c.access, "users", "change_approved");
  return (
    <Shell c={c} active="/users">
      <PageHeader title={t("users.permissions")} subtitle={t("users.permissions_hint")} actions={<LinkButton href="/users">{t("common.back")}</LinkButton>} />
      <Flash {...flashFrom(t as never, await searchParams)} />
      {list.map((r) => (
        <Card key={r.id} title={<span id={`role-${r.id}`}>{r.name}</span>} flush>
          <form action={setPermissionsAction}>
            <input type="hidden" name="roleId" value={r.id} />
            <fieldset disabled={!editable} className="border-0 p-0 m-0 min-w-0">
              <div className="overflow-x-auto">
                <table className="t" style={{ minWidth: 720 }}>
                  <thead><tr><th scope="col">{t("common.name")}</th>{ACTIONS.map((a) => <th key={a} scope="col" className="!text-center">{t(`perm.${a}`)}</th>)}</tr></thead>
                  <tbody>
                    {AREAS.map((area) => {
                      const p = r.permissions.find((x) => x.area === area);
                      return (
                        <tr key={area}>
                          <th scope="row">{t(`area.${area}`)}</th>
                          {ACTIONS.map((a) => (
                            <td key={a} className="!text-center">
                              <input type="checkbox" name={`${area}:${a}`} defaultChecked={p?.[COL[a]] ?? false} aria-label={`${t(`area.${area}`)} — ${t(`perm.${a}`)}`} className="size-4 accent-[var(--primary)]" />
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {editable && <div className="px-5 py-4 border-t border-line-soft"><Button variant="primary">{t("common.save")}</Button></div>}
            </fieldset>
          </form>
        </Card>
      ))}
    </Shell>
  );
}
