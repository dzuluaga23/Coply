import Link from "next/link";
import { WifiOff } from "lucide-react";

export const metadata = {
  title: "Sin conexión · Coply",
};

export default function SinConexionPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted">
        <WifiOff className="h-8 w-8 text-muted-foreground" />
      </div>
      <h1 className="text-xl font-bold">Estás sin conexión</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        Cuando vuelva el internet, tus datos se cargan de nuevo. Todo lo que ya
        registraste sigue a salvo.
      </p>
      <Link
        href="/panel"
        className="mt-2 text-sm font-medium text-primary underline underline-offset-4"
      >
        Reintentar
      </Link>
    </main>
  );
}
