import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';

import { formatPrecio } from '../core/models/producto';
import { OrdenService } from '../services/orden.service';
import { PagoService } from '../services/pago.service';

@Component({
  selector: 'app-pago',
  imports: [RouterLink],
  templateUrl: './pago.html',
  styleUrl: './pago.css',
})
export class Pago {
  private readonly route = inject(ActivatedRoute);
  private readonly pagos = inject(PagoService);

  protected readonly ordenId = signal(this.route.snapshot.paramMap.get('ordenId') ?? '');
  protected readonly total = signal<number | null>(null);

  constructor() {
    inject(OrdenService).consultar(this.ordenId()).subscribe({
      next: orden => {
        if (orden.estado !== 'RESERVADA' || orden.requiereRevision ||
            (orden.reservaExpiraEn && Date.parse(orden.reservaExpiraEn) <= Date.now())) {
          this.error.set('Esta orden ya no está disponible para pagar. Consulta su estado en Mis órdenes.');
          return;
        }
        this.total.set(orden.totalClp);
      },
      error: () => this.error.set('No pudimos verificar la reserva. Vuelve a Mis órdenes.'),
    });
  }
  protected readonly cargando = signal(false);
  protected readonly error = signal('');
  protected readonly precio = formatPrecio;

  iniciar(): void {
    // Un doble clic no genera un segundo POST; el reintento siempre es manual.
    if (this.cargando() || this.total() === null) return;
    this.cargando.set(true);
    this.error.set('');
    this.pagos.iniciar(this.ordenId()).subscribe({
      next: ({ url, token }) => this.redirigir(url, token),
      error: (fallo: HttpErrorResponse) => {
        this.cargando.set(false);
        this.error.set(this.mensajeError(fallo.status));
      },
    });
  }

  /** M10: 409 y 429 tienen mensajes propios; nunca se reintenta el POST automáticamente. */
  private mensajeError(status: number): string {
    if (status === 409) {
      return 'La orden no se puede pagar en su estado actual. Revisa tus órdenes antes de volver a intentarlo.';
    }
    if (status === 429) {
      return 'Demasiados intentos de pago en poco tiempo (control antifraude). Espera unos segundos antes de volver a intentarlo.';
    }
    return 'No se pudo conectar con WebPay. Inténtalo nuevamente.';
  }

  /** Transbank espera un POST de formulario con token_ws, no un fetch. */
  private redirigir(url: string, token: string): void {
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = url;
    const campo = document.createElement('input');
    campo.type = 'hidden';
    campo.name = 'token_ws';
    campo.value = token;
    form.appendChild(campo);
    document.body.appendChild(form);
    form.submit();
  }
}
