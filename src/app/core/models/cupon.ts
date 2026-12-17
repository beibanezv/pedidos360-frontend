/** Contratos de ms-cupones: GET /cupones/{codigo}/validar y POST /cupones. */

export interface ValidacionCuponDTO {
  codigo: string;
  descuentoPct: number;
  valido: boolean;
  motivo?: string | null;
}

export interface CrearCuponDTO {
  codigo: string;
  descuentoPct: number;
  usosMaximos: number;
  expiraEn: string;
}

/** Respuesta de POST /cupones: los datos creados más campos que el backend agregue. */
export type CuponDTO = CrearCuponDTO & {
  id?: string;
  usosActuales?: number;
  activo?: boolean;
};

/** Descuento estimado en CLP: el backend recalcula al confirmar; acá solo se anticipa. */
export function descuentoEstimadoClp(subtotalClp: number, descuentoPct: number): number {
  return Math.floor((subtotalClp * descuentoPct) / 100);
}
