import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getUserContext } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import {
  formatCOP,
  formatDateShort,
} from "@/lib/format";
import { currentMonthKey, monthLabel, shiftMonth } from "@/lib/cards";
import { CardPurchase, TransactionWithMeta } from "@/lib/types";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Receipt,
  Wallet,
} from "lucide-react";

export const instant = false;

/** Valida el mes de la URL (?mes=YYYY-MM); si no sirve, usa el actual */
function resolveMonth(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return value;
  return currentMonthKey();
}

function monthRange(month: string): { start: string; end: string } {
  const [y, m] = month.split("-").map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const p = (n: number) => String(n).padStart(2, "0");
  return {
    start: `${month}-01`,
    end: `${month}-${p(lastDay)}`,
  };
}

/** Nombre largo del mes: "Noviembre de 2026" */
function monthTitle(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const label = new Intl.DateTimeFormat("es-CO", {
    month: "long",
    year: "numeric",
  }).format(new Date(y, m - 1, 1));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export default function ReportesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  return (
    <Suspense fallback={<ReportesSkeleton />}>
      <ReportesContent searchParams={searchParams} />
    </Suspense>
  );
}

function ReportesSkeleton() {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 md:p-8">
      <Skeleton className="h-8 w-56" />
      <div className="grid gap-4 sm:grid-cols-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
    </div>
  );
}

async function ReportesContent({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const ctx = await getUserContext();
  if (!ctx?.family) redirect("/bienvenida");

  const params = await searchParams;
  const month = resolveMonth(params.mes);
  const previous = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  const current = currentMonthKey();

  const { start, end } = monthRange(month);
  const prevRange = monthRange(previous);

  const supabase = await createClient();

  const [
    { data: rawTxs },
    { data: rawPrevTxs },
    { data: rawPayments },
    { data: rawPurchases },
    { data: rawCards },
  ] = await Promise.all([
    supabase
      .from("transactions")
      .select(
        `*, category:categories (name, color), profile:profiles (display_name)`
      )
      .eq("family_id", ctx.family.id)
      .gte("occurred_at", start)
      .lte("occurred_at", end)
      .order("occurred_at", { ascending: false }),
    supabase
      .from("transactions")
      .select("kind, amount")
      .eq("family_id", ctx.family.id)
      .gte("occurred_at", prevRange.start)
      .lte("occurred_at", prevRange.end),
    supabase
      .from("card_payments")
      .select("card_id, amount, paid_at, note")
      .eq("family_id", ctx.family.id)
      .gte("paid_at", start)
      .lte("paid_at", end),
    supabase
      .from("card_purchases")
      .select("*, card_id")
      .eq("family_id", ctx.family.id)
      .gte("first_month", start)
      .lte("first_month", end),
    supabase.from("cards").select("id, name").eq("family_id", ctx.family.id),
  ]);

  const txs = (rawTxs ?? []) as unknown as TransactionWithMeta[];
  const prevTxs = (rawPrevTxs ?? []) as Array<{
    kind: "gasto" | "ingreso";
    amount: string | number;
  }>;
  const payments = (rawPayments ?? []) as Array<{
    card_id: string;
    amount: string | number;
    paid_at: string;
    note: string;
  }>;
  const purchases = (rawPurchases ?? []) as unknown as CardPurchase[];
  const cards = (rawCards ?? []) as Array<{ id: string; name: string }>;
  const cardName = new Map(cards.map((c) => [c.id, c.name]));

  const income = txs
    .filter((t) => t.kind === "ingreso")
    .reduce((s, t) => s + Number(t.amount), 0);
  const expense = txs
    .filter((t) => t.kind === "gasto")
    .reduce((s, t) => s + Number(t.amount), 0);
  const balance = income - expense;

  const prevExpense = prevTxs
    .filter((t) => t.kind === "gasto")
    .reduce((s, t) => s + Number(t.amount), 0);
  const expenseDiff = expense - prevExpense;

  // Gastos por categoría
  const byCategory = new Map<string, { name: string; color: string; total: number }>();
  for (const t of txs) {
    if (t.kind !== "gasto") continue;
    const key = t.category?.name ?? "Sin categoría";
    const entry = byCategory.get(key) ?? {
      name: key,
      color: t.category?.color ?? "#64748b",
      total: 0,
    };
    entry.total += Number(t.amount);
    byCategory.set(key, entry);
  }
  const categories = [...byCategory.values()].sort((a, b) => b.total - a.total);

  // Quién gastó qué
  const byMember = new Map<string, { name: string; total: number; count: number }>();
  for (const t of txs) {
    if (t.kind !== "gasto") continue;
    const name = t.profile?.display_name ?? "Alguien";
    const entry = byMember.get(name) ?? { name, total: 0, count: 0 };
    entry.total += Number(t.amount);
    entry.count += 1;
    byMember.set(name, entry);
  }
  const members = [...byMember.values()].sort((a, b) => b.total - a.total);

  // Tarjetas: abonos y compras del mes
  const totalPaid = payments.reduce((s, p) => s + Number(p.amount), 0);
  const purchasesTotal = purchases.reduce(
    (s, p) => s + Number(p.total_amount),
    0
  );
  const biggest = [...txs]
    .filter((t) => t.kind === "gasto")
    .sort((a, b) => Number(b.amount) - Number(a.amount))
    .slice(0, 5);

  return (
    <div className="flex flex-1 flex-col gap-6 p-4 md:p-8">
      {/* Encabezado + navegación de mes */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reportes</h1>
          <p className="text-muted-foreground text-sm">
            El resumen de la casa, mes por mes
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="icon" asChild aria-label="Mes anterior">
            <Link href={`/panel/reportes?mes=${previous}`}>
              <ChevronLeft className="h-4 w-4" />
            </Link>
          </Button>
          <span className="flex min-w-44 items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-medium">
            <CalendarDays className="h-4 w-4 text-muted-foreground" />
            {monthTitle(month)}
          </span>
          {month < current ? (
            <Button variant="outline" size="icon" asChild aria-label="Mes siguiente">
              <Link href={`/panel/reportes?mes=${next}`}>
                <ChevronRight className="h-4 w-4" />
              </Link>
            </Button>
          ) : (
            <Button variant="outline" size="icon" disabled aria-label="Mes siguiente">
              <ChevronRight className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      {/* Resumen */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <ArrowDownCircle className="h-4 w-4 text-emerald-600" />
              Entró
            </CardDescription>
            <CardTitle className="text-xl tabular-nums text-emerald-600">
              {formatCOP(income)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <ArrowUpCircle className="h-4 w-4 text-red-500" />
              Salió
            </CardDescription>
            <CardTitle className="text-xl tabular-nums text-red-500">
              {formatCOP(expense)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Wallet className="h-4 w-4 text-muted-foreground" />
              Balance del mes
            </CardDescription>
            <CardTitle
              className={`text-xl tabular-nums ${
                balance < 0 ? "text-red-500" : "text-foreground"
              }`}
            >
              {formatCOP(balance)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Vs. {monthLabel(previous)}</CardDescription>
            <CardTitle
              className={`text-xl tabular-nums ${
                expenseDiff > 0 ? "text-red-500" : "text-emerald-600"
              }`}
            >
              {expenseDiff === 0
                ? "Igual"
                : `${expenseDiff > 0 ? "▲" : "▼"} ${formatCOP(
                    Math.abs(expenseDiff)
                  )}`}
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              {expenseDiff === 0
                ? "Gastaste lo mismo"
                : expenseDiff > 0
                  ? "Gastaste más que el mes pasado"
                  : "Gastaste menos que el mes pasado"}
            </p>
          </CardHeader>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Gastos por categoría */}
        <Card>
          <CardHeader>
            <CardTitle>Gastos por categoría</CardTitle>
            <CardDescription>Dónde se fue la plata este mes</CardDescription>
          </CardHeader>
          <CardContent>
            {categories.length === 0 ? (
              <EmptyHint text="No hay gastos registrados en este mes." />
            ) : (
              <div className="space-y-4">
                {categories.map((c) => (
                  <div key={c.name} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="flex min-w-0 items-center gap-2 font-medium">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: c.color }}
                        />
                        <span className="truncate">{c.name}</span>
                      </span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {formatCOP(c.total)}{" "}
                        <span className="text-xs">
                          ({expense > 0 ? Math.round((c.total / expense) * 100) : 0}%)
                        </span>
                      </span>
                    </div>
                    <Progress
                      value={expense > 0 ? (c.total / expense) * 100 : 0}
                      className="h-2"
                    />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Quién gastó */}
        <Card>
          <CardHeader>
            <CardTitle>¿Quién gastó qué?</CardTitle>
            <CardDescription>Gastos por miembro de la familia</CardDescription>
          </CardHeader>
          <CardContent>
            {members.length === 0 ? (
              <EmptyHint text="Nadie ha registrado gastos este mes." />
            ) : (
              <div className="space-y-4">
                {members.map((m) => (
                  <div key={m.name} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="truncate font-medium">{m.name}</span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {formatCOP(m.total)}{" "}
                        <span className="text-xs">
                          ({m.count} mov.)
                        </span>
                      </span>
                    </div>
                    <Progress
                      value={expense > 0 ? (m.total / expense) * 100 : 0}
                      className="h-2"
                    />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Tarjetas del mes */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CreditCard className="h-4 w-4" />
              Tarjetas
            </CardTitle>
            <CardDescription>
              Abonos hechos y compras nuevas en {monthLabel(month)}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">
                  Abonado / extractos pagados
                </span>
                <span className="font-medium tabular-nums text-emerald-600">
                  {formatCOP(totalPaid)}
                </span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Compras nuevas</span>
                <span className="font-medium tabular-nums">
                  {formatCOP(purchasesTotal)}{" "}
                  <span className="text-xs text-muted-foreground">
                    ({purchases.length})
                  </span>
                </span>
              </div>

              {payments.length > 0 && (
                <ul className="divide-y border-t pt-1">
                  {payments.slice(0, 5).map((p, i) => (
                    <li
                      key={`${p.card_id}-${p.paid_at}-${i}`}
                      className="flex items-center justify-between gap-2 py-2 text-sm"
                    >
                      <span className="min-w-0 truncate">
                        {cardName.get(p.card_id) ?? "Tarjeta"}
                        <span className="text-xs text-muted-foreground">
                          {" "}
                          · {formatDateShort(p.paid_at)}
                        </span>
                      </span>
                      <span className="shrink-0 tabular-nums text-emerald-600">
                        {formatCOP(Number(p.amount))}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {purchases.length > 0 && (
                <ul className="divide-y border-t pt-1">
                  {purchases.slice(0, 5).map((p) => (
                    <li
                      key={p.id}
                      className="flex items-center justify-between gap-2 py-2 text-sm"
                    >
                      <span className="min-w-0 truncate">
                        {p.description || "Compra"}
                        <span className="text-xs text-muted-foreground">
                          {" "}
                          · {cardName.get(p.card_id) ?? "Tarjeta"} ·{" "}
                          {p.installments} cuota(s)
                        </span>
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {formatCOP(Number(p.total_amount))}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {payments.length === 0 && purchases.length === 0 && (
                <p className="pt-2 text-sm text-muted-foreground">
                  Sin movimientos de tarjetas en este mes.
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Gastos más grandes */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Receipt className="h-4 w-4" />
              Los gastos más grandes
            </CardTitle>
            <CardDescription>Top 5 de {monthLabel(month)}</CardDescription>
          </CardHeader>
          <CardContent>
            {biggest.length === 0 ? (
              <EmptyHint text="No hay gastos registrados en este mes." />
            ) : (
              <ul className="divide-y">
                {biggest.map((t) => (
                  <li
                    key={t.id}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {t.description || t.category?.name || "Gasto"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDateShort(t.occurred_at)} ·{" "}
                        {t.profile?.display_name ?? "Alguien"}
                        {t.category?.name ? ` · ${t.category.name}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-medium tabular-nums">
                      {formatCOP(Number(t.amount))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function EmptyHint({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground">
      <Wallet className="h-8 w-8 opacity-40" />
      <p>{text}</p>
    </div>
  );
}
