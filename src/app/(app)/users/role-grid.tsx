import type { T } from "@/lib/i18n";

/** Checkbox grid: one column per company, one row per role. A person can hold several roles in one company. */
export function RoleGrid({ t, companies, roles, checked }: {
  t: T; companies: { id: string; name: string }[]; roles: { id: string; name: string }[]; checked: Set<string>;
}) {
  return (
    <fieldset className="border-0 p-0 m-0 min-w-0">
      <legend className="text-[13px] font-semibold text-label mb-2">{t("users.role_matrix")}</legend>
      <div className="overflow-x-auto border border-line rounded-xl">
        <table className="t" style={{ minWidth: 160 + companies.length * 140 }}>
          <thead><tr><th scope="col">{t("users.roles")}</th>{companies.map((c) => <th scope="col" key={c.id} className="!text-center">{c.name}</th>)}</tr></thead>
          <tbody>
            {roles.map((r) => (
              <tr key={r.id}>
                <th scope="row">{r.name}</th>
                {companies.map((c) => {
                  const v = `${c.id}:${r.id}`;
                  return (
                    <td key={c.id} className="!text-center">
                      <input type="checkbox" name="grant" value={v} defaultChecked={checked.has(v)} aria-label={`${r.name} — ${c.name}`} className="size-4 accent-[var(--primary)]" />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </fieldset>
  );
}
