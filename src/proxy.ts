import { NextResponse, type NextRequest } from "next/server";
import { hasSatAccess, SAT_COOKIE } from "@/features/sat-access/sat-access";

/**
 * Los videos de La Cascada (public/videos/galapagos) son parte del SAT de Santa Cruz:
 * solo se sirven a quien entró con el usuario y la contraseña del SAT.
 */
export function proxy(request: NextRequest) {
  if (hasSatAccess(request.cookies.get(SAT_COOKIE)?.value)) return NextResponse.next();
  return new NextResponse("Acceso restringido al SAT de Santa Cruz.", { status: 403 });
}

export const config = {
  matcher: ["/videos/galapagos/:path*"],
};
