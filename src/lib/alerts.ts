import { createClient } from "@/lib/supabase/server";
import {
  currentMonthKey,
  extractoCerrado,
  extractoDueDate,
  installmentValue,
  localTodayISO,
  monthLabel,
  purchaseActiveIn,
  shiftMonth,
} from "@/lib/cards";
import { LIMIT_FLOW, LIMIT_PATRIMONIO } from "@/lib/dian";
import { computeDianOverview } from "@/lib/dian-calc";
import { formatCOP, formatDateShort } from "@/lib/format";
import type { CardPurchase } from "@/lib/types";

export interface AlertItem {
  id: string;
  level: "red" | "amber";
  kind: "mora" | "vence" | "dian";
  title: string;
  detail: string;
  href: string;
  amount?: number;
}

/** Días entre hoy y una fecha YYYY-MM-DD (negativo si ya pasó) */
function daysUntil(iso: string, today = localTodayISO()): number {
  const toUTC = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUTC(iso) - toUTC(today)) / 86_400_000);
}

interface CardRow {
  id: string;
  name: string;
  cutoff_day: number;
  payment_due_days: number;
}

/**
 * Avisos de la familia: extractos de tarjeta por vencer o en mora,
 * y miembros con el semáforo DIAN en amarillo o rojo.
 */
export async function getAlerts(familyId: string): Promise<AlertItem[]> {
  const supabase = await createClient();
  const today = localTodayISO();

  const [{ data: cardRows }, { data: purchaseRows }, { data: paymentRows }] =
    await Promise.all([
      supabase
        .from("cards")
        .select("id, name, cutoff_day, payment_due_days")
        .eq("family_id", familyId),
      supabase
        .from("card_purchases")
        .select("*, card_id")
        .eq("family_id", familyId),
      supabase
        .from("card_payments")
        .select("card_id, paid_month, amount")
        .eq("family_id", familyId)
        .not("paid_month", "is", null),
    ]);

  const cards = (cardRows ?? []) as CardRow[];
  const purchases = (purchaseRows ?? []) as CardPurchase[];
  const payments = (paymentRows ?? []) as Array<{
    card_id: string;
    paid_month: string;
    amount: string | number;
  }>;

  const alerts: AlertItem[] = [];
  const current = currentMonthKey();

  for (const card of cards) {
    const cardPurchases = purchases.filter((p) => p.card_id === card.id);
    if (cardPurchases.length === 0) continue;

    // Pagos por mes (cobertura de extractos)
    const paidByMonth = new Map<string, number>();
    for (const p of payments) {
      if (p.card_id !== card.id) continue;
      const m = p.paid_month.slice(0, 7);
      paidByMonth.set(m, (paidByMonth.get(m) ?? 0) + Number(p.amount));
    }

    // Mes más antiguo con cuotas: desde ahí revisamos extractos pendientes
    const earliest = cardPurchases
      .map((p) => p.first_month.slice(0, 7))
      .sort()[0];

    let month = earliest;
    let guard = 0;
    while (month <= current && guard < 36) {
      guard++;
      const due = cardPurchases
        .filter((p) => purchaseActiveIn(p, month))
        .reduce((s, p) => s + installmentValue(p), 0);
      const covered = paidByMonth.get(month) ?? 0;
      const remaining = Math.max(due - covered, 0);

      if (due > 0 && remaining > 0.5 && extractoCerrado(month, card.cutoff_day, today)) {
        const dueDate = extractoDueDate(month, card.cutoff_day, card.payment_due_days);
        const days = daysUntil(dueDate, today);

        if (days < 0) {
          alerts.push({
            id: `mora-${card.id}-${month}`,
            level: "red",
            kind: "mora",
            title: `Extracto ${monthLabel(month)} en mora — ${card.name}`,
            detail: `Venció el ${formatDateShort(dueDate)} (hace ${Math.abs(
              days
            )} día${Math.abs(days) === 1 ? "" : "s"}). Faltan ${formatCOP(remaining)}.`,
            href: `/panel/tarjetas/${card.id}`,
            amount: remaining,
          });
        } else if (days <= 7) {
          alerts.push({
            id: `vence-${card.id}-${month}`,
            level: "amber",
            kind: "vence",
            title: `Extracto ${monthLabel(month)} por vencer — ${card.name}`,
            detail:
              days === 0
                ? `Vence hoy. Debes ${formatCOP(remaining)}.`
                : days === 1
                  ? `Vence mañana (${formatDateShort(dueDate)}). Debes ${formatCOP(remaining)}.`
                  : `Vence en ${days} días (${formatDateShort(dueDate)}). Debes ${formatCOP(remaining)}.`,
            href: `/panel/tarjetas/${card.id}`,
            amount: remaining,
          });
        }
      }

      month = shiftMonth(month, 1);
    }
  }

  // ---- Semáforo DIAN ----
  const { year, members } = await computeDianOverview(familyId);

  const criteria: Array<{ label: string; value: number; limit: number }> = [];
  for (const m of members) {
    criteria.length = 0;
    criteria.push(
      { label: "ingresos", value: m.ingresos, limit: LIMIT_FLOW },
      { label: "consumos con tarjeta", value: m.tarjeta, limit: LIMIT_FLOW },
      { label: "compras y consumos", value: m.compras, limit: LIMIT_FLOW },
      { label: "consignaciones", value: m.consignaciones, limit: LIMIT_FLOW },
      { label: "patrimonio", value: m.patrimonio, limit: LIMIT_PATRIMONIO }
    );

    const worst = criteria.reduce((a, b) => (b.value / b.limit > a.value / a.limit ? b : a));
    const ratio = worst.value / worst.limit;

    if (ratio >= 1) {
      alerts.push({
        id: `dian-${m.profile_id}`,
        level: "red",
        kind: "dian",
        title: `${m.name} superó un tope DIAN`,
        detail: `Sus ${worst.label} (${formatCOP(
          worst.value
        )}) pasaron el límite de ${year}. Debe declarar renta.`,
        href: "/panel/dian",
        amount: worst.value,
      });
    } else if (ratio >= 0.7) {
      alerts.push({
        id: `dian-${m.profile_id}`,
        level: "amber",
        kind: "dian",
        title: `${m.name} va en ${Math.round(ratio * 100)}% de un tope DIAN`,
        detail: `Sus ${worst.label} van en ${formatCOP(
          worst.value
        )} de ${formatCOP(worst.limit)}. Si sigue así podría tener que declarar.`,
        href: "/panel/dian",
        amount: worst.value,
      });
    }
  }

  // Rojos primero; mora antes que vence; luego por fecha/monto
  const levelOrder = { red: 0, amber: 1 };
  const kindOrder = { mora: 0, vence: 1, dian: 2 };
  alerts.sort(
    (a, b) =>
      levelOrder[a.level] - levelOrder[b.level] ||
      kindOrder[a.kind] - kindOrder[b.kind] ||
      (b.amount ?? 0) - (a.amount ?? 0)
  );

  return alerts;
}
