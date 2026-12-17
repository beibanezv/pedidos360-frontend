import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, catchError, exhaustMap, take, takeWhile, timeout, timer } from 'rxjs';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';

import { formatPrecio } from '../core/models/producto';
import { OrdenDTO, cantidadItemsOrden, itemsOrden } from '../core/models/orden';
import { OrdenService } from '../services/orden.service';
import { ProductoService } from '../services/producto.service';
import { ExperienciaService, Pago } from '../services/experiencia.service';

interface EstadoPago {
  pago: Pago | null;
  ocupado: boolean;
  simulando?: boolean;
  error: string;
}

@Component({
  selector: 'app-ordenes',
  imports: [RouterLink, DatePipe],
  templateUrl: './ordenes.html',
  styleUrls: ['../carrito/carrito.css', './ordenes.css'],
})
export class Ordenes {
  private readonly ordenService = inject(OrdenService);
  private readonly productos = inject(ProductoService);
  private readonly experiencia = inject(ExperienciaService);
  private readonly destroy = inject(DestroyRef);

  protected readonly cargando = signal(true);
  protected readonly error = signal('');
  protected readonly ordenes = signal<OrdenDTO[]>([]);
  protected readonly confirmar = signal('');
  protected readonly cancelando = signal('');
  protected readonly aviso = signal('');
  protected readonly pagos = signal<Partial<Record<string, EstadoPago>>>({});
  /** id de producto → nombre; si falla el catálogo queda vacío y se muestra un texto genérico. */
  protected readonly nombres = signal<Record<string, string>>({});

  protected readonly precio = formatPrecio;
  protected readonly itemsDe = cantidadItemsOrden;
  protected readonly detalle = itemsOrden;
  protected readonly nombre = (productoId: string): string => this.nombres()[productoId] ?? 'Producto del catálogo';
  protected readonly numero = (id: string): string => (id ?? '').slice(0, 8);

  constructor() {
    this.cargarNombres();
    this.cargar();
  }

  private cargarNombres(): void {
    this.productos.getProductos().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: (lista) => this.nombres.set(Object.fromEntries(lista.map((p) => [p.id, p.titulo]))),
      error: () => this.nombres.set({}),
    });
  }

  cargar(): void {
    this.cargando.set(true);
    this.error.set('');
    this.ordenService.misOrdenes().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: (ordenes) => {
        this.ordenes.set(ordenes);
        // Al volver del proveedor, el resultado de Pagos puede llegar antes que RabbitMQ.
        for (const orden of ordenes) {
          if (['RESERVADA', 'REGISTRADA'].includes(orden.estado) && !orden.requiereRevision) this.cargarPago(orden.ordenId);
        }
        this.cargando.set(false);
      },
      error: (err) => {
        this.cargando.set(false);
        this.error.set(err.status === 401 ? 'Tu sesión venció. Vuelve a ingresar.' : 'No se pudieron cargar tus órdenes.');
      },
    });
  }

  actualizarOrden(id: string): void {
    this.ordenService.consultar(id).pipe(timeout(5000), takeUntilDestroyed(this.destroy)).subscribe({
      next: actual => {
        this.ordenes.update(lista => lista.map(o => o.ordenId === id ? actual : o));
        this.cargarPago(id);
      },
      error: () => this.registrarEstado(id, this.pagos()[id]?.pago ?? null, false,
        'No se pudo actualizar la orden. Vuelve a intentarlo.'),
    });
  }

  protected esperandoConfirmacion(orden: OrdenDTO, estado?: EstadoPago): boolean {
    return orden.estado === 'RESERVADA' &&
      (estado?.pago?.resultado === 'APROBADO' || estado?.pago?.resultado === 'PENDIENTE');
  }

  protected estadoVisible(orden: OrdenDTO, estado?: EstadoPago): string {
    if (orden.requiereRevision) return 'En revisión';
    if (this.esperandoConfirmacion(orden, estado)) return 'Confirmando pago';
    switch (orden.estado) {
      case 'REGISTRADA':
        if (estado?.pago?.resultado === 'APROBADO') return 'Pago aprobado · Registro histórico';
        if (estado?.pago?.resultado === 'PENDIENTE') return 'Pago en verificación';
        return this.vencida(orden) ? 'Registro histórico sin reserva vigente' : 'Esperando reserva de stock';
      case 'RESERVADA': return this.vencida(orden) ? 'Reserva vencida' : 'Pendiente de pago';
      case 'PAGO_APROBADO': return 'Pagada';
      case 'PAGO_PENDIENTE': return 'Pago en verificación';
      case 'CANCELADA': return 'Cancelada';
      case 'EXPIRADA': return 'Reserva vencida';
      case 'SIN_STOCK': return 'Sin stock';
      default: return orden.estado.replaceAll('_', ' ');
    }
  }

  /**
   * Explica solo el estado actual que devuelve el contrato. No arma una
   * cronología de pasos anteriores: el DTO no trae fechas de cada transición,
   * así que afirmarlas en órdenes históricas sería inventar datos.
   */
  protected seguimiento(orden: OrdenDTO, estado?: EstadoPago): string {
    if (orden.requiereRevision) {
      return 'Está en revisión y no admite un nuevo pago por ahora. Cuando el estado cambie, se reflejará aquí al actualizar.';
    }
    if (this.esperandoConfirmacion(orden, estado)) {
      return 'El pago está en curso de confirmación. La orden todavía no muestra su estado final; actualízala para consultar el resultado.';
    }
    switch (orden.estado) {
      case 'REGISTRADA':
        if (estado?.pago?.resultado === 'APROBADO') {
          return 'El pago fue aprobado, pero esta orden quedó registrada sin una reserva vigente. No debes volver a pagarla.';
        }
        if (estado?.pago?.resultado === 'PENDIENTE') {
          return 'Hay un pago en verificación sobre una orden que aún no tiene reserva confirmada.';
        }
        return this.vencida(orden)
          ? 'Quedó como registro histórico: su reserva ya no está vigente y no admite pago.'
          : 'Orden registrada. Aún no se confirma la reserva de stock.';
      case 'RESERVADA':
        return this.vencida(orden)
          ? 'La reserva venció. Esta orden ya no admite pago.'
          : 'El stock está reservado y la orden espera el pago.';
      case 'PAGO_PENDIENTE':
        return 'El pago quedó en verificación. Consulta el estado actualizado antes de intentar otro pago.';
      case 'PAGO_APROBADO': return 'Pago aprobado: la orden está pagada.';
      case 'CANCELADA': return 'Esta orden está cancelada y no admite pagos.';
      case 'EXPIRADA': return 'La reserva expiró y esta orden no admite pagos.';
      case 'SIN_STOCK': return 'No se pudo reservar stock para esta orden.';
      default: return 'Estado actual registrado por el sistema: ' + orden.estado.replaceAll('_', ' ') + '.';
    }
  }

  protected vencida(o: OrdenDTO): boolean {
    return !!o.reservaExpiraEn && Date.parse(o.reservaExpiraEn) <= Date.now();
  }

  cancelar(o: OrdenDTO): void {
    if (this.confirmar() !== o.ordenId || this.cancelando() || !this.puedePagar(o, this.pagos()[o.ordenId])) return;
    this.cancelando.set(o.ordenId);
    this.aviso.set('');
    this.ordenService.cancelar(o.ordenId).pipe(timeout(10000), takeUntilDestroyed(this.destroy)).subscribe({
      next: res => {
        this.ordenes.update(lista => lista.map(actual => actual.ordenId === o.ordenId ? { ...actual, estado: res.estado } : actual));
        this.cancelando.set('');
        this.confirmar.set('');
        this.aviso.set('Se canceló la orden ' + this.numero(o.ordenId) + '.');
      },
      error: () => {
        this.cancelando.set('');
        this.confirmar.set('');
        this.aviso.set('No pudimos confirmar la cancelación. Comprueba el estado actualizado.');
        this.cargar();
      },
    });
  }

  protected puedePagar(orden: OrdenDTO, estado?: EstadoPago): boolean {
    return orden.estado === 'RESERVADA' && !this.vencida(orden) && this.cancelando() !== orden.ordenId && !orden.requiereRevision && !!estado && !estado.ocupado && !estado.error &&
      !this.esperandoConfirmacion(orden, estado);
  }

  cargarPago(id: string): void {
    if (this.pagos()[id]?.ocupado) return;
    this.registrarEstado(id, this.pagos()[id]?.pago ?? null, true);
    this.experiencia.ultimoPago(id).pipe(timeout(8000), takeUntilDestroyed(this.destroy)).subscribe({
      next: pago => this.registrarEstado(id, pago),
      error: () => this.registrarEstado(id, null, false, 'No se pudo consultar el pago. Intenta de nuevo.'),
    });
  }

  pagar(id: string, tarjeta: string): void {
    const estado = this.pagos()[id];
    const orden = this.ordenes().find(o => o.ordenId === id);
    if (!estado || !orden || !this.puedePagar(orden, estado) ||
        (tarjeta !== 'APROBACION' && tarjeta !== 'RECHAZO')) return;
    this.pagos.update(prev => ({ ...prev, [id]: { ...estado, ocupado: true, simulando: true } }));
    this.experiencia.pagar(id, tarjeta).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: pago => {
        if (pago.resultado === 'RECHAZADO' || pago.resultado === 'BLOQUEADO') {
          // La respuesta HTTP llega antes de que RabbitMQ devuelva la orden a RESERVADA.
          this.pagos.update(prev => ({ ...prev, [id]: { pago, ocupado: true, error: '', simulando: true } }));
          timer(0, 450).pipe(
            take(12),
            exhaustMap(() => this.ordenService.consultar(id).pipe(timeout(2500), catchError(() => EMPTY))),
            takeWhile(actual => actual.estado === 'PAGO_PENDIENTE', true),
            takeUntilDestroyed(this.destroy),
          ).subscribe({
            next: actual => {
              if (actual.estado === 'PAGO_PENDIENTE') return;
              this.ordenes.update(lista => lista.map(o => o.ordenId === id ? actual : o));
              this.registrarEstado(id, pago);
            },
            complete: () => {
              if (this.pagos()[id]?.simulando) {
                this.registrarEstado(id, pago, false, 'Falta confirmar el estado de la orden. Actualiza antes de continuar.');
              }
            },
          });
          return;
        }
        this.registrarEstado(id, pago);
      },
      error: error => this.registrarEstado(id, estado.pago, false, error.status === 409
        ? 'La orden aún no admite otro pago. Espera unos segundos y consulta su estado.'
        : 'No se pudo confirmar el intento. Consulta el estado antes de volver a pagar.'),
    });
  }

  private registrarEstado(id: string, pago: Pago | null, ocupado = false, error = ''): void {
    this.pagos.update(anteriores => ({ ...anteriores, [id]: { pago, ocupado, error } }));
    if (this.ordenes().some(o => o.ordenId === id && o.estado === 'REGISTRADA')) return;
    if (ocupado || error || !pago || !['APROBADO', 'PENDIENTE'].includes(pago.resultado)) return;
    const consulta = this.pagos()[id];
    // La confirmación llega a Órdenes por RabbitMQ después de la respuesta de Pagos.
    timer(0, 1500).pipe(
      take(5),
      exhaustMap(() => this.ordenService.consultar(id).pipe(timeout(3000), catchError(() => EMPTY))),
      takeWhile(o => o.estado === 'RESERVADA' || o.estado === 'PAGO_PENDIENTE', true),
      takeUntilDestroyed(this.destroy),
    ).subscribe(actual => {
      if (this.pagos()[id] !== consulta) return;
      this.ordenes.update(lista => lista.map(o => o.ordenId === id ? actual : o));
    });
  }
}
