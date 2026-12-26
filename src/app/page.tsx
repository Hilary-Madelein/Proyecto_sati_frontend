import { cookies } from "next/headers";
import { connection } from "next/server";
import { FloodMonitor } from "@/features/flood-map/components/FloodMonitor";
import { getFloodMapData } from "@/features/flood-map/services/flood.service";
import { hasSatAccess, SAT_COOKIE } from "@/features/sat-access/sat-access";

export default async function Home() {
  // Datos en vivo: se piden al backend en cada visita, no al compilar.
  await connection();
  const data = await getFloodMapData();
  // Si este navegador ya entró al SAT de Santa Cruz (con el usuario y la contraseña genéricos).
  const satUnlocked = hasSatAccess((await cookies()).get(SAT_COOKIE)?.value);

  return (
    <main className="min-h-0 flex-1">
      <h1 className="sr-only">Sistema de alerta temprana para inundaciones en el Ecuador</h1>
      <FloodMonitor data={data} satUnlocked={satUnlocked} />
    </main>
  );
}
