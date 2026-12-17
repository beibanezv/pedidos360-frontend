import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../environments/environment';
import { CrearCuponDTO, CuponDTO, ValidacionCuponDTO } from '../core/models/cupon';

@Injectable({ providedIn: 'root' })
export class CuponService {
  private readonly http = inject(HttpClient);

  private get base(): string {
    return environment.useGateway ? environment.apiUrl : environment.cuponesUrl;
  }

  /** GET /cupones/{codigo}/validar — lo puede usar cualquier cliente autenticado. */
  validar(codigo: string): Observable<ValidacionCuponDTO> {
    return this.http.get<ValidacionCuponDTO>(
      `${this.base}/cupones/${encodeURIComponent(codigo.trim())}/validar`,
    );
  }

  /** POST /cupones — solo Admin (la ruta /admin y el Gateway ya lo exigen). */
  crear(datos: CrearCuponDTO): Observable<CuponDTO> {
    return this.http.post<CuponDTO>(`${this.base}/cupones`, datos);
  }
}
