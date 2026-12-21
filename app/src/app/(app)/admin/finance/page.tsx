import { campusWhere, getCtx } from "@/lib/auth/context";
import { prisma } from "@/lib/db";
import ConfirmDelete from "@/shared/ConfirmDelete";
import { deleteTransaction, saveTransaction } from "./actions";
import { format } from "date-fns";

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const ctx = await getCtx();
  const [tx, campuses] = await Promise.all([
    prisma.transaction.findMany({ where: campusWhere(ctx), include: { campus: true }, orderBy: { date: "desc" }, take: 30 }),
    ctx.activeCampusId ? Promise.resolve([]) : prisma.campus.findMany({ where: { schoolId: ctx.schoolId, id: { in: ctx.allowedCampusIds }, active: true } }),
  ]);
  const totals = tx.reduce((a, t) => ({ ...a, [t.type]: a[t.type] + t.amount }), { INCOME: 0, EXPENSE: 0 });

  return (
    <div className="flex flex-col gap-4 xl:flex-row">
      <div className="card flex-1 min-w-0">
        <h1 className="text-lg font-semibold">Finance</h1>
        <p className="text-xs text-gray-500 mb-3">Latest 30 transactions · Income {totals.INCOME.toLocaleString()} · Expense {totals.EXPENSE.toLocaleString()}</p>
        {error && <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-600 mb-2">{error}</p>}
        <table className="w-full text-sm">
          <thead><tr className="text-left text-gray-500"><th className="py-2">Date</th><th>Campus</th><th>Category</th><th>Type</th><th className="text-right">Amount</th><th /></tr></thead>
          <tbody>
            {tx.map((t) => (
              <tr key={t.id} className="border-b border-gray-100 even:bg-slate-50">
                <td className="py-2">{format(t.date, "yyyy-MM-dd")}</td><td>{t.campus.code}</td><td>{t.category}</td>
                <td><span className={`rounded px-2 py-0.5 text-xs ${t.type === "INCOME" ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>{t.type}</span></td>
                <td className="text-right">{t.amount.toLocaleString()}</td>
                <td className="pl-2"><ConfirmDelete action={deleteTransaction.bind(null, t.id)} label="transaction" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form action={saveTransaction} className="card w-full xl:w-96 flex flex-col gap-3 h-fit">
        <h2 className="font-semibold">Add transaction</h2>
        {campuses.length > 0 && (
          <select name="campusId" required defaultValue="" className="input">
            <option value="" disabled>Campus</option>
            {campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
        <select name="type" className="input" defaultValue="INCOME"><option value="INCOME">Income</option><option value="EXPENSE">Expense</option></select>
        <input name="category" placeholder="Category (e.g. Tuition)" required className="input" />
        <input name="amount" type="number" step="0.01" min="0.01" placeholder="Amount" required className="input" />
        <input name="date" type="date" required className="input" />
        <div><button className="btn-primary">Add</button></div>
      </form>
    </div>
  );
}
