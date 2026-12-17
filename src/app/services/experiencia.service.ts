import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { catchError, map, of, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { Categoria, Producto, ProductoBackend } from '../core/models/producto';

export type TarjetaDemo = 'APROBACION' | 'RECHAZO';

/** Motivo que devuelve el servidor: afinidad real reciente o catálogo general. */
export type CriterioRecomendaciones = 'CATEGORIA_RECIENTE' | 'CATALOGO_GENERAL';

export interface Recomendaciones {
  productos: Producto[];
  criterio: CriterioRecomendaciones | null;
  categoria?: Categoria;
}

export interface Pago {
  pagoId: string;
  ordenId: string;
  resultado: 'APROBADO' | 'RECHAZADO' | 'BLOQUEADO' | 'PENDIENTE';
  totalClp: number;
  ocurrioEn: string;
}

@Injectable({ providedIn: 'root' })
export class ExperienciaService {
  private readonly http = inject(HttpClient);
  private readonly pagos = environment.useGateway ? environment.apiUrl : environment.pagosUrl;
  private readonly analytics = environment.useGateway ? environment.apiUrl : environment.analyticsUrl;

  pagar(ordenId: string, tarjetaDemo: TarjetaDemo) {
    return this.http.post<Pago>(`${this.pagos}/pagos`, { ordenId, tarjetaDemo });
  }

  ultimoPago(ordenId: string) {
    return this.http.get<Pago>(`${this.pagos}/pagos/${encodeURIComponent(ordenId)}`).pipe(
      catchError(error => error.status === 404 ? of(null) : throwError(() => error)),
    );
  }

  recomendaciones() {
    return this.http.get<ProductoBackend[] | {
      productos: ProductoBackend[]; criterio: CriterioRecomendaciones; categoria?: Categoria | null;
    }>(`${this.analytics}/recomendaciones?conContexto=true`).pipe(
      map((respuesta): Recomendaciones => {
        if (Array.isArray(respuesta)) {
          return { productos: respuesta.map(p => new Producto(p)), criterio: null };
        }
        return {
          productos: respuesta.productos.map(p => new Producto(p)),
          criterio: respuesta.criterio,
          ...(respuesta.categoria ? { categoria: respuesta.categoria } : {}),
        };
      }),
    );
  }

  ticketMetricas() {
    return this.http.post<{ ticket: string }>(`${this.analytics}/metricas/ticket`, null);
  }
}
