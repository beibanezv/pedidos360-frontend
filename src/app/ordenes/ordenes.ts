import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, catchError, exhaustMap, take, takeWhile, timeout, timer } from 'rxjs';
import { RouterLink } from '@angular/router';

import { formatPrecio } from '../core/models/producto';
import { OrdenDTO, cantidadItemsOrden, itemsOrden } from '../core/models/orden';
import { OrdenService } from '../services/orden.service';
import { ProductoService } from '../services/producto.service';
import { ExperienciaService, Pago } from '../services/experiencia.service';

interface EstadoPago {
  pago: Pago | null;
  ocupado: boolean;
  error: string;
}

@Component({
  selector: 'app-ordenes',
  imports: [RouterLink],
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
          if (orden.estado === 'RESERVADA' && !orden.requiereRevision) this.cargarPago(orden.ordenId);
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
    return this.esperandoConfirmacion(orden, estado) ? 'Confirmación de la orden pendiente' : orden.estado;
  }

  protected puedePagar(orden: OrdenDTO, estado?: EstadoPago): boolean {
    return orden.estado === 'RESERVADA' && !orden.requiereRevision && !!estado && !estado.ocupado && !estado.error &&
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
    this.registrarEstado(id, estado.pago, true);
    this.experiencia.pagar(id, tarjeta).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: pago => this.registrarEstado(id, pago),
      error: () => this.registrarEstado(id, estado.pago, false, 'No se pudo confirmar el intento. Consulta el estado antes de volver a pagar.'),
    });
  }

  private registrarEstado(id: string, pago: Pago | null, ocupado = false, error = ''): void {
    this.pagos.update(anteriores => ({ ...anteriores, [id]: { pago, ocupado, error } }));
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
