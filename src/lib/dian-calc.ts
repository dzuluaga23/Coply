import { createClient } from "@/lib/supabase/server";
import { getFamilyMembers } from "@/lib/data";

export interface MemberDian {
  profile_id: string;
  name: string;
  role: string;
  year: number;
  elapsedMonths: number;
  /** Valores totales (app + extras) por criterio */
  ingresos: number;
  tarjeta: number;
  compras: number;
  consignaciones: number;
  patrimonio: number;
  /** Lo que la familia registró a mano */
  extras: {
    patrimonio: number;
    ingresos: number;
    tarjeta: number;
    compras: number;
    consignaciones: number;
  };
  /** Lo que la app calculó solo */
  autos: {
    ingresos: number;
    tarjeta: number;
    compras: number;
    consignaciones: number;
  };
}

export interface DianOverview {
  year: number;
  elapsedMonths: number;
  members: MemberDian[];
}

/** Calcula los 5 criterios DIAN de cada miembro de la familia para el año en curso */
export async function computeDianOverview(
  familyId: string
): Promise<DianOverview> {
  const today = new Date();
  const year = today.getFullYear();
  const elapsedMonths = today.getMonth() + 1;

  const supabase = await createClient();
  const members = await getFamilyMembers(familyId);

  const [{ data: txs }, { data: purchases }, { data: dianRows }] =
    await Promise.all([
      supabase
        .from("transactions")
        .select("kind, amount, created_by")
        .eq("family_id", familyId)
        .gte("occurred_at", `${year}-01-01`)
        .lte("occurred_at", `${year}-12-31`),
      supabase
        .from("card_purchases")
        .select("total_amount, created_by")
        .eq("family_id", familyId)
        .gte("first_month", `${year}-01-01`)
        .lte("first_month", `${year}-12-31`),
      supabase
        .from("dian_data")
        .select("*")
        .eq("family_id", familyId)
        .eq("year", year),
    ]);

  const transactions = (txs ?? []) as Array<{
    kind: "gasto" | "ingreso";
    amount: string | number;
    created_by: string;
  }>;
  const cardPurchases = (purchases ?? []) as Array<{
    total_amount: string | number;
    created_by: string;
  }>;
  const dianList = (dianRows ?? []) as unknown as Array<{
    profile_id: string;
    patrimonio_bruto: string | number;
    extra_ingresos: string | number;
    extra_tarjeta: string | number;
    extra_compras: string | number;
    extra_consignaciones: string | number;
  }>;

  const dataByProfile = new Map(dianList.map((d) => [d.profile_id, d]));

  const memberData: MemberDian[] = members.map((m) => {
    const d = dataByProfile.get(m.profile.id);
    const num = (v: string | number | undefined) => Number(v ?? 0);

    const ingresosApp = transactions
      .filter((t) => t.created_by === m.user_id && t.kind === "ingreso")
      .reduce((s, t) => s + Number(t.amount), 0);

    const tarjetaApp = cardPurchases
      .filter((p) => p.created_by === m.user_id)
      .reduce((s, p) => s + Number(p.total_amount), 0);

    const gastosApp = transactions
      .filter((t) => t.created_by === m.user_id && t.kind === "gasto")
      .reduce((s, t) => s + Number(t.amount), 0);

    const consignacionesApp = ingresosApp;

    return {
      profile_id: m.profile.id,
      name: m.profile.display_name,
      role: m.role,
      year,
      elapsedMonths,
      ingresos: ingresosApp + num(d?.extra_ingresos),
      tarjeta: tarjetaApp + num(d?.extra_tarjeta),
      compras: gastosApp + tarjetaApp + num(d?.extra_compras),
      consignaciones: consignacionesApp + num(d?.extra_consignaciones),
      patrimonio: num(d?.patrimonio_bruto),
      extras: {
        patrimonio: num(d?.patrimonio_bruto),
        ingresos: num(d?.extra_ingresos),
        tarjeta: num(d?.extra_tarjeta),
        compras: num(d?.extra_compras),
        consignaciones: num(d?.extra_consignaciones),
      },
      autos: {
        ingresos: ingresosApp,
        tarjeta: tarjetaApp,
        compras: gastosApp + tarjetaApp,
        consignaciones: consignacionesApp,
      },
    };
  });

  return { year, elapsedMonths, members: memberData };
}
