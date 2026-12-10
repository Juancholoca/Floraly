import "server-only";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type AdminUser = {
  id: string;
  nombre: string;
  email: string;
  rol: string;
};

type AdminVerification =
  | { autorizado: true; usuario: AdminUser }
  | { autorizado: false; respuesta: Response };

type ClienteUser = {
  id: string;
  nombre: string;
  email: string;
  rol: string;
};

type ClienteVerification =
  | { autorizado: true; usuario: ClienteUser }
  | { autorizado: false; respuesta: Response };

export async function verificarCliente(): Promise<ClienteVerification> {
  const session = await auth();
  const usuarioSesion = session?.user;

  if (!usuarioSesion?.id) {
    return {
      autorizado: false,
      respuesta: Response.json(
        { error: "Se requiere iniciar sesión." },
        { status: 401 },
      ),
    };
  }

  const usuarioId = Number(usuarioSesion.id);

  if (!Number.isSafeInteger(usuarioId) || usuarioId <= 0) {
    return {
      autorizado: false,
      respuesta: Response.json(
        { error: "Se requiere iniciar sesión." },
        { status: 401 },
      ),
    };
  }

  let usuarioActual;

  try {
    usuarioActual = await prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: {
        id: true,
        nombre: true,
        email: true,
        activo: true,
        rol: {
          select: {
            nombre: true,
          },
        },
      },
    });
  } catch {
    return {
      autorizado: false,
      respuesta: Response.json(
        { error: "No se pudo verificar la autorización." },
        { status: 500 },
      ),
    };
  }

  if (!usuarioActual?.activo || usuarioActual.rol.nombre !== "Cliente") {
    return {
      autorizado: false,
      respuesta: Response.json(
        { error: "No tenés autorización para realizar esta acción." },
        { status: 403 },
      ),
    };
  }

  return {
    autorizado: true,
    usuario: {
      id: String(usuarioActual.id),
      nombre: usuarioActual.nombre,
      email: usuarioActual.email,
      rol: usuarioActual.rol.nombre,
    },
  };
}

export async function verificarAdmin(): Promise<AdminVerification> {
  const session = await auth();
  const usuarioSesion = session?.user;

  if (!usuarioSesion?.id) {
    return {
      autorizado: false,
      respuesta: Response.json(
        { error: "Se requiere iniciar sesión." },
        { status: 401 },
      ),
    };
  }

  const usuarioId = Number(usuarioSesion.id);

  if (!Number.isSafeInteger(usuarioId) || usuarioId <= 0) {
    return {
      autorizado: false,
      respuesta: Response.json(
        { error: "Se requiere iniciar sesión." },
        { status: 401 },
      ),
    };
  }

  let usuarioActual;

  try {
    usuarioActual = await prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: {
        id: true,
        nombre: true,
        email: true,
        activo: true,
        rol: {
          select: {
            nombre: true,
          },
        },
      },
    });
  } catch {
    return {
      autorizado: false,
      respuesta: Response.json(
        { error: "No se pudo verificar la autorización." },
        { status: 500 },
      ),
    };
  }

  if (!usuarioActual?.activo || usuarioActual.rol.nombre !== "Administrador") {
    return {
      autorizado: false,
      respuesta: Response.json(
        { error: "No tenés autorización para realizar esta acción." },
        { status: 403 },
      ),
    };
  }

  return {
    autorizado: true,
    usuario: {
      id: String(usuarioActual.id),
      nombre: usuarioActual.nombre,
      email: usuarioActual.email,
      rol: usuarioActual.rol.nombre,
    },
  };
}
